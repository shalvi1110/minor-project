import geopandas as gpd
import pandas as pd
from pathlib import Path

# ==========================================
# 1. DEFINE PATHS
# ==========================================

# Directory containing this Python file
BASE_DIR = Path(__file__).resolve().parent

# Input GeoJSON
GEOJSON_PATH = BASE_DIR / "raw" / "Wards.geojson"

# Output directory
OUTPUT_DIR = BASE_DIR / "processed"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


# ==========================================
# 2. LOAD GEOJSON
# ==========================================

print("Loading Ahmedabad ward boundaries...")

wards = gpd.read_file(GEOJSON_PATH)

print("Columns:", wards.columns.tolist())
print("Total wards:", len(wards))

if wards.crs is None:
    raise ValueError("GeoJSON has no CRS information.")

if wards.geometry.isna().any():
    raise ValueError("Some wards have missing geometries.")


# ==========================================
# 3. CALCULATE CENTROIDS
# ==========================================

print("\nCalculating ward centroids...")

# Project to UTM Zone 43N
wards_projected = wards.to_crs("EPSG:32643")

# Calculate centroids
centroids = wards_projected.geometry.centroid

# Convert back to WGS84
centroids = gpd.GeoSeries(
    centroids,
    crs="EPSG:32643"
).to_crs("EPSG:4326")

wards["longitude"] = centroids.x
wards["latitude"] = centroids.y


# ==========================================
# 4. EXTRACT WARD ID AND NAME
# ==========================================

# Example Name: 01 GOTA

wards["ward_id"] = (
    wards["Name"]
    .astype(str)
    .str.extract(r"^(\d+)")
)

wards["ward_name"] = (
    wards["Name"]
    .astype(str)
    .str.replace(r"^\d+\s*", "", regex=True)
    .str.strip()
)

# Standardize IDs
wards["ward_id"] = wards["ward_id"].str.zfill(2)

# Validate
if wards["ward_id"].isna().any():
    raise ValueError("Some ward IDs could not be extracted.")

if wards["ward_id"].duplicated().any():
    raise ValueError("Duplicate ward IDs found.")


# ==========================================
# 5. SAVE WARD COORDINATES
# ==========================================

ward_coordinates = wards[
    [
        "ward_id",
        "ward_name",
        "latitude",
        "longitude"
    ]
].copy()

ward_coordinates.to_csv(
    OUTPUT_DIR / "ward_coordinates.csv",
    index=False
)

print("\nWard coordinates saved successfully!")


# ==========================================
# 6. GENERATE UNIQUE WEATHER CELLS
# ==========================================

print("\nGenerating unique weather cells...")

# Round coordinates to one decimal place
ward_coordinates["weather_lat"] = (
    ward_coordinates["latitude"].round(1)
)

ward_coordinates["weather_lon"] = (
    ward_coordinates["longitude"].round(1)
)

# Find unique coordinate pairs
weather_cells = (
    ward_coordinates[
        ["weather_lat", "weather_lon"]
    ]
    .drop_duplicates()
    .reset_index(drop=True)
)

# Assign cell IDs
weather_cells["cell_id"] = [
    f"{i:02d}" for i in range(1, len(weather_cells) + 1)
]


# ==========================================
# 7. CREATE WARD-WEATHER MAPPING
# ==========================================

ward_mapping = ward_coordinates.merge(
    weather_cells,
    on=["weather_lat", "weather_lon"],
    how="left",
    validate="many_to_one"
)

ward_mapping = ward_mapping[
    [
        "ward_id",
        "ward_name",
        "cell_id",
        "weather_lat",
        "weather_lon"
    ]
]


# ==========================================
# 8. SAVE WEATHER CELLS
# ==========================================

weather_cells.to_csv(
    OUTPUT_DIR / "weather_cells.csv",
    index=False
)

ward_mapping.to_csv(
    OUTPUT_DIR / "ward_weather_mapping.csv",
    index=False
)


# ==========================================
# 9. FINAL VALIDATION
# ==========================================

print("\n========== FINAL SUMMARY ==========")

print("Total wards:", len(ward_coordinates))

print("Unique weather cells:", len(weather_cells))

print(
    "Unmapped wards:",
    ward_mapping["cell_id"].isna().sum()
)

print("\nFirst 5 ward coordinates:")
print(ward_coordinates.head())

print("\nWeather cells:")
print(weather_cells)

print("\nAll files saved successfully!")

print("\nOutput location:", OUTPUT_DIR)
