"""Meaningful token-approximate text chunker with sliding overlap."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from backend.chatbot.config import CHUNK_OVERLAP_WORDS, CHUNK_TARGET_WORDS
from backend.chatbot.document_loader import LoadedDocument


@dataclass
class TextChunk:
    chunk_id: str
    text: str
    metadata: dict[str, Any] = field(default_factory=dict)


def _split_paragraphs(text: str) -> list[str]:
    return [p.strip() for p in text.split("\n\n") if p.strip()]


def chunk_document(
    doc: LoadedDocument,
    target_words: int = CHUNK_TARGET_WORDS,
    overlap_words: int = CHUNK_OVERLAP_WORDS,
) -> list[TextChunk]:
    """Split a LoadedDocument into overlapping chunks (~500-800 tokens each)."""
    paragraphs = _split_paragraphs(doc.text)
    if not paragraphs:
        return []

    chunks: list[TextChunk] = []
    current_words: list[str] = []
    doc_stem = str(doc.metadata.get("document_name", "doc")).replace(" ", "_")
    page = doc.metadata.get("page_number", 1)

    for para in paragraphs:
        p_words = para.split()
        # If adding this paragraph fits, keep paragraphs intact
        if len(current_words) + len(p_words) <= target_words:
            current_words.extend(p_words)
            continue

        # Flush current buffer if non-empty
        if current_words:
            chunk_text = " ".join(current_words).strip()
            chunks.append(
                TextChunk(
                    chunk_id=f"{doc_stem}_p{page}_c{len(chunks)}",
                    text=chunk_text,
                    metadata={**doc.metadata, "chunk_index": len(chunks)},
                )
            )
            # Retain tail overlap words
            overlap = current_words[-overlap_words:] if overlap_words > 0 else []
            current_words = overlap + p_words
        else:
            current_words = p_words

        # Handle very long single paragraph
        while len(current_words) > target_words:
            slice_words = current_words[:target_words]
            chunks.append(
                TextChunk(
                    chunk_id=f"{doc_stem}_p{page}_c{len(chunks)}",
                    text=" ".join(slice_words).strip(),
                    metadata={**doc.metadata, "chunk_index": len(chunks)},
                )
            )
            step = max(1, target_words - overlap_words)
            current_words = current_words[step:]

    if current_words:
        chunk_text = " ".join(current_words).strip()
        if chunk_text:
            chunks.append(
                TextChunk(
                    chunk_id=f"{doc_stem}_p{page}_c{len(chunks)}",
                    text=chunk_text,
                    metadata={**doc.metadata, "chunk_index": len(chunks)},
                )
            )

    return chunks


def chunk_documents(
    docs: list[LoadedDocument],
    target_words: int = CHUNK_TARGET_WORDS,
    overlap_words: int = CHUNK_OVERLAP_WORDS,
) -> list[TextChunk]:
    """Chunk a list of loaded documents."""
    out: list[TextChunk] = []
    for doc in docs:
        out.extend(chunk_document(doc, target_words=target_words, overlap_words=overlap_words))
    return out
