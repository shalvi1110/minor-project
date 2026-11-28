"""Pytest suite for thermal indices, ML behaviour, API contracts, offline ingest, and alert state machine."""

import json
import os
from pathlib import Path

os.environ["HEATWATCH_OFFLINE"] = "1"

import geopandas as gpd
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.schemas import (
    AlertOut,
    HealthResponse,
    ModelCardResponse,
    RiskMapResponse,
    SummaryResponse,
    WardDetailResponse,
    WardLookupResponse,
    WhatIfResponse,
)
from backend.app.services.pipeline import run_forecast_pipeline
from ml.predict import _compute_thermal_indices, build_whatif_features, predict_wards

ROOT_DIR = Path(__file__).resolve().parents[2]
WARDS_GEOJSON = ROOT_DIR / "ml" / "data" / "raw" / "Wards.geojson"
CACHED_HOURLY = ROOT_DIR / "ml" / "data" / "processed" / "forecast_hourly.parquet"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _login(client: TestClient, username: str, password: str) -> str:
    resp = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200
    return resp.json()["access_token"]


# ------------------------------------------------------------------
# 1. Thermal indices against known values
# ------------------------------------------------------------------
def test_thermal_indices_known_values():
    utci_val, hi_val, wbgt_val = _compute_thermal_indices(
        temp_c=40.0, rh_pct=30.0, wind_ms=2.0, solar_wm2=800.0
    )
    # At 40 C, 30% RH, 800 W/m2 sun: UTCI > 40 C, HI > 40 C, shade WBGT ~ 30-35 C
    assert 40.0 <= utci_val <= 55.0
    assert 40.0 <= hi_val <= 55.0
    assert 28.0 <= wbgt_val <= 36.0

    # Higher humidity at 40 C must raise both Heat Index and WBGT
    _, hi_humid, wbgt_humid = _compute_thermal_indices(
        temp_c=40.0, rh_pct=70.0, wind_ms=2.0, solar_wm2=800.0
    )
    assert hi_humid > hi_val
    assert wbgt_humid > wbgt_val


# ------------------------------------------------------------------
# 2. ML behaviour tests (monotonicity & vulnerability)
# ------------------------------------------------------------------
def test_ml_behaviour_humidity_hotrun_vulnerability():
    # Same temperature (40 C), higher humidity (70% vs 20%)
    low_rh = build_whatif_features("01", max_temperature=40.0, avg_humidity=20.0, hot_run=1.0)
    high_rh = build_whatif_features("01", max_temperature=40.0, avg_humidity=70.0, hot_run=1.0)
    s_low_rh = predict_wards(low_rh).iloc[0]["risk_score"]
    s_high_rh = predict_wards(high_rh).iloc[0]["risk_score"]
    assert s_high_rh >= s_low_rh

    # One more consecutive hot day does not lower score
    hot1 = build_whatif_features("01", max_temperature=41.0, avg_humidity=35.0, hot_run=1.0)
    hot2 = build_whatif_features("01", max_temperature=41.0, avg_humidity=35.0, hot_run=2.0)
    assert predict_wards(hot2).iloc[0]["risk_score"] >= predict_wards(hot1).iloc[0]["risk_score"]

    # More vulnerable ward never scores lower than less vulnerable ward under identical weather
    vuln = pd.read_csv(ROOT_DIR / "ml" / "data" / "processed" / "ward_vulnerability.csv")
    vuln["ward_id"] = vuln["ward_id"].astype(str).str.zfill(2)
    most_vuln_wid = vuln.sort_values("vulnerability_index", ascending=False).iloc[0]["ward_id"]
    least_vuln_wid = vuln.sort_values("vulnerability_index", ascending=True).iloc[0]["ward_id"]

    f_most = build_whatif_features(most_vuln_wid, max_temperature=41.0, avg_humidity=35.0)
    f_least = build_whatif_features(least_vuln_wid, max_temperature=41.0, avg_humidity=35.0)
    assert predict_wards(f_most).iloc[0]["risk_score"] >= predict_wards(f_least).iloc[0]["risk_score"]


# ------------------------------------------------------------------
# 3. Ward lookup for three known points
# ------------------------------------------------------------------
def test_ward_lookup_three_known_points(client: TestClient):
    gdf = gpd.read_file(WARDS_GEOJSON).to_crs(epsg=4326)
    samples = gdf.iloc[[0, 20, 47]]
    for _, row in samples.iterrows():
        expected_wid = str(row["Name"]).strip().split(" ", 1)[0].zfill(2)
        pt = row["geometry"].representative_point()
        resp = client.get(f"/api/v1/wards/lookup?lat={pt.y}&lon={pt.x}")
        assert resp.status_code == 200
        parsed = WardLookupResponse(**resp.json())
        assert parsed.ward_id == expected_wid


# ------------------------------------------------------------------
# 4. Endpoint schema contract tests
# ------------------------------------------------------------------
def test_endpoints_match_pydantic_schemas(client: TestClient):
    r_health = client.get("/health")
    assert r_health.status_code == 200
    HealthResponse(**r_health.json())

    r_map = client.get("/api/v1/risk/map?day=0")
    assert r_map.status_code == 200
    m = RiskMapResponse(**r_map.json())
    assert len(m.features) == 48

    r_sum = client.get("/api/v1/summary")
    assert r_sum.status_code == 200
    s = SummaryResponse(**r_sum.json())
    assert len(s.day_counts) == 5
    assert len(s.top_wards) == 10

    r_ward = client.get("/api/v1/wards/01")
    assert r_ward.status_code == 200
    w = WardDetailResponse(**r_ward.json())
    assert w.ward_id == "01"
    assert len(w.forecast) == 5

    r_whatif = client.post(
        "/api/v1/whatif",
        json={"ward_id": "01", "temperature": 42.0, "humidity": 50.0},
    )
    assert r_whatif.status_code == 200
    WhatIfResponse(**r_whatif.json())

    r_replay = client.get("/api/v1/replay?event=may-2010&date=2010-05-20")
    assert r_replay.status_code == 200
    rep = RiskMapResponse(**r_replay.json())
    assert len(rep.features) == 48

    r_model = client.get("/api/v1/model")
    assert r_model.status_code == 200
    ModelCardResponse(**r_model.json())


# ------------------------------------------------------------------
# 5. Ingest runs against recorded fixture (no live network)
# ------------------------------------------------------------------
def test_ingest_runs_against_fixture():
    fixture_df = pd.read_parquet(CACHED_HOURLY)
    result = run_forecast_pipeline(use_network=False, hourly_override=fixture_df)
    assert result["status"] in {"fresh", "stale"}
    assert int(result["records"]) == 240


# ------------------------------------------------------------------
# 6. Alert state machine rejects send-before-approve & enforces roles
# ------------------------------------------------------------------
def test_alert_state_machine_and_rbac(client: TestClient):
    viewer_token = _login(client, "viewer", "viewer123")
    approver_token = _login(client, "approver", "approver123")

    # Viewer can draft
    r_draft = client.post(
        "/api/v1/alerts/draft",
        json={"ward_ids": ["01", "02"], "level": "High", "language": "hi"},
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert r_draft.status_code == 200
    alert = AlertOut(**r_draft.json())
    assert alert.status == "draft"

    # Viewer cannot approve or send
    r_viewer_approve = client.post(
        f"/api/v1/alerts/{alert.id}/approve",
        headers={"Authorization": f"Bearer {viewer_token}"},
    )
    assert r_viewer_approve.status_code == 403

    # Approver cannot send before approve
    r_send_early = client.post(
        f"/api/v1/alerts/{alert.id}/send",
        headers={"Authorization": f"Bearer {approver_token}"},
    )
    assert r_send_early.status_code == 400

    # Approver approves, then sends (DRY_RUN)
    r_approve = client.post(
        f"/api/v1/alerts/{alert.id}/approve",
        headers={"Authorization": f"Bearer {approver_token}"},
    )
    assert r_approve.status_code == 200
    assert r_approve.json()["status"] == "approved"

    r_send = client.post(
        f"/api/v1/alerts/{alert.id}/send",
        headers={"Authorization": f"Bearer {approver_token}"},
    )
    assert r_send.status_code == 200
    sent_alert = AlertOut(**r_send.json())
    assert sent_alert.status == "sent"
    assert sent_alert.provider_ref is not None
