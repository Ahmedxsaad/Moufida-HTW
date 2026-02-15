"""
FastAPI routes for the Retrieval Service.
"""

from __future__ import annotations
import logging
import mimetypes
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, UploadFile, File, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from config.manager import (
    load_watched_dirs,
    add_watched_dir,
    remove_watched_dir,
)
from api.ingest import ingest_file, ingest_directory
from processors.webpage import process_url
from storage import qdrant, mongo
from graph.builder import (
    rebuild_full_graph,
    get_node_graph,
    get_full_graph_data,
    get_animation_timeline,
    build_graph_for_point,
)
from embeddings.manager import get_embedding_manager
from tools.agent_tools import (
    search_by_text as tool_search_text,
    search_by_image as tool_search_image,
    search_similar_to_file,
    classify_files_by_query,
    organize_files_by_query,
    list_files_by_type,
    get_file_info,
    get_neighbors,
    TOOL_DEFINITIONS,
)

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic models ──────────────────────────────────────────────────

class DirRequest(BaseModel):
    directory: str

class URLRequest(BaseModel):
    url: str

class SearchTextRequest(BaseModel):
    query: str
    limit: int = 10
    with_explanation: bool = False

class SearchImageRequest(BaseModel):
    limit: int = 10
    with_explanation: bool = False

class SimilarFileRequest(BaseModel):
    file_path: str
    limit: int = 10
    target_type: Optional[str] = None
    with_explanation: bool = False

class ClassifyRequest(BaseModel):
    source_directory: str
    categories: dict[str, str]   # folder_name → description

class OrganizeRequest(BaseModel):
    source_directory: str
    categories: dict[str, str]
    base_output_dir: Optional[str] = None
    copy_files: bool = False

class ToolCallRequest(BaseModel):
    """Generic tool-call envelope for the agent."""
    tool_name: str
    arguments: dict


class ChatMessageRequest(BaseModel):
    id: str | None = None
    role: str
    content: str
    timestamp: int | None = None


class ChatAppendRequest(BaseModel):
    message: ChatMessageRequest
    title: str = "Copilot"


class ChatConversationCreateRequest(BaseModel):
    title: str = "Copilot"


class ChatConversationRenameRequest(BaseModel):
    title: str


# ══════════════════════════════════════════════════════════════════════
#  CONFIG – watched directories
# ══════════════════════════════════════════════════════════════════════

@router.get("/config/directories")
async def list_directories():
    return {"watched_directories": load_watched_dirs()}


@router.post("/config/directories")
async def add_directory(req: DirRequest):
    """Add a directory to the watch list and immediately ingest it."""
    p = Path(req.directory)
    if not p.is_dir():
        raise HTTPException(400, f"Not a valid directory: {req.directory}")
    dirs = add_watched_dir(req.directory)

    # Notify the watcher (handled at app level on startup / refresh)
    return {"watched_directories": dirs, "message": "Directory added."}


@router.delete("/config/directories")
async def remove_directory(req: DirRequest):
    dirs = remove_watched_dir(req.directory)
    return {"watched_directories": dirs, "message": "Directory removed."}


# ══════════════════════════════════════════════════════════════════════
#  INGEST
# ══════════════════════════════════════════════════════════════════════

@router.post("/ingest/file")
async def ingest_single_file(req: DirRequest):
    """Manually ingest a single file by path."""
    p = Path(req.directory)
    if not p.is_file():
        raise HTTPException(400, f"Not a valid file: {req.directory}")
    result = await ingest_file(p)
    return result


@router.post("/ingest/directory")
async def ingest_dir(req: DirRequest):
    """Manually ingest all supported files in a directory."""
    results = await ingest_directory(req.directory)
    return {
        "total": len(results),
        "ingested": sum(1 for r in results if r["status"] == "ingested"),
        "skipped": sum(1 for r in results if r["status"] == "skipped"),
        "details": results,
    }


@router.post("/ingest/url")
async def ingest_url(req: URLRequest):
    """Fetch and ingest a web page."""
    try:
        doc = process_url(req.url)
    except Exception as e:
        raise HTTPException(400, f"Failed to fetch URL: {e}")

    qdrant_id = await mongo.next_qdrant_id()
    payload = {
        "file_path": doc.file_path,
        "file_type": doc.file_type,
        "summary": doc.summary,
        "content_preview": doc.content_text[:500],
        "file_hash": doc.file_hash,
    }
    payload.update(doc.extra_meta)
    await qdrant.upsert_point(qdrant_id, doc.embedding, payload)

    meta_doc = {
        "file_path": doc.file_path,
        "file_type": doc.file_type,
        "file_hash": doc.file_hash,
        "file_size": doc.file_size,
        "created_at": doc.created_at,
        "summary": doc.summary,
        "content_text": doc.content_text,
        "qdrant_id": qdrant_id,
        "extra_meta": doc.extra_meta,
    }
    await mongo.upsert_metadata(meta_doc)

    try:
        await build_graph_for_point(qdrant_id)
    except Exception as e:
        logger.warning("Graph update failed: %s", e)

    return {
        "status": "ingested",
        "qdrant_id": qdrant_id,
        "url": req.url,
        "summary": doc.summary[:200],
    }


@router.post("/ingest/watched")
async def ingest_all_watched():
    """Ingest all files from every watched directory."""
    dirs = load_watched_dirs()
    all_results = []
    for d in dirs:
        res = await ingest_directory(d)
        all_results.extend(res)
    return {
        "total": len(all_results),
        "ingested": sum(1 for r in all_results if r["status"] == "ingested"),
        "skipped": sum(1 for r in all_results if r["status"] == "skipped"),
        "details": all_results,
    }


# ══════════════════════════════════════════════════════════════════════
#  SEARCH
# ══════════════════════════════════════════════════════════════════════

@router.post("/search/text")
async def search_by_text(req: SearchTextRequest):
    """Search the multimodal collection by text query."""
    mgr = get_embedding_manager()
    vec = mgr.embed_text(req.query).tolist()
    results = await qdrant.search(
        vector=vec, limit=req.limit, with_explanation=req.with_explanation
    )
    return {"query": req.query, "results": results}


@router.post("/search/image")
async def search_by_image(
    file: UploadFile = File(...),
    limit: int = 10,
    with_explanation: bool = False,
):
    """Search the multimodal collection by uploading an image."""
    from PIL import Image
    import io

    data = await file.read()
    img = Image.open(io.BytesIO(data)).convert("RGB")
    mgr = get_embedding_manager()
    vec = mgr.embed_image(img).tolist()

    results = await qdrant.search(
        vector=vec, limit=limit, with_explanation=with_explanation
    )
    return {"filename": file.filename, "results": results}


# ══════════════════════════════════════════════════════════════════════
#  GRAPH
# ══════════════════════════════════════════════════════════════════════

@router.get("/graph")
async def get_graph():
    """Full similarity graph (nodes + edges) for visualisation."""
    return await get_full_graph_data()


@router.post("/graph/rebuild")
async def rebuild_graph():
    """Rebuild the entire similarity graph from all stored vectors."""
    count = await rebuild_full_graph()
    return {"status": "rebuilt", "nodes_processed": count}


# ══════════════════════════════════════════════════════════════════════
#  STATUS / META
# ══════════════════════════════════════════════════════════════════════

@router.get("/status")
async def service_status():
    try:
        point_count = await qdrant.count_points()
        qdrant_ok = True
    except Exception:
        point_count = None
        qdrant_ok = False

    return {
        "service": "retrieval_service",
        "qdrant_reachable": qdrant_ok,
        "points_in_qdrant": point_count,
        "watched_directories": load_watched_dirs(),
    }


@router.get("/health")
async def service_health():
    return await service_status()


@router.get("/chat/conversations/{conversation_id}")
async def get_chat_conversation(conversation_id: str, limit: int = 200):
    data = await mongo.get_conversation(conversation_id, limit=limit)
    return data


@router.get("/chat/conversations")
async def list_chat_conversations(limit: int = 50):
    conversations = await mongo.list_conversations(limit=limit)
    return {"conversations": conversations}


@router.post("/chat/conversations/{conversation_id}")
async def create_chat_conversation(conversation_id: str, req: ChatConversationCreateRequest):
    await mongo.create_conversation(conversation_id, title=req.title)
    return {"status": "created", "conversation_id": conversation_id, "title": req.title}


@router.patch("/chat/conversations/{conversation_id}")
async def rename_chat_conversation(conversation_id: str, req: ChatConversationRenameRequest):
    title = req.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="title cannot be empty")
    await mongo.rename_conversation(conversation_id, title=title)
    return {"status": "renamed", "conversation_id": conversation_id, "title": title}


@router.post("/chat/conversations/{conversation_id}/messages")
async def append_chat_message(conversation_id: str, req: ChatAppendRequest):
    message = {
        "id": req.message.id,
        "role": req.message.role,
        "content": req.message.content,
        "timestamp": req.message.timestamp,
    }
    await mongo.append_conversation_message(conversation_id, message, title=req.title)
    return {"status": "ok", "conversation_id": conversation_id}


@router.delete("/chat/conversations/{conversation_id}")
async def clear_chat_conversation(conversation_id: str):
    await mongo.clear_conversation(conversation_id)
    return {"status": "cleared", "conversation_id": conversation_id}


@router.get("/metadata")
async def list_metadata(skip: int = 0, limit: int = 100):
    """Browse stored file metadata."""
    docs = await mongo.get_all_metadata(skip=skip, limit=limit)
    return {"count": len(docs), "metadata": docs}


@router.get("/metadata/{qdrant_id}")
async def get_file_detail(qdrant_id: int):
    """Get full metadata + content for a single file by qdrant_id."""
    doc = await mongo.get_metadata_by_qdrant_id(qdrant_id)
    if not doc:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="File not found")
    doc["_id"] = str(doc["_id"])
    return doc


# ══════════════════════════════════════════════════════════════════════
#  FILE SERVING — serve raw files for preview (images, PDFs, audio, etc.)
# ══════════════════════════════════════════════════════════════════════

class FileServeRequest(BaseModel):
    file_path: str

@router.post("/file/serve")
async def serve_file(req: FileServeRequest):
    """
    Serve a raw file by its absolute path for preview in the UI.
    Only serves files that have been ingested (exist in MongoDB).
    """
    p = Path(req.file_path)
    if not p.is_file():
        raise HTTPException(404, f"File not found: {req.file_path}")

    # Security: only serve files that are in watched directories
    watched = load_watched_dirs()
    resolved = str(p.resolve())
    in_watched = any(resolved.startswith(str(Path(d).resolve())) for d in watched)
    if not in_watched:
        raise HTTPException(403, "File is not in a watched directory")

    media_type, _ = mimetypes.guess_type(str(p))
    return FileResponse(
        path=str(p.resolve()),
        media_type=media_type or "application/octet-stream",
        filename=p.name,
    )


# ══════════════════════════════════════════════════════════════════════
#  AGENT TOOLS
# ══════════════════════════════════════════════════════════════════════

@router.get("/tools")
async def list_tools():
    """List all available agent tools with their schemas."""
    return {
        "tools": [
            {"name": t["name"], "description": t["description"], "parameters": t["parameters"]}
            for t in TOOL_DEFINITIONS
        ]
    }


@router.post("/tools/call")
async def call_tool(req: ToolCallRequest):
    """
    Generic tool-call endpoint for the agent.
    Dispatches to the right tool function by name.
    """
    tool_map = {t["name"]: t["handler"] for t in TOOL_DEFINITIONS}
    if req.tool_name not in tool_map:
        raise HTTPException(400, f"Unknown tool: {req.tool_name}")
    handler = tool_map[req.tool_name]
    try:
        result = await handler(**req.arguments)
        return {"tool": req.tool_name, "result": result}
    except Exception as e:
        logger.error("Tool %s failed: %s", req.tool_name, e)
        raise HTTPException(500, f"Tool execution failed: {e}")


@router.post("/tools/search/text")
async def tool_text_search(req: SearchTextRequest):
    """Search across all modalities by text (agent-friendly, enriched results)."""
    results = await tool_search_text(
        query=req.query, limit=req.limit, with_explanation=req.with_explanation
    )
    return {"query": req.query, "results": results}


@router.post("/tools/search/image")
async def tool_image_search(
    file: UploadFile = File(...),
    limit: int = 10,
    target_type: Optional[str] = None,
    with_explanation: bool = False,
):
    """Search across all modalities by image upload (agent-friendly)."""
    from PIL import Image as PILImage
    import io, tempfile

    data = await file.read()
    # Save to temp file for the tool
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        tmp.write(data)
        tmp_path = tmp.name

    results = await tool_search_image(
        image_path=tmp_path,
        limit=limit,
        target_type=target_type,
        with_explanation=with_explanation,
    )

    Path(tmp_path).unlink(missing_ok=True)
    return {"filename": file.filename, "results": results}


@router.post("/tools/search/similar")
async def tool_similar_search(req: SimilarFileRequest):
    """Find items similar to an already-ingested file."""
    results = await search_similar_to_file(
        file_path=req.file_path,
        limit=req.limit,
        target_type=req.target_type,
        with_explanation=req.with_explanation,
    )
    return {"file_path": req.file_path, "results": results}


@router.post("/tools/classify")
async def tool_classify(req: ClassifyRequest):
    """Classify files by semantic content (without moving)."""
    result = await classify_files_by_query(
        source_directory=req.source_directory,
        categories=req.categories,
    )
    return result


@router.post("/tools/organize")
async def tool_organize(req: OrganizeRequest):
    """Organize files into folders by semantic content (move or copy)."""
    result = await organize_files_by_query(
        source_directory=req.source_directory,
        categories=req.categories,
        base_output_dir=req.base_output_dir,
        copy=req.copy_files,
    )
    return result


@router.get("/tools/files/{file_type}")
async def tool_list_by_type(file_type: str):
    """List all ingested files of a given modality."""
    return {"file_type": file_type, "files": await list_files_by_type(file_type)}


@router.get("/tools/file-info")
async def tool_file_info(file_path: str):
    """Get full metadata for a specific file."""
    return await get_file_info(file_path)


@router.get("/tools/neighbors")
async def tool_neighbors(file_path: str, limit: int = 5):
    """Get nearest neighbors with explanations."""
    return {"file_path": file_path, "neighbors": await get_neighbors(file_path, limit)}


# ══════════════════════════════════════════════════════════════════════
#  VISUALIZATION & ANIMATION
# ══════════════════════════════════════════════════════════════════════

@router.get("/graph/visualization")
async def get_visualization_graph():
    """
    Full graph data optimized for visualization.

    Each node has:
      - id, file_path, file_type, summary
      - color (hex by modality)
      - ingestion_order (for animation sequencing)
      - ingested_at (ISO timestamp)

    Each edge has:
      - source, target, score
      - natural_explanation
      - created_at (ISO timestamp)
    """
    return await get_full_graph_data()


@router.get("/graph/timeline")
async def get_timeline(skip: int = 0, limit: int = 5000):
    """
    Animation timeline: ordered sequence of events for replaying the graph
    construction point-by-point, edge-by-edge (Obsidian-style).

    Each event is either:
      - node_added: {seq, qdrant_id, file_type, color, summary, timestamp}
      - edge_added: {seq, source_id, target_id, score, explanation, timestamp}

    The frontend replays these in seq order to animate the graph growing.
    """
    return await get_animation_timeline(skip=skip, limit=limit)


@router.get("/graph/modality-colors")
async def get_modality_colors():
    """Return the color mapping for each data modality."""
    from config.settings import MODALITY_COLORS
    return {"colors": MODALITY_COLORS}


@router.get("/graph/{qdrant_id}")
async def get_graph_node(qdrant_id: int):
    """Sub-graph around a single node."""
    return await get_node_graph(qdrant_id)


# ══════════════════════════════════════════════════════════════════════
#  WEEKLY DIGEST
# ══════════════════════════════════════════════════════════════════════

from weekly_digest_service import get_latest_digest, get_digest_by_week, generate_and_store_digest

@router.get("/weekly-digest/latest")
async def api_get_latest_digest():
    digest = await get_latest_digest()
    if not digest:
        return {"detail": "No weekly digest available."}
    return digest

@router.get("/weekly-digest/{week_start}")
async def api_get_digest_by_week(week_start: str):
    digest = await get_digest_by_week(week_start)
    if not digest:
        return {"detail": f"No digest found for week_start={week_start}"}
    return digest

@router.post("/weekly-digest/generate")
async def api_generate_digest():
    """Manually trigger weekly digest generation for the current week."""
    try:
        digest = await generate_and_store_digest()
        return digest
    except Exception as e:
        logger.error("Digest generation failed: %s", e)
        raise HTTPException(500, f"Digest generation failed: {e}")
