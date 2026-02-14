"""
Knowledge Gap Detection FastAPI App
"""
from fastapi import FastAPI
from backend.knowledge_gap.router import router as knowledge_gap_router

app = FastAPI(title="Knowledge Gap Detection Service")
app.include_router(knowledge_gap_router, prefix="/api")
