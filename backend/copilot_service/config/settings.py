"""
Central configuration for the copilot voice service.
"""

import os
from pathlib import Path

# ── Service ───────────────────────────────────────────────────────────
SERVICE_PORT = int(os.getenv("COPILOT_SERVICE_PORT", "8300"))

# ── LLM (externally hosted, same as organisation_service) ────────────
LLM_BASE_URL = os.getenv(
    "LLM_BASE_URL",
    "https://a34b-196-179-209-90.ngrok-free.app",
)
LLM_MODEL = os.getenv("LLM_MODEL", "qwen3:4b-thinking-2507-q4_K_M")
LLM_TIMEOUT = int(os.getenv("LLM_TIMEOUT", "120"))

# ── TTS — Piper ──────────────────────────────────────────────────────
PIPER_MODEL_DIR = Path(
    os.getenv("PIPER_MODEL_DIR", str(Path(__file__).resolve().parent.parent / "models" / "piper"))
)
PIPER_VOICE = os.getenv("PIPER_VOICE", "en_US-lessac-medium")
# Full path to the .onnx file; resolved at runtime
PIPER_MODEL_PATH = PIPER_MODEL_DIR / f"{PIPER_VOICE}.onnx"

# ── STT — faster-whisper ─────────────────────────────────────────────
WHISPER_MODEL_SIZE = os.getenv("WHISPER_MODEL_SIZE", "base.en")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu")        # "cpu" or "cuda"
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")  # int8 for CPU

# ── Copilot system prompt ────────────────────────────────────────────
COPILOT_SYSTEM_PROMPT = os.getenv(
    "COPILOT_SYSTEM_PROMPT",
    "You are COPP Copilot, a helpful local AI assistant for a personal "
    "file-management workspace. Answer concisely and helpfully. "
    "When the user speaks via voice, keep responses brief and conversational.",
)
