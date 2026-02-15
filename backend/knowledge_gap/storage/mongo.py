"""
MongoDB storage for file metadata, similarity-graph edges, and timeline events.
"""

import logging
import datetime as dt
from typing import Optional
from motor.motor_asyncio import AsyncIOMotorClient

try:
    from knowledge_gap.config.settings import (
        MONGO_URI, MONGO_DB, MONGO_METADATA_COL, MONGO_GRAPH_COL, MONGO_TIMELINE_COL,
        MONGO_CHAT_COL,
    )
except ImportError:
    from config.settings import (
        MONGO_URI, MONGO_DB, MONGO_METADATA_COL, MONGO_GRAPH_COL, MONGO_TIMELINE_COL,
        MONGO_CHAT_COL,
    )

logger = logging.getLogger(__name__)

_client: AsyncIOMotorClient | None = None
_db = None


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


# ── Metadata collection ───────────────────────────────────────────────

async def ensure_indexes():
    db = _get_db()
    meta = db[MONGO_METADATA_COL]
    await meta.create_index("file_path", unique=True)
    await meta.create_index("file_hash")
    await meta.create_index("file_type")
    await meta.create_index("qdrant_id")
    await meta.create_index("ingestion_order")

    graph = db[MONGO_GRAPH_COL]
    await graph.create_index("source_id")
    await graph.create_index("target_id")
    await graph.create_index([("source_id", 1), ("target_id", 1)], unique=True)
    await graph.create_index("created_at")

    timeline = db[MONGO_TIMELINE_COL]
    await timeline.create_index("seq")
    await timeline.create_index("event_type")
    await timeline.create_index("timestamp")

    chats = db[MONGO_CHAT_COL]
    await chats.create_index("conversation_id", unique=True)
    await chats.create_index("updated_at")


async def upsert_metadata(doc: dict) -> str:
    """Insert or update file metadata.  Returns the Mongo _id as str."""
    db = _get_db()
    col = db[MONGO_METADATA_COL]
    # Add ingested_at timestamp
    doc.setdefault("ingested_at", dt.datetime.utcnow().isoformat())
    result = await col.update_one(
        {"file_path": doc["file_path"]},
        {"$set": doc},
        upsert=True,
    )
    if result.upserted_id:
        return str(result.upserted_id)
    existing = await col.find_one({"file_path": doc["file_path"]})
    return str(existing["_id"])


async def get_metadata_by_path(file_path: str) -> Optional[dict]:
    db = _get_db()
    return await db[MONGO_METADATA_COL].find_one({"file_path": file_path})


async def get_metadata_by_qdrant_id(qdrant_id: int) -> Optional[dict]:
    db = _get_db()
    return await db[MONGO_METADATA_COL].find_one({"qdrant_id": qdrant_id})


async def get_all_metadata(skip: int = 0, limit: int = 500) -> list[dict]:
    db = _get_db()
    cursor = db[MONGO_METADATA_COL].find().skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs


async def delete_metadata(file_path: str):
    db = _get_db()
    await db[MONGO_METADATA_COL].delete_one({"file_path": file_path})


async def next_qdrant_id() -> int:
    """Simple auto-increment for qdrant point IDs."""
    db = _get_db()
    col = db[MONGO_METADATA_COL]
    last = await col.find_one(sort=[("qdrant_id", -1)])
    return (last["qdrant_id"] + 1) if last and "qdrant_id" in last else 0


async def next_ingestion_order() -> int:
    """Auto-increment ingestion sequence number."""
    db = _get_db()
    col = db[MONGO_METADATA_COL]
    last = await col.find_one(sort=[("ingestion_order", -1)])
    return (last["ingestion_order"] + 1) if last and "ingestion_order" in last else 0


async def get_metadata_sorted_by_ingestion(skip: int = 0, limit: int = 5000) -> list[dict]:
    """Return metadata ordered by ingestion_order ascending."""
    db = _get_db()
    cursor = (
        db[MONGO_METADATA_COL]
        .find()
        .sort("ingestion_order", 1)
        .skip(skip)
        .limit(limit)
    )
    docs = await cursor.to_list(length=limit)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs


async def search_metadata(query: dict, skip: int = 0, limit: int = 500) -> list[dict]:
    """Search metadata with arbitrary Mongo filter."""
    db = _get_db()
    cursor = db[MONGO_METADATA_COL].find(query).skip(skip).limit(limit)
    docs = await cursor.to_list(length=limit)
    for d in docs:
        d["_id"] = str(d["_id"])
    return docs


# ── Graph edges collection ────────────────────────────────────────────

async def upsert_edge(source_id: int, target_id: int, score: float,
                      explanation: dict | None = None,
                      natural_explanation: str = ""):
    """Store or update a similarity edge between two qdrant point IDs."""
    db = _get_db()
    now = dt.datetime.utcnow().isoformat()
    doc = {
        "source_id": source_id,
        "target_id": target_id,
        "score": score,
        "explanation": explanation or {},
        "natural_explanation": natural_explanation,
        "updated_at": now,
    }
    result = await db[MONGO_GRAPH_COL].update_one(
        {"source_id": source_id, "target_id": target_id},
        {"$set": doc, "$setOnInsert": {"created_at": now}},
        upsert=True,
    )
    return result.upserted_id is not None  # True if new edge


async def get_edges_for_node(node_id: int) -> list[dict]:
    """Return all edges where node_id is source or target."""
    db = _get_db()
    cursor = db[MONGO_GRAPH_COL].find(
        {"$or": [{"source_id": node_id}, {"target_id": node_id}]}
    )
    edges = await cursor.to_list(length=500)
    for e in edges:
        e["_id"] = str(e["_id"])
    return edges


async def get_full_graph() -> list[dict]:
    """Return all edges."""
    db = _get_db()
    cursor = db[MONGO_GRAPH_COL].find()
    edges = await cursor.to_list(length=10000)
    for e in edges:
        e["_id"] = str(e["_id"])
    return edges


async def get_edges_sorted_by_creation(skip: int = 0, limit: int = 10000) -> list[dict]:
    """Return edges sorted by created_at for animation replay."""
    db = _get_db()
    cursor = (
        db[MONGO_GRAPH_COL]
        .find()
        .sort("created_at", 1)
        .skip(skip)
        .limit(limit)
    )
    edges = await cursor.to_list(length=limit)
    for e in edges:
        e["_id"] = str(e["_id"])
    return edges


async def clear_graph():
    db = _get_db()
    await db[MONGO_GRAPH_COL].delete_many({})


# ── Timeline events collection ────────────────────────────────────────
# Records every ingestion and edge creation in order so we can replay
# the entire graph construction as an animation.

async def _next_timeline_seq() -> int:
    db = _get_db()
    col = db[MONGO_TIMELINE_COL]
    last = await col.find_one(sort=[("seq", -1)])
    return (last["seq"] + 1) if last and "seq" in last else 0


async def record_node_event(qdrant_id: int, file_type: str, file_path: str,
                            summary: str = ""):
    """Record a 'node_added' event in the timeline."""
    db = _get_db()
    seq = await _next_timeline_seq()
    await db[MONGO_TIMELINE_COL].insert_one({
        "seq": seq,
        "event_type": "node_added",
        "timestamp": dt.datetime.utcnow().isoformat(),
        "qdrant_id": qdrant_id,
        "file_type": file_type,
        "file_path": file_path,
        "summary": summary[:200],
    })
    return seq


async def record_edge_event(source_id: int, target_id: int, score: float,
                            natural_explanation: str = ""):
    """Record an 'edge_added' event in the timeline."""
    db = _get_db()
    seq = await _next_timeline_seq()
    await db[MONGO_TIMELINE_COL].insert_one({
        "seq": seq,
        "event_type": "edge_added",
        "timestamp": dt.datetime.utcnow().isoformat(),
        "source_id": source_id,
        "target_id": target_id,
        "score": score,
        "natural_explanation": natural_explanation[:200],
    })
    return seq


async def get_timeline(skip: int = 0, limit: int = 5000) -> list[dict]:
    """Return timeline events in order for animation replay."""
    db = _get_db()
    cursor = (
        db[MONGO_TIMELINE_COL]
        .find()
        .sort("seq", 1)
        .skip(skip)
        .limit(limit)
    )
    events = await cursor.to_list(length=limit)
    for e in events:
        e["_id"] = str(e["_id"])
    return events


async def clear_timeline():
    db = _get_db()
    await db[MONGO_TIMELINE_COL].delete_many({})


# ── Chat conversations collection ─────────────────────────────────────

async def append_conversation_message(conversation_id: str, message: dict, title: str = "Copilot"):
    db = _get_db()
    now = dt.datetime.utcnow().isoformat()

    normalized = {
        "id": message.get("id") or "",
        "role": message.get("role", "assistant"),
        "content": message.get("content", ""),
        "timestamp": int(message.get("timestamp") or int(dt.datetime.utcnow().timestamp() * 1000)),
    }

    await db[MONGO_CHAT_COL].update_one(
        {"conversation_id": conversation_id},
        {
            "$setOnInsert": {
                "conversation_id": conversation_id,
                "title": title,
                "created_at": now,
            },
            "$set": {"updated_at": now},
            "$push": {"messages": {"$each": [normalized], "$slice": -1000}},
        },
        upsert=True,
    )


async def get_conversation(conversation_id: str, limit: int = 200) -> dict:
    db = _get_db()
    doc = await db[MONGO_CHAT_COL].find_one({"conversation_id": conversation_id})
    if not doc:
        return {
            "conversation_id": conversation_id,
            "title": "Copilot",
            "created_at": None,
            "updated_at": None,
            "messages": [],
        }

    messages = doc.get("messages", [])
    if limit > 0:
        messages = messages[-limit:]

    return {
        "conversation_id": doc.get("conversation_id", conversation_id),
        "title": doc.get("title", "Copilot"),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
        "messages": messages,
    }


async def clear_conversation(conversation_id: str):
    db = _get_db()
    now = dt.datetime.utcnow().isoformat()
    await db[MONGO_CHAT_COL].update_one(
        {"conversation_id": conversation_id},
        {
            "$setOnInsert": {
                "conversation_id": conversation_id,
                "title": "Copilot",
                "created_at": now,
            },
            "$set": {
                "updated_at": now,
                "messages": [],
            },
        },
        upsert=True,
    )


async def list_conversations(limit: int = 50) -> list[dict]:
    db = _get_db()
    cursor = (
        db[MONGO_CHAT_COL]
        .find({}, {"conversation_id": 1, "title": 1, "updated_at": 1, "created_at": 1, "messages": 1})
        .sort("updated_at", -1)
        .limit(limit)
    )
    docs = await cursor.to_list(length=limit)

    output: list[dict] = []
    for doc in docs:
        messages = doc.get("messages", [])
        last_message = messages[-1] if messages else None
        output.append({
            "conversation_id": doc.get("conversation_id", ""),
            "title": doc.get("title", "Copilot"),
            "created_at": doc.get("created_at"),
            "updated_at": doc.get("updated_at"),
            "message_count": len(messages),
            "last_message": {
                "role": last_message.get("role"),
                "content": str(last_message.get("content", ""))[:160],
                "timestamp": last_message.get("timestamp"),
            } if last_message else None,
        })
    return output


async def create_conversation(conversation_id: str, title: str = "Copilot"):
    db = _get_db()
    now = dt.datetime.utcnow().isoformat()
    await db[MONGO_CHAT_COL].update_one(
        {"conversation_id": conversation_id},
        {
            "$setOnInsert": {
                "conversation_id": conversation_id,
                "title": title,
                "created_at": now,
                "updated_at": now,
                "messages": [],
            },
        },
        upsert=True,
    )


async def rename_conversation(conversation_id: str, title: str):
    db = _get_db()
    now = dt.datetime.utcnow().isoformat()
    await db[MONGO_CHAT_COL].update_one(
        {"conversation_id": conversation_id},
        {
            "$set": {
                "title": title,
                "updated_at": now,
            },
            "$setOnInsert": {
                "conversation_id": conversation_id,
                "created_at": now,
                "messages": [],
            },
        },
        upsert=True,
    )
