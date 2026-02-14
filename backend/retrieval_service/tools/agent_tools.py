"""
Agent tools – callable functions for the LLM / agent layer.

These tools enable cross-modal search (image ↔ text ↔ audio …),
content-based file organization, and structured queries against
the multimodal knowledge graph.

Each function is designed to be invoked by an agent (tool-call interface)
or directly from a FastAPI endpoint.
"""

import logging
import shutil
from pathlib import Path
from typing import Optional
from PIL import Image

from embeddings.manager import get_embedding_manager
from storage import qdrant, mongo
from config.settings import MODALITY_COLORS

logger = logging.getLogger(__name__)


# ══════════════════════════════════════════════════════════════════════
#  CROSS-MODAL SEARCH TOOLS
# ══════════════════════════════════════════════════════════════════════

async def search_by_text(
    query: str,
    limit: int = 10,
    target_type: Optional[str] = None,
    with_explanation: bool = False,
) -> list[dict]:
    """
    Search the entire multimodal collection by natural-language text.

    Because everything is in CLIP space, this finds matching images, PDFs,
    audio transcripts, documents, etc.

    Args:
        query: natural language search query
        limit: max results
        target_type: optionally filter to a modality (image, text, pdf, audio, ...)
        with_explanation: request XQdrant dimension explanations
    """
    mgr = get_embedding_manager()
    vec = mgr.embed_text(query).tolist()

    filter_payload = None
    if target_type:
        filter_payload = {
            "must": [{"key": "file_type", "match": {"value": target_type}}]
        }

    results = await qdrant.search(
        vector=vec,
        limit=limit,
        with_explanation=with_explanation,
        filter_payload=filter_payload,
    )

    enriched = []
    for r in results:
        meta = await mongo.get_metadata_by_qdrant_id(r["id"])
        enriched.append({
            "qdrant_id": r["id"],
            "score": r.get("score", 0),
            "file_path": (meta or {}).get("file_path", r.get("payload", {}).get("file_path", "")),
            "file_type": (meta or {}).get("file_type", r.get("payload", {}).get("file_type", "")),
            "summary": (meta or {}).get("summary", r.get("payload", {}).get("summary", "")),
            "score_explanation": r.get("score_explanation"),
        })
    return enriched


async def search_by_image(
    image_path: str,
    limit: int = 10,
    target_type: Optional[str] = None,
    with_explanation: bool = False,
) -> list[dict]:
    """
    Search the collection using a local image file.

    This embeds the image via CLIP and finds similar items across all modalities.
    Use target_type to restrict results (e.g. target_type='pdf' to find PDFs 
    matching an image).
    """
    mgr = get_embedding_manager()
    img = Image.open(image_path).convert("RGB")
    vec = mgr.embed_image(img).tolist()

    filter_payload = None
    if target_type:
        filter_payload = {
            "must": [{"key": "file_type", "match": {"value": target_type}}]
        }

    results = await qdrant.search(
        vector=vec,
        limit=limit,
        with_explanation=with_explanation,
        filter_payload=filter_payload,
    )

    enriched = []
    for r in results:
        meta = await mongo.get_metadata_by_qdrant_id(r["id"])
        enriched.append({
            "qdrant_id": r["id"],
            "score": r.get("score", 0),
            "file_path": (meta or {}).get("file_path", ""),
            "file_type": (meta or {}).get("file_type", ""),
            "summary": (meta or {}).get("summary", ""),
            "score_explanation": r.get("score_explanation"),
        })
    return enriched


async def search_similar_to_file(
    file_path: str,
    limit: int = 10,
    target_type: Optional[str] = None,
    with_explanation: bool = False,
) -> list[dict]:
    """
    Find items similar to an already-ingested file (by its path).

    Retrieves the stored vector from Qdrant and searches for neighbors.
    """
    meta = await mongo.get_metadata_by_path(file_path)
    if not meta or "qdrant_id" not in meta:
        return [{"error": f"File not found in index: {file_path}"}]

    point = await qdrant.get_point(meta["qdrant_id"])
    if not point or "vector" not in point:
        return [{"error": f"Vector not found for qdrant_id={meta['qdrant_id']}"}]

    filter_payload = None
    if target_type:
        filter_payload = {
            "must": [{"key": "file_type", "match": {"value": target_type}}]
        }

    results = await qdrant.search(
        vector=point["vector"],
        limit=limit + 1,  # +1 to skip self
        with_explanation=with_explanation,
        filter_payload=filter_payload,
    )

    enriched = []
    for r in results:
        if r["id"] == meta["qdrant_id"]:
            continue
        rmeta = await mongo.get_metadata_by_qdrant_id(r["id"])
        enriched.append({
            "qdrant_id": r["id"],
            "score": r.get("score", 0),
            "file_path": (rmeta or {}).get("file_path", ""),
            "file_type": (rmeta or {}).get("file_type", ""),
            "summary": (rmeta or {}).get("summary", ""),
            "score_explanation": r.get("score_explanation"),
        })
    return enriched[:limit]


# ══════════════════════════════════════════════════════════════════════
#  CONTENT-BASED FILE ORGANIZATION
# ══════════════════════════════════════════════════════════════════════

async def classify_files_by_query(
    source_directory: str,
    categories: dict[str, str],
) -> dict:
    """
    Classify files in a directory into categories defined by natural-language
    descriptions, then return the classification (without moving files).

    Args:
        source_directory: path to scan
        categories: mapping of folder_name → description
            e.g. {"people": "images with people in them",
                   "other": "everything else"}

    Returns:
        dict mapping folder_name → list of file paths
    """
    mgr = get_embedding_manager()

    # Embed each category description
    cat_names = list(categories.keys())
    cat_descriptions = list(categories.values())
    cat_vectors = mgr.embed_texts_batch(cat_descriptions)  # (N_cats, 512)

    import numpy as np

    source = Path(source_directory)
    if not source.is_dir():
        return {"error": f"Not a directory: {source_directory}"}

    from processors.dispatch import is_supported

    classification: dict[str, list[str]] = {name: [] for name in cat_names}

    for fpath in sorted(source.rglob("*")):
        if not fpath.is_file() or not is_supported(fpath):
            continue

        # Get or compute the embedding
        meta = await mongo.get_metadata_by_path(str(fpath.resolve()))
        if meta and "qdrant_id" in meta:
            point = await qdrant.get_point(meta["qdrant_id"])
            if point and "vector" in point:
                vec = np.array(point["vector"], dtype=np.float32)
            else:
                continue
        else:
            # Not ingested yet — do a quick embed
            from processors.dispatch import process_file
            doc = process_file(fpath)
            if doc is None or doc.embedding is None:
                continue
            vec = np.array(doc.embedding, dtype=np.float32)

        # Cosine similarity to each category
        sims = cat_vectors @ vec  # (N_cats,)
        best_idx = int(np.argmax(sims))
        classification[cat_names[best_idx]].append(str(fpath.resolve()))

    return classification


async def organize_files_by_query(
    source_directory: str,
    categories: dict[str, str],
    base_output_dir: Optional[str] = None,
    copy: bool = False,
) -> dict:
    """
    Classify files by semantic similarity to category descriptions, then
    actually move (or copy) them into sub-directories.

    Args:
        source_directory: path to scan
        categories: folder_name → natural language description
        base_output_dir: where to create category folders (defaults to source_directory)
        copy: if True, copy instead of move

    Returns:
        summary of what was moved/copied
    """
    classification = await classify_files_by_query(source_directory, categories)

    if "error" in classification:
        return classification

    base = Path(base_output_dir) if base_output_dir else Path(source_directory)
    summary: dict[str, list[str]] = {}

    for cat_name, files in classification.items():
        dest_dir = base / cat_name
        dest_dir.mkdir(parents=True, exist_ok=True)
        moved = []

        for fpath_str in files:
            fpath = Path(fpath_str)
            dest = dest_dir / fpath.name

            # Avoid overwriting
            if dest.exists():
                stem = fpath.stem
                suffix = fpath.suffix
                counter = 1
                while dest.exists():
                    dest = dest_dir / f"{stem}_{counter}{suffix}"
                    counter += 1

            try:
                if copy:
                    shutil.copy2(str(fpath), str(dest))
                else:
                    shutil.move(str(fpath), str(dest))

                # Update metadata in mongo
                if not copy:
                    old_meta = await mongo.get_metadata_by_path(str(fpath))
                    if old_meta:
                        old_meta["file_path"] = str(dest.resolve())
                        await mongo.upsert_metadata(old_meta)

                moved.append(str(dest))
            except Exception as e:
                logger.error("Failed to %s %s → %s: %s",
                             "copy" if copy else "move", fpath, dest, e)

        summary[cat_name] = moved

    return {
        "action": "copy" if copy else "move",
        "source": source_directory,
        "output": str(base),
        "result": summary,
        "total_files": sum(len(v) for v in summary.values()),
    }


# ══════════════════════════════════════════════════════════════════════
#  QUERY TOOLS (for agent use)
# ══════════════════════════════════════════════════════════════════════

async def list_files_by_type(file_type: str) -> list[dict]:
    """List all ingested files of a given type."""
    docs = await mongo.search_metadata({"file_type": file_type})
    return [
        {
            "qdrant_id": d.get("qdrant_id"),
            "file_path": d.get("file_path", ""),
            "summary": d.get("summary", ""),
            "ingested_at": d.get("ingested_at", ""),
        }
        for d in docs
    ]


async def get_file_info(file_path: str) -> dict:
    """Get full metadata for a specific file."""
    meta = await mongo.get_metadata_by_path(file_path)
    if not meta:
        return {"error": f"File not found: {file_path}"}
    meta["_id"] = str(meta.get("_id", ""))
    return meta


async def get_neighbors(file_path: str, limit: int = 5) -> list[dict]:
    """Get the nearest neighbors of a file (from the pre-built graph)."""
    meta = await mongo.get_metadata_by_path(file_path)
    if not meta or "qdrant_id" not in meta:
        return [{"error": f"File not found: {file_path}"}]

    edges = await mongo.get_edges_for_node(meta["qdrant_id"])
    # Sort by score descending
    edges.sort(key=lambda e: e.get("score", 0), reverse=True)

    neighbors = []
    for e in edges[:limit]:
        other_id = e["target_id"] if e["source_id"] == meta["qdrant_id"] else e["source_id"]
        other_meta = await mongo.get_metadata_by_qdrant_id(other_id)
        neighbors.append({
            "qdrant_id": other_id,
            "file_path": (other_meta or {}).get("file_path", ""),
            "file_type": (other_meta or {}).get("file_type", ""),
            "summary": (other_meta or {}).get("summary", ""),
            "score": e["score"],
            "explanation": e.get("natural_explanation", ""),
        })
    return neighbors


# ══════════════════════════════════════════════════════════════════════
#  TOOL REGISTRY (for agent frameworks)
# ══════════════════════════════════════════════════════════════════════

TOOL_DEFINITIONS = [
    {
        "name": "search_by_text",
        "description": "Search the multimodal knowledge base using natural language. Finds images, PDFs, audio, documents matching the text query across all modalities.",
        "parameters": {
            "query": {"type": "string", "description": "Natural language search query", "required": True},
            "limit": {"type": "integer", "description": "Max results (default 10)", "required": False},
            "target_type": {"type": "string", "description": "Filter by modality: image, text, pdf, docx, audio, html, webpage", "required": False},
            "with_explanation": {"type": "boolean", "description": "Request dimension-level explanations from XQdrant", "required": False},
        },
        "handler": search_by_text,
    },
    {
        "name": "search_by_image",
        "description": "Search the knowledge base using an image file path. Finds similar items across all modalities (images, text, PDFs, etc.).",
        "parameters": {
            "image_path": {"type": "string", "description": "Absolute path to the query image", "required": True},
            "limit": {"type": "integer", "description": "Max results", "required": False},
            "target_type": {"type": "string", "description": "Filter by modality", "required": False},
            "with_explanation": {"type": "boolean", "required": False},
        },
        "handler": search_by_image,
    },
    {
        "name": "search_similar_to_file",
        "description": "Find items similar to an already-ingested file. Works for any modality — finds cross-modal matches.",
        "parameters": {
            "file_path": {"type": "string", "description": "Path of the source file (must be ingested)", "required": True},
            "limit": {"type": "integer", "required": False},
            "target_type": {"type": "string", "required": False},
            "with_explanation": {"type": "boolean", "required": False},
        },
        "handler": search_similar_to_file,
    },
    {
        "name": "organize_files_by_query",
        "description": "Organize files in a directory into folders based on semantic content. Provide category names and natural language descriptions. Example: {'people': 'images with people', 'nature': 'landscape and nature images'}",
        "parameters": {
            "source_directory": {"type": "string", "description": "Directory to organize", "required": True},
            "categories": {"type": "object", "description": "Mapping of folder name → natural language description", "required": True},
            "base_output_dir": {"type": "string", "description": "Where to create folders (defaults to source)", "required": False},
            "copy": {"type": "boolean", "description": "Copy instead of move", "required": False},
        },
        "handler": organize_files_by_query,
    },
    {
        "name": "classify_files_by_query",
        "description": "Classify files by semantic similarity without moving them. Returns which files belong to which category.",
        "parameters": {
            "source_directory": {"type": "string", "required": True},
            "categories": {"type": "object", "required": True},
        },
        "handler": classify_files_by_query,
    },
    {
        "name": "list_files_by_type",
        "description": "List all ingested files of a given type (image, text, pdf, docx, audio, html).",
        "parameters": {
            "file_type": {"type": "string", "required": True},
        },
        "handler": list_files_by_type,
    },
    {
        "name": "get_file_info",
        "description": "Get detailed metadata for a specific file in the knowledge base.",
        "parameters": {
            "file_path": {"type": "string", "required": True},
        },
        "handler": get_file_info,
    },
    {
        "name": "get_neighbors",
        "description": "Get the nearest neighbors of a file from the similarity graph, with explanations of why they are similar.",
        "parameters": {
            "file_path": {"type": "string", "required": True},
            "limit": {"type": "integer", "required": False},
        },
        "handler": get_neighbors,
    },
]
