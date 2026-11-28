import pandas as pd
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

FILE = BASE_DIR / "processed" / "daily_ward_features.parquet"

df = pd.read_parquet(FILE)

df["date"] = pd.to_datetime(df["date"])

print("\n1. RECORDS PER WARD")

print(
    df.groupby("ward_name")
    .size()
    .describe()
)

print("\n2. UNIQUE WEATHER CELLS")

print(df["cell_id"].nunique())

print("\n3. DUPLICATE WARD-DATE RECORDS")

print(
    df.duplicated(
        subset=["ward_id", "date"]
    ).sum()
)

print("\n4. HOT RUN DISTRIBUTION")

print(df["hot_run"].describe())

print("\n5. MAXIMUM UTCI DISTRIBUTION")

print(df["max_utci"].describe())

print("\n6. DATE COVERAGE")

print("Start:", df["date"].min())
print("End:", df["date"].max())

print("\n7. SAMPLE SUMMER RECORDS")

print(
    df[df["date"].dt.month.isin([4, 5, 6])]
    [["ward_name", "date", "max_temperature",
      "max_utci", "hot_run"]]
    .head(10)
)