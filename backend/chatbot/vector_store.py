"""Persistent vector store using NumPy cosine similarity with metadata JSON."""

from __future__ import annotations

import json
import logging
import pickle
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from backend.chatbot.config import (
    PROCESSED_DIR,
    VECTOR_INDEX_PATH,
    VECTOR_META_PATH,
)
from backend.chatbot.embedding_service import EmbeddingService
from backend.chatbot.text_chunker import TextChunk

logger = logging.getLogger(__name__)


@dataclass
class RetrievedChunk:
    chunk_id: str
    text: str
    score: float
    metadata: dict[str, Any]


class VectorStore:
    """Lightweight persistent vector store (drop-in compatible with Chroma/FAISS concepts)."""

    def __init__(
        self,
        index_path: Path = VECTOR_INDEX_PATH,
        meta_path: Path = VECTOR_META_PATH,
    ) -> None:
        self.index_path = index_path
        self.meta_path = meta_path
        self.embeddings: np.ndarray = np.zeros((0, 0), dtype=np.float32)
        self.chunks: list[dict[str, Any]] = []
        self.embedder = EmbeddingService()
        self._load_if_exists()

    @property
    def is_ready(self) -> bool:
        return len(self.chunks) > 0 and self.embeddings.size > 0

    def _load_if_exists(self) -> None:
        if not self.index_path.exists() or not self.meta_path.exists():
            return
        try:
            with self.index_path.open("rb") as f:
                payload = pickle.load(f)
            self.embeddings = np.asarray(payload["embeddings"], dtype=np.float32)
            self.embedder.load_state(payload.get("embedder_state", {}))
            self.chunks = json.loads(self.meta_path.read_text(encoding="utf-8"))
            logger.info("Loaded vector store with %d chunks (%s).", len(self.chunks), self.embedder.backend)
        except Exception as exc:
            logger.warning("Failed to load vector store (%s); starting empty.", exc)
            self.embeddings = np.zeros((0, 0), dtype=np.float32)
            self.chunks = []

    def index_chunks(self, chunks: list[TextChunk]) -> int:
        """Embed and persist all chunks to disk."""
        if not chunks:
            return 0
        texts = [c.text for c in chunks]
        embs = self.embedder.fit_and_embed(texts)
        records = [
            {"chunk_id": c.chunk_id, "text": c.text, "metadata": c.metadata}
            for c in chunks
        ]

        self.embeddings = embs
        self.chunks = records

        PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
        with self.index_path.open("wb") as f:
            pickle.dump(
                {
                    "embeddings": self.embeddings,
                    "embedder_state": self.embedder.get_state(),
                },
                f,
            )
        self.meta_path.write_text(json.dumps(self.chunks, ensure_ascii=False, indent=2), encoding="utf-8")
        logger.info("Persisted %d chunks to %s", len(records), self.index_path)
        return len(records)

    def search(self, query: str, top_k: int = 4, min_score: float = 0.08) -> list[RetrievedChunk]:
        """Return top-k chunks ordered by cosine similarity."""
        if not self.is_ready or not query.strip():
            return []
        try:
            q_vec = self.embedder.embed_query(query)
        except Exception as exc:
            logger.warning("Query embedding failed: %s", exc)
            return []

        if q_vec.shape[0] != self.embeddings.shape[1]:
            return []

        scores = self.embeddings @ q_vec
        top_indices = np.argsort(scores)[::-1][:top_k]
        results: list[RetrievedChunk] = []
        for idx in top_indices:
            sc = float(scores[idx])
            if sc < min_score:
                continue
            item = self.chunks[int(idx)]
            results.append(
                RetrievedChunk(
                    chunk_id=item["chunk_id"],
                    text=item["text"],
                    score=round(sc, 4),
                    metadata=item.get("metadata", {}),
                )
            )
        return results

    def status(self) -> dict[str, Any]:
        return {
            "ready": self.is_ready,
            "chunk_count": len(self.chunks),
            "embedding_backend": self.embedder.backend,
            "index_path": str(self.index_path),
        }
