"""
Retrieval Service – FastAPI application entry point.

Starts the FastAPI server, initialises Qdrant collection + Mongo indexes,
loads the directory watcher for every configured directory, and exposes
all routes under /api.

Usage:
    cd backend/retrieval_service
    python main.py                  # dev
    uvicorn main:app --reload       # alternative
"""

import sys
import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# ── Make sure package imports work when running from this directory ────
sys.path.insert(0, str(Path(__file__).resolve().parent))

from api.routes import router
from api.ingest import ingest_file
from config.manager import load_watched_dirs
from config.settings import QDRANT_URL
from storage import qdrant, mongo
from watcher.monitor import DirectoryWatcher
from weekly_digest_service import ensure_digest_indexes
from scheduler import start_scheduler, shutdown_scheduler




logger = logging.getLogger("retrieval_service")
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
)

# ── Global watcher instance ───────────────────────────────────────────
_watcher: DirectoryWatcher | None = None


async def _ingest_callback(path: Path):
    """Called by the watcher when a new / modified file is detected."""
    try:
        result = await ingest_file(path)
        logger.info("Auto-ingested: %s → %s", path.name, result.get("status"))
    except Exception as e:
        logger.error("Auto-ingest failed for %s: %s", path, e)


def _start_watcher(loop: asyncio.AbstractEventLoop):
    global _watcher
    dirs = load_watched_dirs()
    _watcher = DirectoryWatcher(loop, _ingest_callback)
    for d in dirs:
        if Path(d).is_dir():
            _watcher.watch(d)
    _watcher.start()


def _stop_watcher():
    global _watcher
    if _watcher:
        _watcher.stop()
        _watcher = None


# ── Lifespan ──────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting Retrieval Service …")

    # Try to connect to Qdrant (don't crash if unavailable)
    try:
        await qdrant.ensure_collection()
        logger.info("Connected to Qdrant at %s.", QDRANT_URL)
    except Exception as e:
        logger.warning(
            "Qdrant connection failed (configured URL: %s): %s\n"
            "Service will start but ingestion will fail until Qdrant is available.",
            QDRANT_URL,
            e
        )

    # MongoDB indexes
    try:
        await mongo.ensure_indexes()
        logger.info("MongoDB indexes ensured.")
        await ensure_digest_indexes()
        logger.info("Weekly digest indexes ensured.")
    except Exception as e:
        logger.warning("MongoDB connection failed: %s", e)

    loop = asyncio.get_running_loop()
    _start_watcher(loop)
    start_scheduler()
    logger.info("Retrieval Service ready.")

    yield

    # Shutdown
    logger.info("Shutting down Retrieval Service …")
    _stop_watcher()
    shutdown_scheduler()
    await qdrant.close()
    await mongo.close()


# ── FastAPI app ───────────────────────────────────────────────────────



app = FastAPI(
    title="COPP Retrieval Service",
    description=(
        "Multimodal ingestion, embedding, similarity graph, and search service. "
        "Uses a custom XQdrant fork with score explainability."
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


# ── Convenience endpoint to refresh the watcher after config changes ──

@app.post("/api/watcher/refresh")
async def refresh_watcher():
    """Re-read watched_dirs.json and update the watcher."""
    global _watcher
    _stop_watcher()
    loop = asyncio.get_running_loop()
    _start_watcher(loop)
    dirs = load_watched_dirs()
    return {"status": "refreshed", "watched_directories": dirs}


# ── Direct run ────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8100,
        reload=True,
        log_level="info",
    )
