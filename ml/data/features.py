import pandas as pd
import numpy as np
from pathlib import Path


# --------------------------------------------------
# PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

INPUT_FILE = (
    BASE_DIR / "processed" /
    "thermal_hourly_2010_2025.parquet"
)

MAPPING_FILE = (
    BASE_DIR / "processed" /
    "ward_weather_mapping.csv"
)

OUTPUT_FILE = (
    BASE_DIR / "processed" /
    "daily_ward_features.parquet"
)


# --------------------------------------------------
# LOAD DATA
# --------------------------------------------------

def load_data():

    print("Loading thermal data...")

    df = pd.read_parquet(INPUT_FILE)

    mapping = pd.read_csv(MAPPING_FILE)

    df["time"] = pd.to_datetime(df["time"])

    df["date"] = df["time"].dt.date

    df["hour"] = df["time"].dt.hour

    # Normalize IDs to avoid mismatches such as 1 vs 1.0.
    df["cell_id"] = (
        pd.to_numeric(df["cell_id"])
        .astype("Int64")
        .astype(str)
    )

    mapping["cell_id"] = (
        pd.to_numeric(mapping["cell_id"])
        .astype("Int64")
        .astype(str)
    )

    print("Thermal records:", len(df))
    print("Ward mappings:", len(mapping))

    return df, mapping


# --------------------------------------------------
# DAILY AGGREGATION
# --------------------------------------------------

def create_daily_features(df):

    print("\nCreating daily weather features...")

    daily = df.groupby(
        ["cell_id", "date"]
    ).agg(

        max_temperature=(
            "temperature_2m", "max"
        ),

        min_temperature=(
            "temperature_2m", "min"
        ),

        avg_humidity=(
            "relative_humidity_2m", "mean"
        ),

        avg_wind_speed=(
            "wind_speed_10m", "mean"
        ),

        max_utci=(
            "utci", "max"
        ),

        max_heat_index=(
            "heat_index", "max"
        ),

        max_wbgt=(
            "wbgt_shade_est", "max"
        ),

        max_solar_radiation=(
            "shortwave_radiation", "max"
        )

    ).reset_index()

    # Nighttime temperature: 00:00 to 06:00.
    nighttime = df[
        (df["hour"] >= 0) &
        (df["hour"] < 6)
    ]

    night_features = nighttime.groupby(
        ["cell_id", "date"]
    )["temperature_2m"].min().reset_index()

    night_features.rename(
        columns={
            "temperature_2m": "night_min_temperature"
        },
        inplace=True
    )

    daily = daily.merge(
        night_features,
        on=["cell_id", "date"],
        how="left"
    )

    print("Daily records created:", len(daily))

    return daily


# --------------------------------------------------
# TEMPORAL FEATURES
# --------------------------------------------------

def add_temporal_features(daily):

    print("\nCreating temporal features...")

    daily["date"] = pd.to_datetime(daily["date"])

    daily = daily.sort_values(
        ["cell_id", "date"]
    ).reset_index(drop=True)

    # Three-day rolling average of daily maximum UTCI.
    daily["utci_3d_mean"] = (
        daily.groupby("cell_id")["max_utci"]
        .transform(
            lambda s: s.rolling(
                window=3,
                min_periods=1
            ).mean()
        )
    )

    # Consecutive hot days.
    daily["is_hot_day"] = (
        daily["max_utci"] >= 32
    ).astype(int)

    def calculate_hot_run(series):

        groups = (
            series.eq(0).cumsum()
        )

        return series.groupby(groups).cumsum()

    daily["hot_run"] = (
        daily.groupby("cell_id")["is_hot_day"]
        .transform(calculate_hot_run)
    )

    # Seasonal cyclic features.
    day_of_year = daily["date"].dt.dayofyear

    daily["doy_sin"] = np.sin(
        2 * np.pi * day_of_year / 365.25
    )

    daily["doy_cos"] = np.cos(
        2 * np.pi * day_of_year / 365.25
    )

    daily.drop(
        columns=["is_hot_day"],
        inplace=True
    )

    return daily


# --------------------------------------------------
# MAP WEATHER CELLS TO WARDS
# --------------------------------------------------

def map_to_wards(daily, mapping):

    print("\nMapping weather features to wards...")

    result = daily.merge(
        mapping[
            ["ward_id", "ward_name", "cell_id"]
        ],
        on="cell_id",
        how="left",
        validate="many_to_many"
    )

    if result["ward_id"].isna().any():

        raise ValueError(
            "Some weather records could not be mapped to wards."
        )

    result = result.sort_values(
        ["ward_id", "date"]
    ).reset_index(drop=True)

    print("Final ward-level records:", len(result))

    print(
        "Unique wards:",
        result["ward_id"].nunique()
    )

    return result


# --------------------------------------------------
# MAIN
# --------------------------------------------------

def main():

    df, mapping = load_data()

    daily = create_daily_features(df)

    daily = add_temporal_features(daily)

    result = map_to_wards(daily, mapping)

    result.to_parquet(
        OUTPUT_FILE,
        index=False
    )

    print("\nFeature engineering completed!")

    print("Saved to:", OUTPUT_FILE)

    print("\nDataset shape:", result.shape)

    print("\nColumns:")

    print(result.columns.tolist())

    print("\nMissing values:")

    print(result.isnull().sum())

    print("\nSample records:")

    print(result.head())


if __name__ == "__main__":
    main()