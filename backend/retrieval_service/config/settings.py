"""
Central configuration for the retrieval service.
All external ports, model names, and collection names live here.
"""

from pathlib import Path
import os

# ── Paths ─────────────────────────────────────────────────────────────
BASE_DIR = Path(__file__).resolve().parent.parent
CONFIG_DIR = BASE_DIR / "config"
WATCHED_DIRS_FILE = CONFIG_DIR / "watched_dirs.json"

# ── Qdrant ─────────────────────────────────────────────────────────────
QDRANT_HOST = os.getenv("QDRANT_HOST", "https://xqdrant.moetezfradi.me")
QDRANT_PORT = int(os.getenv("QDRANT_PORT", "443"))
QDRANT_URL = f"{QDRANT_HOST}:{QDRANT_PORT}"
QDRANT_COLLECTION = os.getenv("QDRANT_COLLECTION", "multimodal_knowledge")

# ── MongoDB ───────────────────────────────────────────────────────────
MONGO_URI = os.getenv("MONGO_URI", "mongodb://127.0.0.1:27017")
MONGO_DB = os.getenv("MONGO_DB", "copp")
MONGO_METADATA_COL = "file_metadata"
MONGO_GRAPH_COL = "similarity_graph"
MONGO_TIMELINE_COL = "timeline_events"
MONGO_CHAT_COL = "chat_conversations"

# ── Models (all local) ───────────────────────────────────────────────
CLIP_MODEL_NAME = "openai/clip-vit-base-patch32"      # 512-dim
BLIP_MODEL_NAME = "Salesforce/blip-image-captioning-base"
WHISPER_MODEL_NAME = "openai/whisper-base"
SUMMARIZER_MODEL_NAME = "sshleifer/distilbart-cnn-12-6"

EMBEDDING_DIM = 512  # CLIP output dimension

# ── Graph ─────────────────────────────────────────────────────────────
GRAPH_TOP_K = 10  # top-K neighbors per node
GRAPH_EDGE_MIN_SCORE = 0.15  # minimum cosine sim to create an edge

# ── Modality colors (for graph visualisation) ─────────────────────────
MODALITY_COLORS = {
    "image": "#4FC3F7",    # light blue
    "text": "#81C784",     # green
    "pdf": "#FF8A65",      # orange
    "docx": "#BA68C8",     # purple
    "audio": "#FFD54F",    # amber
    "video": "#7986CB",    # indigo
    "html": "#F06292",     # pink
    "webpage": "#F06292",  # pink (same as html)
}

# ── Supported file extensions ─────────────────────────────────────────
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".gif", ".webp", ".tiff"}
TEXT_EXTENSIONS = {".txt", ".md", ".csv", ".log"}
PDF_EXTENSIONS = {".pdf"}
DOCX_EXTENSIONS = {".docx"}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".flac", ".ogg", ".m4a"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v"}
HTML_EXTENSIONS = {".html", ".htm"}

ALL_EXTENSIONS = (
    IMAGE_EXTENSIONS
    | TEXT_EXTENSIONS
    | PDF_EXTENSIONS
    | DOCX_EXTENSIONS
    | AUDIO_EXTENSIONS
    | VIDEO_EXTENSIONS
    | HTML_EXTENSIONS
)

# ── Watcher ───────────────────────────────────────────────────────────
WATCHER_DEBOUNCE_SECONDS = 2.0  # debounce rapid file events
