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
# Also ensure infrastructure package is importable
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from api.routes import router
from api.ingest import ingest_file
from config.manager import load_watched_dirs
from config.settings import QDRANT_URL
from storage import qdrant, mongo
from watcher.monitor import DirectoryWatcher
from weekly_digest_service import ensure_digest_indexes
from scheduler import start_scheduler, shutdown_scheduler

from infrastructure.observability.integration import setup_observability
from infrastructure.observability.logging import setup_logging, get_logger
from infrastructure.observability.config import ObservabilityConfig
# Import knowledge gap router
try:
    _backend_dir = str(Path(__file__).resolve().parent.parent)
    _kg_dir = str(Path(__file__).resolve().parent.parent / "knowledge_gap")
    if _backend_dir not in sys.path:
        sys.path.insert(0, _backend_dir)
    if _kg_dir not in sys.path:
        sys.path.insert(0, _kg_dir)
    from knowledge_gap.router import router as kg_router
    _has_knowledge_gap = True
except ImportError as exc:
    _has_knowledge_gap = False
    import traceback
    traceback.print_exc()

_obs_config = ObservabilityConfig.from_env(service_name="retrieval_service")
setup_logging(_obs_config)
logger = get_logger("retrieval_service")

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

# ── Observability ───────────────────────────────────────────────────────

async def _mongo_ping() -> bool:
    try:
        db = mongo._get_db()
        await db.command("ping")
        return True
    except Exception:
        return False

async def _qdrant_ping() -> bool:
    try:
        await qdrant.count_points()
        return True
    except Exception:
        return False

setup_observability(
    app,
    service_name="retrieval_service",
    mongo_check=_mongo_ping,
    qdrant_check=_qdrant_ping,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router, prefix="/api")

if _has_knowledge_gap:
    app.include_router(kg_router, prefix="/api")
    logger.info("Knowledge gap routes loaded.")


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
