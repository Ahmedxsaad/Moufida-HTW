"""
Agent-callable tool definitions for the Organisation Service.

These can be used by an LLM agent via the ``/api/tools/call`` endpoint
or imported directly from Python.
"""

import logging
from typing import Any, Optional

from services.organiser import organise
from storage import mongo

logger = logging.getLogger(__name__)


# ══════════════════════════════════════════════════════════════════════
#  TOOL FUNCTIONS
# ══════════════════════════════════════════════════════════════════════

async def organise_directory(
    query: str,
    root_directory: str,
    dry_run: bool = True,
) -> dict[str, Any]:
    """Organise files in a directory by a natural-language instruction.

    Args:
        query: Natural language description of how to organise (e.g.
               "Organise by semantic similarity", "Group by file type").
        root_directory: Absolute path to the directory to organise.
        dry_run: If True, return a proposed plan only; if False, apply it.

    Returns:
        Proposed plan (dry_run) or applied result.
    """
    return await organise(query=query, root_directory=root_directory, dry_run=dry_run)


async def preview_organisation(
    query: str,
    root_directory: str,
) -> dict[str, Any]:
    """Preview how files would be organised (always dry-run).

    Same as ``organise_directory`` with ``dry_run=True``.
    """
    return await organise(query=query, root_directory=root_directory, dry_run=True)


async def apply_organisation(
    query: str,
    root_directory: str,
) -> dict[str, Any]:
    """Apply the organisation plan (move files, update DB).

    Same as ``organise_directory`` with ``dry_run=False``.
    """
    return await organise(query=query, root_directory=root_directory, dry_run=False)


async def list_directory_files(
    root_directory: str,
) -> dict[str, Any]:
    """List all ingested files inside a directory with their metadata.

    Args:
        root_directory: Absolute path to scan.

    Returns:
        File list with summaries and types.
    """
    docs = await mongo.get_metadata_in_directory(root_directory)
    files = [
        {
            "file_path": d.get("file_path", ""),
            "file_type": d.get("file_type", ""),
            "summary": d.get("summary", "")[:200],
            "qdrant_id": d.get("qdrant_id"),
        }
        for d in docs
    ]
    return {"count": len(files), "files": files}


# ══════════════════════════════════════════════════════════════════════
#  TOOL REGISTRY
# ══════════════════════════════════════════════════════════════════════

TOOL_DEFINITIONS = [
    {
        "name": "organise_directory",
        "description": (
            "Organise files in a directory according to a natural-language "
            "instruction.  Supports semantic similarity, time-based, "
            "file-type, and custom criteria.  Use dry_run=true to preview."
        ),
        "parameters": {
            "query": {
                "type": "string",
                "description": "Natural language organisation instruction",
                "required": True,
            },
            "root_directory": {
                "type": "string",
                "description": "Absolute path to the directory to organise",
                "required": True,
            },
            "dry_run": {
                "type": "boolean",
                "description": "If true, only preview the plan; if false, apply it",
                "required": False,
            },
        },
        "handler": organise_directory,
    },
    {
        "name": "preview_organisation",
        "description": (
            "Preview how files in a directory would be reorganised without "
            "making any changes.  Returns a proposed folder structure."
        ),
        "parameters": {
            "query": {
                "type": "string",
                "description": "Natural language organisation instruction",
                "required": True,
            },
            "root_directory": {
                "type": "string",
                "description": "Absolute path to the directory",
                "required": True,
            },
        },
        "handler": preview_organisation,
    },
    {
        "name": "apply_organisation",
        "description": (
            "Apply the organisation plan — actually move files into folders "
            "and update the database.  Use after reviewing a preview."
        ),
        "parameters": {
            "query": {
                "type": "string",
                "description": "Natural language organisation instruction",
                "required": True,
            },
            "root_directory": {
                "type": "string",
                "description": "Absolute path to the directory",
                "required": True,
            },
        },
        "handler": apply_organisation,
    },
    {
        "name": "list_directory_files",
        "description": (
            "List all ingested files inside a directory with their metadata, "
            "summaries, and types."
        ),
        "parameters": {
            "root_directory": {
                "type": "string",
                "description": "Absolute path to the directory to scan",
                "required": True,
            },
        },
        "handler": list_directory_files,
    },
]
