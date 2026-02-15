"""
Copilot Voice Service – FastAPI application entry point.

Provides local STT (faster-whisper) and TTS (Piper) alongside a simple
LLM chat endpoint, all exposed the same way as the organisation_service.

Usage:
    cd backend/copilot_service
    uv venv .venv
    source .venv/bin/activate
    uv pip install -r requirements.txt
    python main.py                  # dev
    uvicorn main:app --reload       # alternative

Port: 8300 (configurable via COPILOT_SERVICE_PORT env var)
"""

import sys
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# ── Make sure package imports work when running from this directory ────
sys.path.insert(0, str(Path(__file__).resolve().parent))

from api.routes import router
from services import llm
from config.settings import SERVICE_PORT

logger = logging.getLogger("copilot_service")
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
)


# ── Lifespan ──────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting Copilot Voice Service …")

    # Check Piper TTS model
    try:
        from config.settings import PIPER_MODEL_PATH, PIPER_MODEL_DIR
        if PIPER_MODEL_PATH.exists():
            logger.info("Piper TTS model found: %s", PIPER_MODEL_PATH)
        else:
            candidates = list(PIPER_MODEL_DIR.glob("*.onnx"))
            if candidates:
                logger.info("Piper TTS model found: %s", candidates[0])
            else:
                logger.warning(
                    "No Piper TTS model found in %s. "
                    "TTS will fail until a model is downloaded. "
                    "Run: wget -P %s https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx",
                    PIPER_MODEL_DIR, PIPER_MODEL_DIR,
                )
    except Exception as e:
        logger.warning("Piper check failed: %s", e)

    # Check Whisper STT
    try:
        from config.settings import WHISPER_MODEL_SIZE
        logger.info("Whisper STT model configured: %s (will download on first use)", WHISPER_MODEL_SIZE)
    except Exception as e:
        logger.warning("Whisper check failed: %s", e)

    # LLM connectivity
    try:
        from config.settings import LLM_BASE_URL
        logger.info("LLM endpoint configured: %s", LLM_BASE_URL)
    except Exception:
        pass

    logger.info("Copilot Voice Service ready on port %d.", SERVICE_PORT)
    yield

    # Shutdown
    logger.info("Shutting down Copilot Voice Service …")
    await llm.close()


# ── FastAPI app ───────────────────────────────────────────────────────

app = FastAPI(
    title="COPP Copilot Voice Service",
    description=(
        "Local voice-enabled AI copilot service. "
        "Provides STT (faster-whisper), TTS (Piper), and LLM chat "
        "endpoints for the COPP overlay."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api")


# ── Direct run ────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=SERVICE_PORT,
        reload=True,
        log_level="info",
    )
