"""
FastAPI routes for the Organisation Service.
"""

from __future__ import annotations
import logging
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from services.organiser import organise
from storage import mongo, qdrant

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic request / response models ───────────────────────────────

class OrganiseRequest(BaseModel):
    """POST body for the ``/organise`` endpoint."""
    query: str
    root_directory: str
    dry_run: bool = True


class ConfirmRequest(BaseModel):
    """POST body for the ``/organise/confirm`` endpoint."""
    query: str
    root_directory: str


# ══════════════════════════════════════════════════════════════════════
#  ORGANISE
# ══════════════════════════════════════════════════════════════════════

@router.post("/organise")
async def organise_endpoint(req: OrganiseRequest):
    """
    Organise files in a directory according to a natural-language query.

    With ``dry_run=true`` (the default) the service returns a proposed plan
    without touching the filesystem.  Set ``dry_run=false`` to apply
    immediately, or use the ``/organise/confirm`` endpoint after reviewing
    the plan.
    """
    result = await organise(
        query=req.query,
        root_directory=req.root_directory,
        dry_run=req.dry_run,
    )
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


@router.post("/organise/confirm")
async def organise_confirm(req: ConfirmRequest):
    """
    Apply an organisation plan (equivalent to calling ``/organise`` with
    ``dry_run=false``).  Intended to be called after reviewing the dry-run
    output.
    """
    result = await organise(
        query=req.query,
        root_directory=req.root_directory,
        dry_run=False,
    )
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


# ══════════════════════════════════════════════════════════════════════
#  STATUS / INFO
# ══════════════════════════════════════════════════════════════════════

@router.get("/status")
async def service_status():
    """Health-check endpoint."""
    qdrant_ok = False
    point_count = None
    try:
        point_count = await qdrant.count_points()
        qdrant_ok = True
    except Exception:
        pass

    mongo_ok = False
    try:
        docs = await mongo.get_all_metadata(limit=1)
        mongo_ok = True
    except Exception:
        pass

    return {
        "service": "organisation_service",
        "qdrant_reachable": qdrant_ok,
        "points_in_qdrant": point_count,
        "mongo_reachable": mongo_ok,
    }


@router.get("/metadata")
async def list_metadata(skip: int = 0, limit: int = 100):
    """Browse stored file metadata (shared with retrieval_service)."""
    docs = await mongo.get_all_metadata(skip=skip, limit=limit)
    return {"count": len(docs), "metadata": docs}


@router.get("/metadata/directory")
async def list_metadata_in_directory(root_directory: str):
    """List metadata for files inside a specific directory."""
    docs = await mongo.get_metadata_in_directory(root_directory)
    return {"count": len(docs), "metadata": docs}
