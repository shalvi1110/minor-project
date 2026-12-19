"""LLM response generator with optional OpenAI, Gemini, Ollama, and deterministic grounded fallback."""

from __future__ import annotations

import logging
from typing import Any

import requests

from backend.chatbot.config import (
    GEMINI_API_KEY,
    GEMINI_MODEL,
    OLLAMA_MODEL,
    OLLAMA_URL,
    OPENAI_API_KEY,
    OPENAI_MODEL,
)
from backend.chatbot.prompt_templates import SYSTEM_PROMPT, build_llm_prompt

logger = logging.getLogger(__name__)


class ResponseGenerator:
    """Generates natural language answers grounded strictly in retrieved data + RAG context."""

    def active_provider(self) -> str:
        if OPENAI_API_KEY:
            return f"openai:{OPENAI_MODEL}"
        if GEMINI_API_KEY:
            return f"gemini:{GEMINI_MODEL}"
        if OLLAMA_URL:
            return f"ollama:{OLLAMA_MODEL}"
        return "grounded-synthesizer"

    def _call_openai(self, prompt: str) -> str | None:
        try:
            resp = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {OPENAI_API_KEY}"},
                json={
                    "model": OPENAI_MODEL,
                    "messages": [
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": prompt},
                    ],
                    "temperature": 0.2,
                    "max_tokens": 500,
                },
                timeout=20,
            )
            resp.raise_for_status()
            return resp.json()["choices"][0]["message"]["content"].strip()
        except Exception as exc:
            logger.warning("OpenAI generation failed (%s); using grounded fallback.", exc)
            return None

    def _call_gemini(self, prompt: str) -> str | None:
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
            )
            resp = requests.post(
                url,
                json={
                    "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                    "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 500},
                },
                timeout=20,
            )
            resp.raise_for_status()
            candidates = resp.json().get("candidates") or []
            if candidates:
                parts = candidates[0].get("content", {}).get("parts") or []
                return "".join(p.get("text", "") for p in parts).strip()
        except Exception as exc:
            logger.warning("Gemini generation failed (%s); using grounded fallback.", exc)
            return None

    def _call_ollama(self, prompt: str) -> str | None:
        try:
            endpoint = OLLAMA_URL.rstrip("/") + "/api/generate"
            resp = requests.post(
                endpoint,
                json={
                    "model": OLLAMA_MODEL,
                    "system": SYSTEM_PROMPT,
                    "prompt": prompt,
                    "stream": False,
                    "options": {"temperature": 0.2},
                },
                timeout=30,
            )
            resp.raise_for_status()
            return str(resp.json().get("response", "")).strip() or None
        except Exception as exc:
            logger.warning("Ollama generation failed (%s); using grounded fallback.", exc)
            return None

    def generate(
        self,
        user_message: str,
        intent: str,
        structured_context: str,
        rag_context: str,
        history: list[dict[str, str]],
        fallback_answer: str,
    ) -> tuple[str, str]:
        """Return (answer_text, provider_used). Falls back deterministically if no LLM is configured."""
        prompt = build_llm_prompt(user_message, intent, structured_context, rag_context, history)

        if OPENAI_API_KEY:
            out = self._call_openai(prompt)
            if out:
                return out, f"openai:{OPENAI_MODEL}"

        if GEMINI_API_KEY:
            out = self._call_gemini(prompt)
            if out:
                return out, f"gemini:{GEMINI_MODEL}"

        if OLLAMA_URL:
            out = self._call_ollama(prompt)
            if out:
                return out, f"ollama:{OLLAMA_MODEL}"

        return fallback_answer, "grounded-synthesizer"


response_generator = ResponseGenerator()
