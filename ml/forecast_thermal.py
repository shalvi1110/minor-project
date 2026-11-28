import numpy as np
import pandas as pd
from pathlib import Path

from pythermalcomfort.models import utci, heat_index_lu


# --------------------------------------------------
# PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

INPUT_FILE = (
    BASE_DIR
    / "data"
    / "processed"
    / "forecast_hourly.parquet"
)

OUTPUT_FILE = (
    BASE_DIR
    / "data"
    / "processed"
    / "forecast_thermal_hourly.parquet"
)


# --------------------------------------------------
# LOAD FORECAST DATA
# --------------------------------------------------

def load_weather_data():

    print("Loading forecast weather data...")

    if not INPUT_FILE.exists():
        raise FileNotFoundError(
            f"Input file not found: {INPUT_FILE}"
        )

    df = pd.read_parquet(INPUT_FILE)

    print(f"Loaded {len(df):,} forecast records.")

    return df


# --------------------------------------------------
# CLEAN WEATHER VARIABLES
# --------------------------------------------------

def clean_weather_data(df):

    print("Cleaning weather variables...")

    numeric_columns = [
        "temperature_2m",
        "relative_humidity_2m",
        "wind_speed_10m",
        "shortwave_radiation"
    ]

    for col in numeric_columns:

        df[col] = pd.to_numeric(
            df[col],
            errors="coerce"
        )

    # Relative humidity must be between 0 and 100.
    df["relative_humidity_2m"] = (
        df["relative_humidity_2m"].clip(0, 100)
    )

    # Wind speed cannot be negative.
    df["wind_speed_10m"] = (
        df["wind_speed_10m"].clip(lower=0)
    )

    # Solar radiation cannot be negative.
    df["shortwave_radiation"] = (
        df["shortwave_radiation"].clip(lower=0)
    )

    # Same wind handling as historical pipeline.
    df["utci_wind"] = (
        df["wind_speed_10m"].clip(0.5, 17)
    )

    return df


# --------------------------------------------------
# ESTIMATE MEAN RADIANT TEMPERATURE
# --------------------------------------------------

def estimate_mean_radiant_temperature(df):

    print("Estimating mean radiant temperature...")

    temperature = df["temperature_2m"]

    solar = df["shortwave_radiation"]

    df["mean_radiant_temperature_est"] = (
        temperature + 0.025 * solar
    )

    return df


# --------------------------------------------------
# UTCI CALCULATION
# --------------------------------------------------

def calculate_utci(df):

    print("Calculating UTCI...")

    result = utci(
        tdb=df["temperature_2m"].to_numpy(),

        tr=df[
            "mean_radiant_temperature_est"
        ].to_numpy(),

        v=df["utci_wind"].to_numpy(),

        rh=df["relative_humidity_2m"].to_numpy(),

        units="SI",

        limit_inputs=True,

        round_output=False
    )

    df["utci"] = np.asarray(result.utci)

    return df


# --------------------------------------------------
# HEAT INDEX CALCULATION
# --------------------------------------------------

def calculate_heat_index(df):

    print("Calculating Heat Index...")

    result = heat_index_lu(
        tdb=df["temperature_2m"].to_numpy(),

        rh=df["relative_humidity_2m"].to_numpy(),

        round_output=False
    )

    df["heat_index"] = np.asarray(result.hi)

    return df


# --------------------------------------------------
# SHADE WBGT ESTIMATE
# --------------------------------------------------

def calculate_wbgt_estimate(df):

    print("Calculating shade WBGT estimate...")

    temperature = df["temperature_2m"]

    # Saturation vapour pressure in hPa.
    saturation_vapour_pressure = (
        6.105
        * np.exp(
            (17.27 * temperature) /
            (237.7 + temperature)
        )
    )

    # Actual vapour pressure in hPa.
    vapour_pressure = (
        df["relative_humidity_2m"] / 100
    ) * saturation_vapour_pressure

    # Simplified shade WBGT approximation.
    df["wbgt_shade_est"] = (
        0.567 * temperature
        + 0.393 * vapour_pressure
        + 3.94
    )

    return df


# --------------------------------------------------
# VALIDATE THERMAL VALUES
# --------------------------------------------------

def validate_thermal_data(df):

    thermal_columns = [
        "utci",
        "heat_index",
        "wbgt_shade_est"
    ]

    print("\nChecking thermal calculations...")

    print("\nMissing values:")

    print(df[thermal_columns].isnull().sum())

    if df[thermal_columns].isnull().any().any():

        raise ValueError(
            "Missing values found in thermal calculations."
        )

    if not np.isfinite(
        df[thermal_columns].to_numpy(dtype=float)
    ).all():

        raise ValueError(
            "Invalid infinite values found in thermal calculations."
        )

    print("\nThermal validation successful!")


# --------------------------------------------------
# MAIN PIPELINE
# --------------------------------------------------

def main():

    print("\nHEATGUARD FORECAST THERMAL CALCULATION")
    print("=" * 50)

    # Load hourly forecasts.
    df = load_weather_data()

    # Clean weather variables.
    df = clean_weather_data(df)

    required_columns = [
        "temperature_2m",
        "relative_humidity_2m",
        "wind_speed_10m",
        "shortwave_radiation"
    ]

    # Remove records with missing essential inputs.
    df = df.dropna(
        subset=required_columns
    ).copy()

    print(
        f"\nRecords after cleaning: {len(df):,}"
    )

    # Calculate thermal indices.
    df = estimate_mean_radiant_temperature(df)

    df = calculate_utci(df)

    df = calculate_heat_index(df)

    df = calculate_wbgt_estimate(df)

    # Validate results.
    validate_thermal_data(df)

    # Save forecast thermal dataset.
    df.to_parquet(
        OUTPUT_FILE,
        index=False
    )

    print("\n" + "=" * 50)

    print("FORECAST THERMAL CALCULATIONS COMPLETED!")

    print("\nDataset shape:", df.shape)

    print(
        "\nUnique weather cells:",
        df["cell_id"].nunique()
    )

    print(
        "\nForecast date range:",
        df["time"].min(),
        "to",
        df["time"].max()
    )

    print("\nThermal index summary:")

    print(
        df[
            [
                "utci",
                "heat_index",
                "wbgt_shade_est"
            ]
        ].describe()
    )

    print("\nSaved to:")

    print(OUTPUT_FILE)


if __name__ == "__main__":

    main()