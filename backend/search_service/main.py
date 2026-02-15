"""
Search Service - Semantic search API for COPP platform.

Port: 8400
Endpoints:
  - POST /api/search              → Semantic search by text query
  - GET  /api/search/similar/{id} → Find similar documents
  - GET  /api/documents/{id}      → Get document metadata
  - GET  /api/documents           → List all documents
  - GET  /api/status              → Health check
  - GET  /api/stats               → Database statistics
"""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config.settings import SERVICE_HOST, SERVICE_PORT, LLM_BASE_URL
from api.routes import router
from storage import qdrant, mongo
from services import llm

# ── Logging ───────────────────────────────────────────────────────────

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)


# ── Lifespan (startup/shutdown) ───────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan: initialize connections on startup, cleanup on shutdown.
    """
    logger.info("🚀 Search Service starting up...")
    
    # Warmup: load CLIP model
    from embeddings.manager import get_embedding_manager
    mgr = get_embedding_manager()
    mgr._load_clip()
    logger.info("✅ CLIP model loaded")
    
    # Check database connections
    mongo_ok = await mongo.check_connection()
    qdrant_ok = await qdrant.check_collection_exists()
    
    if not mongo_ok:
        logger.error("❌ MongoDB connection failed")
    if not qdrant_ok:
        logger.error("❌ Qdrant collection not found")
    
    if mongo_ok and qdrant_ok:
        doc_count = await mongo.count_metadata()
        vector_count = await qdrant.count_points()
        logger.info(f"✅ Connected to databases: {doc_count} metadata docs, {vector_count} vectors")
    
    # Check LLM connection
    logger.info(f"🤖 LLM configured: {LLM_BASE_URL}")
    
    logger.info(f"✅ Search Service ready on http://{SERVICE_HOST}:{SERVICE_PORT}")
    
    yield
    
    # Shutdown
    await llm.close()
    logger.info("🛑 Search Service shutting down...")
    await qdrant.close()
    await mongo.close()
    logger.info("✅ Connections closed")


# ── FastAPI app ───────────────────────────────────────────────────────

app = FastAPI(
    title="COPP Search Service",
    description="Semantic search across multimodal knowledge base using CLIP embeddings",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routes
app.include_router(router, prefix="/api")


# ── Root endpoint ─────────────────────────────────────────────────────

@app.get("/")
async def root():
    return {
        "service": "COPP Search Service",
        "version": "1.0.0",
        "description": "Semantic search powered by CLIP embeddings",
        "endpoints": {
            "agent_search": "POST /api/agent/search (LLM-powered with explanations)",
            "search": "POST /api/search (basic semantic search)",
            "similar": "GET /api/search/similar/{qdrant_id}",
            "document": "GET /api/documents/{qdrant_id}",
            "list": "GET /api/documents",
            "status": "GET /api/status",
            "stats": "GET /api/stats",
        },
    }


# ── Entry point ───────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "main:app",
        host=SERVICE_HOST,
        port=SERVICE_PORT,
        reload=True,
        log_level="info",
    )
