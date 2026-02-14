"""
Directory watcher using watchdog.

Monitors all configured directories for new / modified files of supported
types.  When a qualifying file event fires, it is debounced and then
ingested through the processor → embedder → qdrant → graph pipeline.
"""

import asyncio
import logging
import threading
import time
from pathlib import Path

from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler, FileCreatedEvent, FileModifiedEvent

from config.settings import WATCHER_DEBOUNCE_SECONDS
from processors.dispatch import is_supported

logger = logging.getLogger(__name__)


class _IngestHandler(FileSystemEventHandler):
    """
    Collects qualifying file events and debounces them before passing
    to the async ingest callback.
    """

    def __init__(self, loop: asyncio.AbstractEventLoop, ingest_coro):
        super().__init__()
        self._loop = loop
        self._ingest_coro = ingest_coro         # async def ingest(path: Path)
        self._pending: dict[str, float] = {}    # path → timestamp
        self._lock = threading.Lock()
        self._timer: threading.Timer | None = None

    def _schedule_flush(self):
        if self._timer:
            self._timer.cancel()
        self._timer = threading.Timer(WATCHER_DEBOUNCE_SECONDS, self._flush)
        self._timer.daemon = True
        self._timer.start()

    def _flush(self):
        with self._lock:
            paths = list(self._pending.keys())
            self._pending.clear()
        for p in paths:
            path = Path(p)
            if path.exists() and is_supported(path):
                asyncio.run_coroutine_threadsafe(
                    self._ingest_coro(path), self._loop
                )

    def on_created(self, event):
        if event.is_directory:
            return
        self._enqueue(event.src_path)

    def on_modified(self, event):
        if event.is_directory:
            return
        self._enqueue(event.src_path)

    def _enqueue(self, src_path: str):
        p = Path(src_path)
        if not is_supported(p):
            return
        with self._lock:
            self._pending[str(p.resolve())] = time.time()
        self._schedule_flush()


class DirectoryWatcher:
    """Manages watchdog observers for all configured directories."""

    def __init__(self, loop: asyncio.AbstractEventLoop, ingest_coro):
        self._loop = loop
        self._ingest_coro = ingest_coro
        self._observer = Observer()
        self._watched: set[str] = set()

    def watch(self, directory: str):
        """Start watching a directory (recursive)."""
        if directory in self._watched:
            return
        handler = _IngestHandler(self._loop, self._ingest_coro)
        self._observer.schedule(handler, directory, recursive=True)
        self._watched.add(directory)
        logger.info("Watching directory: %s", directory)

    def unwatch_all(self):
        self._observer.unschedule_all()
        self._watched.clear()

    def start(self):
        if not self._observer.is_alive():
            self._observer.start()
            logger.info("Directory watcher started.")

    def stop(self):
        if self._observer.is_alive():
            self._observer.stop()
            self._observer.join()
            logger.info("Directory watcher stopped.")

    @property
    def watched_dirs(self) -> set[str]:
        return set(self._watched)
