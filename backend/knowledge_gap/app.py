"""
Knowledge Gap Detection FastAPI App
"""
import sys
from pathlib import Path

from fastapi import FastAPI

# Ensure infrastructure package is importable
sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend.knowledge_gap.router import router as knowledge_gap_router
from infrastructure.observability.integration import setup_observability
from router import router as knowledge_gap_router

app = FastAPI(title="Knowledge Gap Detection Service")
app.include_router(knowledge_gap_router, prefix="/api")

setup_observability(
    app,
    service_name="knowledge_gap_service",
)
