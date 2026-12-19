"""Hybrid RAG pipeline coordinator for document ingestion and semantic retrieval."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from backend.chatbot.config import KNOWLEDGE_BASE_DIR, RAG_MIN_SCORE, RAG_TOP_K
from backend.chatbot.document_loader import load_directory
from backend.chatbot.text_chunker import chunk_documents
from backend.chatbot.vector_store import RetrievedChunk, VectorStore


class RAGPipeline:
    def __init__(self, store: VectorStore | None = None) -> None:
        self.store = store or VectorStore()

    def ensure_ready(self) -> None:
        """Auto-ingest knowledge base once if index is empty."""
        if not self.store.is_ready and KNOWLEDGE_BASE_DIR.exists():
            self.ingest(KNOWLEDGE_BASE_DIR)

    def ingest(self, directory: Path = KNOWLEDGE_BASE_DIR) -> dict[str, Any]:
        docs = load_directory(directory)
        chunks = chunk_documents(docs)
        indexed = self.store.index_chunks(chunks)
        return {
            "documents_loaded": len(docs),
            "chunks_created": len(chunks),
            "chunks_indexed": indexed,
            "embedding_backend": self.store.embedder.backend,
            "directory": str(directory),
        }

    def retrieve(
        self,
        query: str,
        top_k: int = RAG_TOP_K,
        min_score: float = RAG_MIN_SCORE,
    ) -> list[RetrievedChunk]:
        self.ensure_ready()
        return self.store.search(query, top_k=top_k, min_score=min_score)

    def status(self) -> dict[str, Any]:
        return self.store.status()


rag_pipeline = RAGPipeline()
