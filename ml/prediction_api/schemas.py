from pydantic import BaseModel, Field, ConfigDict


class PredictionInput(BaseModel):

    model_config = ConfigDict(extra="forbid")

    max_temperature: float
    min_temperature: float
    avg_humidity: float = Field(ge=0, le=100)
    avg_wind_speed: float = Field(ge=0)

    max_utci: float
    max_heat_index: float
    max_wbgt: float
    max_solar_radiation: float = Field(ge=0)

    night_min_temperature: float
    utci_3d_mean: float
    hot_run: float = Field(ge=0)

    doy_sin: float = Field(ge=-1, le=1)
    doy_cos: float = Field(ge=-1, le=1)

    temperature_rr: float = Field(ge=1)
    night_heat_flag: int = Field(ge=0, le=1)
    night_heat_excess: float = Field(ge=0)
    extreme_heat_night: int = Field(ge=0, le=1)
    consecutive_hot_nights: float = Field(ge=0)

    population: float = Field(ge=0)
    children_0_6: float = Field(ge=0)
    child_share: float = Field(ge=0, le=1)
    sc_share: float = Field(ge=0, le=1)
    st_share: float = Field(ge=0, le=1)
    sc_st_share: float = Field(ge=0, le=1)
    literacy_rate: float = Field(ge=0, le=100)
    households: float = Field(ge=0)
    area_km2: float = Field(gt=0)
    density_km2: float = Field(ge=0)
    outdoor_worker_proxy: float = Field(ge=0, le=1)
    pop_2021_est: float = Field(ge=0)


class PredictionResponse(BaseModel):

    risk_score: float
    risk_category: str


class BatchPredictionInput(BaseModel):

    predictions: list[PredictionInput] = Field(
        min_length=1,
        max_length=500
    )


class BatchPredictionResponse(BaseModel):

    results: list[PredictionResponse]