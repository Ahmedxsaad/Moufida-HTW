"""
Qdrant HTTP client for the XQdrant fork (port 6333).

Performs vector similarity search with optional score explanations.
Uses the same collection as the retrieval service: 'multimodal_knowledge'.
"""

import httpx
import logging
from typing import Any, Optional

from config.settings import QDRANT_URL, QDRANT_COLLECTION, EMBEDDING_DIM

logger = logging.getLogger(__name__)

# Reusable async HTTP client
_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    """Get or create the shared httpx client."""
    global _client
    if _client is None:
        _client = httpx.AsyncClient(base_url=QDRANT_URL, timeout=60.0)
        logger.info(f"Qdrant client initialized: {QDRANT_URL}")
    return _client


async def close():
    """Close the HTTP client connection."""
    global _client
    if _client:
        await _client.aclose()
        _client = None
        logger.info("Qdrant client closed")


# ── Collection status ─────────────────────────────────────────────────

async def check_collection_exists() -> bool:
    """Check if the multimodal_knowledge collection exists."""
    client = _get_client()
    try:
        r = await client.get(f"/collections/{QDRANT_COLLECTION}")
        return r.status_code == 200
    except Exception as e:
        logger.error(f"Failed to check collection: {e}")
        return False


async def get_collection_info() -> dict:
    """Get collection metadata (count, config)."""
    client = _get_client()
    r = await client.get(f"/collections/{QDRANT_COLLECTION}")
    r.raise_for_status()
    return r.json()


async def count_points() -> int:
    """Get the total number of points in the collection."""
    client = _get_client()
    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points/count",
        json={"exact": True},
    )
    r.raise_for_status()
    return r.json().get("result", {}).get("count", 0)


# ── Search ────────────────────────────────────────────────────────────

async def search(
    vector: list[float],
    limit: int = 10,
    with_explanation: bool = False,
    score_threshold: Optional[float] = None,
    filter_payload: Optional[dict] = None,
) -> list[dict]:
    """
    Perform similarity search in the Qdrant collection.

    Args:
        vector: Query embedding (512-dim for CLIP)
        limit: Maximum number of results
        with_explanation: Enable XQdrant score explanations (dimension contributions)
        score_threshold: Minimum cosine similarity (0-1)
        filter_payload: Qdrant filter dict (e.g., filter by file_type)

    Returns:
        List of search results with id, score, payload, and optional score_explanation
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

    try:
        r = await client.post(
            f"/collections/{QDRANT_COLLECTION}/points/search",
            json=body
        )
        r.raise_for_status()
        results = r.json().get("result", [])
        logger.info(f"Search returned {len(results)} results")
        return results
    except httpx.HTTPStatusError as e:
        logger.error(f"Qdrant search failed: {e.response.status_code} {e.response.text}")
        raise
    except Exception as e:
        logger.error(f"Qdrant search error: {e}")
        raise


async def get_point(point_id: int) -> dict | None:
    """Retrieve a specific point by ID."""
    client = _get_client()
    try:
        r = await client.get(f"/collections/{QDRANT_COLLECTION}/points/{point_id}")
        if r.status_code == 404:
            return None
        r.raise_for_status()
        return r.json().get("result")
    except Exception as e:
        logger.error(f"Failed to get point {point_id}: {e}")
        return None
