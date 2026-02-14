"""
Filesystem tools – safe directory creation and file moves.

All operations are confined to the user-provided ``root_directory`` to
prevent accidental path-traversal or destructive moves.
"""

import logging
import shutil
from pathlib import Path

logger = logging.getLogger(__name__)


class FilesystemError(Exception):
    """Raised when a filesystem operation is unsafe or fails."""


def _assert_inside(path: Path, root: Path):
    """Raise if *path* is not inside *root*."""
    try:
        path.resolve().relative_to(root.resolve())
    except ValueError:
        raise FilesystemError(
            f"Path {path} is outside the allowed root {root}"
        )


def create_directory(path: str, root_directory: str) -> str:
    """Create *path* (inside *root_directory*).  Returns the resolved path."""
    root = Path(root_directory).resolve()
    target = Path(path).resolve()
    _assert_inside(target, root)
    target.mkdir(parents=True, exist_ok=True)
    logger.info("Created directory: %s", target)
    return str(target)


def move_file(src: str, dest: str, root_directory: str) -> str:
    """Move *src* → *dest*, both inside *root_directory*.  Returns new path."""
    root = Path(root_directory).resolve()
    src_p = Path(src).resolve()
    dest_p = Path(dest).resolve()

    _assert_inside(src_p, root)
    _assert_inside(dest_p, root)

    if not src_p.exists():
        raise FilesystemError(f"Source file does not exist: {src_p}")

    # Ensure destination directory exists
    dest_p.parent.mkdir(parents=True, exist_ok=True)

    # Handle name collisions
    final_dest = dest_p
    if final_dest.exists():
        stem = dest_p.stem
        suffix = dest_p.suffix
        counter = 1
        while final_dest.exists():
            final_dest = dest_p.parent / f"{stem}_{counter}{suffix}"
            counter += 1

    shutil.move(str(src_p), str(final_dest))
    logger.info("Moved: %s → %s", src_p, final_dest)
    return str(final_dest)


def list_files(root_directory: str) -> list[Path]:
    """Return all files (non-directories) under *root_directory*."""
    root = Path(root_directory).resolve()
    if not root.is_dir():
        raise FilesystemError(f"Not a directory: {root}")
    return sorted(p for p in root.rglob("*") if p.is_file())
