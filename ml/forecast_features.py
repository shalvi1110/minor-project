
import numpy as np
import pandas as pd
from pathlib import Path


# =====================================================
# 1. PATHS AND CONFIGURATION
# =====================================================

BASE_DIR = Path(__file__).resolve().parent

PROCESSED_DIR = BASE_DIR / "data" / "processed"

THERMAL_FILE = (
    PROCESSED_DIR / "forecast_thermal_hourly.parquet"
)

MAPPING_FILE = (
    PROCESSED_DIR / "ward_weather_mapping.csv"
)

DEMOGRAPHIC_FILE = (
    BASE_DIR / "data" / "finaldemographic.csv"
)

OUTPUT_FILE = (
    PROCESSED_DIR / "forecast_ward_features.parquet"
)

FORECAST_DAYS = 5

NIGHT_HEAT_THRESHOLD = 28

HOT_UTCI_THRESHOLD = 32


# =====================================================
# 2. MODEL FEATURES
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
# 3. TEMPERATURE RR RESEARCH POINTS
# =====================================================

TEMPERATURE_POINTS = np.array([
    38.0,
    38.9,
    39.5,
    40.0,
    40.7,
    41.0,
    45.0
])

RELATIVE_RISK_POINTS = np.array([
    1.13,
    1.19,
    1.25,
    1.30,
    1.40,
    1.45,
    3.08
])


def calculate_temperature_rr(max_temperature):

    if pd.isna(max_temperature):
        return np.nan

    if max_temperature < 38:
        return 1.0

    return float(
        np.interp(
            max_temperature,
            TEMPERATURE_POINTS,
            RELATIVE_RISK_POINTS
        )
    )


# =====================================================
# 4. NORMALIZE CELL IDS
# =====================================================

def normalize_cell_ids(df):

    df["cell_id"] = (
        pd.to_numeric(df["cell_id"], errors="raise")
        .astype("Int64")
        .astype(str)
    )

    return df


# =====================================================
# 5. LOAD DATA
# =====================================================

def load_data():

    print("\nLoading forecast datasets...")

    if not THERMAL_FILE.exists():
        raise FileNotFoundError(THERMAL_FILE)

    if not MAPPING_FILE.exists():
        raise FileNotFoundError(MAPPING_FILE)

    if not DEMOGRAPHIC_FILE.exists():
        raise FileNotFoundError(DEMOGRAPHIC_FILE)

    thermal = pd.read_parquet(THERMAL_FILE)

    mapping = pd.read_csv(MAPPING_FILE)

    demographics = pd.read_csv(DEMOGRAPHIC_FILE)

    thermal["time"] = pd.to_datetime(thermal["time"])

    thermal["date"] = thermal["time"].dt.normalize()

    thermal["hour"] = thermal["time"].dt.hour

    thermal = normalize_cell_ids(thermal)

    mapping = normalize_cell_ids(mapping)

    print("Hourly thermal records:", len(thermal))

    print("Weather cells:", thermal["cell_id"].nunique())

    print("Ward mappings:", len(mapping))

    print("Demographic records:", len(demographics))

    return thermal, mapping, demographics


# =====================================================
# 6. DAILY WEATHER AGGREGATION
# =====================================================

def create_daily_features(thermal):

    print("\nAggregating hourly weather into daily features...")

    daily = thermal.groupby(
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

    # Same nighttime definition as historical features.py:
    # 00:00 to 05:59.

    nighttime = thermal[
        (thermal["hour"] >= 0) &
        (thermal["hour"] < 6)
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
        how="left",
        validate="one_to_one"
    )

    if daily["night_min_temperature"].isna().any():

        raise ValueError(
            "Missing nighttime temperature values."
        )

    daily = daily.sort_values(
        ["cell_id", "date"]
    ).reset_index(drop=True)

    print("Daily cell records:", len(daily))

    return daily


# =====================================================
# 7. TEMPORAL FEATURES
# =====================================================

def add_temporal_features(daily):

    print("\nCalculating temporal features...")

    daily = daily.sort_values(
        ["cell_id", "date"]
    ).copy()

    # Three-day rolling mean.
    # Same methodology as historical features.py.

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
        daily["max_utci"] >= HOT_UTCI_THRESHOLD
    ).astype(int)

    def calculate_hot_run(series):

        groups = series.eq(0).cumsum()

        return series.groupby(groups).cumsum()

    daily["hot_run"] = (
        daily.groupby("cell_id")["is_hot_day"]
        .transform(calculate_hot_run)
    )

    daily.drop(
        columns=["is_hot_day"],
        inplace=True
    )

    # Seasonal features.

    day_of_year = daily["date"].dt.dayofyear

    daily["doy_sin"] = np.sin(
        2 * np.pi * day_of_year / 365.25
    )

    daily["doy_cos"] = np.cos(
        2 * np.pi * day_of_year / 365.25
    )

    # Temperature relative risk.

    daily["temperature_rr"] = (
        daily["max_temperature"].apply(
            calculate_temperature_rr
        )
    )

    # Night heat flag.

    daily["night_heat_flag"] = (
        daily["min_temperature"] >= NIGHT_HEAT_THRESHOLD
    ).astype(int)

    # Night heat excess.

    daily["night_heat_excess"] = (
        daily["min_temperature"] - NIGHT_HEAT_THRESHOLD
    ).clip(lower=0)

    # Extreme heat night.

    daily["extreme_heat_night"] = (
        (daily["max_temperature"] >= 42) &
        (daily["min_temperature"] >= NIGHT_HEAT_THRESHOLD)
    ).astype(int)

    return daily


# =====================================================
# 8. MAP WEATHER CELLS TO WARDS
# =====================================================

def map_to_wards(daily, mapping):

    print("\nMapping weather cells to wards...")

    result = daily.merge(
        mapping[
            [
                "ward_id",
                "ward_name",
                "cell_id"
            ]
        ],
        on="cell_id",
        how="left",
        validate="many_to_many"
    )

    if result["ward_id"].isna().any():

        raise ValueError(
            "Some weather cells could not be mapped to wards."
        )

    if result["ward_id"].nunique() != 48:

        raise ValueError(
            "Expected 48 unique wards."
        )

    result = result.sort_values(
        ["ward_id", "date"]
    ).reset_index(drop=True)

    print("Ward-level records:", len(result))

    print("Unique wards:", result["ward_id"].nunique())

    return result


# =====================================================
# 9. CONSECUTIVE HOT NIGHTS
# =====================================================

def calculate_consecutive_hot_nights(df):

    print("\nCalculating consecutive hot nights...")

    df = df.sort_values(
        ["ward_id", "date"]
    ).copy()

    def calculate_streak(group):

        streaks = []

        streak = 0

        previous_date = None

        for _, row in group.iterrows():

            current_date = pd.Timestamp(row["date"])

            if (
                previous_date is not None
                and (current_date - previous_date).days != 1
            ):
                streak = 0

            if pd.isna(row["min_temperature"]):

                streak = 0

            elif row["min_temperature"] >= NIGHT_HEAT_THRESHOLD:

                streak += 1

            else:

                streak = 0

            streaks.append(streak)

            previous_date = current_date

        return pd.Series(
            streaks,
            index=group.index
        )

    df["consecutive_hot_nights"] = (
        df.groupby("ward_id", group_keys=False)
        .apply(calculate_streak)
        .reset_index(level=0, drop=True)
    )

    return df


# =====================================================
# 10. MERGE DEMOGRAPHIC DATA
# =====================================================

def merge_demographics(df, demographics):

    print("\nMerging demographic features...")

    demographics = demographics.rename(
        columns={
            "ward_no": "ward_id"
        }
    )

    demographic_columns = [
        "ward_id",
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

    demographics = demographics[
        demographic_columns
    ].copy()

    if demographics["ward_id"].duplicated().any():

        raise ValueError(
            "Duplicate ward IDs in demographic dataset."
        )

    df = df.merge(
        demographics,
        on="ward_id",
        how="left",
        validate="many_to_one"
    )

    return df


# =====================================================
# 11. SELECT FIVE FUTURE DAYS
# =====================================================

def select_forecast_days(df):

    print("\nSelecting five future forecast days...")

    today = pd.Timestamp.now(
        tz="Asia/Kolkata"
    ).tz_localize(None).normalize()

    tomorrow = today + pd.Timedelta(days=1)

    future_dates = sorted(
        df.loc[
            df["date"] >= tomorrow,
            "date"
        ].unique()
    )

    future_dates = future_dates[:FORECAST_DAYS]

    if len(future_dates) != FORECAST_DAYS:

        raise ValueError(
            f"Expected {FORECAST_DAYS} future days, "
            f"but found {len(future_dates)}."
        )

    result = df[
        df["date"].isin(future_dates)
    ].copy()

    print("Forecast dates:")

    for date in future_dates:
        print(pd.Timestamp(date).date())

    return result


# =====================================================
# 12. VALIDATE MODEL FEATURES
# =====================================================

def validate_features(df):

    print("\nValidating model features...")

    missing_columns = [
        col for col in FEATURES
        if col not in df.columns
    ]

    if missing_columns:

        raise ValueError(
            f"Missing model features: {missing_columns}"
        )

    missing_values = df[FEATURES].isnull().sum()

    print("\nMissing values:")

    print(missing_values[missing_values > 0])

    if missing_values.any():

        raise ValueError(
            "Missing values found in model features."
        )

    values = df[FEATURES].to_numpy(dtype=float)

    if not np.isfinite(values).all():

        raise ValueError(
            "Infinite or invalid values found."
        )

    expected_rows = 48 * FORECAST_DAYS

    if len(df) != expected_rows:

        raise ValueError(
            f"Expected {expected_rows} rows, "
            f"but found {len(df)}."
        )

    if df.duplicated(
        subset=["ward_id", "date"]
    ).any():

        raise ValueError(
            "Duplicate ward-date records found."
        )

    print("\nFeature validation successful!")


# =====================================================
# 13. MAIN PIPELINE
# =====================================================

def main():

    print("\nHEATGUARD FORECAST FEATURE ENGINEERING")

    print("=" * 55)

    # Load datasets.

    thermal, mapping, demographics = load_data()

    # Daily aggregation.

    daily = create_daily_features(thermal)

    # Temporal and risk features.

    daily = add_temporal_features(daily)

    # Map cells to wards.

    ward_daily = map_to_wards(
        daily,
        mapping
    )

    # Consecutive hot nights.

    ward_daily = calculate_consecutive_hot_nights(
        ward_daily
    )

    # Demographic merge.

    ward_daily = merge_demographics(
        ward_daily,
        demographics
    )

    # Select five future days.

    forecast = select_forecast_days(
        ward_daily
    )

    # Keep model features and metadata.

    metadata = [
        "ward_id",
        "ward_name",
        "date"
    ]

    forecast = forecast[
        metadata + FEATURES
    ].copy()

    forecast = forecast.sort_values(
        ["date", "ward_id"]
    ).reset_index(drop=True)

    # Validate.

    validate_features(forecast)

    # Save.

    forecast.to_parquet(
        OUTPUT_FILE,
        index=False
    )

    print("\n" + "=" * 55)

    print("FORECAST FEATURE ENGINEERING COMPLETED!")

    print("\nOutput:", OUTPUT_FILE)

    print("\nDataset shape:", forecast.shape)

    print(
        "\nUnique wards:",
        forecast["ward_id"].nunique()
    )

    print(
        "Forecast dates:",
        forecast["date"].nunique()
    )

    print("\nSample records:")

    print(
        forecast[
            [
                "ward_id",
                "ward_name",
                "date",
                "max_temperature",
                "max_utci",
                "temperature_rr",
                "consecutive_hot_nights"
            ]
        ].head(10)
    )


if __name__ == "__main__":

    main()
