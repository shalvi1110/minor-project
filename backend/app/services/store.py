"""Data access layer: PostgreSQL/PostGIS primary store with cached parquet/GeoJSON fallback."""

import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import geopandas as gpd
import pandas as pd
from shapely.geometry import Point, shape

from backend.app.services.advice import get_recommendations, render_alert_message
from backend.db.database import get_conn, is_postgis_enabled
from ml.predict import get_replay_features, predict_wards

logger = logging.getLogger(__name__)

ROOT_DIR = Path(__file__).resolve().parents[3]
ML_DIR = ROOT_DIR / "ml"
WARDS_GEOJSON = ML_DIR / "data" / "raw" / "Wards.geojson"
VULN_CSV = ML_DIR / "data" / "processed" / "ward_vulnerability.csv"
LAST_GOOD_PARQUET = ROOT_DIR / "data" / "processed" / "last_good_forecast.parquet"
FALLBACK_FEATURES_PARQUET = ML_DIR / "data" / "processed" / "forecast_ward_features.parquet"


class DataStore:
    """Manages ward geometries, demographics, forecasts, and alerts."""

    def __init__(self) -> None:
        self._wards_cache: dict[str, dict[str, Any]] | None = None
        self._demo_cache: dict[str, dict[str, Any]] | None = None
        self._forecast_cache: pd.DataFrame | None = None
        self._memory_alerts: list[dict[str, Any]] = []
        self._next_alert_id: int = 1
        self.last_ingest: str | None = None
        self.data_status: str = "fresh"

    def db_status(self) -> tuple[bool, bool]:
        try:
            with get_conn() as conn:
                pgis = is_postgis_enabled(conn)
                return True, pgis
        except Exception:
            return False, False

    def _load_local_wards(self) -> dict[str, dict[str, Any]]:
        if self._wards_cache is not None:
            return self._wards_cache
        gdf = gpd.read_file(WARDS_GEOJSON).to_crs(epsg=4326)
        demo = pd.read_csv(VULN_CSV)
        demo["ward_id"] = demo["ward_id"].astype(str).str.zfill(2)
        zone_map = dict(zip(demo["ward_id"], demo["zone"]))
        area_map = dict(zip(demo["ward_id"], demo["area_km2"]))
        name_map = dict(zip(demo["ward_id"], demo["ward_name"]))

        wards: dict[str, dict[str, Any]] = {}
        for _, row in gdf.iterrows():
            raw_name = str(row["Name"]).strip()
            parts = raw_name.split(" ", 1)
            wid = parts[0].zfill(2)
            wname = name_map.get(wid, parts[1] if len(parts) > 1 else raw_name)
            geom_obj = row["geometry"]
            wards[wid] = {
                "ward_id": wid,
                "ward_name": wname,
                "zone": str(zone_map.get(wid, "Unknown")),
                "area_km2": float(area_map.get(wid, 0.0)),
                "geometry": json.loads(gpd.GeoSeries([geom_obj]).to_json())["features"][0]["geometry"],
                "shapely_geom": geom_obj,
            }
        self._wards_cache = wards
        return wards

    def _load_local_demographics(self) -> dict[str, dict[str, Any]]:
        if self._demo_cache is not None:
            return self._demo_cache
        df = pd.read_csv(VULN_CSV)
        df["ward_id"] = df["ward_id"].astype(str).str.zfill(2)
        out: dict[str, dict[str, Any]] = {}
        for _, r in df.iterrows():
            out[r["ward_id"]] = {
                "ward_id": r["ward_id"],
                "ward_name": str(r["ward_name"]),
                "zone": str(r["zone"]),
                "population": int(r["population"]),
                "density_km2": round(float(r["density_km2"]), 2),
                "child_share": round(float(r["child_share"]), 4),
                "sc_st_share": round(float(r["sc_st_share"]), 4),
                "illiteracy_share": round(float(r["illiteracy_share"]), 4),
                "outdoor_proxy": round(float(r["outdoor_worker_proxy"]), 4),
                "vulnerability_index": round(float(r["vulnerability_index"]), 4),
                "vulnerability_rank": int(r["vulnerability_rank"]),
            }
        self._demo_cache = out
        return out

    def _load_local_forecast_df(self) -> pd.DataFrame:
        if self._forecast_cache is not None and not self._forecast_cache.empty:
            return self._forecast_cache
        if LAST_GOOD_PARQUET.exists():
            df = pd.read_parquet(LAST_GOOD_PARQUET)
            # Guard: drop duplicates so a dirty parquet never causes double-counts
            before = len(df)
            df = df.sort_values("risk_score", ascending=False).drop_duplicates(
                subset=["ward_id", "target_date"], keep="first"
            ).reset_index(drop=True)
            if len(df) != before:
                logger.warning(
                    "Parquet had %d duplicate ward-date rows; dropped to %d unique rows.",
                    before - len(df), len(df),
                )
            self._forecast_cache = df
            return df
        if FALLBACK_FEATURES_PARQUET.exists():
            feat_df = pd.read_parquet(FALLBACK_FEATURES_PARQUET)
            preds = predict_wards(feat_df)
            feat_df["ward_id"] = feat_df["ward_id"].astype(str).str.zfill(2)
            feat_df["target_date"] = pd.to_datetime(feat_df["date"]).dt.strftime("%Y-%m-%d")
            merged = preds.merge(
                feat_df[
                    [
                        "ward_id",
                        "target_date",
                        "max_temperature",
                        "night_min_temperature",
                        "avg_humidity",
                        "max_utci",
                        "max_wbgt",
                        "max_heat_index",
                    ]
                ],
                on=["ward_id", "target_date"],
                how="left",
            )
            merged = merged.rename(
                columns={
                    "max_temperature": "tmax",
                    "night_min_temperature": "tmin_night",
                    "avg_humidity": "rh_mean",
                    "max_utci": "utci_max",
                    "max_wbgt": "wbgt_max",
                    "max_heat_index": "hi_max",
                }
            )
            dates = sorted(merged["target_date"].unique())
            lead_map = {d: idx for idx, d in enumerate(dates)}
            merged["lead_days"] = merged["target_date"].map(lead_map)
            merged["issue_date"] = dates[0] if dates else datetime.now(timezone.utc).strftime("%Y-%m-%d")
            LAST_GOOD_PARQUET.parent.mkdir(parents=True, exist_ok=True)
            merged.to_parquet(LAST_GOOD_PARQUET, index=False)
            self._forecast_cache = merged
            return merged
        return pd.DataFrame()

    def set_forecast_cache(self, df: pd.DataFrame) -> None:
        self._forecast_cache = df.copy()
        LAST_GOOD_PARQUET.parent.mkdir(parents=True, exist_ok=True)
        df.to_parquet(LAST_GOOD_PARQUET, index=False)

    def get_ward_count(self) -> int:
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT COUNT(*) AS cnt FROM wards;")
                    row = cur.fetchone()
                    if row and row["cnt"] > 0:
                        return int(row["cnt"])
        except Exception:
            pass
        return len(self._load_local_wards())

    def get_risk_map(self, day: int = 0) -> dict[str, Any]:
        day = max(0, min(4, int(day)))
        wards = self._load_local_wards()

        # Try DB first
        try:
            with get_conn() as conn:
                pgis = is_postgis_enabled(conn)
                geom_expr = "ST_AsGeoJSON(w.geom)::jsonb AS geometry" if pgis else "w.geom_geojson AS geometry"
                with conn.cursor() as cur:
                    cur.execute(
                        f"""
                        SELECT r.ward_id, w.ward_name, r.issue_date, r.target_date, r.lead_days,
                               r.risk_score, r.category,
                               COALESCE(wd.utci_max, 0) AS utci_max,
                               COALESCE(wd.wbgt_max, 0) AS wbgt_max,
                               COALESCE(wd.hi_max, 0) AS hi_max,
                               COALESCE(wd.tmax, 0) AS tmax,
                               {geom_expr}
                        FROM latest_risk r
                        JOIN wards w ON w.ward_id = r.ward_id
                        LEFT JOIN weather_daily wd
                          ON wd.ward_id = r.ward_id AND wd.date = r.target_date AND wd.kind = 'forecast'
                        WHERE r.lead_days = %s
                        ORDER BY r.ward_id;
                        """,
                        (day,),
                    )
                    rows = cur.fetchall()
                    if rows:
                        target_date = str(rows[0]["target_date"])
                        issued_at = self.last_ingest or f"{rows[0]['issue_date']}T06:00:00+05:30"
                        features = []
                        for r in rows:
                            geom = r["geometry"]
                            if isinstance(geom, str):
                                geom = json.loads(geom)
                            features.append(
                                {
                                    "type": "Feature",
                                    "properties": {
                                        "ward_id": r["ward_id"],
                                        "ward_name": r["ward_name"],
                                        "risk_score": round(float(r["risk_score"]), 2),
                                        "category": r["category"],
                                        "utci_max": round(float(r["utci_max"]), 2),
                                        "wbgt_max": round(float(r["wbgt_max"]), 2),
                                        "hi_max": round(float(r["hi_max"]), 2),
                                        "tmax": round(float(r["tmax"]), 2),
                                    },
                                    "geometry": geom,
                                }
                            )
                        return {
                            "type": "FeatureCollection",
                            "day": day,
                            "date": target_date,
                            "issued_at": issued_at,
                            "features": features,
                        }
        except Exception as exc:
            logger.debug("DB risk_map fallback: %s", exc)

        # Fallback to local parquet + geojson
        df = self._load_local_forecast_df()
        sub = df[df["lead_days"] == day].sort_values("ward_id")
        target_date = str(sub["target_date"].iloc[0]) if not sub.empty else datetime.now().strftime("%Y-%m-%d")
        issued_at = self.last_ingest or datetime.now(timezone.utc).isoformat()

        features = []
        for _, r in sub.iterrows():
            wid = str(r["ward_id"]).zfill(2)
            w = wards.get(wid)
            if not w:
                continue
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "ward_id": wid,
                        "ward_name": w["ward_name"],
                        "risk_score": round(float(r["risk_score"]), 2),
                        "category": str(r["category"]),
                        "utci_max": round(float(r.get("utci_max", 0.0)), 2),
                        "wbgt_max": round(float(r.get("wbgt_max", 0.0)), 2),
                        "hi_max": round(float(r.get("hi_max", 0.0)), 2),
                        "tmax": round(float(r.get("tmax", 0.0)), 2),
                    },
                    "geometry": w["geometry"],
                }
            )
        return {
            "type": "FeatureCollection",
            "day": day,
            "date": target_date,
            "issued_at": issued_at,
            "features": features,
        }

    def get_summary(self) -> dict[str, Any]:
        demo = self._load_local_demographics()
        day_counts: list[dict[str, Any]] = []
        top_wards: list[dict[str, Any]] = []
        issued_at = self.last_ingest or datetime.now(timezone.utc).isoformat()

        rows_df = None
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT r.ward_id, w.ward_name, w.zone, r.target_date, r.lead_days,
                               r.risk_score, r.category,
                               COALESCE(wd.utci_max, 0) AS utci_max,
                               COALESCE(wd.tmax, 0) AS tmax
                        FROM latest_risk r
                        JOIN wards w ON w.ward_id = r.ward_id
                        LEFT JOIN weather_daily wd
                          ON wd.ward_id = r.ward_id AND wd.date = r.target_date AND wd.kind = 'forecast'
                        WHERE r.lead_days BETWEEN 0 AND 4
                        ORDER BY r.lead_days, r.risk_score DESC;
                        """
                    )
                    db_rows = cur.fetchall()
                    if db_rows:
                        rows_df = pd.DataFrame(db_rows)
                        rows_df["target_date"] = rows_df["target_date"].astype(str)
        except Exception as exc:
            logger.debug("DB summary fallback: %s", exc)

        if rows_df is None:
            df = self._load_local_forecast_df()
            if not df.empty:
                rows_df = df[df["lead_days"].between(0, 4)].copy()
                rows_df["ward_name"] = rows_df["ward_id"].map(lambda wid: demo.get(wid, {}).get("ward_name", wid))
                rows_df["zone"] = rows_df["ward_id"].map(lambda wid: demo.get(wid, {}).get("zone", "Unknown"))

        if rows_df is not None and not rows_df.empty:
            for d in range(5):
                sub = rows_df[rows_df["lead_days"] == d]
                if sub.empty:
                    continue
                counts = sub["category"].value_counts().to_dict()
                day_counts.append(
                    {
                        "day": d,
                        "date": str(sub["target_date"].iloc[0]),
                        "Low": int(counts.get("Low", 0)),
                        "Moderate": int(counts.get("Moderate", 0)),
                        "High": int(counts.get("High", 0)),
                        "Extreme": int(counts.get("Extreme", 0)),
                    }
                )
            today_sub = rows_df[rows_df["lead_days"] == 0].sort_values("risk_score", ascending=False).head(10)
            for _, r in today_sub.iterrows():
                top_wards.append(
                    {
                        "ward_id": str(r["ward_id"]).zfill(2),
                        "ward_name": str(r["ward_name"]),
                        "zone": str(r.get("zone", "Unknown")),
                        "risk_score": round(float(r["risk_score"]), 2),
                        "category": str(r["category"]),
                        "utci_max": round(float(r.get("utci_max", 0.0)), 2),
                        "tmax": round(float(r.get("tmax", 0.0)), 2),
                    }
                )

        return {
            "day_counts": day_counts,
            "top_wards": top_wards,
            "issued_at": issued_at,
            "data_status": "fresh" if self.data_status == "fresh" else "stale",
        }

    def get_ward_detail(self, ward_id: str) -> dict[str, Any] | None:
        wid = str(ward_id).zfill(2)
        demo_all = self._load_local_demographics()
        if wid not in demo_all:
            return None
        d = demo_all[wid]

        forecast_list: list[dict[str, Any]] = []
        top_factors: list[dict[str, Any]] = []

        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT r.target_date, r.lead_days, r.risk_score, r.category,
                               r.excess_deaths_est, r.top_factors,
                               COALESCE(wd.tmax, 0) AS tmax,
                               COALESCE(wd.rh_mean, 0) AS rh_mean,
                               COALESCE(wd.utci_max, 0) AS utci_max,
                               COALESCE(wd.wbgt_max, 0) AS wbgt_max,
                               COALESCE(wd.hi_max, 0) AS hi_max
                        FROM latest_risk r
                        LEFT JOIN weather_daily wd
                          ON wd.ward_id = r.ward_id AND wd.date = r.target_date AND wd.kind = 'forecast'
                        WHERE r.ward_id = %s AND r.lead_days BETWEEN 0 AND 4
                        ORDER BY r.lead_days;
                        """,
                        (wid,),
                    )
                    rows = cur.fetchall()
                    if rows:
                        for idx, r in enumerate(rows):
                            ed = r["excess_deaths_est"]
                            if isinstance(ed, str):
                                ed = json.loads(ed)
                            forecast_list.append(
                                {
                                    "date": str(r["target_date"]),
                                    "lead_days": int(r["lead_days"]),
                                    "risk_score": round(float(r["risk_score"]), 2),
                                    "category": r["category"],
                                    "excess_deaths_est": ed or {"low": 0, "high": 0},
                                    "tmax": round(float(r["tmax"]), 2),
                                    "rh_mean": round(float(r["rh_mean"]), 1),
                                    "utci_max": round(float(r["utci_max"]), 2),
                                    "wbgt_max": round(float(r["wbgt_max"]), 2),
                                    "hi_max": round(float(r["hi_max"]), 2),
                                }
                            )
                            if idx == 0:
                                tf = r["top_factors"]
                                if isinstance(tf, str):
                                    tf = json.loads(tf)
                                top_factors = tf or []
        except Exception as exc:
            logger.debug("DB ward_detail fallback: %s", exc)

        if not forecast_list:
            df = self._load_local_forecast_df()
            sub = df[df["ward_id"] == wid].sort_values("lead_days")
            for idx, (_, r) in enumerate(sub.iterrows()):
                ed = r["excess_deaths_est"]
                if isinstance(ed, str):
                    ed = json.loads(ed)
                forecast_list.append(
                    {
                        "date": str(r["target_date"]),
                        "lead_days": int(r["lead_days"]),
                        "risk_score": round(float(r["risk_score"]), 2),
                        "category": str(r["category"]),
                        "excess_deaths_est": dict(ed) if isinstance(ed, dict) else {"low": 0, "high": 0},
                        "tmax": round(float(r.get("tmax", 0.0)), 2),
                        "rh_mean": round(float(r.get("rh_mean", 0.0)), 1),
                        "utci_max": round(float(r.get("utci_max", 0.0)), 2),
                        "wbgt_max": round(float(r.get("wbgt_max", 0.0)), 2),
                        "hi_max": round(float(r.get("hi_max", 0.0)), 2),
                    }
                )
                if idx == 0:
                    tf = r["top_factors"]
                    if isinstance(tf, str):
                        tf = json.loads(tf)
                    top_factors = list(tf) if isinstance(tf, (list, tuple)) else []

        today_cat = forecast_list[0]["category"] if forecast_list else "Low"
        return {
            "ward_id": wid,
            "ward_name": d["ward_name"],
            "zone": d["zone"],
            "demographics": {
                "population": d["population"],
                "density_km2": d["density_km2"],
                "child_share": d["child_share"],
                "sc_st_share": d["sc_st_share"],
                "illiteracy_share": d["illiteracy_share"],
                "outdoor_proxy": d["outdoor_proxy"],
                "vulnerability_index": d["vulnerability_index"],
                "vulnerability_rank": d["vulnerability_rank"],
            },
            "forecast": forecast_list,
            "top_factors": top_factors,
            "recommendations": get_recommendations(today_cat),
        }

    def lookup_ward(self, lat: float, lon: float) -> dict[str, Any] | None:
        try:
            with get_conn() as conn:
                if is_postgis_enabled(conn):
                    with conn.cursor() as cur:
                        cur.execute(
                            """
                            SELECT ward_id, ward_name, zone
                            FROM wards
                            WHERE ST_Contains(geom, ST_SetSRID(ST_Point(%s, %s), 4326))
                            LIMIT 1;
                            """,
                            (lon, lat),
                        )
                        row = cur.fetchone()
                        if row:
                            return {
                                "ward_id": row["ward_id"],
                                "ward_name": row["ward_name"],
                                "zone": row["zone"] or "Unknown",
                                "lat": lat,
                                "lon": lon,
                            }
        except Exception as exc:
            logger.debug("DB ward lookup fallback: %s", exc)

        wards = self._load_local_wards()
        pt = Point(lon, lat)
        for wid, w in wards.items():
            if w["shapely_geom"].contains(pt):
                return {
                    "ward_id": wid,
                    "ward_name": w["ward_name"],
                    "zone": w["zone"],
                    "lat": lat,
                    "lon": lon,
                }
        return None

    def get_replay_map(self, date_str: str = "2010-05-20") -> dict[str, Any]:
        wards = self._load_local_wards()
        feat_df = get_replay_features(date_str)
        preds = predict_wards(feat_df)
        feat_df["ward_id"] = feat_df["ward_id"].astype(str).str.zfill(2)
        merged = preds.merge(
            feat_df[["ward_id", "max_temperature", "max_utci", "max_wbgt", "max_heat_index"]],
            on="ward_id",
            how="left",
        )
        features = []
        for _, r in merged.sort_values("ward_id").iterrows():
            wid = str(r["ward_id"]).zfill(2)
            w = wards.get(wid)
            if not w:
                continue
            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "ward_id": wid,
                        "ward_name": w["ward_name"],
                        "risk_score": round(float(r["risk_score"]), 2),
                        "category": str(r["category"]),
                        "utci_max": round(float(r["max_utci"]), 2),
                        "wbgt_max": round(float(r["max_wbgt"]), 2),
                        "hi_max": round(float(r["max_heat_index"]), 2),
                        "tmax": round(float(r["max_temperature"]), 2),
                    },
                    "geometry": w["geometry"],
                }
            )
        return {
            "type": "FeatureCollection",
            "day": 0,
            "date": date_str,
            "issued_at": f"{date_str}T14:00:00+05:30",
            "features": features,
        }

    # ----------------- ALERTS -----------------

    def _format_alert_row(self, r: dict[str, Any]) -> dict[str, Any]:
        return {
            "id": int(r["id"]),
            "ward_ids": list(r["ward_ids"] or []),
            "category": r["category"],
            "channel": r["channel"],
            "language": r["language"],
            "message": r["message"],
            "status": r["status"],
            "created_by": r.get("created_by"),
            "approved_by": r.get("approved_by"),
            "created_at": str(r["created_at"]),
            "sent_at": str(r["sent_at"]) if r.get("sent_at") else None,
            "provider_ref": r.get("provider_ref"),
        }

    def list_alerts(self) -> list[dict[str, Any]]:
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT * FROM alerts ORDER BY id DESC LIMIT 100;")
                    return [self._format_alert_row(r) for r in cur.fetchall()]
        except Exception:
            return list(reversed(self._memory_alerts))

    def create_alert_draft(
        self,
        ward_ids: list[str],
        level: str,
        language: str,
        channel: str,
        created_by: str,
        target_date: str | None = None,
    ) -> dict[str, Any]:
        demo = self._load_local_demographics()
        norm_ids = [str(w).zfill(2) for w in ward_ids]
        ward_names = [demo.get(w, {}).get("ward_name", f"Ward {w}") for w in norm_ids]
        dt_str = target_date or datetime.now().strftime("%Y-%m-%d")
        msg = render_alert_message(ward_names, level, dt_str, language)

        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO alerts (ward_ids, category, channel, language, message, status, created_by)
                        VALUES (%s, %s, %s, %s, %s, 'draft', %s)
                        RETURNING *;
                        """,
                        (norm_ids, level, channel, language, msg, created_by),
                    )
                    return self._format_alert_row(cur.fetchone())
        except Exception:
            alert = {
                "id": self._next_alert_id,
                "ward_ids": norm_ids,
                "category": level,
                "channel": channel,
                "language": language,
                "message": msg,
                "status": "draft",
                "created_by": created_by,
                "approved_by": None,
                "created_at": datetime.now(timezone.utc).isoformat(),
                "sent_at": None,
                "provider_ref": None,
            }
            self._next_alert_id += 1
            self._memory_alerts.append(alert)
            return alert

    def get_alert(self, alert_id: int) -> dict[str, Any] | None:
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT * FROM alerts WHERE id = %s;", (alert_id,))
                    row = cur.fetchone()
                    return self._format_alert_row(row) if row else None
        except Exception:
            for a in self._memory_alerts:
                if a["id"] == alert_id:
                    return a
            return None

    def approve_alert(self, alert_id: int, approved_by: str) -> dict[str, Any] | None:
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE alerts
                        SET status = 'approved', approved_by = %s
                        WHERE id = %s AND status = 'draft'
                        RETURNING *;
                        """,
                        (approved_by, alert_id),
                    )
                    row = cur.fetchone()
                    return self._format_alert_row(row) if row else None
        except Exception:
            for a in self._memory_alerts:
                if a["id"] == alert_id and a["status"] == "draft":
                    a["status"] = "approved"
                    a["approved_by"] = approved_by
                    return a
            return None

    def mark_alert_sent(self, alert_id: int, provider_ref: str) -> dict[str, Any] | None:
        now_ts = datetime.now(timezone.utc)
        try:
            with get_conn() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE alerts
                        SET status = 'sent', sent_at = %s, provider_ref = %s
                        WHERE id = %s AND status = 'approved'
                        RETURNING *;
                        """,
                        (now_ts, provider_ref, alert_id),
                    )
                    row = cur.fetchone()
                    return self._format_alert_row(row) if row else None
        except Exception:
            for a in self._memory_alerts:
                if a["id"] == alert_id and a["status"] == "approved":
                    a["status"] = "sent"
                    a["sent_at"] = now_ts.isoformat()
                    a["provider_ref"] = provider_ref
                    return a
            return None


store = DataStore()
