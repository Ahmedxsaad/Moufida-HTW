"""
Raw-HTTP client for the custom XQdrant fork running on port 6663.

We do NOT use the official qdrant-client library because our fork adds
the `with_explanation` request field and `score_explanation` response field.
All calls go through httpx.
"""

import httpx
import logging
from typing import Any

try:
    from knowledge_gap.config.settings import QDRANT_URL, QDRANT_COLLECTION, EMBEDDING_DIM
except ImportError:
    from config.settings import QDRANT_URL, QDRANT_COLLECTION, EMBEDDING_DIM

logger = logging.getLogger(__name__)

# Reusable async client
_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(base_url=QDRANT_URL, timeout=60.0)
    return _client


async def close():
    global _client
    if _client:
        await _client.aclose()
        _client = None


# ── Collection management ─────────────────────────────────────────────

async def ensure_collection():
    """Create the collection if it doesn't already exist."""
    client = _get_client()
    r = await client.get(f"/collections/{QDRANT_COLLECTION}")
    if r.status_code == 200:
        logger.info("Collection '%s' already exists.", QDRANT_COLLECTION)
        return

    body = {
        "vectors": {
            "size": EMBEDDING_DIM,
            "distance": "Cosine",
        }
    }
    r = await client.put(f"/collections/{QDRANT_COLLECTION}", json=body)
    r.raise_for_status()
    logger.info("Created collection '%s'.", QDRANT_COLLECTION)


async def collection_info() -> dict:
    client = _get_client()
    r = await client.get(f"/collections/{QDRANT_COLLECTION}")
    r.raise_for_status()
    return r.json()


# ── Points (upsert / get / delete) ────────────────────────────────────

async def upsert_point(point_id: int, vector: list[float], payload: dict):
    """Insert or update a single point."""
    client = _get_client()
    body = {
        "points": [
            {
                "id": point_id,
                "vector": vector,
                "payload": payload,
            }
        ]
    }
    r = await client.put(
        f"/collections/{QDRANT_COLLECTION}/points", json=body
    )
    r.raise_for_status()
    return r.json()


async def upsert_points_batch(points: list[dict]):
    """
    Batch upsert.  Each dict must have keys: id, vector, payload.
    """
    client = _get_client()
    body = {"points": points}
    r = await client.put(
        f"/collections/{QDRANT_COLLECTION}/points", json=body
    )
    r.raise_for_status()
    return r.json()


async def get_point(point_id: int) -> dict | None:
    client = _get_client()
    r = await client.get(
        f"/collections/{QDRANT_COLLECTION}/points/{point_id}"
    )
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json().get("result")


async def delete_point(point_id: int):
    client = _get_client()
    body = {"points": [point_id]}
    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points/delete", json=body
    )
    r.raise_for_status()


async def scroll_all(limit: int = 100, offset: int | None = None) -> dict:
    """Scroll through all points."""
    client = _get_client()
    body: dict[str, Any] = {"limit": limit, "with_payload": True, "with_vector": True}
    if offset is not None:
        body["offset"] = offset
    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points/scroll", json=body
    )
    r.raise_for_status()
    return r.json().get("result", {})


# ── Search (with optional XQdrant explanation) ────────────────────────

async def search(
    vector: list[float],
    limit: int = 10,
    with_explanation: bool = False,
    score_threshold: float | None = None,
    filter_payload: dict | None = None,
) -> list[dict]:
    """
    Similarity search.

    When *with_explanation=True* our XQdrant fork returns per-result
    ``score_explanation.top_dimensions`` listing the vector dimensions
    that contributed most to the cosine similarity.
    """
    client = _get_client()
    body: dict[str, Any] = {
        "vector": vector,
        "limit": limit,
        "with_payload": True,
        "with_explanation": with_explanation,
    }
    if score_threshold is not None:
        body["score_threshold"] = score_threshold
    if filter_payload:
        body["filter"] = filter_payload

    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points/search", json=body
    )
    r.raise_for_status()
    return r.json().get("result", [])


async def search_pair_explanation(
    vector_a: list[float], vector_b: list[float]
) -> list[dict]:
    """
    Get the XQdrant explanation between two specific vectors by searching
    for vector_b using vector_a with explanation enabled (limit 1).
    """
    results = await search(vector_a, limit=100, with_explanation=True)
    return results


# ── Count ──────────────────────────────────────────────────────────────

async def count_points() -> int:
    client = _get_client()
    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points/count",
        json={"exact": True},
    )
    r.raise_for_status()
    return r.json().get("result", {}).get("count", 0)
