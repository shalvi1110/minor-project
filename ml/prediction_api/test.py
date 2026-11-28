import requests
import pandas as pd

# Load one actual record from our training dataset
DATA_PATH = "../data/processed/heatguard_train.parquet"

df = pd.read_parquet(DATA_PATH)

# Select one record
sample = df.iloc[0]

# Features expected by our model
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

# Prepare request
payload = {
    feature: float(sample[feature])
    for feature in FEATURES
}

# Send request to FastAPI
response = requests.post(
    "http://127.0.0.1:8000/predict",
    json=payload
)

print("Status Code:", response.status_code)
print("API Response:", response.json())

# Display original information for comparison
print("\nOriginal Record:")
print("Ward:", sample["ward_name"])
print("Date:", sample["date"])
print("Actual Risk Score:", sample["heat_health_risk_score"])