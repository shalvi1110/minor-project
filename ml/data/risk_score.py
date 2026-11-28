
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
    / "daily_ward_features_with_demographics.parquet"
)

OUTPUT_FILE = (
    BASE_DIR
    / "processed"
    / "daily_ward_risk_scores.parquet"
)


# --------------------------------------------------
# 2. SCORING CONFIGURATION
# --------------------------------------------------

# These are initial project-defined scoring anchors.
# They are not clinical diagnostic thresholds.

HAZARD_WEIGHTS = {
    "utci": 0.35,
    "wbgt": 0.25,
    "heat_index": 0.15,
    "night_temperature": 0.15,
    "hot_nights": 0.10
}

VULNERABILITY_WEIGHTS = {
    "density": 0.30,
    "child_share": 0.20,
    "sc_st_share": 0.15,
    "outdoor_worker": 0.25,
    "inverse_literacy": 0.10
}

HAZARD_WEIGHT = 0.75
VULNERABILITY_WEIGHT = 0.25


# --------------------------------------------------
# 3. LOAD DATA
# --------------------------------------------------

def load_data():

    print("\nLoading integrated dataset...")

    if not INPUT_FILE.exists():
        raise FileNotFoundError(
            f"Input file not found: {INPUT_FILE}"
        )

    df = pd.read_parquet(INPUT_FILE)

    print("Dataset shape:", df.shape)

    return df


# --------------------------------------------------
# 4. VALIDATE REQUIRED COLUMNS
# --------------------------------------------------

def validate_data(df):

    required_columns = [
        "ward_name",
        "date",
        "max_utci",
        "max_wbgt",
        "max_heat_index",
        "night_min_temperature",
        "consecutive_hot_nights",
        "density_km2",
        "child_share",
        "sc_st_share",
        "outdoor_worker_proxy",
        "literacy_rate"
    ]

    missing_columns = [
        col for col in required_columns
        if col not in df.columns
    ]

    if missing_columns:
        raise ValueError(
            f"Missing required columns: {missing_columns}"
        )

    if df[required_columns].isna().any().any():
        raise ValueError(
            "Missing values found in required scoring columns."
        )

    if df.duplicated(
        subset=["ward_name", "date"]
    ).any():
        raise ValueError(
            "Duplicate ward-date records found."
        )

    print("Data validation successful!")


# --------------------------------------------------
# 5. NORMALIZE HEAT HAZARD FEATURES
# --------------------------------------------------

def normalize_range(series, lower, upper):

    """
    Converts a feature into a 0-100 score.

    Values below lower become 0.
    Values above upper become 100.
    """

    normalized = (
        (series - lower) / (upper - lower)
    ) * 100

    return normalized.clip(0, 100)


def calculate_hazard_score(df):

    print("\nCalculating heat hazard score...")

    # UTCI: 26 to 46 degrees
    df["utci_score"] = normalize_range(
        df["max_utci"],
        26,
        46
    )

    # WBGT: 18 to 32 degrees
    df["wbgt_score"] = normalize_range(
        df["max_wbgt"],
        18,
        32
    )

    # Heat Index: 27 to 54 degrees
    df["heat_index_score"] = normalize_range(
        df["max_heat_index"],
        27,
        54
    )

    # Night temperature: 20 to 30 degrees
    df["night_temperature_score"] = normalize_range(
        df["night_min_temperature"],
        20,
        30
    )

    # Consecutive hot nights: 0 to 5 days
    df["hot_nights_score"] = normalize_range(
        df["consecutive_hot_nights"],
        0,
        5
    )

    # Weighted hazard score
    df["heat_hazard_score"] = (

        df["utci_score"] * HAZARD_WEIGHTS["utci"]

        + df["wbgt_score"] * HAZARD_WEIGHTS["wbgt"]

        + df["heat_index_score"] * HAZARD_WEIGHTS["heat_index"]

        + df["night_temperature_score"]
        * HAZARD_WEIGHTS["night_temperature"]

        + df["hot_nights_score"]
        * HAZARD_WEIGHTS["hot_nights"]

    )

    print("Heat hazard score calculated!")

    return df


# --------------------------------------------------
# 6. CALCULATE POPULATION VULNERABILITY
# --------------------------------------------------

def calculate_vulnerability_score(df):

    print("\nCalculating population vulnerability score...")

    # Get one demographic record per ward
    ward_data = (
        df[
            [
                "ward_name",
                "density_km2",
                "child_share",
                "sc_st_share",
                "outdoor_worker_proxy",
                "literacy_rate"
            ]
        ]
        .drop_duplicates(subset="ward_name")
        .copy()
    )

    # Check that demographic values remain constant
    demographic_columns = [
        "density_km2",
        "child_share",
        "sc_st_share",
        "outdoor_worker_proxy",
        "literacy_rate"
    ]

    if (
        df.groupby("ward_name")[demographic_columns]
        .nunique()
        .gt(1)
        .any()
        .any()
    ):
        raise ValueError(
            "Demographic values vary across dates for a ward."
        )

    # Percentile ranks across wards
    ward_data["density_score"] = (
        ward_data["density_km2"].rank(pct=True) * 100
    )

    ward_data["child_share_score"] = (
        ward_data["child_share"].rank(pct=True) * 100
    )

    ward_data["sc_st_score"] = (
        ward_data["sc_st_share"].rank(pct=True) * 100
    )

    ward_data["outdoor_worker_score"] = (
        ward_data["outdoor_worker_proxy"].rank(pct=True) * 100
    )

    # Lower literacy is assigned a higher vulnerability score
    ward_data["inverse_literacy_score"] = (
        ward_data["literacy_rate"]
        .rank(pct=True, ascending=False) * 100
    )

    # Weighted vulnerability score
    ward_data["population_vulnerability_score"] = (

        ward_data["density_score"]
        * VULNERABILITY_WEIGHTS["density"]

        + ward_data["child_share_score"]
        * VULNERABILITY_WEIGHTS["child_share"]

        + ward_data["sc_st_score"]
        * VULNERABILITY_WEIGHTS["sc_st_share"]

        + ward_data["outdoor_worker_score"]
        * VULNERABILITY_WEIGHTS["outdoor_worker"]

        + ward_data["inverse_literacy_score"]
        * VULNERABILITY_WEIGHTS["inverse_literacy"]

    )

    # Merge vulnerability score into daily dataset
    df = df.merge(
        ward_data[
            [
                "ward_name",
                "population_vulnerability_score"
            ]
        ],
        on="ward_name",
        how="left",
        validate="many_to_one"
    )

    print("Population vulnerability score calculated!")

    return df


# --------------------------------------------------
# 7. CALCULATE FINAL HEAT-HEALTH RISK SCORE
# --------------------------------------------------

def calculate_final_risk_score(df):

    print("\nCalculating final heat-health risk score...")

    df["heat_health_risk_score"] = (

        df["heat_hazard_score"] * HAZARD_WEIGHT

        + df["population_vulnerability_score"]
        * VULNERABILITY_WEIGHT

    )

    # Keep score between 0 and 100
    df["heat_health_risk_score"] = (
        df["heat_health_risk_score"].clip(0, 100)
    )

    # Risk categories
    df["risk_category"] = pd.cut(
        df["heat_health_risk_score"],
        bins=[-0.01, 20, 40, 60, 80, 100],
        labels=[
            "Very Low",
            "Low",
            "Moderate",
            "High",
            "Very High"
        ]
    )

    print("Final risk score calculated!")

    return df


# --------------------------------------------------
# 8. SAVE DATASET
# --------------------------------------------------

def save_data(df):

    OUTPUT_FILE.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    df.to_parquet(
        OUTPUT_FILE,
        index=False
    )

    print("\nDataset saved successfully!")
    print("Output:", OUTPUT_FILE)


# --------------------------------------------------
# 9. DISPLAY SUMMARY
# --------------------------------------------------

def display_summary(df):

    print("\n" + "=" * 55)
    print("HEATGUARD RISK SCORE SUMMARY")
    print("=" * 55)

    print("\nFinal dataset shape:", df.shape)

    print(
        "\nAverage heat hazard score:",
        round(df["heat_hazard_score"].mean(), 2)
    )

    print(
        "Average vulnerability score:",
        round(
            df["population_vulnerability_score"].mean(),
            2
        )
    )

    print(
        "Average heat-health risk score:",
        round(df["heat_health_risk_score"].mean(), 2)
    )

    print(
        "\nMinimum risk score:",
        round(df["heat_health_risk_score"].min(), 2)
    )

    print(
        "Maximum risk score:",
        round(df["heat_health_risk_score"].max(), 2)
    )

    print("\nRisk category distribution:")

    print(
        df["risk_category"]
        .value_counts()
        .sort_index()
    )

    print("\nSample records:")

    print(
        df[
            [
                "ward_name",
                "date",
                "heat_hazard_score",
                "population_vulnerability_score",
                "heat_health_risk_score",
                "risk_category"
            ]
        ].head(10)
    )


# --------------------------------------------------
# 10. MAIN
# --------------------------------------------------

def main():

    print("=" * 55)
    print("HEATGUARD - HEAT HEALTH RISK SCORE GENERATION")
    print("=" * 55)

    df = load_data()

    validate_data(df)

    df = calculate_hazard_score(df)

    df = calculate_vulnerability_score(df)

    df = calculate_final_risk_score(df)

    save_data(df)

    display_summary(df)

    print("\nRisk score generation completed!")


if __name__ == "__main__":
    main()
