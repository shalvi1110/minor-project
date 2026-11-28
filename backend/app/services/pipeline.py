"""Scheduled & startup forecast pipeline: Open-Meteo -> thermal -> features -> predict -> DB."""

import json
import logging
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import requests

from backend.app.services.store import store
from backend.db.database import get_conn
from ml.data.mortality import (
    calculate_consecutive_hot_nights,
    calculate_night_heat_features,
)
from ml.forecast_features import (
    calculate_temperature_rr,
    create_daily_features,
)
from ml.predict import get_meta, predict_wards

logger = logging.getLogger(__name__)

ROOT_DIR = Path(__file__).resolve().parents[3]
ML_DIR = ROOT_DIR / "ml"
CELLS_CSV = ML_DIR / "data" / "processed" / "weather_cells.csv"
MAPPING_CSV = ML_DIR / "data" / "processed" / "ward_weather_mapping.csv"
VULN_CSV = ML_DIR / "data" / "processed" / "ward_vulnerability.csv"
CACHED_FORECAST_HOURLY = ML_DIR / "data" / "processed" / "forecast_hourly.parquet"

OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
HOURLY_VARS = (
    "temperature_2m,relative_humidity_2m,dew_point_2m,"
    "wind_speed_10m,shortwave_radiation,cloud_cover"
)


def fetch_open_meteo_cells(cells_df: pd.DataFrame) -> pd.DataFrame:
    """Fetch 7 past days + 7 forecast days for all unique 0.1-deg cells in one request."""
    params = {
        "latitude": ",".join(map(str, cells_df["weather_lat"].tolist())),
        "longitude": ",".join(map(str, cells_df["weather_lon"].tolist())),
        "hourly": HOURLY_VARS,
        "past_days": 7,
        "forecast_days": 7,
        "timezone": "Asia/Kolkata",
        "wind_speed_unit": "ms",
    }
    resp = requests.get(OPEN_METEO_FORECAST_URL, params=params, timeout=30)
    resp.raise_for_status()
    payload = resp.json()
    blocks = payload if isinstance(payload, list) else [payload]

    frames = []
    for cid, block in zip(cells_df["cell_id"].tolist(), blocks):
        h = pd.DataFrame(block["hourly"])
        h["time"] = pd.to_datetime(h["time"])
        h["cell_id"] = str(int(cid))
        frames.append(h)

    out = pd.concat(frames, ignore_index=True)
    CACHED_FORECAST_HOURLY.parent.mkdir(parents=True, exist_ok=True)
    out.to_parquet(CACHED_FORECAST_HOURLY, index=False)
    return out


def build_features_from_hourly(hourly_df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Compute thermal indices and 5-day ward features from hourly weather."""
    from ml.forecast_thermal import (
        calculate_heat_index,
        calculate_utci,
        calculate_wbgt_estimate,
        clean_weather_data,
        estimate_mean_radiant_temperature,
    )

    h = hourly_df.copy()
    h["time"] = pd.to_datetime(h["time"])
    h["cell_id"] = pd.to_numeric(h["cell_id"], errors="raise").astype("Int64").astype(str)
    h = clean_weather_data(h)
    h = estimate_mean_radiant_temperature(h)
    h = calculate_utci(h)
    h = calculate_heat_index(h)
    h = calculate_wbgt_estimate(h)
    h["date"] = h["time"].dt.normalize()
    h["hour"] = h["time"].dt.hour

    daily = create_daily_features(h)
    daily = daily.sort_values(["cell_id", "date"]).reset_index(drop=True)
    daily["utci_3d_mean"] = (
        daily.groupby("cell_id")["max_utci"]
        .transform(lambda s: s.rolling(3, min_periods=1).mean())
    )

    def _hot_run(series: pd.Series) -> pd.Series:
        streaks = []
        run = 0
        for v in series:
            if pd.isna(v) or v < 32.0:
                run = 0
            else:
                run += 1
            streaks.append(run)
        return pd.Series(streaks, index=series.index)

    daily["hot_run"] = daily.groupby("cell_id", group_keys=False)["max_utci"].apply(_hot_run)

    # Keep 5-day forecast window starting today (or latest 5 days in dataset)
    today_norm = pd.Timestamp.now(tz="Asia/Kolkata").tz_localize(None).normalize()
    future_dates = sorted(d for d in daily["date"].unique() if d >= today_norm)
    if len(future_dates) >= 5:
        target_dates = future_dates[:5]
    else:
        target_dates = sorted(daily["date"].unique())[-5:]

    mapping = pd.read_csv(MAPPING_CSV)
    mapping["cell_id"] = pd.to_numeric(mapping["cell_id"], errors="raise").astype("Int64").astype(str)
    demo = pd.read_csv(VULN_CSV)
    demo["ward_id"] = demo["ward_id"].astype(str).str.zfill(2)

    ward_daily = mapping[["ward_id", "ward_name", "cell_id"]].merge(daily, on="cell_id", how="inner")
    ward_daily["ward_id"] = pd.to_numeric(ward_daily["ward_id"], errors="raise").astype(int).astype(str).str.zfill(2)

    ward_daily["temperature_rr"] = ward_daily["max_temperature"].apply(calculate_temperature_rr)
    ward_daily = calculate_night_heat_features(ward_daily)
    ward_daily = calculate_consecutive_hot_nights(ward_daily)

    doy = pd.to_datetime(ward_daily["date"]).dt.dayofyear
    ward_daily["doy_sin"] = np.sin(2 * np.pi * doy / 365.25)
    ward_daily["doy_cos"] = np.cos(2 * np.pi * doy / 365.25)

    ward_daily = ward_daily[ward_daily["date"].isin(target_dates)].copy()
    ward_daily = ward_daily.merge(
        demo.drop(columns=["ward_name"], errors="ignore"),
        on="ward_id",
        how="left",
    )
    return ward_daily, daily


def _upsert_to_db(merged_df: pd.DataFrame, model_version: str) -> None:
    with get_conn() as conn:
        with conn.cursor() as cur:
            for _, r in merged_df.iterrows():
                cur.execute(
                    """
                    INSERT INTO weather_daily (
                        ward_id, date, kind, tmax, tmin_night, rh_mean, wind_mean,
                        sw_max, utci_max, wbgt_max, hi_max, fetched_at
                    )
                    VALUES (%s, %s, 'forecast', %s, %s, %s, %s, %s, %s, %s, %s, now())
                    ON CONFLICT (ward_id, date, kind) DO UPDATE SET
                        tmax = EXCLUDED.tmax,
                        tmin_night = EXCLUDED.tmin_night,
                        rh_mean = EXCLUDED.rh_mean,
                        wind_mean = EXCLUDED.wind_mean,
                        sw_max = EXCLUDED.sw_max,
                        utci_max = EXCLUDED.utci_max,
                        wbgt_max = EXCLUDED.wbgt_max,
                        hi_max = EXCLUDED.hi_max,
                        fetched_at = now();
                    """,
                    (
                        r["ward_id"],
                        r["target_date"],
                        float(r["tmax"]),
                        float(r["tmin_night"]),
                        float(r["rh_mean"]),
                        float(r["wind_mean"]),
                        float(r["sw_max"]),
                        float(r["utci_max"]),
                        float(r["wbgt_max"]),
                        float(r["hi_max"]),
                    ),
                )
                cur.execute(
                    """
                    INSERT INTO risk_forecast (
                        ward_id, issue_date, target_date, lead_days, risk_score,
                        category, rr_est, excess_deaths_est, top_factors, model_version
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s)
                    ON CONFLICT (ward_id, issue_date, target_date) DO UPDATE SET
                        lead_days = EXCLUDED.lead_days,
                        risk_score = EXCLUDED.risk_score,
                        category = EXCLUDED.category,
                        rr_est = EXCLUDED.rr_est,
                        excess_deaths_est = EXCLUDED.excess_deaths_est,
                        top_factors = EXCLUDED.top_factors,
                        model_version = EXCLUDED.model_version;
                    """,
                    (
                        r["ward_id"],
                        r["issue_date"],
                        r["target_date"],
                        int(r["lead_days"]),
                        float(r["risk_score"]),
                        r["category"],
                        float(r["rr_est"]),
                        json.dumps(r["excess_deaths_est"]),
                        json.dumps(r["top_factors"]),
                        model_version,
                    ),
                )


def run_forecast_pipeline(use_network: bool = True, hourly_override: pd.DataFrame | None = None) -> dict[str, str]:
    """Run forecast ingest -> thermal -> features -> predict -> store + snapshot."""
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        if hourly_override is not None:
            hourly_df = hourly_override
            store.data_status = "fresh"
        elif use_network:
            cells_df = pd.read_csv(CELLS_CSV)
            hourly_df = fetch_open_meteo_cells(cells_df)
            store.data_status = "fresh"
        else:
            hourly_df = pd.read_parquet(CACHED_FORECAST_HOURLY)
            store.data_status = "stale"
    except Exception as exc:
        logger.warning("Open-Meteo fetch failed (%s); falling back to cached hourly forecast.", exc)
        if CACHED_FORECAST_HOURLY.exists():
            hourly_df = pd.read_parquet(CACHED_FORECAST_HOURLY)
            store.data_status = "stale"
        else:
            store.data_status = "stale"
            return {"status": "stale", "error": str(exc)}

    try:
        ward_features, _ = build_features_from_hourly(hourly_df)
        preds = predict_wards(ward_features)

        ward_features["ward_id"] = ward_features["ward_id"].astype(str).str.zfill(2)
        ward_features["target_date"] = pd.to_datetime(ward_features["date"]).dt.strftime("%Y-%m-%d")
        merged = preds.merge(
            ward_features[
                [
                    "ward_id",
                    "target_date",
                    "max_temperature",
                    "night_min_temperature",
                    "avg_humidity",
                    "avg_wind_speed",
                    "max_solar_radiation",
                    "max_utci",
                    "max_wbgt",
                    "max_heat_index",
                ]
            ],
            on=["ward_id", "target_date"],
            how="left",
        ).rename(
            columns={
                "max_temperature": "tmax",
                "night_min_temperature": "tmin_night",
                "avg_humidity": "rh_mean",
                "avg_wind_speed": "wind_mean",
                "max_solar_radiation": "sw_max",
                "max_utci": "utci_max",
                "max_wbgt": "wbgt_max",
                "max_heat_index": "hi_max",
            }
        )
        dates = sorted(merged["target_date"].unique())
        lead_map = {d: i for i, d in enumerate(dates)}
        merged["lead_days"] = merged["target_date"].map(lead_map)
        merged["issue_date"] = dates[0] if dates else datetime.now(timezone.utc).strftime("%Y-%m-%d")

        store.set_forecast_cache(merged)
        store.last_ingest = now_iso

        meta = get_meta()
        try:
            _upsert_to_db(merged, meta.get("model_version", "risk_xgb_v1"))
        except Exception as db_exc:
            logger.warning("DB upsert skipped/failed (%s); cached parquet updated.", db_exc)

        # Auto-draft alerts for wards at High or Extreme today (never auto-send)
        today_high = merged[(merged["lead_days"] == 0) & (merged["category"].isin(["High", "Extreme"]))]
        if not today_high.empty:
            for level in ["Extreme", "High"]:
                wids = today_high[today_high["category"] == level]["ward_id"].tolist()
                if wids:
                    store.create_alert_draft(
                        ward_ids=wids,
                        level=level,
                        language="en",
                        channel="whatsapp",
                        created_by="scheduler",
                        target_date=dates[0],
                    )

        return {"status": store.data_status, "records": str(len(merged)), "issued_at": now_iso}
    except Exception as exc:
        logger.error("Forecast pipeline failed: %s", exc)
        store.data_status = "stale"
        return {"status": "stale", "error": str(exc)}
