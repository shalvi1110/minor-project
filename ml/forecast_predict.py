
import pandas as pd
import numpy as np
import xgboost as xgb

from pathlib import Path


# =====================================================
# PATHS
# =====================================================

BASE_DIR = Path(__file__).resolve().parent

INPUT_FILE = (
    BASE_DIR / "data" / "processed" /
    "forecast_ward_features.parquet"
)

MODEL_FILE = (
    BASE_DIR / "data" / "models" /
    "heatguard_xgboost.json"
)

OUTPUT_DIR = (
    BASE_DIR / "data" / "predictions"
)

OUTPUT_PARQUET = (
    OUTPUT_DIR / "heatguard_5day_predictions.parquet"
)

OUTPUT_CSV = (
    OUTPUT_DIR / "heatguard_5day_predictions.csv"
)


# =====================================================
# MODEL FEATURES
# =====================================================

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


# =====================================================
# RISK CATEGORY
# =====================================================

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


# =====================================================
# LOAD MODEL
# =====================================================

def load_model():

    print("\nLoading trained XGBoost model...")

    if not MODEL_FILE.exists():
        raise FileNotFoundError(MODEL_FILE)

    model = xgb.Booster()

    model.load_model(str(MODEL_FILE))

    print("Model loaded successfully!")

    return model


# =====================================================
# LOAD FORECAST FEATURES
# =====================================================

def load_forecast_data():

    print("\nLoading forecast features...")

    if not INPUT_FILE.exists():
        raise FileNotFoundError(INPUT_FILE)

    df = pd.read_parquet(INPUT_FILE)

    print("Forecast records:", len(df))

    return df


# =====================================================
# VALIDATE INPUT
# =====================================================

def validate_input(df):

    print("\nValidating model input...")

    missing_columns = [
        col for col in FEATURES
        if col not in df.columns
    ]

    if missing_columns:

        raise ValueError(
            f"Missing features: {missing_columns}"
        )

    if df[FEATURES].isnull().any().any():

        raise ValueError(
            "Missing values found in model features."
        )

    values = df[FEATURES].to_numpy(dtype=float)

    if not np.isfinite(values).all():

        raise ValueError(
            "Invalid numerical values found."
        )

    if len(df) != 240:

        raise ValueError(
            f"Expected 240 records, found {len(df)}"
        )

    print("Input validation successful!")


# =====================================================
# GENERATE PREDICTIONS
# =====================================================

def generate_predictions(model, df):

    print("\nGenerating heat-health risk predictions...")

    X = df[FEATURES].copy()

    dmatrix = xgb.DMatrix(
        X,
        feature_names=FEATURES
    )

    predictions = model.predict(dmatrix)

    df["heat_health_risk_score"] = np.clip(
        predictions,
        0,
        100
    )

    df["heat_health_risk_score"] = (
        df["heat_health_risk_score"].round(2)
    )

    df["risk_category"] = (
        df["heat_health_risk_score"]
        .apply(get_risk_category)
    )

    return df


# =====================================================
# ANALYZE RESULTS
# =====================================================

def analyze_predictions(df):

    print("\nPREDICTION SUMMARY")

    print("-" * 50)

    print("Total predictions:", len(df))

    print("Unique wards:", df["ward_id"].nunique())

    print("Forecast days:", df["date"].nunique())

    print("\nRisk category distribution:")

    print(
        df["risk_category"].value_counts()
    )

    print("\nRisk score statistics:")

    print(
        df["heat_health_risk_score"].describe()
    )

    print("\nDaily average risk:")

    print(
        df.groupby("date")[
            "heat_health_risk_score"
        ].mean().round(2)
    )

    print("\nHighest-risk wards:")

    print(
        df.sort_values(
            "heat_health_risk_score",
            ascending=False
        )[
            [
                "ward_name",
                "date",
                "heat_health_risk_score",
                "risk_category"
            ]
        ].head(10)
    )


# =====================================================
# SAVE RESULTS
# =====================================================

def save_predictions(df):

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    df.to_parquet(
        OUTPUT_PARQUET,
        index=False
    )

    df.to_csv(
        OUTPUT_CSV,
        index=False
    )

    print("\nPredictions saved successfully!")

    print("Parquet:", OUTPUT_PARQUET)

    print("CSV:", OUTPUT_CSV)


# =====================================================
# MAIN
# =====================================================

def main():

    print("\nHEATGUARD 5-DAY RISK FORECASTING")

    print("=" * 55)

    model = load_model()

    df = load_forecast_data()

    validate_input(df)

    df = generate_predictions(
        model,
        df
    )

    analyze_predictions(df)

    save_predictions(df)

    print("\n" + "=" * 55)

    print("HEATGUARD FORECASTING COMPLETED!")


if __name__ == "__main__":

    main()
