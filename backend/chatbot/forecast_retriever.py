"""Structured forecast, risk explanation, and multi-ward comparison retriever."""

from __future__ import annotations

from typing import Any

from backend.app.services.store import store


def analyze_trend(forecast: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute highest-risk day, risk direction, and extreme-heat days from a 5-day forecast."""
    if not forecast:
        return {
            "trend": "unavailable",
            "highest_risk_day": None,
            "extreme_days": [],
            "high_days": [],
            "delta_day0_to_max": 0.0,
        }

    scores = [float(d.get("risk_score", 0.0)) for d in forecast]
    highest = max(forecast, key=lambda d: float(d.get("risk_score", 0.0)))
    extreme_days = [d for d in forecast if d.get("category") == "Extreme"]
    high_days = [d for d in forecast if d.get("category") == "High"]

    delta_end = scores[-1] - scores[0]
    delta_next = (scores[1] - scores[0]) if len(scores) > 1 else 0.0
    if delta_end >= 4.0 or (len(scores) > 1 and max(scores[1:]) - scores[0] >= 6.0 and delta_next >= 0):
        trend = "increasing"
    elif delta_end <= -4.0:
        trend = "decreasing"
    else:
        trend = "relatively stable"

    return {
        "trend": trend,
        "highest_risk_day": highest,
        "extreme_days": extreme_days,
        "high_days": high_days,
        "delta_day0_to_max": round(float(highest["risk_score"]) - scores[0], 2),
        "delta_today_to_tomorrow": round(delta_next, 2),
    }


def project_beyond_5_days(forecast: list[dict[str, Any]], extra_days: int = 2) -> list[dict[str, Any]]:
    """Indicative trend extrapolation for Days 6-7 beyond the 5-day Open-Meteo ML window.

    Clearly labeled as low-confidence linear extrapolation (NOT a live weather forecast).
    """
    if len(forecast) < 2:
        return []
    from datetime import datetime, timedelta
    from ml.predict import score_to_category

    recent = forecast[-3:] if len(forecast) >= 3 else forecast
    # Average daily slope across recent days, damped by 0.6 to avoid runaway extrapolation
    raw_slope = (float(recent[-1]["risk_score"]) - float(recent[0]["risk_score"])) / max(1, len(recent) - 1)
    damped_slope = max(-5.0, min(5.0, raw_slope * 0.6))
    last_score = float(forecast[-1]["risk_score"])
    try:
        last_dt = datetime.strptime(str(forecast[-1]["date"])[:10], "%Y-%m-%d")
    except ValueError:
        return []

    projections: list[dict[str, Any]] = []
    for k in range(1, extra_days + 1):
        proj_score = round(max(0.0, min(100.0, last_score + damped_slope * k)), 1)
        band = 4.0 + (k * 2.5)
        low_s = round(max(0.0, proj_score - band), 1)
        high_s = round(min(100.0, proj_score + band), 1)
        projections.append(
            {
                "day_number": len(forecast) + k,
                "date": (last_dt + timedelta(days=k)).strftime("%Y-%m-%d"),
                "projected_risk_score": proj_score,
                "uncertainty_range": {"low": low_s, "high": high_s},
                "category": score_to_category(proj_score),
                "confidence": "low (trend extrapolation)",
            }
        )
    return projections


def get_ward_risk_bundle(ward_id: str) -> dict[str, Any] | None:
    """Return full ward detail, 5-day forecast, trend analysis, SHAP factors, and timestamp."""
    detail = store.get_ward_detail(ward_id)
    if not detail:
        return None
    forecast = detail.get("forecast") or []
    trend_info = analyze_trend(forecast)
    summary = store.get_summary()
    return {
        "ward_id": detail["ward_id"],
        "ward_name": detail["ward_name"],
        "zone": detail["zone"],
        "demographics": detail["demographics"],
        "forecast": forecast,
        "trend": trend_info,
        "top_factors": detail.get("top_factors") or [],
        "recommendations": detail.get("recommendations") or [],
        "issued_at": summary.get("issued_at") or store.last_ingest,
        "data_status": summary.get("data_status", store.data_status),
    }


def get_ranked_wards_for_day(day: int = 0, limit: int = 10) -> dict[str, Any]:
    """Return all wards ranked by predicted risk score for a specific forecast day (0-4)."""
    d = max(0, min(4, int(day)))
    rm = store.get_risk_map(day=d)
    summary = store.get_summary()
    features = rm.get("features") or []
    ranked = sorted(
        (f["properties"] for f in features),
        key=lambda p: float(p.get("risk_score", 0.0)),
        reverse=True,
    )
    high_or_extreme = [p for p in ranked if p.get("category") in {"High", "Extreme"}]
    return {
        "day": d,
        "date": rm.get("date", ""),
        "issued_at": rm.get("issued_at") or summary.get("issued_at"),
        "data_status": summary.get("data_status", store.data_status),
        "total_wards": len(ranked),
        "high_or_extreme_count": len(high_or_extreme),
        "top_wards": ranked[:limit],
        "day_counts": summary.get("day_counts", []),
    }


def compare_wards(ward_ids: list[str], day: int = 0) -> list[dict[str, Any]]:
    """Return side-by-side metrics for two or more wards on a forecast day."""
    rows: list[dict[str, Any]] = []
    for wid in ward_ids:
        bundle = get_ward_risk_bundle(wid)
        if not bundle:
            continue
        fc = bundle["forecast"]
        f = fc[min(day, len(fc) - 1)] if fc else {}
        rows.append(
            {
                "ward_id": bundle["ward_id"],
                "ward_name": bundle["ward_name"],
                "zone": bundle["zone"],
                "risk_score": f.get("risk_score"),
                "category": f.get("category"),
                "tmax": f.get("tmax"),
                "utci_max": f.get("utci_max"),
                "wbgt_max": f.get("wbgt_max"),
                "hi_max": f.get("hi_max"),
                "vulnerability_index": bundle["demographics"].get("vulnerability_index"),
                "vulnerability_rank": bundle["demographics"].get("vulnerability_rank"),
                "top_factors": bundle["top_factors"][:3],
                "date": f.get("date"),
            }
        )
    return sorted(rows, key=lambda r: float(r["risk_score"] or 0.0), reverse=True)
