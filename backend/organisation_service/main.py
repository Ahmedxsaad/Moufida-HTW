"""
Organisation Service – FastAPI application entry point.

Starts the FastAPI server, connects to the shared MongoDB + Qdrant
instances used by the retrieval_service, and exposes the organisation
endpoints under /api.

Usage:
    cd backend/organisation_service
    uv venv .venv
    source .venv/bin/activate
    uv pip install -r requirements.txt
    python main.py                  # dev
    uvicorn main:app --reload       # alternative
"""

import sys
import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

# ── Make sure package imports work when running from this directory ────
sys.path.insert(0, str(Path(__file__).resolve().parent))
# Ensure infrastructure package is importable
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from api.routes import router
from storage import qdrant, mongo
from services import llm
from tools.agent_tools import TOOL_DEFINITIONS

from infrastructure.observability.integration import setup_observability
from infrastructure.observability.logging import setup_logging, get_logger
from infrastructure.observability.config import ObservabilityConfig

_obs_config = ObservabilityConfig.from_env(service_name="organisation_service")
setup_logging(_obs_config)
logger = get_logger("organisation_service")


# ── Lifespan ──────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    logger.info("Starting Organisation Service …")

    # MongoDB indexes
    try:
        await mongo.ensure_indexes()
        logger.info("MongoDB indexes ensured.")
    except Exception as e:
        logger.warning("MongoDB connection failed: %s", e)

    # Qdrant connectivity check
    try:
        info = await qdrant.collection_info()
        logger.info("Connected to Qdrant (%s).", info.get("result", {}).get("status", "ok"))
    except Exception as e:
        logger.warning(
            "Qdrant connection failed: %s\n"
            "Service will start but clustering with vectors will be unavailable.",
            e,
        )

    # LLM connectivity check (non-blocking)
    try:
        from config.settings import LLM_BASE_URL
        logger.info("LLM endpoint configured: %s", LLM_BASE_URL)
    except Exception:
        pass

    logger.info("Organisation Service ready.")
    yield

    # Shutdown
    logger.info("Shutting down Organisation Service …")
    await qdrant.close()
    await mongo.close()
    await llm.close()


# ── FastAPI app ───────────────────────────────────────────────────────

app = FastAPI(
    title="COPP Organisation Service",
    description=(
        "Intelligent filesystem organisation service. "
        "Restructures directories using semantic similarity, time, file type, "
        "or custom criteria.  Uses the shared MongoDB + Qdrant databases "
        "from the retrieval service and an externally hosted LLM for "
        "reasoning."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

# ── Observability ───────────────────────────────────────────────────────

async def _mongo_ping() -> bool:
    try:
        docs = await mongo.get_all_metadata(limit=1)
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
    service_name="organisation_service",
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


# ── Agent tool-call endpoint ─────────────────────────────────────────

from pydantic import BaseModel


class ToolCallRequest(BaseModel):
    tool_name: str
    arguments: dict


@app.get("/api/tools")
async def list_tools():
    """List all available agent tools with their schemas."""
    return {
        "tools": [
            {
                "name": t["name"],
                "description": t["description"],
                "parameters": t["parameters"],
            }
            for t in TOOL_DEFINITIONS
        ]
    }


@app.post("/api/tools/call")
async def call_tool(req: ToolCallRequest):
    """Generic tool-call endpoint for the agent."""
    tool_map = {t["name"]: t["handler"] for t in TOOL_DEFINITIONS}
    if req.tool_name not in tool_map:
        raise HTTPException(400, f"Unknown tool: {req.tool_name}")
    handler = tool_map[req.tool_name]
    try:
        result = await handler(**req.arguments)
        return {"tool": req.tool_name, "result": result}
    except Exception as e:
        logger.error("Tool %s failed: %s", req.tool_name, e)
        raise HTTPException(500, f"Tool execution failed: {e}")


# ── Direct run ────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8200,
        reload=True,
        log_level="info",
    )
