"""
Base processor interface.

Every file-type processor must implement `process()` which returns a
ProcessedDocument ready for embedding + storage.
"""

from __future__ import annotations
from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional
import hashlib
import os
import datetime as dt


@dataclass
class ProcessedDocument:
    """Normalised output of any processor."""

    file_path: str                       # absolute path
    file_type: str                       # image | text | pdf | docx | audio | html
    file_hash: str                       # sha256 of file content
    file_size: int                       # bytes
    created_at: str                      # ISO timestamp
    content_text: str                    # extracted / transcribed text
    summary: str                         # short summary or description
    embedding: list[float] | None = None # populated after embedding step
    extra_meta: dict = field(default_factory=dict)


def file_hash(path: Path) -> str:
    """SHA-256 hex digest of a file."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def file_meta(path: Path, file_type: str) -> dict:
    """Common metadata fields."""
    stat = path.stat()
    return {
        "file_path": str(path.resolve()),
        "file_type": file_type,
        "file_hash": file_hash(path),
        "file_size": stat.st_size,
        "created_at": dt.datetime.fromtimestamp(stat.st_ctime).isoformat(),
    }
