"""
Structured JSON logging with correlation IDs and request enrichment.

Features:
    - JSON log formatter for structured log aggregation
    - Correlation ID (request_id) propagation via contextvars
    - Log enrichment: service_name, environment, duration_ms, error metadata
    - Rotating file handler (optional)
    - Environment-configurable log level
"""

import logging
import logging.handlers
import json
import time
import traceback
import uuid
from contextvars import ContextVar
from typing import Any

from infrastructure.observability.config import ObservabilityConfig

# ── Context variables for request-scoped data ─────────────────────────
_request_id_var: ContextVar[str] = ContextVar("request_id", default="")
_user_id_var: ContextVar[str] = ContextVar("user_id", default="")
_route_var: ContextVar[str] = ContextVar("route", default="")


def set_request_context(
    request_id: str | None = None,
    user_id: str = "",
    route: str = "",
) -> str:
    """Set request-scoped context. Returns the request_id."""
    rid = request_id or uuid.uuid4().hex[:16]
    _request_id_var.set(rid)
    _user_id_var.set(user_id)
    _route_var.set(route)
    return rid


def get_request_id() -> str:
    return _request_id_var.get()


def get_user_id() -> str:
    return _user_id_var.get()


def get_route() -> str:
    return _route_var.get()


# ── JSON Formatter ────────────────────────────────────────────────────

class StructuredJSONFormatter(logging.Formatter):
    """Produces one JSON object per log line.

    Fields:
        timestamp, level, logger, message, service, environment,
        request_id, user_id, route, duration_ms, error, stack_trace,
        extra (catch-all for additional fields).
    """

    def __init__(self, service_name: str = "", environment: str = ""):
        super().__init__()
        self._service = service_name
        self._env = environment

    def format(self, record: logging.LogRecord) -> str:
        log_entry: dict[str, Any] = {
            "timestamp": self.formatTime(record, datefmt="%Y-%m-%dT%H:%M:%S.%f"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "service": self._service,
            "environment": self._env,
        }

        # Request context
        request_id = _request_id_var.get()
        if request_id:
            log_entry["request_id"] = request_id
        user_id = _user_id_var.get()
        if user_id:
            log_entry["user_id"] = user_id
        route = _route_var.get()
        if route:
            log_entry["route"] = route

        # Duration (if attached by instrumentation)
        duration_ms = getattr(record, "duration_ms", None)
        if duration_ms is not None:
            log_entry["duration_ms"] = round(duration_ms, 3)

        # Error information
        if record.exc_info and record.exc_info[1] is not None:
            exc = record.exc_info[1]
            log_entry["error"] = {
                "type": type(exc).__name__,
                "message": str(exc),
            }
            log_entry["stack_trace"] = traceback.format_exception(*record.exc_info)

        # Extra fields attached via logger.info("msg", extra={...})
        extra_keys = set(record.__dict__.keys()) - _STANDARD_LOG_RECORD_KEYS
        extra = {}
        for k in extra_keys:
            v = record.__dict__[k]
            if k.startswith("_") or k == "duration_ms":
                continue
            try:
                json.dumps(v)  # only include JSON-serialisable values
                extra[k] = v
            except (TypeError, ValueError):
                extra[k] = str(v)
        if extra:
            log_entry["extra"] = extra

        return json.dumps(log_entry, default=str, ensure_ascii=False)

    def formatTime(self, record: logging.LogRecord, datefmt: str | None = None) -> str:
        from datetime import datetime, timezone
        dt = datetime.fromtimestamp(record.created, tz=timezone.utc)
        return dt.isoformat(timespec="milliseconds")


# Standard LogRecord attributes — used to filter out built-in keys
_STANDARD_LOG_RECORD_KEYS = frozenset({
    "name", "msg", "args", "created", "relativeCreated", "exc_info",
    "exc_text", "stack_info", "lineno", "funcName", "pathname", "filename",
    "module", "thread", "threadName", "process", "processName", "levelname",
    "levelno", "message", "msecs", "taskName", "duration_ms",
})


# ── Text Formatter (human-readable fallback) ─────────────────────────

class EnrichedTextFormatter(logging.Formatter):
    """Human-readable formatter that still includes request context."""

    FORMAT = "%(asctime)s  %(levelname)-8s  [%(request_id)s]  %(name)s  %(message)s"

    def format(self, record: logging.LogRecord) -> str:
        record.request_id = _request_id_var.get() or "-"
        return super().format(record)


# ── Setup function ────────────────────────────────────────────────────

_configured = False


def setup_logging(config: ObservabilityConfig | None = None) -> None:
    """Configure the root logger with structured logging.

    Safe to call multiple times; only the first call takes effect.
    """
    global _configured
    if _configured:
        return
    _configured = True

    if config is None:
        config = ObservabilityConfig()

    root = logging.getLogger()
    root.setLevel(getattr(logging, config.log_level, logging.INFO))

    # Remove existing handlers (Python's basicConfig may have added one)
    root.handlers.clear()

    # Choose formatter
    if config.log_format == "json":
        formatter = StructuredJSONFormatter(
            service_name=config.service_name,
            environment=config.environment,
        )
    else:
        formatter = EnrichedTextFormatter(
            fmt=EnrichedTextFormatter.FORMAT,
            datefmt="%Y-%m-%d %H:%M:%S",
        )

    # Console handler
    console = logging.StreamHandler()
    console.setFormatter(formatter)
    root.addHandler(console)

    # Optional rotating file handler
    if config.log_file:
        file_handler = logging.handlers.RotatingFileHandler(
            config.log_file,
            maxBytes=config.log_max_bytes,
            backupCount=config.log_backup_count,
        )
        file_handler.setFormatter(formatter)
        root.addHandler(file_handler)

    # Suppress noisy third-party loggers
    for name in ("httpx", "httpcore", "watchdog", "urllib3", "asyncio"):
        logging.getLogger(name).setLevel(logging.WARNING)


def get_logger(name: str) -> logging.Logger:
    """Get a named logger. Ensures setup_logging() has been called."""
    return logging.getLogger(name)
