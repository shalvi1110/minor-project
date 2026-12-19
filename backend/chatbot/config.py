"""Configuration for HeatWatch AI Conversational Assistant."""

import os
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
CHATBOT_DATA_DIR = ROOT_DIR / "backend" / "data"
KNOWLEDGE_BASE_DIR = CHATBOT_DATA_DIR / "knowledge_base"
PROCESSED_DIR = CHATBOT_DATA_DIR / "processed"
VECTOR_INDEX_PATH = PROCESSED_DIR / "vector_index.pkl"
VECTOR_META_PATH = PROCESSED_DIR / "vector_metadata.json"

# Chunking parameters (approx. 500-800 tokens target, 100-150 tokens overlap; 1 token ~ 0.75 words)
CHUNK_TARGET_WORDS = int(os.getenv("CHATBOT_CHUNK_WORDS", "450"))
CHUNK_OVERLAP_WORDS = int(os.getenv("CHATBOT_CHUNK_OVERLAP_WORDS", "90"))

# Retrieval parameters
RAG_TOP_K = int(os.getenv("CHATBOT_RAG_TOP_K", "4"))
RAG_MIN_SCORE = float(os.getenv("CHATBOT_RAG_MIN_SCORE", "0.08"))

# Optional LLM providers (auto-detected; falls back to deterministic grounded synthesis if none set)
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.0-flash").strip()

OLLAMA_URL = os.getenv("OLLAMA_URL", "").strip()
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2").strip()

# Optional Sentence Transformers embedding model
EMBEDDING_MODEL = os.getenv("CHATBOT_EMBEDDING_MODEL", "all-MiniLM-L6-v2").strip()

# Conversation memory limits
MAX_HISTORY_TURNS = int(os.getenv("CHATBOT_MAX_HISTORY_TURNS", "10"))
MAX_SESSIONS = int(os.getenv("CHATBOT_MAX_SESSIONS", "200"))

# Supported knowledge-base file extensions
SUPPORTED_EXTENSIONS = {".txt", ".md", ".pdf", ".docx", ".json"}
