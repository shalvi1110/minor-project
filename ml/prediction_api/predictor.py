from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb


# --------------------------------------------------
# 1. MODEL PATH
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent.parent

MODEL_PATH = BASE_DIR / "data" / "models" / "heatguard_xgboost.json"


# --------------------------------------------------
# 2. LOAD TRAINED MODEL
# --------------------------------------------------

model = xgb.Booster()
model.load_model(str(MODEL_PATH))

print("HeatGuard XGBoost model loaded successfully!")


# --------------------------------------------------
# 3. FEATURES
# Must match prepare_data.py exactly
# --------------------------------------------------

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
    "pop_2021_est"
]


# --------------------------------------------------
# 4. RISK CATEGORY
# --------------------------------------------------

def get_risk_category(score):

    if score < 20:
        return "Very Low"

    elif score < 40:
        return "Low"

    elif score < 60:
        return "Moderate"

    elif score < 80:
        return "High"

    else:
        return "Very High"


# --------------------------------------------------
# 5. PREDICTION FUNCTION
# --------------------------------------------------

def predict_risk(input_data):

    # Check whether all required features are present
    missing_features = [
        feature for feature in FEATURES
        if feature not in input_data
    ]

    if missing_features:
        raise ValueError(
            f"Missing features: {missing_features}"
        )

    # Arrange input features in the correct order
    input_df = pd.DataFrame(
        [[input_data[feature] for feature in FEATURES]],
        columns=FEATURES
    )

    # Convert input into XGBoost DMatrix
    dmatrix = xgb.DMatrix(
        input_df,
        feature_names=FEATURES
    )

    # Generate prediction
    prediction = model.predict(dmatrix)[0]

    # Keep score within 0–100
    prediction = float(np.clip(prediction, 0, 100))

    # Determine risk category
    category = get_risk_category(prediction)

    return {
        "risk_score": round(prediction, 2),
        "risk_category": category
    }