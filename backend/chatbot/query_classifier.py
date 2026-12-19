"""Intelligent 10-intent query classifier and entity extractor."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from backend.chatbot.ward_retriever import resolve_ward_ids

INTENTS = (
    "WEATHER_QUERY",
    "WARD_RISK_QUERY",
    "FIVE_DAY_FORECAST_QUERY",
    "FUTURE_RISK_QUERY",
    "MULTI_WARD_COMPARISON",
    "RISK_EXPLANATION_QUERY",
    "PREVENTIVE_MEASURES_QUERY",
    "EMERGENCY_HEALTH_QUERY",
    "AUTHORITY_ACTION_QUERY",
    "GENERAL_QUERY",
)


@dataclass
class ClassifiedQuery:
    intent: str
    ward_ids: list[str] = field(default_factory=list)
    invalid_wards: list[str] = field(default_factory=list)
    day_index: int = 0
    is_followup: bool = False
    used_memory_ward: bool = False


def _detect_day_index(text: str, default_day: int = 0) -> tuple[int, bool]:
    low = text.lower()
    if "tomorrow" in low or "day 2" in low or "next day" in low:
        return 1, True
    if "day after tomorrow" in low or "day 3" in low:
        return 2, True
    if "day 4" in low:
        return 3, True
    if "day 5" in low:
        return 4, True
    if "today" in low or "current" in low or "now" in low or "day 1" in low:
        return 0, True
    return default_day, False


def classify_query(
    message: str,
    explicit_ward_id: str | None = None,
    last_ward_id: str | None = None,
    last_intent: str | None = None,
    last_day: int = 0,
) -> ClassifiedQuery:
    """Classify user query into one of 10 HeatWatch intents and resolve entities."""
    low = message.lower().strip()
    ward_ids, invalid_wards = resolve_ward_ids(message, explicit_ward_id=explicit_ward_id)
    day_index, explicit_day = _detect_day_index(low, default_day=0)

    is_followup = False
    used_memory_ward = False

    # Short contextual follow-ups
    if len(low.split()) <= 5 and any(
        kw in low for kw in ("why", "why?", "what about", "tomorrow", "and ", "explain", "forecast", "precautions")
    ):
        is_followup = True

    # Apply memory ward if user didn't mention one and it's a ward-specific follow-up
    if not ward_ids and not invalid_wards and last_ward_id:
        if is_followup or any(p in low for p in ("my ward", "this ward", "that ward", "it ", "there", "tomorrow")):
            ward_ids = [last_ward_id]
            used_memory_ward = True

    # Emergency / medical symptoms always take priority
    if any(
        kw in low
        for kw in (
            "heatstroke",
            "heat stroke",
            "heat exhaustion",
            "faint",
            "unconscious",
            "dizzy",
            "vomiting",
            "dehydration",
            "first aid",
            "emergency",
            "ambulance",
            "hospital",
            "symptom",
            "cramps",
        )
    ):
        return ClassifiedQuery("EMERGENCY_HEALTH_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Authority / municipal action questions
    if any(
        kw in low
        for kw in (
            "authority",
            "authorities",
            "municipality",
            "amc",
            "official",
            "cooling centre",
            "cooling center",
            "preparedness",
            "response protocol",
            "action plan",
            "what should a ward",
            "ward officer",
        )
    ):
        return ClassifiedQuery("AUTHORITY_ACTION_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Preventive measures / citizen guidance
    if any(
        kw in low
        for kw in (
            "precaution",
            "prevent",
            "safety",
            "advice",
            "protect",
            "hydrate",
            "hydration",
            "outdoor worker",
            "school",
            "elderly",
            "children",
            "what should residents",
            "tips",
            "guideline",
            "do and don",
        )
    ):
        return ClassifiedQuery("PREVENTIVE_MEASURES_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Risk explanation / SHAP drivers (including short "why?")
    if (
        any(kw in low for kw in ("why", "factor", "reason", "cause", "contribut", "driver", "shap", "explain"))
        and not (len(ward_ids) >= 2 and ("higher" in low or "compare" in low or "vs" in low))
    ):
        if len(ward_ids) >= 2:
            return ClassifiedQuery("MULTI_WARD_COMPARISON", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)
        return ClassifiedQuery("RISK_EXPLANATION_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Multi-ward comparison or city-wide ranking ("which wards...")
    if (
        len(ward_ids) >= 2
        or any(
            kw in low
            for kw in (
                "which wards",
                "top wards",
                "highest risk wards",
                "compare",
                "immediate attention",
                "need attention",
                "critical wards",
                "extreme wards",
                "most at risk",
                "most vulnerable",
                "worst wards",
            )
        )
    ):
        return ClassifiedQuery("MULTI_WARD_COMPARISON", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Five-day forecast or beyond-5-day projection
    if any(
        kw in low
        for kw in (
            "after 5 day",
            "after five day",
            "beyond 5",
            "beyond five",
            "next week",
            "day 6",
            "day 7",
            "next 7",
            "next 10",
            "next month",
            "long term",
            "five day",
            "5 day",
            "5-day",
            "next five",
            "next 5",
            "week",
            "outlook",
            "return to normal",
            "trend",
            "forecast",
            "future",
        )
    ):
        return ClassifiedQuery("FIVE_DAY_FORECAST_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Future risk (tomorrow / increasing / decreasing)
    if any(
        kw in low
        for kw in (
            "tomorrow",
            "increase",
            "decrease",
            "rise",
            "drop",
            "get hotter",
            "next day",
            "upcoming",
            "will the heat",
            "will ward",
            "day after",
        )
    ):
        return ClassifiedQuery("FUTURE_RISK_QUERY", ward_ids, invalid_wards, day_index if explicit_day else 1, is_followup, used_memory_ward)

    # Current weather parameters
    if any(
        kw in low
        for kw in (
            "weather",
            "temperature",
            "humidity",
            "wind",
            "utci",
            "wbgt",
            "heat index",
            "feels like",
            "how hot",
            "temp",
        )
    ):
        return ClassifiedQuery("WEATHER_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Ward risk query
    if ward_ids or invalid_wards or any(kw in low for kw in ("risk", "score", "extreme heat", "critical", "moderate", "high heat")):
        return ClassifiedQuery("WARD_RISK_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)

    # Preserve follow-up context if message is vague
    if is_followup and last_intent:
        return ClassifiedQuery(last_intent, ward_ids, invalid_wards, day_index or last_day, True, used_memory_ward)

    return ClassifiedQuery("GENERAL_QUERY", ward_ids, invalid_wards, day_index, is_followup, used_memory_ward)
