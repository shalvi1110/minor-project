"""Structured weather retriever using existing PostgreSQL store with parquet fallback."""

from __future__ import annotations

from typing import Any

from backend.app.services.store import store


def get_ward_weather(ward_id: str, day_index: int = 0) -> dict[str, Any] | None:
    """Return latest forecast/observed weather parameters for a ward and day offset (0-4)."""
    detail = store.get_ward_detail(ward_id)
    if not detail:
        return None

    forecast = detail.get("forecast") or []
    if not forecast:
        return {
            "ward_id": detail["ward_id"],
            "ward_name": detail["ward_name"],
            "zone": detail["zone"],
            "available": False,
            "data_status": store.data_status,
            "issued_at": store.last_ingest,
        }

    idx = max(0, min(len(forecast) - 1, int(day_index)))
    f = forecast[idx]
    return {
        "ward_id": detail["ward_id"],
        "ward_name": detail["ward_name"],
        "zone": detail["zone"],
        "available": True,
        "kind": "forecast",
        "date": f["date"],
        "lead_days": f["lead_days"],
        "tmax": f["tmax"],
        "rh_mean": f["rh_mean"],
        "utci_max": f["utci_max"],
        "wbgt_max": f["wbgt_max"],
        "hi_max": f["hi_max"],
        "risk_score": f["risk_score"],
        "category": f["category"],
        "data_status": store.data_status,
        "issued_at": store.last_ingest,
        "note": (
            "Wind speed, solar radiation, and nighttime minimum temperature are processed "
            "inside the pipeline to compute UTCI/WBGT/Heat Index; API serves daily summary fields."
        ),
    }
