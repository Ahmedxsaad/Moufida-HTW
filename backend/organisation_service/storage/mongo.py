"""
MongoDB storage helpers for the Organisation Service.

Connects to the *same* database as the retrieval_service (``copp``) and
operates on the shared collections:

  - ``file_metadata``     – per-file metadata (qdrant_id, summary, …)
  - ``similarity_graph``  – pairwise similarity edges
  - ``timeline_events``   – append-only event log

All reads go through here, and the only writes are new timeline events
that record organisation actions (``node_moved``, ``cluster_created``).
"""

import logging
import datetime as dt
from typing import Optional

from motor.motor_asyncio import AsyncIOMotorClient

from config.settings import (
    MONGO_URI,
    MONGO_DB,
    MONGO_METADATA_COL,
    MONGO_GRAPH_COL,
    MONGO_TIMELINE_COL,
)

logger = logging.getLogger(__name__)

_client: AsyncIOMotorClient | None = None
_db = None


# ── Connection helpers ────────────────────────────────────────────────

def _get_db():
    global _client, _db
    if _client is None:
        _client = AsyncIOMotorClient(MONGO_URI)
        _db = _client[MONGO_DB]
    return _db


async def close():
    global _client, _db
    if _client:
        _client.close()
        _client = None
        _db = None


async def ensure_indexes():
    """Ensure indexes exist for our read-heavy queries."""
    db = _get_db()
    meta = db[MONGO_METADATA_COL]
    await meta.create_index("file_path", unique=True)
    await meta.create_index("qdrant_id")
    await meta.create_index("file_type")

    graph = db[MONGO_GRAPH_COL]
    await graph.create_index("source_id")
    await graph.create_index("target_id")
    await graph.create_index([("source_id", 1), ("target_id", 1)], unique=True)

    timeline = db[MONGO_TIMELINE_COL]
    await timeline.create_index("seq")
    await timeline.create_index("event_type")
    await timeline.create_index("timestamp")


# ── READ: file metadata ──────────────────────────────────────────────

async def get_all_metadata(skip: int = 0, limit: int = 5000) -> list[dict]:
    """Return all file metadata documents."""
    db = _get_db()
    cursor = db[MONGO_METADATA_COL].find().skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs


async def get_metadata_by_path(file_path: str) -> Optional[dict]:
    db = _get_db()
    doc = await db[MONGO_METADATA_COL].find_one({"file_path": file_path})
    if doc:
        doc["_id"] = str(doc["_id"])
    return doc


async def get_metadata_by_qdrant_id(qdrant_id: int) -> Optional[dict]:
    db = _get_db()
    doc = await db[MONGO_METADATA_COL].find_one({"qdrant_id": qdrant_id})
    if doc:
        doc["_id"] = str(doc["_id"])
    return doc


async def get_metadata_in_directory(root_dir: str) -> list[dict]:
    """Return metadata for all files whose ``file_path`` starts with *root_dir*."""
    db = _get_db()
    import re
    pattern = f"^{re.escape(root_dir)}"
    cursor = db[MONGO_METADATA_COL].find({"file_path": {"$regex": pattern}})
    docs = await cursor.to_list(length=5000)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs


async def search_metadata(query: dict, skip: int = 0, limit: int = 5000) -> list[dict]:
    """Generic Mongo filter search on metadata."""
    db = _get_db()
    cursor = db[MONGO_METADATA_COL].find(query).skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs


# ── READ: similarity graph ───────────────────────────────────────────

async def get_all_edges(limit: int = 50_000) -> list[dict]:
    """Return every edge in the similarity graph."""
    db = _get_db()
    cursor = db[MONGO_GRAPH_COL].find().limit(limit)
    edges = await cursor.to_list(length=limit)
    for e in edges:
        e["_id"] = str(e["_id"])
    return edges


async def get_edges_for_node(node_id: int) -> list[dict]:
    """Edges where *node_id* is either source or target."""
    db = _get_db()
    cursor = db[MONGO_GRAPH_COL].find(
        {"$or": [{"source_id": node_id}, {"target_id": node_id}]}
    )
    edges = await cursor.to_list(length=500)
    for e in edges:
        e["_id"] = str(e["_id"])
    return edges


async def get_edges_for_nodes(node_ids: set[int]) -> list[dict]:
    """Return all edges whose source AND target are both in *node_ids*."""
    db = _get_db()
    id_list = list(node_ids)
    cursor = db[MONGO_GRAPH_COL].find({
        "source_id": {"$in": id_list},
        "target_id": {"$in": id_list},
    })
    edges = await cursor.to_list(length=50_000)
    for e in edges:
        e["_id"] = str(e["_id"])
    return edges


# ── WRITE: update file_path after move ────────────────────────────────

async def update_file_path(old_path: str, new_path: str):
    """Atomically update the ``file_path`` field in metadata after a move."""
    db = _get_db()
    await db[MONGO_METADATA_COL].update_one(
        {"file_path": old_path},
        {"$set": {"file_path": new_path}},
    )


# ── WRITE: timeline events ───────────────────────────────────────────

async def _next_timeline_seq() -> int:
    db = _get_db()
    col = db[MONGO_TIMELINE_COL]
    last = await col.find_one(sort=[("seq", -1)])
    return (last["seq"] + 1) if last and "seq" in last else 0


async def record_move_event(
    qdrant_id: int,
    old_path: str,
    new_path: str,
    folder_name: str,
    cluster_id: int | None = None,
    explanation: str = "",
) -> int:
    """Record a ``node_moved`` event in the timeline."""
    db = _get_db()
    seq = await _next_timeline_seq()
    await db[MONGO_TIMELINE_COL].insert_one({
        "seq": seq,
        "event_type": "node_moved",
        "timestamp": dt.datetime.utcnow().isoformat(),
        "qdrant_id": qdrant_id,
        "file_path": new_path,
        "metadata": {
            "old_path": old_path,
            "folder_name": folder_name,
            "cluster_id": cluster_id,
            "explanation": explanation[:300],
        },
    })
    return seq


async def record_cluster_event(
    folder_name: str,
    folder_path: str,
    file_count: int,
    cluster_id: int | None = None,
    explanation: str = "",
) -> int:
    """Record a ``cluster_created`` event in the timeline."""
    db = _get_db()
    seq = await _next_timeline_seq()
    await db[MONGO_TIMELINE_COL].insert_one({
        "seq": seq,
        "event_type": "cluster_created",
        "timestamp": dt.datetime.utcnow().isoformat(),
        "metadata": {
            "folder_name": folder_name,
            "folder_path": folder_path,
            "file_count": file_count,
            "cluster_id": cluster_id,
            "explanation": explanation[:300],
        },
    })
    return seq
