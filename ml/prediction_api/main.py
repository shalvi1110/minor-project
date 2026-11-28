from pathlib import Path

import numpy as np
import pandas as pd
import xgboost as xgb

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict


# --------------------------------------------------
# APP INITIALIZATION
# --------------------------------------------------

app = FastAPI(
    title="HeatGuard Prediction API",
    description="AI-based Heat Health Risk Prediction System",
    version="1.0.0"
)


# --------------------------------------------------
# MODEL CONFIGURATION
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parents[1]

MODEL_PATH = BASE_DIR / "data" / "models" / "heatguard_xgboost.json"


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
# LOAD XGBOOST MODEL
# --------------------------------------------------

model = xgb.Booster()

try:
    model.load_model(str(MODEL_PATH))
    print("HeatGuard XGBoost model loaded successfully!")

except Exception as e:
    raise RuntimeError(f"Could not load XGBoost model: {e}")


# --------------------------------------------------
# INPUT SCHEMA
# --------------------------------------------------

class PredictionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_temperature: float
    min_temperature: float
    avg_humidity: float
    avg_wind_speed: float
    max_utci: float
    max_heat_index: float
    max_wbgt: float
    max_solar_radiation: float
    night_min_temperature: float
    utci_3d_mean: float
    hot_run: float
    doy_sin: float
    doy_cos: float
    temperature_rr: float
    night_heat_flag: int
    night_heat_excess: float
    extreme_heat_night: int
    consecutive_hot_nights: float
    population: float
    children_0_6: float
    child_share: float
    sc_share: float
    st_share: float
    sc_st_share: float
    literacy_rate: float
    households: float
    area_km2: float
    density_km2: float
    outdoor_worker_proxy: float
    pop_2021_est: float


class BatchPredictionInput(BaseModel):
    predictions: list[PredictionInput]


# --------------------------------------------------
# RISK CATEGORY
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
# PREDICTION FUNCTION
# --------------------------------------------------

def generate_prediction(input_data):

    try:

        # Arrange features in training order
        feature_values = {
            feature: getattr(input_data, feature)
            for feature in FEATURES
        }

        dataframe = pd.DataFrame(
            [feature_values],
            columns=FEATURES
        )

        if not np.isfinite(dataframe.to_numpy(dtype=float)).all():
            raise ValueError("Input contains invalid numerical values")

        # Create XGBoost DMatrix
        dmatrix = xgb.DMatrix(dataframe)

        # Generate prediction
        prediction = model.predict(dmatrix)

        risk_score = float(prediction[0])

        # Keep score within 0-100
        risk_score = float(np.clip(risk_score, 0, 100))

        risk_category = get_risk_category(risk_score)

        return {
            "heat_health_risk_score": round(risk_score, 2),
            "risk_category": risk_category
        }

    except Exception as e:

        raise HTTPException(
            status_code=500,
            detail=f"Prediction failed: {str(e)}"
        )


# --------------------------------------------------
# ROOT ENDPOINT
# --------------------------------------------------

@app.get("/")
def home():

    return {
        "message": "Welcome to HeatGuard Prediction API",
        "status": "Running"
    }


# --------------------------------------------------
# HEALTH CHECK
# --------------------------------------------------

@app.get("/health")
def health_check():

    return {
        "status": "healthy",
        "model_loaded": True
    }


# --------------------------------------------------
# SINGLE PREDICTION
# --------------------------------------------------

@app.post("/predict")
def predict(data: PredictionInput):

    return generate_prediction(data)


# --------------------------------------------------
# BATCH PREDICTION
# --------------------------------------------------

@app.post("/predict/batch")
def batch_predict(data: BatchPredictionInput):

    if len(data.predictions) > 500:
        raise HTTPException(
            status_code=400,
            detail="Maximum 500 predictions allowed per request"
        )

    results = []

    for prediction_input in data.predictions:

        result = generate_prediction(prediction_input)

        results.append(result)

    return {
        "total_predictions": len(results),
        "predictions": results
    }