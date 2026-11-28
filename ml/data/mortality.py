import numpy as np
import pandas as pd
from pathlib import Path


# =====================================================
# 1. RESEARCH REFERENCE POINTS
# Ahmedabad mortality research (2024)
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


# =====================================================
# 2. TEMPERATURE-BASED RELATIVE RISK
# =====================================================

def calculate_temperature_rr(max_temperature):

    if pd.isna(max_temperature):
        return np.nan

    if max_temperature < 38:
        return 1.0

    rr = np.interp(
        max_temperature,
        TEMPERATURE_POINTS,
        RELATIVE_RISK_POINTS
    )

    return float(rr)


# =====================================================
# 3. NIGHT-TIME HEAT FEATURES
# =====================================================

def calculate_night_heat_features(df):

    required_columns = [
        "max_temperature",
        "min_temperature"
    ]

    for col in required_columns:
        if col not in df.columns:
            raise ValueError(f"{col} column not found!")

    # Minimum temperature >= 28°C
    df["night_heat_flag"] = (
        df["min_temperature"] >= 28
    ).astype(int)

    # Temperature excess above 28°C
    df["night_heat_excess"] = (
        df["min_temperature"] - 28
    ).clip(lower=0)

    # Both maximum >= 42°C and minimum >= 28°C
    df["extreme_heat_night"] = (
        (df["max_temperature"] >= 42) &
        (df["min_temperature"] >= 28)
    ).astype(int)

    return df


# =====================================================
# 4. CONSECUTIVE HOT NIGHTS
# =====================================================

def calculate_consecutive_hot_nights(df):

    required_columns = [
        "ward_name",
        "date",
        "min_temperature"
    ]

    for col in required_columns:
        if col not in df.columns:
            raise ValueError(f"{col} column not found!")

    df = df.sort_values(
        ["ward_name", "date"]
    ).copy()

    def calculate_streak(group):

        streaks = []
        streak = 0
        previous_date = None

        for _, row in group.iterrows():

            current_date = pd.Timestamp(row["date"])

            # Reset streak if dates are not consecutive
            if (
                previous_date is not None
                and (current_date - previous_date).days != 1
            ):
                streak = 0

            # Reset if temperature is missing
            if pd.isna(row["min_temperature"]):
                streak = 0

            elif row["min_temperature"] >= 28:
                streak += 1

            else:
                streak = 0

            streaks.append(streak)
            previous_date = current_date

        return pd.Series(streaks, index=group.index)

    df["consecutive_hot_nights"] = (
        df.groupby("ward_name", group_keys=False)
        .apply(calculate_streak)
        .reset_index(level=0, drop=True)
    )

    return df


# =====================================================
# 5. GENERATE COMPLETE DATASET
# =====================================================

def generate_temperature_rr_dataset():

    BASE_DIR = Path(__file__).resolve().parent

    INPUT_FILE = (
        BASE_DIR / "processed" /
        "daily_ward_features.parquet"
    )

    OUTPUT_FILE = (
        BASE_DIR / "processed" /
        "daily_ward_mortality_rr.parquet"
    )

    # Load historical ward features
    df = pd.read_parquet(INPUT_FILE)

    print("Original dataset shape:", df.shape)

    required_columns = [
        "ward_name",
        "date",
        "max_temperature",
        "min_temperature"
    ]

    for col in required_columns:
        if col not in df.columns:
            raise ValueError(f"{col} column not found!")

    # Calculate temperature RR
    df["temperature_rr"] = df["max_temperature"].apply(
        calculate_temperature_rr
    )

    # Calculate night-time heat features
    df = calculate_night_heat_features(df)

    # Calculate consecutive hot nights
    df = calculate_consecutive_hot_nights(df)

    # =================================================
    # 6. VALIDATION
    # =================================================

    print("\nMissing Temperature RR values:")
    print(df["temperature_rr"].isna().sum())

    print("\nTemperature Relative Risk Statistics:")
    print(df["temperature_rr"].describe())

    # Categorize temperature RR
    df["rr_category"] = pd.cut(
        df["temperature_rr"],
        bins=[0, 1.001, 1.3, 2.0, 3.1],
        labels=[
            "Baseline",
            "Low Elevation",
            "Moderate Elevation",
            "High Elevation"
        ]
    )

    print("\nRR Category Distribution:")
    print(df["rr_category"].value_counts())

    print("\nRR Percentage Distribution:")
    print(
        (
            df["rr_category"].value_counts(normalize=True) * 100
        ).round(2)
    )

    # Night heat statistics
    print("\nNight Heat Flag Distribution:")
    print(df["night_heat_flag"].value_counts())

    print("\nNight Heat Percentage:")
    print(
        (
            df["night_heat_flag"].value_counts(normalize=True) * 100
        ).round(2)
    )

    # Extreme heat night statistics
    print("\nExtreme Heat Night Distribution:")
    print(df["extreme_heat_night"].value_counts())

    print("\nExtreme Heat Night Percentage:")
    print(
        (
            df["extreme_heat_night"].value_counts(normalize=True) * 100
        ).round(2)
    )

    # Night heat excess statistics
    print("\nNight Heat Excess Statistics:")
    print(df["night_heat_excess"].describe())

    # Consecutive hot nights statistics
    print("\nConsecutive Hot Nights Statistics:")
    print(df["consecutive_hot_nights"].describe())

    print("\nLongest Hot Night Streak:")
    print(df["consecutive_hot_nights"].max())

    print("\nHot Night Streak Distribution:")
    print(
        df["consecutive_hot_nights"]
        .value_counts()
        .sort_index()
    )

    # =================================================
    # 7. SAVE DATASET
    # =================================================

    df.to_parquet(OUTPUT_FILE, index=False)

    print("\nDataset successfully generated!")
    print("Output:", OUTPUT_FILE)
    print("Final dataset shape:", df.shape)

    # =================================================
    # 8. SAMPLE RECORDS
    # =================================================

    print("\nSample records:")

    print(
        df[
            [
                "ward_name",
                "date",
                "max_temperature",
                "min_temperature",
                "temperature_rr",
                "rr_category",
                "night_heat_flag",
                "night_heat_excess",
                "extreme_heat_night",
                "consecutive_hot_nights"
            ]
        ].head(10)
    )


# =====================================================
# 9. MAIN
# =====================================================

if __name__ == "__main__":
    generate_temperature_rr_dataset()