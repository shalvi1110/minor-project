"""Pydantic response and request models matching Section 7.1 API contract."""

from typing import Any, Literal
from pydantic import BaseModel, Field


CategoryType = Literal["Low", "Moderate", "High", "Extreme"]


class MapFeatureProperties(BaseModel):
    ward_id: str
    ward_name: str
    risk_score: float
    category: CategoryType
    utci_max: float
    wbgt_max: float
    hi_max: float
    tmax: float


class MapFeature(BaseModel):
    type: Literal["Feature"] = "Feature"
    properties: MapFeatureProperties
    geometry: dict[str, Any]


class RiskMapResponse(BaseModel):
    type: Literal["FeatureCollection"] = "FeatureCollection"
    day: int
    date: str
    issued_at: str
    features: list[MapFeature]


class DayCountItem(BaseModel):
    day: int
    date: str
    Low: int
    Moderate: int
    High: int
    Extreme: int


class TopWardItem(BaseModel):
    ward_id: str
    ward_name: str
    zone: str
    risk_score: float
    category: CategoryType
    utci_max: float
    tmax: float


class SummaryResponse(BaseModel):
    day_counts: list[DayCountItem]
    top_wards: list[TopWardItem]
    issued_at: str
    data_status: Literal["fresh", "stale"]


class WardDemographicsOut(BaseModel):
    population: int
    density_km2: float
    child_share: float
    sc_st_share: float
    illiteracy_share: float
    outdoor_proxy: float
    vulnerability_index: float
    vulnerability_rank: int


class ExcessDeathsRange(BaseModel):
    low: int
    high: int


class WardForecastDay(BaseModel):
    date: str
    lead_days: int
    risk_score: float
    category: CategoryType
    excess_deaths_est: ExcessDeathsRange
    tmax: float
    rh_mean: float
    utci_max: float
    wbgt_max: float
    hi_max: float


class TopFactorItem(BaseModel):
    feature: str
    label: str
    impact: float


class WardDetailResponse(BaseModel):
    ward_id: str
    ward_name: str
    zone: str
    demographics: WardDemographicsOut
    forecast: list[WardForecastDay]
    top_factors: list[TopFactorItem]
    recommendations: list[str]


class WardLookupResponse(BaseModel):
    ward_id: str
    ward_name: str
    zone: str
    lat: float
    lon: float


class WhatIfRequest(BaseModel):
    ward_id: str = Field(default="01")
    temperature: float = Field(ge=0, le=60)
    humidity: float = Field(ge=0, le=100)
    wind_speed: float = Field(default=2.5, ge=0, le=50)
    solar_radiation: float = Field(default=750.0, ge=0, le=1400)
    night_min_temperature: float | None = Field(default=None, ge=0, le=50)
    hot_run: float = Field(default=1.0, ge=0, le=30)


class WhatIfResponse(BaseModel):
    ward_id: str
    ward_name: str
    risk_score: float
    category: CategoryType
    rr_est: float
    excess_deaths_est: ExcessDeathsRange
    utci_max: float
    wbgt_max: float
    hi_max: float
    top_factors: list[TopFactorItem]
    recommendations: list[str]


class AlertOut(BaseModel):
    id: int
    ward_ids: list[str]
    category: str
    channel: str
    language: str
    message: str
    status: Literal["draft", "approved", "sent", "failed"]
    created_by: str | None = None
    approved_by: str | None = None
    created_at: str
    sent_at: str | None = None
    provider_ref: str | None = None


class AlertDraftRequest(BaseModel):
    ward_ids: list[str] = Field(min_length=1)
    level: CategoryType = "High"
    language: Literal["en", "hi", "gu"] = "en"
    channel: Literal["whatsapp", "sms"] = "whatsapp"
    target_date: str | None = None


class AlertSendRequest(BaseModel):
    to_number: str | None = None


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    username: str
    role: str


class ModelCardResponse(BaseModel):
    version: str
    trained_at: str
    features: list[str]
    metrics: dict[str, Any]
    vulnerability_sensitivity_spearman: dict[str, float]
    anchor_checks: dict[str, Any]
    caveats: list[str]


class HealthResponse(BaseModel):
    status: str
    last_ingest: str | None
    data_status: Literal["fresh", "stale"]
    db_connected: bool
    postgis_enabled: bool
    ward_count: int
