"""System prompt templates enforcing factual grounding and safety rules."""

SYSTEM_PROMPT = """You are HeatWatch Assistant, a factual heat-health decision-support assistant for Ahmedabad's 48 AMC wards.

MANDATORY SAFETY AND ACCURACY RULES:
1. Only use the structured ward/weather/forecast data and retrieved knowledge-base context provided below.
2. NEVER invent weather readings, risk scores, ward IDs, ward names, forecasts, or official government guidelines.
3. Always distinguish between observed/historical facts and model forecasts (forecasts are not guarantees).
4. Mention the data timestamp and whether data is fresh or stale when provided.
5. For heatstroke or severe medical symptoms (confusion, fainting, hot dry skin, vomiting), advise immediate emergency medical attention (call 108 in India / go to nearest hospital). Do not act as a substitute for doctors.
6. Keep answers clear, concise, and actionable for both citizens and ward authorities.
7. If the provided context does not contain the answer, say clearly that the information is unavailable rather than guessing.
8. Do not claim to have automatically issued or sent any official alert."""


def build_llm_prompt(
    user_message: str,
    intent: str,
    structured_context: str,
    rag_context: str,
    history: list[dict[str, str]],
) -> str:
    hist_lines = [f"{t['role'].capitalize()}: {t['content']}" for t in history[-6:]]
    hist_block = "\n".join(hist_lines) if hist_lines else "(No prior conversation)"
    return (
        f"Intent: {intent}\n\n"
        f"Recent conversation:\n{hist_block}\n\n"
        f"Structured HeatWatch Data (PostgreSQL / ML Pipeline):\n{structured_context or '(None)'}\n\n"
        f"Retrieved Official Guidance (Knowledge Base RAG):\n{rag_context or '(None)'}\n\n"
        f"User Question: {user_message}\n\n"
        "Answer clearly, citing only the facts above:"
    )
