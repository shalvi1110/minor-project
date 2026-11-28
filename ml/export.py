import pandas as pd

# Read the Parquet file
df = pd.read_parquet(
    "data/processed/forecast_ward_features.parquet"
)

# Export to CSV
df.to_csv(
    "data/processed/forecast_ward_features.csv",
    index=False
)

print("Export successful!")
print("Shape:", df.shape)
print("CSV saved successfully.")