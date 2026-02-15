"""
Config manager – read / write the watched_dirs.json file.
"""

import json
from pathlib import Path
from typing import List
from config.settings import WATCHED_DIRS_FILE


def _ensure_config():
    """Create the config file with defaults if it doesn't exist."""
    if not WATCHED_DIRS_FILE.exists():
        WATCHED_DIRS_FILE.parent.mkdir(parents=True, exist_ok=True)
        WATCHED_DIRS_FILE.write_text(
            json.dumps({"watched_directories": []}, indent=2)
        )


def load_watched_dirs() -> List[str]:
    """Return the list of directory paths the user wants watched."""
    _ensure_config()
    data = json.loads(WATCHED_DIRS_FILE.read_text())
    return data.get("watched_directories", [])


def save_watched_dirs(dirs: List[str]) -> None:
    """Overwrite the watched directories list."""
    _ensure_config()
    data = json.loads(WATCHED_DIRS_FILE.read_text())
    data["watched_directories"] = dirs
    WATCHED_DIRS_FILE.write_text(json.dumps(data, indent=2))


def add_watched_dir(directory: str) -> List[str]:
    """Add a directory and return the updated list."""
    dirs = load_watched_dirs()
    abs_path = str(Path(directory).resolve())
    if abs_path not in dirs:
        dirs.append(abs_path)
        save_watched_dirs(dirs)
    return dirs


def remove_watched_dir(directory: str) -> List[str]:
    """Remove a directory and return the updated list."""
    dirs = load_watched_dirs()
    abs_path = str(Path(directory).resolve())
    dirs = [d for d in dirs if d != abs_path]
    save_watched_dirs(dirs)
    return dirs
