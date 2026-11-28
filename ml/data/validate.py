import pandas as pd
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

FILE = BASE_DIR / "processed" / "thermal_hourly_2010_2025.parquet"

df = pd.read_parquet(FILE)

df["time"] = pd.to_datetime(df["time"])

df["month"] = df["time"].dt.month

df["hour"] = df["time"].dt.hour

# Seasonal comparison
print("\nMONTHLY THERMAL SUMMARY")

monthly = df.groupby("month")[
    ["temperature_2m", "utci", "heat_index", "wbgt_shade_est"]
].mean()

print(monthly.round(2))


# Summer comparison
print("\nSUMMER THERMAL SUMMARY (APRIL-JUNE)")

summer = df[df["month"].isin([4, 5, 6])]

print(
    summer[
        ["temperature_2m", "utci", "heat_index", "wbgt_shade_est"]
    ].mean().round(2)
)


# Winter comparison
print("\nWINTER THERMAL SUMMARY (DECEMBER-FEBRUARY)")

winter = df[df["month"].isin([12, 1, 2])]

print(
    winter[
        ["temperature_2m", "utci", "heat_index", "wbgt_shade_est"]
    ].mean().round(2)
)


# Hourly comparison
print("\nHOURLY UTCI PROFILE")

hourly = df.groupby("hour")["utci"].mean()

print(hourly.round(2))


# Weather cell comparison
print("\nWEATHER CELL COMPARISON")

cells = df.groupby("cell_id")[
    ["temperature_2m", "utci", "heat_index"]
].mean()

print(cells.round(2))