"""Train monotone-constrained XGBoost v1, compare baselines, and save artifacts."""

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score, recall_score

from vulnerability import BASE_WEIGHTS, compute_vulnerability, run_sensitivity_check

BASE_DIR = Path(__file__).resolve().parent
PROCESSED_DIR = BASE_DIR / "data" / "processed"
ARTIFACTS_DIR = BASE_DIR / "artifacts"

TRAIN_FILE = PROCESSED_DIR / "heatguard_train.parquet"
VAL_FILE = PROCESSED_DIR / "heatguard_validation.parquet"
TEST_FILE = PROCESSED_DIR / "heatguard_test.parquet"
DEMOGRAPHIC_FILE = BASE_DIR / "data" / "finaldemographic.csv"
DAILY_RISK_FILE = PROCESSED_DIR / "daily_ward_risk_scores.parquet"

MODEL_PATH = ARTIFACTS_DIR / "risk_xgb_v1.json"
META_PATH = ARTIFACTS_DIR / "meta.json"

TARGET = "heat_health_risk_score"

FEATURES = [
    "max_temperature",
    "min_temperature",
    "avg_humidity",
    "avg_wind_speed",
    "max_utci",
    "max_heat_index",
    "max_wbgt",
    "max_solar_radiation",
    "night_min_temperature",
    "utci_3d_mean",
    "hot_run",
    "doy_sin",
    "doy_cos",
    "temperature_rr",
    "night_heat_flag",
    "night_heat_excess",
    "extreme_heat_night",
    "consecutive_hot_nights",
    "population",
    "children_0_6",
    "child_share",
    "sc_share",
    "st_share",
    "sc_st_share",
    "literacy_rate",
    "households",
    "area_km2",
    "density_km2",
    "outdoor_worker_proxy",
    "pop_2021_est",
]

# Monotone increasing constraints on thermal hazard & vulnerability features
MONOTONE_CONSTRAINTS = {
    "max_temperature": 1,
    "max_utci": 1,
    "max_heat_index": 1,
    "max_wbgt": 1,
    "night_min_temperature": 1,
    "utci_3d_mean": 1,
    "hot_run": 1,
    "temperature_rr": 1,
    "night_heat_flag": 1,
    "night_heat_excess": 1,
    "extreme_heat_night": 1,
    "consecutive_hot_nights": 1,
    "child_share": 1,
    "sc_st_share": 1,
    "density_km2": 1,
    "outdoor_worker_proxy": 1,
}

FEATURE_LABELS = {
    "max_utci": "Feels-like heat peak (UTCI)",
    "max_wbgt": "Wet-bulb globe temp (WBGT)",
    "max_heat_index": "Heat index peak",
    "max_temperature": "Daytime air temperature",
    "min_temperature": "Daily minimum temperature",
    "night_min_temperature": "Warm nights, no recovery",
    "avg_humidity": "Relative humidity",
    "avg_wind_speed": "Wind speed",
    "max_solar_radiation": "Solar radiation peak",
    "utci_3d_mean": "3-day sustained heat",
    "hot_run": "Consecutive hot days",
    "doy_sin": "Seasonal cycle",
    "doy_cos": "Seasonal cycle",
    "temperature_rr": "Heat mortality curve (RR)",
    "night_heat_flag": "Hot night (>=28 C)",
    "night_heat_excess": "Night heat excess",
    "extreme_heat_night": "Extreme day-night heat",
    "consecutive_hot_nights": "Consecutive hot nights",
    "population": "Ward population",
    "children_0_6": "Young children (0-6)",
    "child_share": "Child population share",
    "sc_share": "SC population share",
    "st_share": "ST population share",
    "sc_st_share": "SC/ST population share",
    "literacy_rate": "Literacy rate",
    "households": "Households count",
    "area_km2": "Ward area (km2)",
    "density_km2": "Population density",
    "outdoor_worker_proxy": "Outdoor worker proxy",
    "pop_2021_est": "Estimated population",
}


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict[str, float]:
    y_pred_clipped = np.clip(y_pred, 0, 100)
    mae = float(mean_absolute_error(y_true, y_pred_clipped))
    rmse = float(np.sqrt(mean_squared_error(y_true, y_pred_clipped)))
    r2 = float(r2_score(y_true, y_pred_clipped))
    high_true = (y_true >= 50.0).astype(int)
    high_pred = (y_pred_clipped >= 50.0).astype(int)
    high_recall = float(recall_score(high_true, high_pred, zero_division=0))
    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "r2": round(r2, 4),
        "high_or_above_recall": round(high_recall, 4),
    }


def main() -> None:
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    train_df = pd.read_parquet(TRAIN_FILE)
    val_df = pd.read_parquet(VAL_FILE)
    test_df = pd.read_parquet(TEST_FILE)

    X_train, y_train = train_df[FEATURES], train_df[TARGET].to_numpy()
    X_val, y_val = val_df[FEATURES], val_df[TARGET].to_numpy()
    X_test, y_test = test_df[FEATURES], test_df[TARGET].to_numpy()

    # 1. Monotone-constrained XGBoost
    mono_tuple = tuple(MONOTONE_CONSTRAINTS.get(f, 0) for f in FEATURES)
    model = xgb.XGBRegressor(
        n_estimators=800,
        learning_rate=0.05,
        max_depth=6,
        subsample=0.8,
        colsample_bytree=0.8,
        min_child_weight=5,
        reg_alpha=0.1,
        reg_lambda=1.0,
        random_state=42,
        n_jobs=-1,
        early_stopping_rounds=50,
        monotone_constraints=mono_tuple,
    )
    model.fit(
        X_train,
        y_train,
        eval_set=[(X_val, y_val)],
        verbose=False,
    )
    xgb_pred = model.predict(X_test)
    xgb_metrics = compute_metrics(y_test, xgb_pred)
    model.save_model(str(MODEL_PATH))
    print("XGBoost v1 test metrics:", xgb_metrics)

    # 2. Baselines (Linear Regression, Random Forest, Rule Tmax > 40)
    lr = LinearRegression()
    lr.fit(X_train, y_train)
    lr_metrics = compute_metrics(y_test, lr.predict(X_test))
    print("Linear Regression test metrics:", lr_metrics)

    rf = RandomForestRegressor(
        n_estimators=60,
        max_depth=12,
        min_samples_leaf=5,
        n_jobs=-1,
        random_state=42,
    )
    rf.fit(X_train, y_train)
    rf_metrics = compute_metrics(y_test, rf.predict(X_test))
    print("Random Forest test metrics:", rf_metrics)

    rule_pred = np.where(test_df["max_temperature"].to_numpy() > 40.0, 62.5, 15.0)
    rule_metrics = compute_metrics(y_test, rule_pred)
    print("Rule Baseline (Tmax > 40) test metrics:", rule_metrics)

    # 3. Vulnerability sensitivity
    demo_df = pd.read_csv(DEMOGRAPHIC_FILE)
    demo_df["illiteracy_share"] = (1.0 - (demo_df["literacy_rate"].astype(float) / 100.0)).clip(0.0, 1.0)
    sensitivity = run_sensitivity_check(demo_df)

    # 4. Anchor check (May 2010 & test-set heatwave days)
    anchor_checks = {}
    if DAILY_RISK_FILE.exists():
        daily = pd.read_parquet(DAILY_RISK_FILE)
        daily["date"] = pd.to_datetime(daily["date"])
        may_2010 = daily[(daily["date"] >= "2010-05-01") & (daily["date"] <= "2010-05-31")]
        if not may_2010.empty:
            may_preds = np.clip(model.predict(may_2010[FEATURES]), 0, 100)
            anchor_checks["may_2010_mean_score"] = round(float(may_preds.mean()), 2)
            anchor_checks["may_2010_max_score"] = round(float(may_preds.max()), 2)
            if "temperature_rr" in may_2010.columns:
                anchor_checks["may_2010_mean_rr"] = round(float(may_2010["temperature_rr"].mean()), 3)

        # Out-of-sample 2022-2025 hot days (max_utci >= 38)
        hot_test = test_df[test_df["max_utci"] >= 38.0]
        if not hot_test.empty:
            hot_preds = np.clip(model.predict(hot_test[FEATURES]), 0, 100)
            anchor_checks["test_hot_days_mean_score"] = round(float(hot_preds.mean()), 2)
            anchor_checks["test_hot_days_count"] = int(len(hot_test))

    meta = {
        "model_version": "risk_xgb_v1",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "train_period": f"{str(train_df['date'].min())[:10]} to {str(train_df['date'].max())[:10]}",
        "val_period": f"{str(val_df['date'].min())[:10]} to {str(val_df['date'].max())[:10]}",
        "test_period": f"{str(test_df['date'].min())[:10]} to {str(test_df['date'].max())[:10]}",
        "features": FEATURES,
        "feature_labels": FEATURE_LABELS,
        "monotone_constraints": MONOTONE_CONSTRAINTS,
        "metrics": {
            "xgboost_v1": xgb_metrics,
            "linear_regression": lr_metrics,
            "random_forest": rf_metrics,
            "rule_tmax_gt_40": rule_metrics,
        },
        "vulnerability_weights": BASE_WEIGHTS,
        "vulnerability_sensitivity_spearman": sensitivity,
        "anchor_checks": anchor_checks,
        "caveats": [
            "Labels are knowledge-guided and calibrated to published city-level mortality anchors (Azhar et al. 2014; de Bont et al. 2024), not observed ward-level deaths.",
            "Open-Meteo weather grid resolution is ~10 km; ward-to-ward differences are driven by ward demographic vulnerability and urban heat island terms.",
            "Demographic data is derived from Census 2011 ward tables; outdoor worker share is a proxy.",
            "WBGT uses the Bureau of Meteorology shade approximation; solar radiation enters via UTCI mean radiant temperature.",
            "This system supports municipal decision-making and is not a clinical or individual-risk tool.",
        ],
    }

    META_PATH.write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"Saved model to {MODEL_PATH} and metadata to {META_PATH}")


if __name__ == "__main__":
    main()
