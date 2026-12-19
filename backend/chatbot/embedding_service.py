"""Embedding service: uses Sentence Transformers when installed, else scikit-learn TF-IDF."""

from __future__ import annotations

import logging
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

from backend.chatbot.config import EMBEDDING_MODEL

logger = logging.getLogger(__name__)


class EmbeddingService:
    """Produces L2-normalized dense or sparse-to-dense embeddings for RAG retrieval."""

    def __init__(self, model_name: str = EMBEDDING_MODEL) -> None:
        self.model_name = model_name
        self.backend: str = "tfidf"
        self._st_model: Any = None
        self._vectorizer: TfidfVectorizer | None = None

        try:
            from sentence_transformers import SentenceTransformer  # type: ignore

            self._st_model = SentenceTransformer(model_name)
            self.backend = "sentence-transformers"
            logger.info("Using SentenceTransformer model: %s", model_name)
        except Exception:
            self.backend = "tfidf"
            logger.info("SentenceTransformers unavailable; using TF-IDF embedding backend.")

    def fit_and_embed(self, texts: list[str]) -> np.ndarray:
        """Fit (if TF-IDF) and return normalized float32 embedding matrix [N, D]."""
        if not texts:
            return np.zeros((0, 0), dtype=np.float32)

        if self.backend == "sentence-transformers" and self._st_model is not None:
            embs = self._st_model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
            return np.asarray(embs, dtype=np.float32)

        self._vectorizer = TfidfVectorizer(
            lowercase=True,
            stop_words="english",
            ngram_range=(1, 2),
            max_features=8192,
            sublinear_tf=True,
        )
        mat = self._vectorizer.fit_transform(texts).toarray().astype(np.float32)
        norms = np.linalg.norm(mat, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        return mat / norms

    def embed_query(self, query: str) -> np.ndarray:
        """Embed a single query string into the same vector space [D]."""
        if self.backend == "sentence-transformers" and self._st_model is not None:
            vec = self._st_model.encode([query], normalize_embeddings=True, show_progress_bar=False)[0]
            return np.asarray(vec, dtype=np.float32)

        if self._vectorizer is None:
            raise RuntimeError("TF-IDF vectorizer is not fitted yet. Run ingestion first.")
        vec = self._vectorizer.transform([query]).toarray().astype(np.float32)[0]
        norm = float(np.linalg.norm(vec))
        if norm > 0:
            vec /= norm
        return vec

    def get_state(self) -> dict[str, Any]:
        return {
            "backend": self.backend,
            "model_name": self.model_name,
            "vectorizer": self._vectorizer,
        }

    def load_state(self, state: dict[str, Any]) -> None:
        saved_backend = state.get("backend", "tfidf")
        if saved_backend == "tfidf" and state.get("vectorizer") is not None:
            self.backend = "tfidf"
            self._vectorizer = state["vectorizer"]
