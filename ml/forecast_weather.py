
import requests
import pandas as pd
from pathlib import Path
from datetime import datetime

# --------------------------------------------------
# PATHS
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent

WEATHER_CELLS_FILE = BASE_DIR / "data" /"processed" / "weather_cells.csv"

OUTPUT_DIR = BASE_DIR / "data" / "processed"

OUTPUT_FILE = OUTPUT_DIR / "forecast_hourly.parquet"


# --------------------------------------------------
# OPEN-METEO CONFIGURATION
# --------------------------------------------------

API_URL = "https://api.open-meteo.com/v1/forecast"

HOURLY_VARIABLES = [
    "temperature_2m",
    "relative_humidity_2m",
    "dew_point_2m",
    "wind_speed_10m",
    "shortwave_radiation",
    "cloud_cover"
]


# --------------------------------------------------
# FETCH WEATHER FOR ONE CELL
# --------------------------------------------------

def fetch_weather(latitude, longitude, cell_id):

    params = {
    "latitude": latitude,
    "longitude": longitude,
    "hourly": ",".join(HOURLY_VARIABLES),
    "past_days": 3,
    "forecast_days": 7,
    "timezone": "Asia/Kolkata",
    "temperature_unit": "celsius",
    "wind_speed_unit": "kmh"
}
    response = requests.get(
        API_URL,
        params=params,
        timeout=60
    )

    response.raise_for_status()

    result = response.json()

    if "hourly" not in result:
        raise ValueError(
            f"No hourly forecast returned for cell {cell_id}"
        )

    hourly = pd.DataFrame(result["hourly"])

    hourly["time"] = pd.to_datetime(hourly["time"])

    hourly["cell_id"] = str(cell_id).zfill(2)

    hourly["weather_lat"] = latitude
    hourly["weather_lon"] = longitude

    return hourly


# --------------------------------------------------
# MAIN FUNCTION
# --------------------------------------------------

def main():

    print("\nHEATGUARD WEATHER FORECAST INGESTION")
    print("-" * 45)

    OUTPUT_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    # Load existing weather cells
    cells = pd.read_csv(WEATHER_CELLS_FILE)

    required_columns = [
        "cell_id",
        "weather_lat",
        "weather_lon"
    ]

    if not all(col in cells.columns for col in required_columns):
        raise ValueError(
            f"weather_cells.csv must contain: {required_columns}"
        )

    print(f"Weather cells found: {len(cells)}")

    all_forecasts = []

    # Fetch forecast for every weather cell
    for _, row in cells.iterrows():

        cell_id = str(row["cell_id"]).zfill(2)

        latitude = float(row["weather_lat"])
        longitude = float(row["weather_lon"])

        print(
            f"\nFetching cell {cell_id}: "
            f"{latitude}, {longitude}"
        )

        forecast = fetch_weather(
            latitude,
            longitude,
            cell_id
        )

        print(
            f"Received {len(forecast)} hourly records"
        )

        all_forecasts.append(forecast)

    # Combine all weather cells
    final_df = pd.concat(
        all_forecasts,
        ignore_index=True
    )

    # Sort records
    final_df = final_df.sort_values(
        ["cell_id", "time"]
    ).reset_index(drop=True)

    # Check missing values
    print("\nMissing values:")
    print(final_df.isnull().sum())

    # Save output
    final_df.to_parquet(
        OUTPUT_FILE,
        index=False
    )

    print("\n" + "-" * 45)
    print("FORECAST INGESTION COMPLETED")

    print("Dataset shape:", final_df.shape)

    print(
        "Forecast start:",
        final_df["time"].min()
    )

    print(
        "Forecast end:",
        final_df["time"].max()
    )

    print(
        "Unique weather cells:",
        final_df["cell_id"].nunique()
    )

    print("\nSaved to:")
    print(OUTPUT_FILE)


if __name__ == "__main__":
    main()
