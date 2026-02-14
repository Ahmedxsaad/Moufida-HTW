"""
Raw-HTTP client for the hosted XQdrant instance.

We reuse the same raw-HTTP pattern as the retrieval_service — no official
``qdrant-client`` library because the XQdrant fork adds ``with_explanation``
and ``score_explanation`` fields.

The organisation service only *reads* from Qdrant (fetching vectors for
clustering); it never upserts new points.
"""

import httpx
import logging
from typing import Any

from config.settings import QDRANT_URL, QDRANT_COLLECTION

logger = logging.getLogger(__name__)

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


# ── Point retrieval ───────────────────────────────────────────────────

async def get_point(point_id: int) -> dict | None:
    """Fetch a single point (vector + payload) by ID."""
    client = _get_client()
    r = await client.get(
        f"/collections/{QDRANT_COLLECTION}/points/{point_id}"
    )
    if r.status_code == 404:
        return None
    r.raise_for_status()
    return r.json().get("result")


async def get_points_batch(point_ids: list[int]) -> list[dict]:
    """Fetch multiple points by ID in a single request."""
    if not point_ids:
        return []
    client = _get_client()
    body = {
        "ids": point_ids,
        "with_payload": True,
        "with_vector": True,
    }
    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points", json=body
    )
    r.raise_for_status()
    return r.json().get("result", [])


async def scroll_all(limit: int = 100, offset: int | None = None) -> dict:
    """Scroll through all points (with vectors)."""
    client = _get_client()
    body: dict[str, Any] = {"limit": limit, "with_payload": True, "with_vector": True}
    if offset is not None:
        body["offset"] = offset
    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points/scroll", json=body
    )
    r.raise_for_status()
    return r.json().get("result", {})


# ── Search ────────────────────────────────────────────────────────────

async def search(
    vector: list[float],
    limit: int = 10,
    with_explanation: bool = False,
    score_threshold: float | None = None,
    filter_payload: dict | None = None,
) -> list[dict]:
    """Similarity search against the collection."""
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


# ── Collection info ───────────────────────────────────────────────────

async def collection_info() -> dict:
    client = _get_client()
    r = await client.get(f"/collections/{QDRANT_COLLECTION}")
    r.raise_for_status()
    return r.json()


async def count_points() -> int:
    client = _get_client()
    r = await client.post(
        f"/collections/{QDRANT_COLLECTION}/points/count",
        json={"exact": True},
    )
    r.raise_for_status()
    return r.json().get("result", {}).get("count", 0)
