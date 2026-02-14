"""
Ingestion pipeline – the single function that processors, watcher, and API
all funnel through.
"""

import logging
from pathlib import Path

from processors.dispatch import process_file
from processors.base import ProcessedDocument
from storage import qdrant, mongo
from graph.builder import build_graph_for_point

logger = logging.getLogger(__name__)


async def ingest_file(path: Path) -> dict:
    """
    Full pipeline for a single file:
      1. Check if already ingested (by hash) → skip if unchanged.
      2. Process (extract text, summarise, embed).
      3. Upsert vector into Qdrant.
      4. Store metadata into MongoDB.
      5. Update graph edges for the new point.

    Returns a summary dict.
    """
    path = path.resolve()
    logger.info("Ingesting: %s", path)

    # 1. Check for duplicates
    existing = await mongo.get_metadata_by_path(str(path))

    # 2. Process
    doc: ProcessedDocument | None = process_file(path)
    if doc is None:
        return {"status": "skipped", "reason": "unsupported format", "path": str(path)}

    if existing and existing.get("file_hash") == doc.file_hash:
        return {"status": "skipped", "reason": "unchanged", "path": str(path)}

    # 3. Assign a qdrant_id (reuse if updating)
    qdrant_id: int
    is_new: bool
    if existing and "qdrant_id" in existing:
        qdrant_id = existing["qdrant_id"]
        is_new = False
    else:
        qdrant_id = await mongo.next_qdrant_id()
        is_new = True

    # 4. Upsert into Qdrant
    payload = {
        "file_path": doc.file_path,
        "file_type": doc.file_type,
        "summary": doc.summary,
        "content_preview": doc.content_text[:500],
        "file_hash": doc.file_hash,
    }
    payload.update(doc.extra_meta)

    await qdrant.upsert_point(
        point_id=qdrant_id,
        vector=doc.embedding,
        payload=payload,
    )

    # 5. Upsert metadata into MongoDB
    ingestion_order = await mongo.next_ingestion_order() if is_new else existing.get("ingestion_order", 0)
    meta_doc = {
        "file_path": doc.file_path,
        "file_type": doc.file_type,
        "file_hash": doc.file_hash,
        "file_size": doc.file_size,
        "created_at": doc.created_at,
        "summary": doc.summary,
        "content_text": doc.content_text,
        "qdrant_id": qdrant_id,
        "ingestion_order": ingestion_order,
        "extra_meta": doc.extra_meta,
    }
    await mongo.upsert_metadata(meta_doc)

    # 6. Record timeline event for animation
    if is_new:
        await mongo.record_node_event(
            qdrant_id=qdrant_id,
            file_type=doc.file_type,
            file_path=doc.file_path,
            summary=doc.summary,
        )

    # 7. Build graph edges for the new point
    try:
        await build_graph_for_point(qdrant_id)
    except Exception as e:
        logger.warning("Graph update failed for %d: %s", qdrant_id, e)

    logger.info("Ingested %s → qdrant_id=%d", path.name, qdrant_id)
    return {
        "status": "ingested",
        "path": str(path),
        "qdrant_id": qdrant_id,
        "file_type": doc.file_type,
        "summary": doc.summary[:200],
    }


async def ingest_directory(directory: str) -> list[dict]:
    """Walk a directory and ingest every supported file."""
    results = []
    root = Path(directory)
    if not root.is_dir():
        return [{"status": "error", "reason": f"not a directory: {directory}"}]

    from processors.dispatch import is_supported

    for p in sorted(root.rglob("*")):
        if p.is_file() and is_supported(p):
            r = await ingest_file(p)
            results.append(r)
    return results
