import requests
import pandas as pd
import time

from pathlib import Path
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry


# ==========================================
# 1. PATH CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

PROCESSED_DIR = BASE_DIR / "processed"
RAW_DIR = BASE_DIR / "raw"

PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
RAW_DIR.mkdir(parents=True, exist_ok=True)

WEATHER_CELLS_PATH = PROCESSED_DIR / "weather_cells.csv"

FINAL_OUTPUT = PROCESSED_DIR / "historical_weather_2010_2025.parquet"


# ==========================================
# 2. API CONFIGURATION
# ==========================================

API_URL = "https://archive-api.open-meteo.com/v1/archive"

START_YEAR = 2010
END_YEAR = 2025

HOURLY_VARIABLES = [
    "temperature_2m",
    "relative_humidity_2m",
    "dew_point_2m",
    "wind_speed_10m",
    "shortwave_radiation",
    "cloud_cover"
]


# ==========================================
# 3. REQUEST SESSION WITH RETRIES
# ==========================================

session = requests.Session()

retry_strategy = Retry(
    total=5,
    backoff_factor=2,
    status_forcelist=[429, 500, 502, 503, 504],
    allowed_methods=["GET"]
)

adapter = HTTPAdapter(max_retries=retry_strategy)

session.mount("https://", adapter)


# ==========================================
# 4. LOAD WEATHER CELLS
# ==========================================

print("\nLoading weather coordinates...")

if not WEATHER_CELLS_PATH.exists():
    raise FileNotFoundError(
        f"Missing file: {WEATHER_CELLS_PATH}"
    )

weather_cells = pd.read_csv(WEATHER_CELLS_PATH)

required_columns = [
    "cell_id",
    "weather_lat",
    "weather_lon"
]

if not all(col in weather_cells.columns for col in required_columns):
    raise ValueError("Weather cells CSV has incorrect columns.")

weather_cells = weather_cells.sort_values("cell_id")

print("Total weather locations:", len(weather_cells))


# ==========================================
# 5. FUNCTION TO FETCH ONE YEAR
# ==========================================

def fetch_weather(year):

    print(f"\nDownloading weather for {year}...")

    start_date = f"{year}-01-01"
    end_date = f"{year}-12-31"

    latitudes = ",".join(
        weather_cells["weather_lat"].astype(str)
    )

    longitudes = ",".join(
        weather_cells["weather_lon"].astype(str)
    )

    params = {
        "latitude": latitudes,
        "longitude": longitudes,

        "start_date": start_date,
        "end_date": end_date,

        "hourly": ",".join(HOURLY_VARIABLES),

        "timezone": "Asia/Kolkata",

        "wind_speed_unit": "ms",

        "temperature_unit": "celsius",

        "models": "era5"
    }

    response = session.get(
        API_URL,
        params=params,
        timeout=180
    )

    response.raise_for_status()

    result = response.json()

    # Multiple locations return a list of responses.
    if isinstance(result, dict):
        if result.get("error"):
            raise RuntimeError(result.get("reason"))

        result = [result]

    if len(result) != len(weather_cells):
        raise ValueError(
            f"Expected {len(weather_cells)} locations, "
            f"received {len(result)}."
        )

    yearly_data = []

    # ======================================
    # 6. PROCESS EACH WEATHER LOCATION
    # ======================================

    for index, location_data in enumerate(result):

        cell = weather_cells.iloc[index]

        hourly = location_data.get("hourly")

        if not hourly:
            raise ValueError(
                f"No hourly data returned for cell {cell['cell_id']}"
            )

        df = pd.DataFrame(hourly)

        df["time"] = pd.to_datetime(df["time"])

        # Add location information
        df["cell_id"] = str(cell["cell_id"]).zfill(2)

        df["requested_lat"] = cell["weather_lat"]
        df["requested_lon"] = cell["weather_lon"]

        # Actual grid coordinates returned by Open-Meteo
        df["grid_lat"] = location_data["latitude"]
        df["grid_lon"] = location_data["longitude"]

        df["year"] = year

        yearly_data.append(df)

    final_df = pd.concat(
        yearly_data,
        ignore_index=True
    )

    return final_df


# ==========================================
# 7. DOWNLOAD HISTORICAL WEATHER
# ==========================================

all_years = []

for year in range(START_YEAR, END_YEAR + 1):

    yearly_file = RAW_DIR / f"weather_{year}.parquet"

    # Resume support
    if yearly_file.exists():

        print(f"\n{year} already downloaded. Loading cached file.")

        yearly_df = pd.read_parquet(yearly_file)

    else:

        try:

            yearly_df = fetch_weather(year)

            yearly_df.to_parquet(
                yearly_file,
                index=False
            )

            print(f"{year} saved successfully!")

            print("Rows:", len(yearly_df))

            time.sleep(1)

        except Exception as e:

            print(f"\nERROR downloading {year}: {e}")

            print("Stopping so you can resume later.")

            break

    all_years.append(yearly_df)


# ==========================================
# 8. COMBINE ALL DOWNLOADED YEARS
# ==========================================

if all_years:

    historical_weather = pd.concat(
        all_years,
        ignore_index=True
    )

    historical_weather = historical_weather.sort_values(
        ["cell_id", "time"]
    )

    historical_weather.to_parquet(
        FINAL_OUTPUT,
        index=False
    )

    print("\n========== DOWNLOAD SUMMARY ==========")

    print("Downloaded years:", len(all_years))

    print("Total records:", len(historical_weather))

    print("Unique weather cells:",
          historical_weather["cell_id"].nunique())

    print("Date range:",
          historical_weather["time"].min(),
          "to",
          historical_weather["time"].max())

    print("\nMissing values:")

    print(
        historical_weather[HOURLY_VARIABLES]
        .isna()
        .sum()
    )

    print("\nFinal dataset saved at:")

    print(FINAL_OUTPUT)

else:

    print("\nNo weather data downloaded.")