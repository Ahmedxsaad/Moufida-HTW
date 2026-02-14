"""
Weekly Memory Digest Service

Generates a structured summary of key decisions, topics, open tasks, pivots, and high-importance memories for the past week.
"""

import datetime as dt
from typing import Optional, List, Dict, Any
from pymongo import ASCENDING
from storage import mongo, qdrant
from embeddings.manager import get_embedding_manager
import numpy as np
from sklearn.cluster import KMeans
import logging

logger = logging.getLogger(__name__)

# --- Config ---
DIGEST_COLLECTION = "weekly_digests"
DEFAULT_CLUSTER_K = 5

# --- Utility ---
def get_week_range(ref: Optional[dt.datetime] = None):
    ref = ref or dt.datetime.utcnow()
    start = ref - dt.timedelta(days=ref.weekday())  # Monday
    end = start + dt.timedelta(days=6)
    return start.replace(hour=0, minute=0, second=0, microsecond=0), end.replace(hour=23, minute=59, second=59, microsecond=999999)

async def fetch_memories_for_week(start: dt.datetime, end: dt.datetime) -> List[dict]:
    query = {
        "ingested_at": {"$gte": start.isoformat(), "$lte": end.isoformat()}
    }
    # Optionally filter by importance in extra_meta
    docs = await mongo.search_metadata(query, limit=10000)
    return docs

# --- Clustering ---
def cluster_embeddings(embeddings: List[List[float]], k: int) -> List[int]:
    if len(embeddings) < k:
        return list(range(len(embeddings)))  # Each its own cluster
    X = np.array(embeddings)
    kmeans = KMeans(n_clusters=k, random_state=42, n_init='auto')
    labels = kmeans.fit_predict(X)
    return labels

# --- Extraction ---
def extract_decisions(summaries: List[str]) -> List[str]:
    # Simple rule-based extraction
    keywords = ["decided", "approved", "will proceed", "agreed", "chosen", "selected", "confirmed"]
    results = []
    for s in summaries:
        if any(kw in s.lower() for kw in keywords):
            results.append(s)
    return results

def extract_tasks(summaries: List[str]) -> List[str]:
    keywords = ["todo", "pending", "needs to", "should", "must", "open task", "incomplete"]
    results = []
    for s in summaries:
        if any(kw in s.lower() for kw in keywords):
            results.append(s)
    return results

def extract_pivots(summaries: List[str]) -> List[str]:
    keywords = ["pivot", "change of plan", "switch", "shifted focus", "re-prioritized", "changed direction"]
    results = []
    for s in summaries:
        if any(kw in s.lower() for kw in keywords):
            results.append(s)
    return results

# --- Digest Generation ---
async def generate_and_store_digest(week_start: Optional[dt.datetime] = None, week_end: Optional[dt.datetime] = None) -> Dict[str, Any]:
    week_start, week_end = week_start or get_week_range()[0], week_end or get_week_range()[1]
    db = mongo._get_db()
    digests = db[DIGEST_COLLECTION]
    # Idempotency: check if digest exists
    existing = await digests.find_one({"week_start": week_start.date().isoformat()})
    if existing:
        logger.info(f"Weekly digest for {week_start.date()} already exists.")
        return existing["json_digest"]

    memories = await fetch_memories_for_week(week_start, week_end)
    if not memories:
        digest = {
            "week_range": f"{week_start.date()} to {week_end.date()}",
            "executive_summary": "No memories ingested this week.",
            "key_decisions": [],
            "main_topics": [],
            "open_tasks": [],
            "pivots_detected": [],
            "high_importance_memories": []
        }
        await digests.insert_one({
            "week_start": week_start.date().isoformat(),
            "week_end": week_end.date().isoformat(),
            "json_digest": digest,
            "created_at": dt.datetime.utcnow().isoformat()
        })
        return digest

    # --- Clustering ---
    embeddings = [m["embedding"] for m in memories if m.get("embedding")]
    summaries = [m.get("summary", "") for m in memories]
    k = min(DEFAULT_CLUSTER_K, max(2, len(embeddings)//5))
    labels = cluster_embeddings(embeddings, k)
    clusters = {i: [] for i in range(k)}
    for idx, label in enumerate(labels):
        clusters[label].append(memories[idx])

    # --- Main topics (cluster centroids) ---
    main_topics = []
    for c in clusters.values():
        texts = [m.get("summary", "") for m in c]
        # Use most common keywords/entities (simple approach)
        if texts:
            topic = max(set(texts), key=texts.count)
            main_topics.append(topic)

    # --- Extraction ---
    key_decisions = extract_decisions(summaries)
    open_tasks = extract_tasks(summaries)
    pivots_detected = extract_pivots(summaries)
    # High-importance: top-N by 'importance' in extra_meta, fallback to all
    high_importance = sorted(
        memories,
        key=lambda m: m.get("extra_meta", {}).get("importance", 0),
        reverse=True
    )[:5]
    high_importance_memories = [m.get("summary", "") for m in high_importance]

    # --- Executive summary (local LLM summarizer) ---
    mgr = get_embedding_manager()
    summary_input = "\n".join(main_topics + key_decisions + open_tasks + pivots_detected)
    executive_summary = mgr.summarise(summary_input, max_length=80, min_length=20)

    digest = {
        "week_range": f"{week_start.date()} to {week_end.date()}",
        "executive_summary": executive_summary,
        "key_decisions": key_decisions,
        "main_topics": main_topics,
        "open_tasks": open_tasks,
        "pivots_detected": pivots_detected,
        "high_importance_memories": high_importance_memories
    }
    await digests.insert_one({
        "week_start": week_start.date().isoformat(),
        "week_end": week_end.date().isoformat(),
        "json_digest": digest,
        "created_at": dt.datetime.utcnow().isoformat()
    })
    logger.info(f"Weekly digest for {week_start.date()} generated.")
    return digest

async def get_latest_digest() -> Optional[Dict[str, Any]]:
    db = mongo._get_db()
    digests = db[DIGEST_COLLECTION]
    doc = await digests.find_one(sort=[("created_at", -1)])
    return doc["json_digest"] if doc else None

async def get_digest_by_week(week_start: str) -> Optional[Dict[str, Any]]:
    db = mongo._get_db()
    digests = db[DIGEST_COLLECTION]
    doc = await digests.find_one({"week_start": week_start})
    return doc["json_digest"] if doc else None

# --- Indexes (to be called on startup) ---
async def ensure_digest_indexes():
    db = mongo._get_db()
    digests = db[DIGEST_COLLECTION]
    await digests.create_index([("week_start", ASCENDING)], unique=True)
    await digests.create_index([("created_at", ASCENDING)])

