"""Pytest suite covering all 13 HeatWatch AI Conversational Assistant scenarios."""

import os

os.environ["HEATWATCH_OFFLINE"] = "1"

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _ask(client: TestClient, message: str, session_id: str = "test-session"):
    resp = client.post(
        "/api/chatbot/chat",
        json={"message": message, "session_id": session_id},
    )
    assert resp.status_code == 200
    return resp.json()


def test_chatbot_health_and_ingest(client: TestClient):
    ing = client.post("/api/chatbot/ingest")
    assert ing.status_code == 200
    ing_data = ing.json()
    assert ing_data["documents_loaded"] >= 4
    assert ing_data["chunks_indexed"] >= 4

    h = client.get("/api/chatbot/health")
    assert h.status_code == 200
    data = h.json()
    assert data["status"] == "ok"
    assert data["vector_store"]["ready"] is True


def test_current_weather_and_risk_valid_ward(client: TestClient):
    w = _ask(client, "What are the current weather conditions in Ward 12?", "s1")
    assert w["intent"] == "WEATHER_QUERY"
    assert w["ward_data"]["ward_id"] == "12"
    assert "°C" in w["answer"]

    r = _ask(client, "What is the current heat risk in Ward 12?", "s1")
    assert r["intent"] == "WARD_RISK_QUERY"
    assert r["ward_data"]["ward_id"] == "12"
    assert r["risk_category"] in {"Low", "Moderate", "High", "Extreme"}


def test_five_day_forecast_and_future_trend(client: TestClient):
    fc = _ask(client, "What is the predicted heat risk for the next five days in Ward 12?", "s2")
    assert fc["intent"] == "FIVE_DAY_FORECAST_QUERY"
    assert len(fc["forecast"]) == 5

    tr = _ask(client, "Will the heat risk increase tomorrow in Ward 12?", "s2")
    assert tr["intent"] == "FUTURE_RISK_QUERY"
    assert tr["ward_data"]["ward_id"] == "12"


def test_preventive_and_heatstroke_rag(client: TestClient):
    prev = _ask(client, "What preventive measures should residents take during extreme heat?", "s3")
    assert prev["intent"] == "PREVENTIVE_MEASURES_QUERY"
    assert len(prev["sources"]) >= 1

    em = _ask(client, "Someone has heatstroke symptoms and fainting, what first aid should I do?", "s3")
    assert em["intent"] == "EMERGENCY_HEALTH_QUERY"
    assert "108" in em["answer"]
    assert len(em["sources"]) >= 1


def test_ward_comparison_and_authority_action(client: TestClient):
    cmp_res = _ask(client, "Explain why Ward 8 has a higher heat-health risk than Ward 10.", "s4")
    assert cmp_res["intent"] == "MULTI_WARD_COMPARISON"
    assert len(cmp_res["comparison"]) == 2

    ranked = _ask(client, "Which wards need immediate attention tomorrow?", "s4")
    assert ranked["intent"] == "MULTI_WARD_COMPARISON"
    assert len(ranked["comparison"]) >= 1

    auth = _ask(client, "What should a ward authority do when the risk score becomes critical?", "s4")
    assert auth["intent"] == "AUTHORITY_ACTION_QUERY"
    assert len(auth["recommendations"]) >= 1
    assert len(auth["sources"]) >= 1


def test_invalid_ward_and_followup_memory(client: TestClient):
    inv = _ask(client, "What is the heat risk in Ward 99?", "s5")
    assert "48" in inv["answer"]
    assert inv["ward_data"] == {}

    # Conversational follow-up: Ward 12 -> tomorrow -> why?
    f1 = _ask(client, "What is the risk in Ward 12?", "s-mem")
    assert f1["ward_data"]["ward_id"] == "12"

    f2 = _ask(client, "What about tomorrow?", "s-mem")
    assert f2["ward_data"]["ward_id"] == "12"

    f3 = _ask(client, "Why?", "s-mem")
    assert f3["intent"] == "RISK_EXPLANATION_QUERY"
    assert f3["ward_data"]["ward_id"] == "12"

    clr = client.delete("/api/chatbot/session/s-mem")
    assert clr.status_code == 200
    assert clr.json()["cleared"] is True


def test_out_of_scope_query(client: TestClient):
    oos = _ask(client, "Who won the football world cup in 1998?", "s6")
    assert oos["intent"] == "GENERAL_QUERY"
    assert oos["ward_data"] == {}
