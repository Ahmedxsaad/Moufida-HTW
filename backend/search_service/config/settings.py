"""
Central configuration for the search service.

Uses the same embedding models and database connections as the retrieval service
for consistency across the COPP platform.
"""

import os
from pathlib import Path

# ── Service ───────────────────────────────────────────────────────────
SERVICE_PORT = int(os.getenv("SEARCH_SERVICE_PORT", "8400"))
SERVICE_HOST = os.getenv("SEARCH_SERVICE_HOST", "0.0.0.0")

# ── Qdrant (shared with retrieval service) ───────────────────────────
QDRANT_URL = os.getenv("QDRANT_URL", "http://xqdrant.moetezfradi.me")
QDRANT_COLLECTION = os.getenv("QDRANT_COLLECTION", "multimodal_knowledge")

# ── MongoDB (shared with retrieval service) ──────────────────────────
MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017")
MONGO_DB = os.getenv("MONGO_DB", "copp")
MONGO_METADATA_COL = "file_metadata"
MONGO_GRAPH_COL = "similarity_graph"

# ── Embedding Models (same as retrieval service) ─────────────────────
CLIP_MODEL_NAME = "openai/clip-vit-base-patch32"      # 512-dim
EMBEDDING_DIM = 512  # CLIP output dimension

# ── Search defaults ───────────────────────────────────────────────────
DEFAULT_SEARCH_LIMIT = 10
MAX_SEARCH_LIMIT = 100
DEFAULT_SCORE_THRESHOLD = 0.0  # minimum cosine similarity

# ── LLM (shared with organisation service via ngrok) ─────────────────
LLM_BASE_URL = os.getenv(
    "LLM_BASE_URL",
    "https://a34b-196-179-209-90.ngrok-free.app",
)
LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:4b-thinking-2507-q4_K_M")
LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "120"))

# ── Filters ───────────────────────────────────────────────────────────
SUPPORTED_FILE_TYPES = {"image", "text", "pdf", "docx", "audio", "html", "webpage"}
