"""
COPP Platform Observability Layer.

Provides structured logging, Prometheus metrics, health checks,
and request/service instrumentation middleware.

Usage:
    from infrastructure.observability import (
        setup_logging,
        get_logger,
        get_metrics,
        ObservabilityMiddleware,
        create_health_router,
        track_duration,
    )
"""

from infrastructure.observability.logging import setup_logging, get_logger
from infrastructure.observability.metrics import get_metrics, track_duration
from infrastructure.observability.middleware import ObservabilityMiddleware
from infrastructure.observability.health import create_health_router
from infrastructure.observability.config import ObservabilityConfig

__all__ = [
    "setup_logging",
    "get_logger",
    "get_metrics",
    "track_duration",
    "ObservabilityMiddleware",
    "create_health_router",
    "ObservabilityConfig",
]
