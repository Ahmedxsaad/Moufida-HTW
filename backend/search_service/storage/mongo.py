"""
MongoDB client for retrieving file metadata.

Uses the same database and collections as the retrieval service.
"""

import logging
from typing import Optional, List
from motor.motor_asyncio import AsyncIOMotorClient

from config.settings import (
    MONGO_URI,
    MONGO_DB,
    MONGO_METADATA_COL,
    MONGO_GRAPH_COL,
)

logger = logging.getLogger(__name__)

# ── MongoDB connection ────────────────────────────────────────────────

_mongo_client: AsyncIOMotorClient | None = None
_db = None


def get_mongo_client():
    """Get or create the MongoDB client."""
    global _mongo_client, _db
    if _mongo_client is None:
        _mongo_client = AsyncIOMotorClient(MONGO_URI)
        _db = _mongo_client[MONGO_DB]
        logger.info(f"MongoDB client initialized: {MONGO_URI}/{MONGO_DB}")
    return _db


async def close():
    """Close MongoDB connection."""
    global _mongo_client
    if _mongo_client:
        _mongo_client.close()
        _mongo_client = None
        logger.info("MongoDB client closed")


# ── Metadata queries ──────────────────────────────────────────────────

async def get_metadata_by_qdrant_id(qdrant_id: int) -> Optional[dict]:
    """
    Retrieve file metadata by qdrant_id.
    
    Returns:
        Metadata dict with keys: qdrant_id, file_path, file_type, summary, etc.
    """
    db = get_mongo_client()
    doc = await db[MONGO_METADATA_COL].find_one({"qdrant_id": qdrant_id})
    
    if doc:
        # Remove MongoDB _id field for cleaner output
        doc.pop("_id", None)
    
    return doc


async def get_metadata_by_file_path(file_path: str) -> Optional[dict]:
    """Retrieve metadata by file path."""
    db = get_mongo_client()
    doc = await db[MONGO_METADATA_COL].find_one({"file_path": file_path})
    
    if doc:
        doc.pop("_id", None)
    
    return doc


async def get_all_metadata(limit: int = 100, skip: int = 0) -> List[dict]:
    """
    Get all file metadata with pagination.
    
    Args:
        limit: Maximum number of documents
        skip: Number of documents to skip
        
    Returns:
        List of metadata dicts
    """
    db = get_mongo_client()
    cursor = db[MONGO_METADATA_COL].find().skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    
    # Remove _id fields
    for doc in docs:
        doc.pop("_id", None)
    
    return docs


async def count_metadata() -> int:
    """Count total number of metadata documents."""
    db = get_mongo_client()
    return await db[MONGO_METADATA_COL].count_documents({})


async def get_metadata_by_file_type(file_type: str, limit: int = 100) -> List[dict]:
    """Get all files of a specific type."""
    db = get_mongo_client()
    cursor = db[MONGO_METADATA_COL].find({"file_type": file_type}).limit(limit)
    docs = await cursor.to_list(length=limit)
    
    for doc in docs:
        doc.pop("_id", None)
    
    return docs


# ── Graph queries ─────────────────────────────────────────────────────

async def get_neighbors(qdrant_id: int) -> List[dict]:
    """
    Get all neighbors (similarity edges) for a given node.
    
    Returns:
        List of edges with neighbor_id, score, explanation
    """
    db = get_mongo_client()
    doc = await db[MONGO_GRAPH_COL].find_one({"qdrant_id": qdrant_id})
    
    if not doc:
        return []
    
    return doc.get("neighbors", [])


# ── Health check ──────────────────────────────────────────────────────

async def check_connection() -> bool:
    """Test MongoDB connection."""
    try:
        db = get_mongo_client()
        await db.command("ping")
        logger.info("MongoDB connection OK")
        return True
    except Exception as e:
        logger.error(f"MongoDB connection failed: {e}")
        return False
