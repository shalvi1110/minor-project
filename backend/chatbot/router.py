"""FastAPI router for HeatWatch AI Conversational Assistant."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, Field

from backend.chatbot.chat_service import process_chat
from backend.chatbot.conversation_memory import conversation_memory
from backend.chatbot.rag_pipeline import rag_pipeline
from backend.chatbot.response_generator import response_generator

router = APIRouter(prefix="/api/chatbot", tags=["chatbot"])


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    session_id: str = Field(default="default", max_length=128)
    ward_id: str | None = Field(default=None)


class ChatResponse(BaseModel):
    answer: str
    intent: str
    sources: list[dict[str, Any]] = []
    ward_data: dict[str, Any] = {}
    forecast: list[dict[str, Any]] = []
    comparison: list[dict[str, Any]] = []
    recommendations: list[str] = []
    risk_category: str | None = None
    timestamp: str | None = None
    provider: str = "grounded-synthesizer"


@router.post("/chat", response_model=ChatResponse)
def chat_endpoint(body: ChatRequest):
    return process_chat(
        message=body.message,
        session_id=body.session_id,
        ward_id=body.ward_id,
    )


@router.post("/ingest")
def ingest_endpoint():
    return rag_pipeline.ingest()


@router.get("/health")
def health_endpoint():
    vs = rag_pipeline.status()
    return {
        "status": "ok",
        "vector_store": vs,
        "llm_provider": response_generator.active_provider(),
    }


@router.delete("/session/{session_id}")
def clear_session_endpoint(session_id: str):
    cleared = conversation_memory.clear(session_id)
    return {"cleared": cleared, "session_id": session_id}
