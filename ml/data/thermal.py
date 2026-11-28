
import numpy as np
import pandas as pd
from pathlib import Path

from pythermalcomfort.models import utci, heat_index_lu


# --------------------------------------------------
# PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

INPUT_FILE = BASE_DIR / "processed" / "historical_weather_2010_2025.parquet"

OUTPUT_FILE = BASE_DIR / "processed" / "thermal_hourly_2010_2025.parquet"


# --------------------------------------------------
# LOAD DATA
# --------------------------------------------------

def load_weather_data():

    print("Loading historical weather data...")

    if not INPUT_FILE.exists():
        raise FileNotFoundError(f"Input file not found: {INPUT_FILE}")

    df = pd.read_parquet(INPUT_FILE)

    print(f"Loaded {len(df):,} weather records.")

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
        df[col] = pd.to_numeric(df[col], errors="coerce")

    # Keep physically valid input ranges.
    df["relative_humidity_2m"] = df[
        "relative_humidity_2m"
    ].clip(0, 100)

    df["wind_speed_10m"] = df[
        "wind_speed_10m"
    ].clip(lower=0)

    df["shortwave_radiation"] = df[
        "shortwave_radiation"
    ].clip(lower=0)

    # UTCI requires wind speed between 0.5 and 17 m/s.
    df["utci_wind"] = df["wind_speed_10m"].clip(0.5, 17)

    return df


# --------------------------------------------------
# MEAN RADIANT TEMPERATURE ESTIMATE
# --------------------------------------------------

def estimate_mean_radiant_temperature(df):

    """
    Preliminary estimate only.

    Uses solar radiation as a simple proxy for the
    increase in mean radiant temperature.

    This is NOT a validated radiation model.
    """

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
        tr=df["mean_radiant_temperature_est"].to_numpy(),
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

    """
    Simplified shade/indoor WBGT approximation.

    This does not account for direct solar radiation.
    It must not be presented as measured outdoor WBGT.
    """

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

    df["wbgt_shade_est"] = (
        0.567 * temperature
        + 0.393 * vapour_pressure
        + 3.94
    )

    return df


# --------------------------------------------------
# MAIN PIPELINE
# --------------------------------------------------

def main():

    df = load_weather_data()

    df = clean_weather_data(df)

    # Remove records with missing essential inputs.
    required_columns = [
        "temperature_2m",
        "relative_humidity_2m",
        "wind_speed_10m",
        "shortwave_radiation"
    ]

    df = df.dropna(subset=required_columns).copy()

    df = estimate_mean_radiant_temperature(df)

    df = calculate_utci(df)

    df = calculate_heat_index(df)

    df = calculate_wbgt_estimate(df)

    # Save output.
    df.to_parquet(OUTPUT_FILE, index=False)

    print("\nThermal calculations completed!")

    print(f"Output saved to: {OUTPUT_FILE}")

    print("\nDataset shape:", df.shape)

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

    print("\nMissing thermal values:")

    print(
        df[
            [
                "utci",
                "heat_index",
                "wbgt_shade_est"
            ]
        ].isnull().sum()
    )


if __name__ == "__main__":
    main()
