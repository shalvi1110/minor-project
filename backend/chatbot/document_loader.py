"""Load and preprocess knowledge-base documents (TXT, MD, JSON, optional PDF/DOCX)."""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from backend.chatbot.config import KNOWLEDGE_BASE_DIR, SUPPORTED_EXTENSIONS

logger = logging.getLogger(__name__)


@dataclass
class LoadedDocument:
    text: str
    metadata: dict[str, Any] = field(default_factory=dict)


def clean_text(raw: str) -> str:
    """Normalize whitespace and strip stray control characters."""
    text = raw.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _parse_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    """Parse optional YAML-style frontmatter at top of Markdown/TXT files."""
    if not text.startswith("---\n"):
        return {}, text
    end_idx = text.find("\n---", 4)
    if end_idx == -1:
        return {}, text
    meta_block = text[4:end_idx]
    body = text[end_idx + 4:].lstrip("\n")
    meta: dict[str, Any] = {}
    for line in meta_block.splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip().lower().replace(" ", "_")] = v.strip().strip('"').strip("'")
    return meta, body


def load_file(path: Path) -> list[LoadedDocument]:
    """Load a single supported document file and return page/section records."""
    ext = path.suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        logger.debug("Skipping unsupported file: %s", path)
        return []

    base_meta: dict[str, Any] = {
        "document_name": path.name,
        "source_url": "",
        "category": "general_guidance",
        "publication_date": "",
        "page_number": 1,
    }

    try:
        if ext in {".txt", ".md"}:
            raw = path.read_text(encoding="utf-8", errors="replace")
            fm, body = _parse_frontmatter(raw)
            base_meta.update(fm)
            cleaned = clean_text(body)
            if not cleaned:
                return []
            return [LoadedDocument(text=cleaned, metadata=base_meta)]

        if ext == ".json":
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                base_meta.update(data.get("metadata", {}))
                text = clean_text(str(data.get("content", "")))
                return [LoadedDocument(text=text, metadata=base_meta)] if text else []
            return []

        if ext == ".pdf":
            try:
                from pypdf import PdfReader  # type: ignore
            except ImportError:
                logger.warning("pypdf not installed; skipping PDF %s", path.name)
                return []
            reader = PdfReader(str(path))
            docs: list[LoadedDocument] = []
            for idx, page in enumerate(reader.pages, start=1):
                txt = clean_text(page.extract_text() or "")
                if txt:
                    meta = {**base_meta, "page_number": idx}
                    docs.append(LoadedDocument(text=txt, metadata=meta))
            return docs

        if ext == ".docx":
            try:
                from docx import Document  # type: ignore
            except ImportError:
                logger.warning("python-docx not installed; skipping DOCX %s", path.name)
                return []
            doc = Document(str(path))
            txt = clean_text("\n".join(p.text for p in doc.paragraphs))
            return [LoadedDocument(text=txt, metadata=base_meta)] if txt else []
    except Exception as exc:
        logger.error("Failed to load document %s: %s", path, exc)
    return []


def load_directory(directory: Path = KNOWLEDGE_BASE_DIR) -> list[LoadedDocument]:
    """Recursively load all supported knowledge-base documents from a directory."""
    if not directory.exists():
        logger.warning("Knowledge base directory does not exist: %s", directory)
        return []

    docs: list[LoadedDocument] = []
    for path in sorted(directory.rglob("*")):
        if path.is_file() and path.suffix.lower() in SUPPORTED_EXTENSIONS:
            docs.extend(load_file(path))
    return docs
