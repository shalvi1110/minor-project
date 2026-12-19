"""Main orchestrator for HeatWatch Hybrid RAG Conversational Assistant."""

from __future__ import annotations

import json
from typing import Any

from backend.app.services.advice import get_recommendations
from backend.app.services.store import store
from backend.chatbot.conversation_memory import conversation_memory
from backend.chatbot.forecast_retriever import (
    compare_wards,
    get_ranked_wards_for_day,
    get_ward_risk_bundle,
    project_beyond_5_days,
)
from backend.chatbot.query_classifier import classify_query
from backend.chatbot.rag_pipeline import rag_pipeline
from backend.chatbot.response_generator import response_generator
from backend.chatbot.weather_retriever import get_ward_weather


def _format_rag_sources(chunks: list[Any]) -> tuple[str, list[dict[str, Any]]]:
    context_blocks: list[str] = []
    sources: list[dict[str, Any]] = []
    seen: set[str] = set()
    for ch in chunks:
        meta = ch.metadata or {}
        doc_name = str(meta.get("document_name", "knowledge_base"))
        context_blocks.append(f"[{doc_name} | score={ch.score}]\n{ch.text}")
        key = f"{doc_name}:{meta.get('page_number', 1)}"
        if key not in seen:
            seen.add(key)
            sources.append(
                {
                    "document_name": doc_name,
                    "source_url": meta.get("source_url", ""),
                    "category": meta.get("category", "guidance"),
                    "page_number": meta.get("page_number", 1),
                    "publication_date": meta.get("publication_date", ""),
                    "relevance_score": ch.score,
                }
            )
    return "\n\n".join(context_blocks), sources


def _clean_excerpt(text: str, max_len: int = 420) -> str:
    txt = " ".join(text.split())
    if len(txt) <= max_len:
        return txt
    cut = txt[:max_len].rsplit(" ", 1)[0]
    return cut + "..."


def process_chat(
    message: str,
    session_id: str = "default",
    ward_id: str | None = None,
) -> dict[str, Any]:
    """Process a user query end-to-end with hybrid structured + RAG retrieval."""
    clean_msg = (message or "").strip()
    if not clean_msg:
        return {
            "answer": "Please enter a question about Ahmedabad's ward heat risk, weather forecast, or heat-safety precautions.",
            "intent": "GENERAL_QUERY",
            "sources": [],
            "ward_data": {},
            "forecast": [],
            "comparison": [],
            "recommendations": [],
            "risk_category": None,
            "timestamp": store.last_ingest,
            "provider": "grounded-synthesizer",
        }

    session = conversation_memory.get(session_id)
    classified = classify_query(
        clean_msg,
        explicit_ward_id=ward_id,
        last_ward_id=session.last_ward_id,
        last_intent=session.last_intent,
        last_day=session.last_day,
    )

    intent = classified.intent
    timestamp = store.last_ingest
    data_status = store.data_status
    ward_data: dict[str, Any] = {}
    forecast: list[dict[str, Any]] = []
    comparison: list[dict[str, Any]] = []
    recommendations: list[str] = []
    risk_category: str | None = None
    structured_context = ""
    rag_context = ""
    sources: list[dict[str, Any]] = []
    fallback_answer = ""

    # Guardrail: Invalid ward number explicitly requested
    if classified.invalid_wards and not classified.ward_ids:
        bad = ", ".join(classified.invalid_wards)
        answer = (
            f"I could not find Ward {bad}. Ahmedabad has 48 AMC wards numbered 01 to 48. "
            "Please provide a valid ward number (e.g., Ward 01 for Gota or Ward 12 for Naroda) or a valid ward name."
        )
        session.add_turn("user", clean_msg)
        session.add_turn("assistant", answer)
        return {
            "answer": answer,
            "intent": intent,
            "sources": [],
            "ward_data": {},
            "forecast": [],
            "comparison": [],
            "recommendations": [],
            "risk_category": None,
            "timestamp": timestamp,
            "provider": "validation-guard",
        }

    # --- Structured retrieval paths ---
    if intent == "EMERGENCY_HEALTH_QUERY":
        chunks = rag_pipeline.retrieve(clean_msg + " heatstroke first aid symptoms emergency", top_k=4)
        rag_context, sources = _format_rag_sources(chunks)
        recommendations = [
            "Move the person to a cool, shaded place immediately.",
            "Cool the body with wet cloths, fanning, and cold compresses on neck, armpits, and groin.",
            "For suspected heatstroke (confusion, fainting, hot dry skin, seizures), call emergency services (108) immediately.",
        ]
        snippets = "\n".join(f"- {_clean_excerpt(c.text, 280)}" for c in chunks[:2])
        fallback_answer = (
            "**If someone shows severe heatstroke symptoms (confusion, fainting, hot/dry skin, vomiting, or seizures), "
            "seek emergency medical care immediately (call 108 in India).**\n\n"
            "Guidance from retrieved health advisories:\n"
            + (snippets if snippets else "- Move to shade, loosen clothing, and begin rapid external cooling while awaiting medical help.")
            + "\n\n*Note: This assistant provides general public-health guidance and is not a substitute for medical professionals.*"
        )

    elif intent == "PREVENTIVE_MEASURES_QUERY":
        chunks = rag_pipeline.retrieve(clean_msg + " heatwave prevention hydration safety", top_k=4)
        rag_context, sources = _format_rag_sources(chunks)
        if classified.ward_ids:
            bundle = get_ward_risk_bundle(classified.ward_ids[0])
            if bundle and bundle["forecast"]:
                risk_category = bundle["forecast"][0]["category"]
                recommendations = bundle["recommendations"]
                structured_context = json.dumps({"ward": bundle["ward_name"], "today": bundle["forecast"][0]})
        if not recommendations:
            recommendations = get_recommendations("High")
        if chunks:
            excerpt_lines = "\n".join(f"- {_clean_excerpt(c.text, 260)}" for c in chunks[:2])
            fallback_answer = (
                "Based on retrieved official heat-health guidelines:\n"
                f"{excerpt_lines}\n\n"
                "Key practical precautions:\n"
                + "\n".join(f"- {r}" for r in recommendations)
            )
        else:
            fallback_answer = (
                "I could not find specific matching documents in the knowledge base for that query. "
                "Please consult official NDMA/IMD heatwave advisories or local health authorities."
            )

    elif intent == "AUTHORITY_ACTION_QUERY":
        chunks = rag_pipeline.retrieve(clean_msg + " ward authority cooling centre heat action plan", top_k=4)
        rag_context, sources = _format_rag_sources(chunks)
        if classified.ward_ids:
            bundle = get_ward_risk_bundle(classified.ward_ids[0])
            if bundle and bundle["forecast"]:
                f0 = bundle["forecast"][classified.day_index if classified.day_index < len(bundle["forecast"]) else 0]
                ward_data = {
                    "ward_id": bundle["ward_id"],
                    "ward_name": bundle["ward_name"],
                    "zone": bundle["zone"],
                    "risk_score": f0["risk_score"],
                    "category": f0["category"],
                    "date": f0["date"],
                }
                forecast = bundle["forecast"]
                risk_category = f0["category"]
                recommendations = get_recommendations(f0["category"])
                timestamp = bundle["issued_at"] or timestamp
                data_status = bundle["data_status"]
                fallback_answer = (
                    f"**Advisory Actions for Ward {bundle['ward_id']} ({bundle['ward_name']}) — "
                    f"{f0['category']} Risk (score {f0['risk_score']:.1f}/100, forecast {f0['date']})**\n\n"
                    + "\n".join(f"- {r}" for r in recommendations)
                    + "\n\n*Advisory only: official alerts are never issued or sent without approver sign-off.*"
                )
        if not fallback_answer:
            ranked = get_ranked_wards_for_day(day=classified.day_index, limit=5)
            timestamp = ranked["issued_at"] or timestamp
            data_status = ranked["data_status"]
            comparison = ranked["top_wards"]
            risk_category = comparison[0]["category"] if comparison else None
            recommendations = get_recommendations(risk_category or "High")
            top_list = "\n".join(
                f"- Ward {w['ward_id']} ({w['ward_name']}): **{w['risk_score']:.1f}** ({w['category']})"
                for w in comparison[:5]
            )
            fallback_answer = (
                f"**Ward Authority Preparedness ({ranked['date']} forecast, status: {data_status})**\n"
                f"Currently **{ranked['high_or_extreme_count']}** of {ranked['total_wards']} wards are forecast at High or Extreme risk.\n\n"
                f"Highest-risk wards to prioritize:\n{top_list}\n\n"
                "Recommended actions:\n"
                + "\n".join(f"- {r}" for r in recommendations)
                + "\n\n*Advisory only: no alerts have been drafted or sent automatically.*"
            )
        structured_context = json.dumps({"ward_data": ward_data, "top_wards": comparison[:5]})

    elif intent == "MULTI_WARD_COMPARISON":
        if len(classified.ward_ids) >= 2:
            comparison = compare_wards(classified.ward_ids, day=classified.day_index)
            structured_context = json.dumps(comparison)
            if len(comparison) >= 2:
                a, b = comparison[0], comparison[1]
                diff = (a["risk_score"] or 0) - (b["risk_score"] or 0)
                risk_category = a["category"]
                factors_a = ", ".join(f["label"] for f in (a.get("top_factors") or [])[:2]) or "thermal and vulnerability factors"
                fallback_answer = (
                    f"**Ward Comparison ({a.get('date') or 'latest forecast'})**\n"
                    f"- **Ward {a['ward_id']} ({a['ward_name']})**: Score **{a['risk_score']:.1f}** ({a['category']}), "
                    f"UTCI {a['utci_max']:.1f} °C, Tmax {a['tmax']:.1f} °C, Vulnerability Index {a['vulnerability_index']:.3f}\n"
                    f"- **Ward {b['ward_id']} ({b['ward_name']})**: Score **{b['risk_score']:.1f}** ({b['category']}), "
                    f"UTCI {b['utci_max']:.1f} °C, Tmax {b['tmax']:.1f} °C, Vulnerability Index {b['vulnerability_index']:.3f}\n\n"
                    f"Ward {a['ward_id']} is higher by **{diff:.1f} points**, primarily driven by {factors_a}. "
                    "Forecast values are model estimates."
                )
        else:
            ranked = get_ranked_wards_for_day(day=classified.day_index, limit=10)
            comparison = ranked["top_wards"]
            timestamp = ranked["issued_at"] or timestamp
            data_status = ranked["data_status"]
            structured_context = json.dumps(ranked)
            if comparison:
                risk_category = comparison[0]["category"]
                lines = "\n".join(
                    f"{i}. **Ward {w['ward_id']} — {w['ward_name']}**: {w['risk_score']:.1f} ({w['category']}), "
                    f"Tmax {w['tmax']:.1f} °C, UTCI {w['utci_max']:.1f} °C"
                    for i, w in enumerate(comparison[:5], start=1)
                )
                label = "tomorrow" if classified.day_index == 1 else f"on {ranked['date']}"
                fallback_answer = (
                    f"According to the latest forecast ({ranked['date']}, status: **{data_status}**), "
                    f"**{ranked['high_or_extreme_count']}** of {ranked['total_wards']} wards are at High or Extreme risk {label}.\n\n"
                    f"Top wards requiring attention:\n{lines}\n\n"
                    "*These are model forecast estimates from the HeatWatch XGBoost pipeline.*"
                )
            else:
                fallback_answer = "Forecast data is currently unavailable for multi-ward ranking."

    elif intent in {"WEATHER_QUERY", "WARD_RISK_QUERY", "FIVE_DAY_FORECAST_QUERY", "FUTURE_RISK_QUERY", "RISK_EXPLANATION_QUERY"}:
        target_wid = classified.ward_ids[0] if classified.ward_ids else None
        if not target_wid:
            # If user didn't specify a ward, summarize city-wide top ward context cleanly
            ranked = get_ranked_wards_for_day(day=classified.day_index, limit=5)
            comparison = ranked["top_wards"]
            timestamp = ranked["issued_at"] or timestamp
            data_status = ranked["data_status"]
            risk_category = comparison[0]["category"] if comparison else None
            fallback_answer = (
                f"Please mention a ward number (01–48) or ward name for ward-specific details. "
                f"City-wide for **{ranked['date']}** (status: {data_status}): "
                f"**{ranked['high_or_extreme_count']}** of {ranked['total_wards']} wards are at High or Extreme risk, "
                + (
                    f"led by Ward {comparison[0]['ward_id']} ({comparison[0]['ward_name']}) "
                    f"at **{comparison[0]['risk_score']:.1f}** ({comparison[0]['category']})."
                    if comparison
                    else "with no forecast records available."
                )
            )
        else:
            bundle = get_ward_risk_bundle(target_wid)
            weather = get_ward_weather(target_wid, day_index=classified.day_index)
            if not bundle or not bundle["forecast"]:
                fallback_answer = f"Forecast data is currently unavailable for Ward {target_wid}. Please try again after the next data ingest."
            else:
                forecast = bundle["forecast"]
                trend = bundle["trend"]
                timestamp = bundle["issued_at"] or timestamp
                data_status = bundle["data_status"]
                day_idx = min(classified.day_index, len(forecast) - 1)
                selected_day = forecast[day_idx]
                risk_category = selected_day["category"]
                recommendations = bundle["recommendations"]
                ward_data = {
                    "ward_id": bundle["ward_id"],
                    "ward_name": bundle["ward_name"],
                    "zone": bundle["zone"],
                    "date": selected_day["date"],
                    "risk_score": selected_day["risk_score"],
                    "category": selected_day["category"],
                    "tmax": selected_day["tmax"],
                    "rh_mean": selected_day["rh_mean"],
                    "utci_max": selected_day["utci_max"],
                    "wbgt_max": selected_day["wbgt_max"],
                    "hi_max": selected_day["hi_max"],
                    "excess_deaths_est": selected_day["excess_deaths_est"],
                    "vulnerability_index": bundle["demographics"].get("vulnerability_index"),
                    "vulnerability_rank": bundle["demographics"].get("vulnerability_rank"),
                    "top_factors": bundle["top_factors"][:3],
                    "trend": trend["trend"],
                    "data_status": data_status,
                }
                structured_context = json.dumps(ward_data) + "\n5-day forecast: " + json.dumps(forecast)

                if intent == "WEATHER_QUERY" and weather and weather.get("available"):
                    fallback_answer = (
                        f"**Forecast Weather — Ward {bundle['ward_id']} ({bundle['ward_name']}, {bundle['zone']} zone)** "
                        f"for **{weather['date']}** (status: {data_status}):\n"
                        f"- Max temperature: **{weather['tmax']:.1f} °C**\n"
                        f"- Mean relative humidity: **{weather['rh_mean']:.1f}%**\n"
                        f"- Feels-like peak (UTCI): **{weather['utci_max']:.1f} °C**\n"
                        f"- WBGT (shade approx.): **{weather['wbgt_max']:.1f} °C**\n"
                        f"- Heat Index: **{weather['hi_max']:.1f} °C**\n"
                        f"- Predicted Risk Score: **{weather['risk_score']:.1f}/100 ({weather['category']})**\n\n"
                        f"*{weather['note']}*"
                    )
                elif intent == "FIVE_DAY_FORECAST_QUERY":
                    fc_lines = "\n".join(
                        f"- Day {d['lead_days'] + 1} ({d['date']}): **{d['risk_score']:.1f}** — {d['category']} "
                        f"(Tmax {d['tmax']:.1f} °C, UTCI {d['utci_max']:.1f} °C)"
                        for d in forecast
                    )
                    highest = trend["highest_risk_day"]
                    wants_beyond = any(
                        kw in clean_msg.lower()
                        for kw in (
                            "after 5",
                            "after five",
                            "beyond 5",
                            "beyond five",
                            "day 6",
                            "day 7",
                            "next week",
                            "next 7",
                            "next 10",
                            "next month",
                            "long term",
                            "future",
                        )
                    )
                    beyond_block = ""
                    if wants_beyond:
                        proj = project_beyond_5_days(forecast, extra_days=2)
                        if proj:
                            p_lines = "\n".join(
                                f"- Day {p['day_number']} ({p['date']}): ~**{p['projected_risk_score']:.1f}** "
                                f"(range {p['uncertainty_range']['low']:.1f}–{p['uncertainty_range']['high']:.1f}) — "
                                f"{p['category']} *(low confidence trend extrapolation)*"
                                for p in proj
                            )
                            beyond_block = (
                                "\n\n**Beyond 5 days (indicative outlook only — NOT a live weather forecast):**\n"
                                f"{p_lines}\n"
                                "*Because our live Open-Meteo ML pipeline covers 5 forecast days, Days 6–7 are a damped "
                                "trend extrapolation with uncertainty bands. Use the What-If simulator to test specific "
                                "future temperature/humidity scenarios.*"
                            )
                    fallback_answer = (
                        f"According to the latest model forecast (status: **{data_status}**), **Ward {bundle['ward_id']} ({bundle['ward_name']})** "
                        f"shows a **{trend['trend']}** heat-health risk trend over the next five days:\n\n"
                        f"{fc_lines}\n\n"
                        f"Highest-risk day (Days 1–5): **{highest['date']}** (score **{highest['risk_score']:.1f}**, {highest['category']})."
                        f"{beyond_block}\n"
                        "*Note: Days 1–5 are ML model forecast estimates and may change with updated weather runs.*"
                    )
                elif intent == "FUTURE_RISK_QUERY":
                    f0 = forecast[0]
                    f1 = forecast[1] if len(forecast) > 1 else f0
                    diff = f1["risk_score"] - f0["risk_score"]
                    direction = "increase" if diff >= 1.5 else "decrease" if diff <= -1.5 else "remain relatively steady"
                    fallback_answer = (
                        f"For **Ward {bundle['ward_id']} ({bundle['ward_name']})**, the predicted heat-health risk is expected to "
                        f"**{direction}** from **{f0['risk_score']:.1f} ({f0['category']})** today ({f0['date']}) "
                        f"to **{f1['risk_score']:.1f} ({f1['category']})** tomorrow ({f1['date']}), "
                        f"with a 5-day overall trend that is **{trend['trend']}**.\n"
                        "*Note: Predictions are model forecasts, not guarantees.*"
                    )
                elif intent == "RISK_EXPLANATION_QUERY":
                    factors = bundle["top_factors"][:3]
                    factor_lines = "\n".join(
                        f"- **{f['label']}** (impact: {'+' if f['impact'] >= 0 else ''}{f['impact']:.2f})"
                        for f in factors
                    )
                    fallback_answer = (
                        f"**Why Ward {bundle['ward_id']} ({bundle['ward_name']}) has a score of "
                        f"{selected_day['risk_score']:.1f} ({selected_day['category']}) on {selected_day['date']}:**\n\n"
                        f"Top SHAP contributing factors from our XGBoost model:\n"
                        + (factor_lines if factor_lines else "- No SHAP breakdown available for this ward.")
                        + f"\n\nVulnerability Index: **{bundle['demographics'].get('vulnerability_index'):.3f}** "
                        f"(rank #{bundle['demographics'].get('vulnerability_rank')} of 48 wards).\n"
                        "*Model estimates are calibrated to city-level mortality anchors, not recorded ward-level deaths.*"
                    )
                else:  # WARD_RISK_QUERY
                    ed = selected_day.get("excess_deaths_est") or {}
                    fallback_answer = (
                        f"**Ward {bundle['ward_id']} — {bundle['ward_name']} ({bundle['zone']} zone)**\n"
                        f"- Forecast date: **{selected_day['date']}** (status: {data_status})\n"
                        f"- Heat-Health Risk Score: **{selected_day['risk_score']:.1f}/100 ({selected_day['category']})**\n"
                        f"- Extreme heat conditions: **{'Yes' if selected_day['category'] == 'Extreme' else 'No'}**\n"
                        f"- Tmax: **{selected_day['tmax']:.1f} °C** | UTCI: **{selected_day['utci_max']:.1f} °C** | "
                        f"RH: **{selected_day['rh_mean']:.1f}%**\n"
                        f"- Indicative excess-death range: **{ed.get('low', 0)}–{ed.get('high', 0)}** (model estimate)\n\n"
                        f"Recommended action: {recommendations[0] if recommendations else 'Continue routine monitoring.'}"
                    )

    else:  # GENERAL_QUERY
        chunks = rag_pipeline.retrieve(clean_msg, top_k=3)
        rag_context, sources = _format_rag_sources(chunks)
        if chunks:
            fallback_answer = (
                "Here is what I found in the HeatWatch knowledge base:\n\n"
                + "\n".join(f"- {_clean_excerpt(c.text, 300)}" for c in chunks[:2])
                + "\n\nYou can also ask me about a specific ward (e.g., *'What is the risk in Ward 12?'*), "
                "5-day forecasts, or which wards need attention tomorrow."
            )
        else:
            fallback_answer = (
                "I don't have information on that topic in my HeatWatch data or knowledge base. "
                "I can help with:\n"
                "- Ward-level heat risk (Wards 01–48)\n"
                "- 5-day forecasts & weather indices (UTCI, WBGT, Heat Index)\n"
                "- SHAP explanations of why a ward is at risk\n"
                "- Official heatwave prevention & emergency first-aid guidelines"
            )

    # Generate final answer via LLM (if configured) or deterministic grounded synthesizer
    answer, provider = response_generator.generate(
        user_message=clean_msg,
        intent=intent,
        structured_context=structured_context,
        rag_context=rag_context,
        history=session.turns,
        fallback_answer=fallback_answer,
    )

    # Update conversational memory
    if classified.ward_ids:
        session.last_ward_id = classified.ward_ids[0]
    session.last_intent = intent
    session.last_day = classified.day_index
    session.add_turn("user", clean_msg)
    session.add_turn("assistant", answer)

    return {
        "answer": answer,
        "intent": intent,
        "sources": sources,
        "ward_data": ward_data,
        "forecast": forecast,
        "comparison": comparison,
        "recommendations": recommendations,
        "risk_category": risk_category,
        "timestamp": timestamp,
        "provider": provider,
    }
