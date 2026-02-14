"""
Central configuration for the organisation service.
All external endpoints, collection names, and tunables live here.
"""

import os

# ── Qdrant (hosted XQdrant fork) ──────────────────────────────────────
QDRANT_URL = os.getenv("QDRANT_URL", "http://xqdrant.moetezfradi.me")
QDRANT_COLLECTION = os.getenv("QDRANT_COLLECTION", "multimodal_knowledge")
EMBEDDING_DIM = 512  # CLIP output dimension

# ── MongoDB ───────────────────────────────────────────────────────────
MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017")
MONGO_DB = os.getenv("MONGO_DB", "copp")
MONGO_METADATA_COL = "file_metadata"
MONGO_GRAPH_COL = "similarity_graph"
MONGO_TIMELINE_COL = "timeline_events"

# ── LLM (externally hosted, accessible via ngrok) ────────────────────
LLM_BASE_URL = os.getenv(
    "LLM_BASE_URL",
    "https://a34b-196-179-209-90.ngrok-free.app",
)
LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:4b-thinking-2507-q4_K_M")
LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "120"))

# ── Clustering tunables ──────────────────────────────────────────────
CLUSTER_MIN_SCORE = float(os.getenv("CLUSTER_MIN_SCORE", "0.15"))
CLUSTER_DBSCAN_EPS = float(os.getenv("CLUSTER_DBSCAN_EPS", "0.35"))
CLUSTER_DBSCAN_MIN_SAMPLES = int(os.getenv("CLUSTER_DBSCAN_MIN_SAMPLES", "2"))

# ── Safety ────────────────────────────────────────────────────────────
MAX_FILES_PER_RUN = int(os.getenv("MAX_FILES_PER_RUN", "5000"))
