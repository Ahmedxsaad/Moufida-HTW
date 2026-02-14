"""
Organisation Orchestrator – the main pipeline that ties everything together.

Pipeline
--------
1. Parse user query  →  criteria  (via LLM)
2. Load file metadata from MongoDB  (``file_metadata`` + ``timeline_events``)
3. Fetch embeddings from Qdrant
4. Cluster files using the appropriate strategy
5. Name folders (LLM or deterministic)
6. Build proposed plan (dry-run)
7. If confirmed → move files, update MongoDB, record events
"""

import logging
from pathlib import Path
from typing import Any

from storage import mongo, qdrant
from services import llm, clustering, filesystem
from config.settings import MAX_FILES_PER_RUN, CLUSTER_MIN_SCORE

logger = logging.getLogger(__name__)


# ── Data-loading helpers ──────────────────────────────────────────────

async def _load_file_records(root_directory: str) -> list[dict[str, Any]]:
    """Load metadata for every ingested file inside *root_directory*.

    For files that exist on disk but are not in MongoDB we still include
    them with whatever info we can gather (path, extension).
    """
    # 1. Get metadata from MongoDB for files in this directory
    db_records = await mongo.get_metadata_in_directory(root_directory)

    # Build lookup by path
    path_set = {r["file_path"] for r in db_records}

    # 2. Also walk the filesystem to catch un-ingested files
    disk_files = filesystem.list_files(root_directory)
    for fp in disk_files:
        fp_str = str(fp.resolve())
        if fp_str not in path_set:
            db_records.append({
                "file_path": fp_str,
                "file_type": _guess_file_type(fp),
                "summary": "",
                "qdrant_id": None,
            })

    return db_records


def _guess_file_type(p: Path) -> str:
    ext = p.suffix.lower()
    mapping = {
        ".jpg": "image", ".jpeg": "image", ".png": "image",
        ".bmp": "image", ".gif": "image", ".webp": "image", ".tiff": "image",
        ".txt": "text", ".md": "text", ".csv": "text", ".log": "text",
        ".pdf": "pdf",
        ".docx": "docx",
        ".mp3": "audio", ".wav": "audio", ".flac": "audio",
        ".ogg": "audio", ".m4a": "audio", ".webm": "audio",
        ".html": "html", ".htm": "html",
    }
    return mapping.get(ext, "unknown")


async def _enrich_with_vectors(records: list[dict]) -> list[dict]:
    """Fetch vectors from Qdrant for every record that has a ``qdrant_id``."""
    qdrant_ids = [r["qdrant_id"] for r in records if r.get("qdrant_id") is not None]
    if not qdrant_ids:
        return records

    # Batch fetch
    points = await qdrant.get_points_batch(qdrant_ids)

    # Build lookup id → vector
    id_to_vec: dict[int, list[float]] = {}
    for pt in points:
        pid = pt.get("id")
        vec = pt.get("vector")
        if pid is not None and vec:
            id_to_vec[pid] = vec

    for rec in records:
        qid = rec.get("qdrant_id")
        if qid is not None and qid in id_to_vec:
            rec["vector"] = id_to_vec[qid]

    return records


# ── Plan building ─────────────────────────────────────────────────────

def _build_proposed_structure(
    clusters: clustering.ClusterMap,
    folder_names: dict[int, str],
) -> dict[str, list[str]]:
    """Return {folder_name: [filename, …]} for the dry-run response."""
    structure: dict[str, list[str]] = {}
    for cid, recs in clusters.items():
        fname = folder_names.get(cid, f"Folder_{cid}")
        structure[fname] = [
            Path(r["file_path"]).name for r in recs
        ]
    return structure


# ══════════════════════════════════════════════════════════════════════
#  PUBLIC API
# ══════════════════════════════════════════════════════════════════════

async def organise(
    query: str,
    root_directory: str,
    dry_run: bool = True,
) -> dict[str, Any]:
    """Full organisation pipeline.

    Returns
    -------
    dict
        If *dry_run* is True  → proposed plan with ``proposed_structure``.
        If *dry_run* is False → applied result with move details.
    """
    root_path = Path(root_directory).resolve()
    if not root_path.is_dir():
        return {"error": f"Not a valid directory: {root_directory}"}

    root_dir_str = str(root_path)

    # ── Step 1: Parse query ───────────────────────────────────────────
    logger.info("Step 1 – Parsing user query …")
    try:
        parsed = await llm.parse_user_query(query)
    except Exception as exc:
        logger.warning("LLM unavailable, falling back to semantic_similarity: %s", exc)
        parsed = {"criteria": "semantic_similarity", "custom_description": ""}

    criteria = parsed.get("criteria", "semantic_similarity")
    custom_desc = parsed.get("custom_description", "")
    logger.info("Interpreted criteria: %s", criteria)

    # ── Step 2: Load file metadata ────────────────────────────────────
    logger.info("Step 2 – Loading file metadata …")
    records = await _load_file_records(root_dir_str)
    if not records:
        return {"error": "No files found in the specified directory."}

    if len(records) > MAX_FILES_PER_RUN:
        records = records[:MAX_FILES_PER_RUN]
        logger.warning("Truncated to %d files.", MAX_FILES_PER_RUN)

    logger.info("Loaded %d file records.", len(records))

    # ── Step 3: Fetch embeddings ──────────────────────────────────────
    logger.info("Step 3 – Fetching embeddings from Qdrant …")
    records = await _enrich_with_vectors(records)
    vec_count = sum(1 for r in records if r.get("vector"))
    logger.info("Fetched %d / %d vectors.", vec_count, len(records))

    # ── Step 4: Cluster ───────────────────────────────────────────────
    logger.info("Step 4 – Clustering (strategy=%s) …", criteria)

    if criteria == "semantic_similarity":
        # Try graph-based first, fall back to DBSCAN
        qdrant_ids = {r["qdrant_id"] for r in records if r.get("qdrant_id") is not None}
        edges = await mongo.get_edges_for_nodes(qdrant_ids) if qdrant_ids else []
        if edges:
            clusters = clustering.cluster_by_graph(records, edges)
            logger.info("Graph-based clustering: %d clusters.", len(clusters))
        else:
            clusters = clustering.cluster_by_embeddings(records)
            logger.info("DBSCAN clustering: %d clusters.", len(clusters))

    elif criteria == "time":
        clusters = clustering.cluster_by_time(records)
        logger.info("Time-based clustering: %d clusters.", len(clusters))

    elif criteria == "file_type":
        clusters = clustering.cluster_by_file_type(records)
        logger.info("File-type clustering: %d clusters.", len(clusters))

    elif criteria == "custom":
        # For custom, fall back to embedding clustering for now
        clusters = clustering.cluster_by_embeddings(records)
        logger.info("Custom (embedding) clustering: %d clusters.", len(clusters))

    else:
        clusters = clustering.cluster_by_embeddings(records)
        logger.info("Default (embedding) clustering: %d clusters.", len(clusters))

    # ── Step 5: Name folders ──────────────────────────────────────────
    logger.info("Step 5 – Naming folders …")

    if criteria in ("time", "file_type"):
        folder_names = clustering.default_folder_names(clusters, criteria)
    else:
        # Build summaries per cluster for LLM naming
        cluster_summaries: dict[int, list[str]] = {}
        for cid, recs in clusters.items():
            summaries = [r.get("summary", "") or Path(r["file_path"]).name for r in recs]
            cluster_summaries[cid] = summaries

        try:
            folder_names = await llm.name_clusters(cluster_summaries)
        except Exception as exc:
            logger.warning("LLM folder-naming failed, using defaults: %s", exc)
            folder_names = clustering.default_folder_names(clusters, criteria)

        # Fill in any clusters the LLM missed
        for cid in clusters:
            if cid not in folder_names:
                if cid == -1:
                    folder_names[cid] = "Uncategorised"
                else:
                    folder_names[cid] = f"Cluster_{cid}"

    proposed = _build_proposed_structure(clusters, folder_names)
    logger.info("Proposed %d folders.", len(proposed))

    # ── Step 6: Dry-run response ──────────────────────────────────────
    if dry_run:
        return {
            "status": "dry_run",
            "interpreted_criteria": criteria,
            "custom_description": custom_desc,
            "proposed_structure": proposed,
            "total_files": sum(len(v) for v in proposed.values()),
            "total_folders": len(proposed),
            "explanation": (
                f"Files grouped by {criteria}. "
                f"{len(proposed)} folders proposed for {sum(len(v) for v in proposed.values())} files."
            ),
        }

    # ── Step 7: Apply – create folders & move files ───────────────────
    logger.info("Step 7 – Applying organisation …")

    folders_created: list[str] = []
    files_moved: int = 0
    move_details: list[dict] = []

    for cid, recs in clusters.items():
        fname = folder_names.get(cid, f"Folder_{cid}")
        folder_path = str(root_path / fname)

        # Create the directory
        filesystem.create_directory(folder_path, root_dir_str)
        folders_created.append(folder_path)

        # Record cluster event
        await mongo.record_cluster_event(
            folder_name=fname,
            folder_path=folder_path,
            file_count=len(recs),
            cluster_id=cid,
            explanation=f"Created by organisation service ({criteria})",
        )

        # Move each file
        for rec in recs:
            old_path = rec["file_path"]
            file_name = Path(old_path).name
            new_path_candidate = str(Path(folder_path) / file_name)

            # Skip if already in correct folder
            if str(Path(old_path).parent.resolve()) == str(Path(folder_path).resolve()):
                continue

            try:
                actual_new_path = filesystem.move_file(
                    old_path, new_path_candidate, root_dir_str
                )
            except filesystem.FilesystemError as exc:
                logger.error("Move failed for %s: %s", old_path, exc)
                continue

            # Update MongoDB metadata
            await mongo.update_file_path(old_path, actual_new_path)

            # Generate explanation
            explanation = ""
            try:
                summary = rec.get("summary", "") or Path(old_path).name
                explanation = await llm.explain_move(summary, fname)
            except Exception:
                explanation = f"Moved to {fname} based on {criteria}"

            # Record timeline event
            await mongo.record_move_event(
                qdrant_id=rec.get("qdrant_id", -1),
                old_path=old_path,
                new_path=actual_new_path,
                folder_name=fname,
                cluster_id=cid,
                explanation=explanation,
            )

            move_details.append({
                "old_path": old_path,
                "new_path": actual_new_path,
                "folder": fname,
                "explanation": explanation,
            })
            files_moved += 1

    logger.info("Organisation complete. %d files moved into %d folders.",
                files_moved, len(folders_created))

    return {
        "status": "applied",
        "interpreted_criteria": criteria,
        "folders_created": folders_created,
        "files_moved": files_moved,
        "db_updated": True,
        "details": move_details,
    }
