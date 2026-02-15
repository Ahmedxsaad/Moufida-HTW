"""
One-call integration for FastAPI services.

Wires up structured logging, Prometheus middleware, /metrics endpoint,
health checks, and exception handlers in a single call.

Usage in any service's main.py:
    from infrastructure.observability.integration import setup_observability

    app = FastAPI(...)
    setup_observability(
        app,
        service_name="retrieval_service",
        mongo_check=my_mongo_ping,
        qdrant_check=my_qdrant_ping,
    )
"""

from __future__ import annotations

from typing import Callable, Awaitable, Optional

from fastapi import FastAPI

from infrastructure.observability.config import ObservabilityConfig
from infrastructure.observability.logging import setup_logging
from infrastructure.observability.metrics import get_metrics
from infrastructure.observability.middleware import (
    ObservabilityMiddleware,
    add_exception_handlers,
)
from infrastructure.observability.health import create_health_router


def setup_observability(
    app: FastAPI,
    service_name: str,
    mongo_check: Optional[Callable[[], Awaitable[bool]]] = None,
    qdrant_check: Optional[Callable[[], Awaitable[bool]]] = None,
    llm_check: Optional[Callable[[], Awaitable[bool]]] = None,
) -> ObservabilityConfig:
    """Wire observability into a FastAPI app in one call.

    1. Sets up structured logging.
    2. Adds ObservabilityMiddleware for request instrumentation.
    3. Mounts /metrics endpoint (Prometheus exposition).
    4. Registers /health and /ready endpoints.
    5. Registers global exception handlers.

    Returns the ObservabilityConfig for downstream use.
    """
    config = ObservabilityConfig.from_env(service_name=service_name)

    # 1. Structured logging
    setup_logging(config)

    # 2. Request instrumentation middleware
    app.add_middleware(ObservabilityMiddleware, config=config)

    # 3. Prometheus /metrics endpoint
    if config.metrics_enabled:
        metrics = get_metrics(config)
        metrics_app = metrics.make_asgi_app()
        app.mount("/metrics", metrics_app)

    # 4. Health / readiness endpoints
    health_router = create_health_router(
        service_name=service_name,
        config=config,
        mongo_check=mongo_check,
        qdrant_check=qdrant_check,
        llm_check=llm_check,
    )
    app.include_router(health_router)

    # 5. Global exception handlers
    add_exception_handlers(app)

    return config
