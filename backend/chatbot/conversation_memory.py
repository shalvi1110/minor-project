"""Lightweight per-session conversational memory (no personal data stored)."""

from __future__ import annotations

from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Any

from backend.chatbot.config import MAX_HISTORY_TURNS, MAX_SESSIONS


@dataclass
class SessionState:
    session_id: str
    last_ward_id: str | None = None
    last_intent: str | None = None
    last_day: int = 0
    turns: list[dict[str, str]] = field(default_factory=list)
    last_context_summary: dict[str, Any] = field(default_factory=dict)

    def add_turn(self, role: str, content: str) -> None:
        self.turns.append({"role": role, "content": content})
        if len(self.turns) > MAX_HISTORY_TURNS * 2:
            self.turns = self.turns[-(MAX_HISTORY_TURNS * 2):]


class ConversationMemory:
    def __init__(self, max_sessions: int = MAX_SESSIONS) -> None:
        self._sessions: OrderedDict[str, SessionState] = OrderedDict()
        self.max_sessions = max_sessions

    def get(self, session_id: str) -> SessionState:
        sid = (session_id or "default").strip() or "default"
        if sid in self._sessions:
            self._sessions.move_to_end(sid)
            return self._sessions[sid]
        state = SessionState(session_id=sid)
        self._sessions[sid] = state
        while len(self._sessions) > self.max_sessions:
            self._sessions.popitem(last=False)
        return state

    def clear(self, session_id: str) -> bool:
        sid = (session_id or "default").strip()
        if sid in self._sessions:
            del self._sessions[sid]
            return True
        return False


conversation_memory = ConversationMemory()
