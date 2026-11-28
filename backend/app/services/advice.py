"""Recommended municipal actions and multilingual alert templates (Section 7.2)."""

RECOMMENDATIONS: dict[str, list[str]] = {
    "Low": [
        "Routine monitoring; no public message required",
    ],
    "Moderate": [
        "Public hydration and shade messaging",
        "Check public drinking water points",
    ],
    "High": [
        "Open cooling centres from 11 am to 5 pm",
        "Shift outdoor work away from 12 pm to 4 pm",
        "Hospital heat-illness readiness",
        "Check on elderly and vulnerable residents",
    ],
    "Extreme": [
        "Open cooling centres with extended hours",
        "Shift outdoor work away from 12 pm to 4 pm",
        "Hospital heat-illness readiness and ambulance pre-positioning",
        "Deploy mobile water supply to high-risk pockets",
        "Power-load review for the ward",
        "Check on elderly and vulnerable residents",
    ],
}

ALERT_TEMPLATES: dict[str, str] = {
    "en": (
        "AMC Heat-Health Advisory ({level} Risk) for {ward_name} on {date}: "
        "{advice}. Stay hydrated, avoid direct sun 12-4 pm, and use nearest cooling centre."
    ),
    "hi": (
        "अहमदाबाद नगर निगम हीट-हेल्थ चेतावनी ({level} जोखिम) - वार्ड {ward_name}, दिनांक {date}: "
        "{advice}। पर्याप्त पानी पिएं, दोपहर 12 से 4 बजे तक धूप से बचें और नजदीकी कूलिंग सेंटर का उपयोग करें।"
    ),
    "gu": (
        "અમદાવાદ મ્યુનિસિપલ કોર્પોરેશન હીટ-હેલ્થ ચેતવણી ({level} જોખમ) - વોર્ડ {ward_name}, તારીખ {date}: "
        "{advice}. પૂરતું પાણી પીવો, બપોરે 12 થી 4 વાગ્યા સુધી તડકામાં જવાનું ટાળો અને નજીકના કૂલિંગ સેન્ટરનો ઉપયોગ કરો."
    ),
}

LEVEL_LABELS_HI = {
    "Low": "कम",
    "Moderate": "मध्यम",
    "High": "उच्च",
    "Extreme": "अत्यधिक",
}

LEVEL_LABELS_GU = {
    "Low": "ઓછું",
    "Moderate": "મધ્યમ",
    "High": "ઉચ્ચ",
    "Extreme": "અત્યંત",
}


def get_recommendations(level: str) -> list[str]:
    return RECOMMENDATIONS.get(level, RECOMMENDATIONS["Low"])


def render_alert_message(
    ward_names: list[str],
    level: str,
    date_str: str,
    language: str = "en",
) -> str:
    lang = language if language in ALERT_TEMPLATES else "en"
    wards_text = ", ".join(ward_names[:5])
    if len(ward_names) > 5:
        wards_text += f" (+{len(ward_names) - 5} more)"

    advice_list = get_recommendations(level)
    advice_text = "; ".join(advice_list[:3])

    level_display = level
    if lang == "hi":
        level_display = LEVEL_LABELS_HI.get(level, level)
    elif lang == "gu":
        level_display = LEVEL_LABELS_GU.get(level, level)

    return ALERT_TEMPLATES[lang].format(
        ward_name=wards_text,
        level=level_display,
        date=date_str,
        advice=advice_text,
    )
