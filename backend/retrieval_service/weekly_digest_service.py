"""
Weekly Memory Digest Service

Generates a personal weekly summary from the user's chat history:
recurring topics, forgotten intentions, reminders, interests, and highlights.
"""

import datetime as dt
from typing import Optional, List, Dict, Any
from collections import Counter
import re
from pymongo import ASCENDING
from storage import mongo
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

# --- Extraction (personal chat-focused) ---

def extract_recurring_topics(summaries: List[str]) -> List[str]:
    """Find topics the user kept coming back to (appeared in 2+ sessions)."""
    # Extract key noun phrases / subjects by simple keyword frequency
    word_freq: Counter = Counter()
    stopwords = {
        "user", "asked", "about", "the", "and", "for", "how", "to", "a", "an",
        "in", "of", "is", "it", "that", "this", "with", "also", "mentioned",
        "again", "time", "week", "said", "wanted", "want", "still", "keep",
        "hasn't", "haven't", "yet", "first", "second", "third", "fourth", "fifth",
    }
    for s in summaries:
        words = re.findall(r'[a-z]+', s.lower())
        for w in words:
            if w not in stopwords and len(w) > 3:
                word_freq[w] += 1

    # Topics mentioned in 2+ separate summaries
    recurring_words = {w for w, c in word_freq.items() if c >= 2}

    # Map back to the summaries that contain those words for human-readable output
    topic_summaries: Dict[str, List[str]] = {}
    for s in summaries:
        s_lower = s.lower()
        for w in recurring_words:
            if w in s_lower:
                topic_summaries.setdefault(w, [])
                if s not in topic_summaries[w]:
                    topic_summaries[w].append(s)

    # Return the recurring topics sorted by frequency (most mentioned first)
    results = []
    seen = set()
    for word, count in word_freq.most_common():
        if word in recurring_words:
            for s in topic_summaries.get(word, []):
                if s not in seen:
                    results.append(s)
                    seen.add(s)
    return results

def extract_forgotten_intentions(summaries: List[str], content_texts: List[str]) -> List[str]:
    """Find things the user said they'd do but likely hasn't done (or keeps postponing)."""
    intention_keywords = [
        "i'll", "i will", "gonna", "going to", "i should",
        "i need to", "i want to", "i gotta", "i must",
        "start next week", "do it tomorrow", "remind me",
        "keep forgetting", "keep saying", "haven't", "still haven't",
        "haven't done", "collecting hobbies", "for sure",
    ]
    results = []
    all_texts = summaries + content_texts
    seen = set()
    for text in all_texts:
        lower = text.lower()
        if any(kw in lower for kw in intention_keywords):
            # Use the summary if available (shorter), fall back to snippet
            snippet = text if len(text) < 200 else text[:200] + "…"
            if snippet not in seen:
                results.append(snippet)
                seen.add(snippet)
    return results

def extract_reminders(summaries: List[str], content_texts: List[str]) -> List[str]:
    """Find things with deadlines or urgency the user mentioned."""
    reminder_keywords = [
        "before friday", "before monday", "by the end of",
        "before the end", "deadline", "due", "appointment",
        "call the", "email", "reply to", "text", "respond to",
        "don't forget", "must do", "last chance",
    ]
    results = []
    all_texts = summaries + content_texts
    seen = set()
    for text in all_texts:
        lower = text.lower()
        if any(kw in lower for kw in reminder_keywords):
            snippet = text if len(text) < 200 else text[:200] + "…"
            if snippet not in seen:
                results.append(snippet)
                seen.add(snippet)
    return results

def extract_interests(summaries: List[str]) -> List[str]:
    """Topics the user showed curiosity about (even if only once)."""
    interest_keywords = [
        "interested", "curious", "want to learn", "want to start",
        "getting into", "how do", "how does", "what's a good",
        "recommend", "beginner", "started",
    ]
    results = []
    seen = set()
    for s in summaries:
        lower = s.lower()
        if any(kw in lower for kw in interest_keywords):
            if s not in seen:
                results.append(s)
                seen.add(s)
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
            "executive_summary": "No chats this week — nothing to summarise.",
            "recurring_topics": [],
            "forgotten_intentions": [],
            "reminders": [],
            "interests": [],
            "highlights": []
        }
        await digests.insert_one({
            "week_start": week_start.date().isoformat(),
            "week_end": week_end.date().isoformat(),
            "json_digest": digest,
            "created_at": dt.datetime.utcnow().isoformat()
        })
        return digest

    summaries = [m.get("summary", "") for m in memories]
    content_texts = [m.get("content_text", "") for m in memories]

    # --- Extraction ---
    recurring_topics = extract_recurring_topics(summaries)
    forgotten_intentions = extract_forgotten_intentions(summaries, content_texts)
    reminders = extract_reminders(summaries, content_texts)
    interests = extract_interests(summaries)

    # Highlights: top-N by 'importance' in extra_meta
    high_importance = sorted(
        memories,
        key=lambda m: m.get("extra_meta", {}).get("importance", 0),
        reverse=True
    )[:5]
    highlights = [m.get("summary", "") for m in high_importance]

    # --- Executive summary (local LLM summarizer, fallback to concat) ---
    mgr = get_embedding_manager()
    summary_parts = []
    if recurring_topics:
        summary_parts.append(f"You kept coming back to: {', '.join(recurring_topics[:3])[:100]}")
    if forgotten_intentions:
        summary_parts.append(f"Still on your plate: {forgotten_intentions[0][:100]}")
    if reminders:
        summary_parts.append(f"Don't forget: {reminders[0][:100]}")
    summary_input = ". ".join(summary_parts) if summary_parts else ". ".join(summaries[:3])
    executive_summary = mgr.summarise(summary_input, max_length=80, min_length=20)

    digest = {
        "week_range": f"{week_start.date()} to {week_end.date()}",
        "executive_summary": executive_summary,
        "recurring_topics": recurring_topics,
        "forgotten_intentions": forgotten_intentions,
        "reminders": reminders,
        "interests": interests,
        "highlights": highlights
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

