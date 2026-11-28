import pandas as pd
import re
from pathlib import Path


# --------------------------------------------------
# 1. FILE PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

WEATHER_FILE = (
    BASE_DIR
    / "processed"
    / "daily_ward_mortality_rr.parquet"
)

DEMOGRAPHICS_FILE = BASE_DIR / "finaldemographic.csv"

OUTPUT_FILE = (
    BASE_DIR
    / "processed"
    / "daily_ward_features_with_demographics.parquet"
)


# --------------------------------------------------
# 2. WARD NAME NORMALIZATION
# --------------------------------------------------

def normalize_ward_name(name):
    """
    Converts ward names into a standard format.

    Example:
    'Saraspur Rakhial' -> 'SARASPURRAKHIAL'
    """

    if pd.isna(name):
        return ""

    name = str(name).upper().strip()

    # Remove spaces and special characters
    name = re.sub(r"[^A-Z0-9]", "", name)

    return name


# --------------------------------------------------
# 3. WARD NAME ALIASES
# --------------------------------------------------

WARD_ALIASES = {
    "BAHERAMPURA": "BEHRAMPURA",
    "BHAIPURAHATKESHWAR": "BHAIPURAHATKESHVER",
    "DARIYAPUR": "DARIAPUR",
    "KUBERNAGR": "KUBERNAGAR",
    "NEWWADAJ": "NAVAVADAJ",
    "SARASPURRAKHIYAL": "SARASPURRAKHIAL",
    "SHAHIBAG": "SHAHIBUAG",
    "SPSTADIUM": "SARDARPATELSTADIUM"
}


# --------------------------------------------------
# 4. LOAD DATASETS
# --------------------------------------------------

def load_datasets():

    print("\nLoading datasets...")

    if not WEATHER_FILE.exists():
        raise FileNotFoundError(
            f"Weather dataset not found: {WEATHER_FILE}"
        )

    if not DEMOGRAPHICS_FILE.exists():
        raise FileNotFoundError(
            f"Demographics dataset not found: {DEMOGRAPHICS_FILE}"
        )

    weather_df = pd.read_parquet(WEATHER_FILE)

    demographics_df = pd.read_csv(DEMOGRAPHICS_FILE)

    print("\nWeather dataset shape:", weather_df.shape)
    print("Demographics dataset shape:", demographics_df.shape)

    return weather_df, demographics_df


# --------------------------------------------------
# 5. VALIDATE DATASETS
# --------------------------------------------------

def validate_datasets(weather_df, demographics_df):

    print("\nPerforming basic validation...")

    required_weather_columns = [
        "ward_name",
        "date"
    ]

    required_demographic_columns = [
        "ward_name",
        "population",
        "density_km2"
    ]

    for column in required_weather_columns:

        if column not in weather_df.columns:
            raise ValueError(
                f"Missing column in weather dataset: {column}"
            )

    for column in required_demographic_columns:

        if column not in demographics_df.columns:
            raise ValueError(
                f"Missing column in demographics dataset: {column}"
            )

    if weather_df["ward_name"].isna().any():
        raise ValueError(
            "Weather dataset contains missing ward names."
        )

    if demographics_df["ward_name"].isna().any():
        raise ValueError(
            "Demographics dataset contains missing ward names."
        )

    if demographics_df["ward_name"].duplicated().any():
        raise ValueError(
            "Duplicate ward names found in demographics dataset."
        )

    print("Basic validation completed.")


# --------------------------------------------------
# 6. MATCH AND MERGE DEMOGRAPHICS
# --------------------------------------------------

def merge_demographics(weather_df, demographics_df):

    print("\nMatching wards...")

    weather_df = weather_df.copy()
    demographics_df = demographics_df.copy()

    original_rows = len(weather_df)

    # Create normalized matching keys
    weather_df["ward_key"] = (
        weather_df["ward_name"].apply(normalize_ward_name)
    )

    demographics_df["ward_key"] = (
        demographics_df["ward_name"].apply(normalize_ward_name)
    )

    # Apply aliases to weather ward names
    weather_df["ward_key"] = (
        weather_df["ward_key"].replace(WARD_ALIASES)
    )

    # Check for duplicate demographic matching keys
    if demographics_df["ward_key"].duplicated().any():

        duplicates = demographics_df.loc[
            demographics_df["ward_key"].duplicated(keep=False),
            "ward_name"
        ].tolist()

        raise ValueError(
            f"Duplicate normalized demographic wards: {duplicates}"
        )

    # Identify unmatched wards
    weather_wards = set(weather_df["ward_key"])

    demographic_wards = set(demographics_df["ward_key"])

    unmatched_weather = weather_wards - demographic_wards

    unmatched_demographics = (
        demographic_wards - weather_wards
    )

    if unmatched_weather:

        raise ValueError(
            "Weather wards without demographic data: "
            f"{sorted(unmatched_weather)}"
        )

    if unmatched_demographics:

        raise ValueError(
            "Demographic wards without weather data: "
            f"{sorted(unmatched_demographics)}"
        )

    print("All 48 wards matched successfully!")

    # Remove helper key from the original demographic columns
    demographics_to_merge = demographics_df.drop(
        columns=["ward_key"]
    )

    # Merge datasets
    merged_df = weather_df.merge(
        demographics_to_merge.assign(
            ward_key=demographics_df["ward_key"]
        ),
        on="ward_key",
        how="left",
        validate="many_to_one",
        suffixes=("", "_demographic")
    )

    # Remove temporary matching key
    merged_df.drop(
        columns=["ward_key"],
        inplace=True
    )

    # Ensure row count has not changed
    if len(merged_df) != original_rows:

        raise ValueError(
            "Row count changed after merging. "
            f"Before: {original_rows}, After: {len(merged_df)}"
        )

    # Check important demographic values
    important_columns = [
        "population",
        "density_km2"
    ]

    for column in important_columns:

        if merged_df[column].isna().any():

            raise ValueError(
                f"Missing values found in {column} after merging."
            )

    print("Demographics merged successfully!")

    return merged_df


# --------------------------------------------------
# 7. SAVE MERGED DATASET
# --------------------------------------------------

def save_dataset(merged_df):

    print("\nSaving merged dataset...")

    OUTPUT_FILE.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    merged_df.to_parquet(
        OUTPUT_FILE,
        index=False
    )

    print("\nDataset saved successfully!")
    print("Output path:", OUTPUT_FILE)


# --------------------------------------------------
# 8. MAIN FUNCTION
# --------------------------------------------------

def main():

    print("=" * 55)
    print("HEATGUARD - DEMOGRAPHIC DATA INTEGRATION")
    print("=" * 55)

    # Load datasets
    weather_df, demographics_df = load_datasets()

    # Validate datasets
    validate_datasets(
        weather_df,
        demographics_df
    )

    # Merge demographics
    merged_df = merge_demographics(
        weather_df,
        demographics_df
    )

    # Save output
    save_dataset(merged_df)

    # Display final information
    print("\n" + "=" * 55)
    print("FINAL DATASET SUMMARY")
    print("=" * 55)

    print("\nFinal dataset shape:", merged_df.shape)

    print(
        "\nNumber of unique wards:",
        merged_df["ward_name"].nunique()
    )

    print(
        "\nDate range:",
        merged_df["date"].min(),
        "to",
        merged_df["date"].max()
    )

    print("\nSample records:")

    print(
        merged_df[
            [
                "ward_name",
                "date",
                "max_temperature",
                "temperature_rr",
                "population",
                "density_km2"
            ]
        ].head()
    )

    print("\nDemographic integration completed!")


# --------------------------------------------------
# RUN
# --------------------------------------------------

if __name__ == "__main__":
    main()