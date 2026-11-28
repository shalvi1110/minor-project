"""Serving contract for Heat-Health Risk prediction (Section 6.10)."""

import json
import math
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import xgboost as xgb

BASE_DIR = Path(__file__).resolve().parent
ARTIFACTS_DIR = BASE_DIR / "artifacts"
MODEL_PATH = ARTIFACTS_DIR / "risk_xgb_v1.json"
META_PATH = ARTIFACTS_DIR / "meta.json"
VULN_FILE = BASE_DIR / "data" / "processed" / "ward_vulnerability.csv"
DEMOGRAPHIC_FILE = BASE_DIR / "data" / "finaldemographic.csv"
DAILY_FEATURES_FILE = BASE_DIR / "data" / "processed" / "daily_ward_features_with_demographics.parquet"

# Gujarat urban crude death rate ~5.6 per 1,000 population per year (SRS)
GUJARAT_URBAN_CDR = 5.6 / 1000.0

_MODEL: xgb.XGBRegressor | None = None
_META: dict[str, Any] | None = None


def _ensure_loaded() -> tuple[xgb.XGBRegressor, dict[str, Any]]:
    global _MODEL, _META
    if _MODEL is None or _META is None:
        if not MODEL_PATH.exists() or not META_PATH.exists():
            raise FileNotFoundError(
                f"Model artifacts missing at {ARTIFACTS_DIR}. Run ml/train_v1.py first."
            )
        _META = json.loads(META_PATH.read_text(encoding="utf-8"))
        _MODEL = xgb.XGBRegressor()
        _MODEL.load_model(str(MODEL_PATH))
    return _MODEL, _META


def get_meta() -> dict[str, Any]:
    _, meta = _ensure_loaded()
    return meta


def score_to_category(score: float) -> str:
    if score < 25.0:
        return "Low"
    if score < 50.0:
        return "Moderate"
    if score < 75.0:
        return "High"
    return "Extreme"


def score_to_rr(score: float) -> float:
    return float(np.interp(score, [0.0, 25.0, 50.0, 75.0, 100.0], [1.00, 1.05, 1.15, 1.30, 1.60]))


def estimate_excess_deaths(population: float, rr_est: float) -> dict[str, int]:
    deaths_per_day = max(0.0, float(population)) * GUJARAT_URBAN_CDR / 365.0
    mid = deaths_per_day * max(0.0, float(rr_est) - 1.0)
    low = int(math.floor(mid * 0.7))
    high = int(math.ceil(mid * 1.3))
    if mid > 0.1 and high == 0:
        high = 1
    return {"low": low, "high": max(low, high)}


def predict_wards(feature_df: pd.DataFrame) -> pd.DataFrame:
    """Predict 0-100 risk score, category, RR, excess deaths, and top 3 SHAP factors."""
    model, meta = _ensure_loaded()
    features: list[str] = meta["features"]
    labels: dict[str, str] = meta["feature_labels"]

    df = feature_df.copy()
    missing = [c for c in features if c not in df.columns]
    if missing:
        raise ValueError(f"Missing required model features: {missing}")

    X = df[features].astype(float)
    raw_preds = model.predict(X)
    scores = np.clip(raw_preds, 0.0, 100.0)
    # Exact TreeSHAP contributions via XGBoost native C++ implementation (last column is bias)
    contribs = model.get_booster().predict(xgb.DMatrix(X), pred_contribs=True)
    shap_values = contribs[:, :-1]

    # Normalize ward_id and target_date
    if "ward_id" in df.columns:
        ward_ids = df["ward_id"].astype(str).str.replace(r"\.0$", "", regex=True).str.zfill(2).tolist()
    elif "ward_no" in df.columns:
        ward_ids = df["ward_no"].astype(int).astype(str).str.zfill(2).tolist()
    else:
        ward_ids = ["00"] * len(df)

    date_col = "target_date" if "target_date" in df.columns else "date"
    if date_col in df.columns:
        target_dates = pd.to_datetime(df[date_col]).dt.strftime("%Y-%m-%d").tolist()
    else:
        target_dates = [datetime.now().strftime("%Y-%m-%d")] * len(df)

    populations = df["population"].astype(float).tolist()

    rows = []
    for i in range(len(df)):
        sc = round(float(scores[i]), 2)
        cat = score_to_category(sc)
        rr = round(score_to_rr(sc), 3)
        excess_range = estimate_excess_deaths(populations[i], rr)

        sv_row = shap_values[i]
        top_idx = np.argsort(np.abs(sv_row))[::-1][:3]
        top_factors = [
            {
                "feature": features[idx],
                "label": labels.get(features[idx], features[idx]),
                "impact": round(float(sv_row[idx]), 2),
            }
            for idx in top_idx
        ]

        rows.append(
            {
                "ward_id": ward_ids[i],
                "target_date": target_dates[i],
                "risk_score": sc,
                "category": cat,
                "rr_est": rr,
                "excess_deaths_est": excess_range,
                "top_factors": top_factors,
            }
        )

    return pd.DataFrame(rows)


def _compute_thermal_indices(temp_c: float, rh_pct: float, wind_ms: float, solar_wm2: float) -> tuple[float, float, float]:
    from pythermalcomfort.models import heat_index_lu, utci

    rh_clipped = float(np.clip(rh_pct, 0.0, 100.0))
    wind_clipped = float(np.clip(wind_ms, 0.5, 17.0))
    solar_clipped = float(max(0.0, solar_wm2))
    tmrt = temp_c + 0.025 * solar_clipped

    utci_val = float(
        utci(tdb=temp_c, tr=tmrt, v=wind_clipped, rh=rh_clipped, units="SI", limit_inputs=True, round_output=False).utci
    )
    if np.isnan(utci_val):
        utci_val = temp_c + 0.025 * solar_clipped * 0.5

    hi_val = float(heat_index_lu(tdb=temp_c, rh=rh_clipped, round_output=False).hi)
    if np.isnan(hi_val):
        hi_val = temp_c

    svp = 6.105 * np.exp((17.27 * temp_c) / (237.7 + temp_c))
    vp = (rh_clipped / 100.0) * svp
    wbgt_val = float(0.567 * temp_c + 0.393 * vp + 3.94)
    return utci_val, hi_val, wbgt_val


def build_whatif_features(
    ward_id: str,
    max_temperature: float,
    avg_humidity: float,
    avg_wind_speed: float = 2.5,
    max_solar_radiation: float = 750.0,
    night_min_temperature: float | None = None,
    hot_run: float = 1.0,
    target_date: str | None = None,
) -> pd.DataFrame:
    """Construct a single-row feature DataFrame for /api/v1/whatif."""
    demo_path = VULN_FILE if VULN_FILE.exists() else DEMOGRAPHIC_FILE
    demo = pd.read_csv(demo_path)
    if "ward_id" not in demo.columns:
        demo["ward_id"] = demo["ward_no"].astype(int).astype(str).str.zfill(2)
    else:
        demo["ward_id"] = demo["ward_id"].astype(str).str.zfill(2)

    wid = str(ward_id).zfill(2)
    ward_row = demo[demo["ward_id"] == wid]
    if ward_row.empty:
        raise ValueError(f"Unknown ward_id: {wid}")
    w = ward_row.iloc[0]

    utci_val, hi_val, wbgt_val = _compute_thermal_indices(
        max_temperature, avg_humidity, avg_wind_speed, max_solar_radiation
    )
    tmin = night_min_temperature if night_min_temperature is not None else max(15.0, max_temperature - 12.0)

    dt = pd.to_datetime(target_date) if target_date else pd.Timestamp.now()
    doy = dt.dayofyear
    doy_sin = float(np.sin(2 * np.pi * doy / 365.25))
    doy_cos = float(np.cos(2 * np.pi * doy / 365.25))

    temp_points = np.array([38.0, 38.9, 39.5, 40.0, 40.7, 41.0, 45.0])
    rr_points = np.array([1.13, 1.19, 1.25, 1.30, 1.40, 1.45, 3.08])
    temp_rr = 1.0 if max_temperature < 38.0 else float(np.interp(max_temperature, temp_points, rr_points))

    row = {
        "ward_id": wid,
        "target_date": dt.strftime("%Y-%m-%d"),
        "max_temperature": max_temperature,
        "min_temperature": tmin,
        "avg_humidity": avg_humidity,
        "avg_wind_speed": avg_wind_speed,
        "max_utci": utci_val,
        "max_heat_index": hi_val,
        "max_wbgt": wbgt_val,
        "max_solar_radiation": max_solar_radiation,
        "night_min_temperature": tmin,
        "utci_3d_mean": utci_val,
        "hot_run": hot_run,
        "doy_sin": doy_sin,
        "doy_cos": doy_cos,
        "temperature_rr": temp_rr,
        "night_heat_flag": int(tmin >= 28.0),
        "night_heat_excess": max(0.0, tmin - 28.0),
        "extreme_heat_night": int(max_temperature >= 42.0 and tmin >= 28.0),
        "consecutive_hot_nights": float(hot_run if tmin >= 28.0 else 0.0),
        "population": float(w["population"]),
        "children_0_6": float(w["children_0_6"]),
        "child_share": float(w["child_share"]),
        "sc_share": float(w["sc_share"]),
        "st_share": float(w["st_share"]),
        "sc_st_share": float(w["sc_st_share"]),
        "literacy_rate": float(w["literacy_rate"]),
        "households": float(w["households"]),
        "area_km2": float(w["area_km2"]),
        "density_km2": float(w["density_km2"]),
        "outdoor_worker_proxy": float(w["outdoor_worker_proxy"]),
        "pop_2021_est": float(w["pop_2021_est"]),
    }
    return pd.DataFrame([row])


def get_replay_features(date_str: str = "2010-05-20") -> pd.DataFrame:
    """Load historical features for a given date (e.g. May 2010 heatwave replay)."""
    if not DAILY_FEATURES_FILE.exists():
        raise FileNotFoundError(f"Historical features file not found: {DAILY_FEATURES_FILE}")
    df = pd.read_parquet(DAILY_FEATURES_FILE)
    df["date_str"] = pd.to_datetime(df["date"]).dt.strftime("%Y-%m-%d")
    sub = df[df["date_str"] == date_str].copy()
    if sub.empty:
        raise ValueError(f"No historical records found for date {date_str}")
    if "ward_id" not in sub.columns and "ward_no" in sub.columns:
        sub["ward_id"] = sub["ward_no"].astype(int).astype(str).str.zfill(2)
    sub["target_date"] = sub["date_str"]
    return sub
