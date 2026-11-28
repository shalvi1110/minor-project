"""Seed PostgreSQL/PostGIS database with wards, demographics, anchors, model registry, and forecast."""

import json
import logging
from pathlib import Path

import geopandas as gpd
import pandas as pd

from backend.app.services.pipeline import run_forecast_pipeline
from backend.db.database import get_conn, init_db, is_postgis_enabled
from ml.predict import get_meta

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
logger = logging.getLogger(__name__)

ROOT_DIR = Path(__file__).resolve().parents[2]
ML_DIR = ROOT_DIR / "ml"
WARDS_GEOJSON = ML_DIR / "data" / "raw" / "Wards.geojson"
VULN_CSV = ML_DIR / "data" / "processed" / "ward_vulnerability.csv"
DAILY_FEATURES_PARQUET = ML_DIR / "data" / "processed" / "daily_ward_features_with_demographics.parquet"


def seed_all() -> None:
    use_postgis = init_db()
    logger.info("Database schema initialized (postgis=%s)", use_postgis)

    gdf = gpd.read_file(WARDS_GEOJSON).to_crs(epsg=4326)
    demo = pd.read_csv(VULN_CSV)
    demo["ward_id"] = demo["ward_id"].astype(str).str.zfill(2)
    demo_by_id = demo.set_index("ward_id").to_dict("index")

    with get_conn() as conn:
        pgis = is_postgis_enabled(conn)
        with conn.cursor() as cur:
            # 1. Wards
            for _, row in gdf.iterrows():
                parts = str(row["Name"]).strip().split(" ", 1)
                wid = parts[0].zfill(2)
                d = demo_by_id.get(wid, {})
                wname = str(d.get("ward_name", parts[1] if len(parts) > 1 else row["Name"]))
                zone = str(d.get("zone", "Unknown"))
                area_km2 = float(d.get("area_km2", 0.0))
                geom_obj = row["geometry"]
                geom_json = gpd.GeoSeries([geom_obj]).to_json()
                geom_dict = json.loads(geom_json)["features"][0]["geometry"]
                if geom_dict["type"] == "Polygon":
                    geom_dict = {"type": "MultiPolygon", "coordinates": [geom_dict["coordinates"]]}
                centroid = geom_obj.centroid

                if pgis:
                    cur.execute(
                        """
                        INSERT INTO wards (ward_id, ward_name, zone, area_km2, geom, centroid)
                        VALUES (
                            %s, %s, %s, %s,
                            ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326),
                            ST_SetSRID(ST_Point(%s, %s), 4326)
                        )
                        ON CONFLICT (ward_id) DO UPDATE SET
                            ward_name = EXCLUDED.ward_name,
                            zone = EXCLUDED.zone,
                            area_km2 = EXCLUDED.area_km2;
                        """,
                        (wid, wname, zone, area_km2, json.dumps(geom_dict), centroid.x, centroid.y),
                    )
                else:
                    cur.execute(
                        """
                        INSERT INTO wards (ward_id, ward_name, zone, area_km2, geom_geojson, centroid_lat, centroid_lon)
                        VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s)
                        ON CONFLICT (ward_id) DO UPDATE SET
                            ward_name = EXCLUDED.ward_name,
                            zone = EXCLUDED.zone,
                            area_km2 = EXCLUDED.area_km2;
                        """,
                        (wid, wname, zone, area_km2, json.dumps(geom_dict), centroid.y, centroid.x),
                    )

            # 2. Ward demographics
            for wid, d in demo_by_id.items():
                cur.execute(
                    """
                    INSERT INTO ward_demographics (
                        ward_id, population, density_km2, child_share, sc_st_share,
                        illiteracy_share, outdoor_proxy, vulnerability_index, vulnerability_rank, source_note
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (ward_id) DO UPDATE SET
                        population = EXCLUDED.population,
                        vulnerability_index = EXCLUDED.vulnerability_index,
                        vulnerability_rank = EXCLUDED.vulnerability_rank;
                    """,
                    (
                        wid,
                        int(d["population"]),
                        float(d["density_km2"]),
                        float(d["child_share"]),
                        float(d["sc_st_share"]),
                        float(d["illiteracy_share"]),
                        float(d["outdoor_worker_proxy"]),
                        float(d["vulnerability_index"]),
                        int(d["vulnerability_rank"]),
                        str(d.get("source", "Census 2011")),
                    ),
                )

            # 3. Mortality anchors
            cur.execute("SELECT COUNT(*) AS cnt FROM mortality_anchors;")
            if cur.fetchone()["cnt"] == 0:
                cur.execute(
                    """
                    INSERT INTO mortality_anchors (label, period, excess_deaths, excess_pct, source)
                    VALUES
                        ('Ahmedabad May 2010 Heatwave', '2010-05-01 to 2010-05-31', 1344, 43.1, 'Azhar et al. 2014 (PLOS ONE)'),
                        ('10 Indian Cities Heatwave Day', '2-day >=97th pct', NULL, 17.5, 'de Bont et al. 2024 (Environment International)'),
                        ('10 Indian Cities 5-Day Heatwave', '5-day >=97th pct', NULL, 30.0, 'de Bont et al. 2024 (Environment International)');
                    """
                )

            # 4. Model registry
            meta = get_meta()
            cur.execute(
                """
                INSERT INTO model_registry (version, trained_at, metrics, notes)
                VALUES (%s, %s, %s::jsonb, %s)
                ON CONFLICT (version) DO UPDATE SET
                    trained_at = EXCLUDED.trained_at,
                    metrics = EXCLUDED.metrics;
                """,
                (
                    meta["model_version"],
                    meta["trained_at"],
                    json.dumps(meta["metrics"]),
                    "Knowledge-guided monotone XGBoost calibrated to published city-level mortality anchors",
                ),
            )

            # 5. May 2010 observed weather_daily sample for offline replay
            if DAILY_FEATURES_PARQUET.exists():
                hist = pd.read_parquet(DAILY_FEATURES_PARQUET)
                hist["date_str"] = pd.to_datetime(hist["date"]).dt.strftime("%Y-%m-%d")
                may10 = hist[(hist["date_str"] >= "2010-05-15") & (hist["date_str"] <= "2010-05-25")]
                for _, r in may10.iterrows():
                    wid = str(int(r["ward_no"])).zfill(2) if "ward_no" in r else str(r["ward_id"]).zfill(2)
                    cur.execute(
                        """
                        INSERT INTO weather_daily (
                            ward_id, date, kind, tmax, tmin_night, rh_mean, wind_mean,
                            sw_max, utci_max, wbgt_max, hi_max
                        )
                        VALUES (%s, %s, 'observed', %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (ward_id, date, kind) DO NOTHING;
                        """,
                        (
                            wid,
                            r["date_str"],
                            float(r["max_temperature"]),
                            float(r["night_min_temperature"]),
                            float(r["avg_humidity"]),
                            float(r["avg_wind_speed"]),
                            float(r["max_solar_radiation"]),
                            float(r["max_utci"]),
                            float(r["max_wbgt"]),
                            float(r["max_heat_index"]),
                        ),
                    )

    logger.info("Seeded wards, demographics, anchors, model registry, and May 2010 history.")
    res = run_forecast_pipeline(use_network=False)
    logger.info("Initial forecast pipeline result: %s", res)


if __name__ == "__main__":
    seed_all()
