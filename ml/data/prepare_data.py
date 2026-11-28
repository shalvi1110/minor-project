
import pandas as pd
import numpy as np
from pathlib import Path


# --------------------------------------------------
# 1. FILE PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

INPUT_FILE = (
    BASE_DIR
    / "processed"
    / "daily_ward_risk_scores.parquet"
)

OUTPUT_DIR = BASE_DIR / "processed"


# --------------------------------------------------
# 2. TARGET COLUMN
# --------------------------------------------------

TARGET = "heat_health_risk_score"


# --------------------------------------------------
# 3. INPUT FEATURES
# --------------------------------------------------

FEATURES = [

    # Weather features
    "max_temperature",
    "min_temperature",
    "avg_humidity",
    "avg_wind_speed",
    "max_utci",
    "max_heat_index",
    "max_wbgt",
    "max_solar_radiation",
    "night_min_temperature",

    # Historical heat behaviour
    "utci_3d_mean",
    "hot_run",

    # Seasonal features
    "doy_sin",
    "doy_cos",

    # Health-related features
    "temperature_rr",
    "night_heat_flag",
    "night_heat_excess",
    "extreme_heat_night",
    "consecutive_hot_nights",

    # Demographic features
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
# 4. LOAD DATA
# --------------------------------------------------

def load_data():

    print("\nLoading risk-score dataset...")

    if not INPUT_FILE.exists():

        raise FileNotFoundError(
            f"Dataset not found: {INPUT_FILE}"
        )

    df = pd.read_parquet(INPUT_FILE)

    print("Dataset shape:", df.shape)

    return df


# --------------------------------------------------
# 5. VALIDATE DATA
# --------------------------------------------------

def validate_data(df):

    print("\nValidating dataset...")

    required_columns = [
        "ward_name",
        "date",
        TARGET
    ] + FEATURES

    missing_columns = [
        col for col in required_columns
        if col not in df.columns
    ]

    if missing_columns:

        raise ValueError(
            f"Missing columns: {missing_columns}"
        )

    if df.duplicated(
        subset=["ward_name", "date"]
    ).any():

        raise ValueError(
            "Duplicate ward-date records found."
        )

    if df[required_columns].isna().any().any():

        missing = (
            df[required_columns]
            .isna()
            .sum()
        )

        missing = missing[missing > 0]

        raise ValueError(
            f"Missing values found:\n{missing}"
        )

    print("Validation successful!")


# --------------------------------------------------
# 6. PREPARE FEATURES AND TARGET
# --------------------------------------------------

def prepare_features(df):

    print("\nPreparing model features...")

    # Sort chronologically
    df = df.sort_values(
        ["date", "ward_name"]
    ).reset_index(drop=True)

    # Select input features
    X = df[FEATURES].copy()

    # Convert Boolean columns into integers
    boolean_columns = X.select_dtypes(
        include=["bool"]
    ).columns

    for column in boolean_columns:

        X[column] = X[column].astype(int)

    # Ensure all features are numeric
    non_numeric = X.select_dtypes(
        exclude=["number"]
    ).columns.tolist()

    if non_numeric:

        raise ValueError(
            f"Non-numeric features found: {non_numeric}"
        )

    # Target variable
    y = df[TARGET].copy()

    # Metadata retained for chronological splitting
    metadata = df[
        [
            "ward_name",
            "date"
        ]
    ].copy()

    print("Number of input features:", X.shape[1])

    print("Target variable:", TARGET)

    return X, y, metadata


# --------------------------------------------------
# 7. CHRONOLOGICAL TRAIN / VALIDATION / TEST SPLIT
# --------------------------------------------------

def split_data(X, y, metadata):

    print("\nSplitting dataset chronologically...")

    dates = pd.to_datetime(metadata["date"])

    train_mask = dates.dt.year <= 2022

    validation_mask = (
        (dates.dt.year >= 2023)
        & (dates.dt.year <= 2024)
    )

    test_mask = dates.dt.year == 2025

    if not train_mask.any():
        raise ValueError("Training period is empty.")

    if not validation_mask.any():
        raise ValueError("Validation period is empty.")

    if not test_mask.any():
        raise ValueError("Test period is empty.")

    X_train = X.loc[train_mask].copy()
    y_train = y.loc[train_mask].copy()

    X_val = X.loc[validation_mask].copy()
    y_val = y.loc[validation_mask].copy()

    X_test = X.loc[test_mask].copy()
    y_test = y.loc[test_mask].copy()

    metadata_train = metadata.loc[train_mask].copy()
    metadata_val = metadata.loc[validation_mask].copy()
    metadata_test = metadata.loc[test_mask].copy()

    print("\nSplit summary:")

    print(
        "Training records:",
        len(X_train)
    )

    print(
        "Validation records:",
        len(X_val)
    )

    print(
        "Testing records:",
        len(X_test)
    )

    return (
        X_train, y_train, metadata_train,
        X_val, y_val, metadata_val,
        X_test, y_test, metadata_test
    )


# --------------------------------------------------
# 8. SAVE DATASETS
# --------------------------------------------------

def save_datasets(
    X_train, y_train, metadata_train,
    X_val, y_val, metadata_val,
    X_test, y_test, metadata_test
):

    print("\nSaving prepared datasets...")

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    datasets = {

        "train": (
            X_train,
            y_train,
            metadata_train
        ),

        "validation": (
            X_val,
            y_val,
            metadata_val
        ),

        "test": (
            X_test,
            y_test,
            metadata_test
        )
    }

    for name, (X, y, metadata) in datasets.items():

        output = X.copy()

        output[TARGET] = y

        output["ward_name"] = (
            metadata["ward_name"]
        )

        output["date"] = (
            metadata["date"]
        )

        output.to_parquet(
            OUTPUT_DIR / f"heatguard_{name}.parquet",
            index=False
        )

        print(
            f"Saved heatguard_{name}.parquet:",
            output.shape
        )


# --------------------------------------------------
# 9. DISPLAY SUMMARY
# --------------------------------------------------

def display_summary(
    X_train, y_train,
    X_val, y_val,
    X_test, y_test
):

    print("\n" + "=" * 55)
    print("HEATGUARD TRAINING DATA SUMMARY")
    print("=" * 55)

    print("\nInput features:", X_train.shape[1])

    print("\nTraining target statistics:")

    print(y_train.describe())

    print("\nValidation target statistics:")

    print(y_val.describe())

    print("\nTesting target statistics:")

    print(y_test.describe())

    print("\nData preparation completed!")


# --------------------------------------------------
# 10. MAIN
# --------------------------------------------------

def main():

    print("=" * 55)
    print("HEATGUARD - TRAINING DATA PREPARATION")
    print("=" * 55)

    df = load_data()

    validate_data(df)

    X, y, metadata = prepare_features(df)

    (
        X_train, y_train, metadata_train,
        X_val, y_val, metadata_val,
        X_test, y_test, metadata_test
    ) = split_data(
        X, y, metadata
    )

    save_datasets(
        X_train, y_train, metadata_train,
        X_val, y_val, metadata_val,
        X_test, y_test, metadata_test
    )

    display_summary(
        X_train, y_train,
        X_val, y_val,
        X_test, y_test
    )


if __name__ == "__main__":
    main()
