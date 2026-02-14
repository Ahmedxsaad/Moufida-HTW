"""
Similarity-graph builder.

For every point in Qdrant, find its top-K neighbours (with XQdrant explanation),
generate a natural-language explanation of *why* they are similar, and persist
edges into MongoDB.
"""

import logging
from typing import Any

from storage import qdrant, mongo
from config.settings import GRAPH_TOP_K, GRAPH_EDGE_MIN_SCORE, MODALITY_COLORS

logger = logging.getLogger(__name__)


def _natural_explanation(
    source_meta: dict | None,
    target_meta: dict | None,
    score: float,
    score_explanation: dict | None,
) -> str:
    """
    Build a human-readable explanation for why two items are similar.
    Combines file-type heuristics with XQdrant dimension contributions.
    """
    src_type = (source_meta or {}).get("file_type", "item")
    tgt_type = (target_meta or {}).get("file_type", "item")
    src_summary = (source_meta or {}).get("summary", "")[:120]
    tgt_summary = (target_meta or {}).get("summary", "")[:120]

    parts: list[str] = []

    # Cosine similarity statement
    parts.append(
        f"This {src_type} is similar to this {tgt_type} (cosine similarity {score:.4f})."
    )

    # Topic overlap from summaries
    if src_summary and tgt_summary:
        parts.append(
            f'The {src_type} is about "{src_summary}" '
            f'while the {tgt_type} is about "{tgt_summary}".'
        )

    # XQdrant dimension explanation
    if score_explanation and "top_dimensions" in score_explanation:
        dims = score_explanation["top_dimensions"][:5]
        dim_strs = [
            f"dimension {d['dimension']} (contribution {d['contribution']:.4f})"
            for d in dims
        ]
        parts.append(
            "Top contributing embedding dimensions: " + ", ".join(dim_strs) + "."
        )

    return " ".join(parts)


async def build_graph_for_point(qdrant_id: int):
    """
    Find top-K neighbours for a single point and store edges.
    """
    point = await qdrant.get_point(qdrant_id)
    if not point:
        logger.warning("Point %d not found in Qdrant.", qdrant_id)
        return

    vector = point.get("vector", [])
    results = await qdrant.search(
        vector=vector, limit=GRAPH_TOP_K + 1, with_explanation=True
    )

    source_meta = await mongo.get_metadata_by_qdrant_id(qdrant_id)

    for hit in results:
        target_id = hit["id"]
        if target_id == qdrant_id:
            continue  # skip self

        score = hit.get("score", 0.0)
        explanation_raw = hit.get("score_explanation", None)
        target_meta = await mongo.get_metadata_by_qdrant_id(target_id)

        natural = _natural_explanation(
            source_meta, target_meta, score, explanation_raw
        )

        is_new = await mongo.upsert_edge(
            source_id=qdrant_id,
            target_id=target_id,
            score=score,
            explanation=explanation_raw,
            natural_explanation=natural,
        )

        # Record edge in timeline for animation replay
        if is_new:
            await mongo.record_edge_event(
                source_id=qdrant_id,
                target_id=target_id,
                score=score,
                natural_explanation=natural,
            )


async def rebuild_full_graph():
    """
    Rebuild the entire similarity graph from scratch.
    """
    logger.info("Rebuilding full similarity graph …")
    await mongo.clear_graph()

    # scroll through all points
    offset = None
    processed = 0
    while True:
        batch = await qdrant.scroll_all(limit=50, offset=offset)
        points = batch.get("points", [])
        if not points:
            break

        for pt in points:
            await build_graph_for_point(pt["id"])
            processed += 1

        next_offset = batch.get("next_page_offset")
        if next_offset is None:
            break
        offset = next_offset

    logger.info("Graph rebuild complete. Processed %d points.", processed)
    return processed


async def get_node_graph(qdrant_id: int) -> dict:
    """
    Return the sub-graph around a single node: its metadata + edges.
    """
    meta = await mongo.get_metadata_by_qdrant_id(qdrant_id)
    edges = await mongo.get_edges_for_node(qdrant_id)

    # Enrich edges with target metadata
    enriched_edges = []
    for e in edges:
        other_id = e["target_id"] if e["source_id"] == qdrant_id else e["source_id"]
        other_meta = await mongo.get_metadata_by_qdrant_id(other_id)
        enriched_edges.append({
            "other_id": other_id,
            "score": e["score"],
            "other_file_path": (other_meta or {}).get("file_path", ""),
            "other_file_type": (other_meta or {}).get("file_type", ""),
            "other_summary": (other_meta or {}).get("summary", ""),
            "natural_explanation": e.get("natural_explanation", ""),
            "dimension_explanation": e.get("explanation", {}),
        })

    return {
        "node": {
            "qdrant_id": qdrant_id,
            "file_path": (meta or {}).get("file_path", ""),
            "file_type": (meta or {}).get("file_type", ""),
            "summary": (meta or {}).get("summary", ""),
            "color": MODALITY_COLORS.get((meta or {}).get("file_type", ""), "#90A4AE"),
        },
        "edges": enriched_edges,
    }


async def get_full_graph_data() -> dict:
    """Return nodes + edges for visualisation, with modality colors and temporal ordering."""
    all_meta = await mongo.get_metadata_sorted_by_ingestion(limit=5000)
    all_edges = await mongo.get_edges_sorted_by_creation(limit=10000)

    nodes = []
    for m in all_meta:
        ftype = m.get("file_type", "text")
        nodes.append({
            "id": m.get("qdrant_id"),
            "file_path": m.get("file_path", ""),
            "file_type": ftype,
            "summary": m.get("summary", ""),
            "color": MODALITY_COLORS.get(ftype, "#90A4AE"),
            "ingestion_order": m.get("ingestion_order", 0),
            "ingested_at": m.get("ingested_at", ""),
        })

    edges = []
    for e in all_edges:
        edges.append({
            "source": e["source_id"],
            "target": e["target_id"],
            "score": e["score"],
            "natural_explanation": e.get("natural_explanation", ""),
            "created_at": e.get("created_at", ""),
        })

    return {"nodes": nodes, "edges": edges}


async def get_animation_timeline(skip: int = 0, limit: int = 5000) -> dict:
    """
    Return the full creation timeline for animating the graph.

    The timeline is an ordered sequence of events:
      - node_added:  {seq, event_type, qdrant_id, file_type, color, ...}
      - edge_added:  {seq, event_type, source_id, target_id, score, ...}

    The frontend can replay these in order to animate the graph being
    constructed point-by-point, edge-by-edge (Obsidian-style).
    """
    events = await mongo.get_timeline(skip=skip, limit=limit)

    # Enrich node events with modality colors
    for ev in events:
        if ev["event_type"] == "node_added":
            ftype = ev.get("file_type", "text")
            ev["color"] = MODALITY_COLORS.get(ftype, "#90A4AE")

    return {"timeline": events, "count": len(events)}
