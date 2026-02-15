"""
Health and readiness endpoints.

Provides /health (liveness) and /ready (readiness) endpoints that validate
connectivity to MongoDB, Qdrant, and LLM backends.

Usage:
    router = create_health_router(
        service_name="retrieval_service",
        mongo_check=my_mongo_ping,
        qdrant_check=my_qdrant_ping,
        llm_check=my_llm_ping,
    )
    app.include_router(router)
"""

from __future__ import annotations

import asyncio
import time
import logging
from typing import Callable, Awaitable, Optional

from fastapi import APIRouter
from starlette.responses import JSONResponse

from infrastructure.observability.config import ObservabilityConfig

logger = logging.getLogger(__name__)


async def _default_check() -> bool:
    return True


def create_health_router(
    service_name: str = "unknown",
    config: ObservabilityConfig | None = None,
    mongo_check: Optional[Callable[[], Awaitable[bool]]] = None,
    qdrant_check: Optional[Callable[[], Awaitable[bool]]] = None,
    llm_check: Optional[Callable[[], Awaitable[bool]]] = None,
) -> APIRouter:
    """Create a FastAPI router with /health, /ready, and /metrics endpoints.

    Args:
        service_name: The name of the service for the health response.
        config: Observability config (used for timeout settings).
        mongo_check: Async callable that returns True if MongoDB is reachable.
        qdrant_check: Async callable that returns True if Qdrant is reachable.
        llm_check: Async callable that returns True if LLM backend is reachable.
    """
    cfg = config or ObservabilityConfig()
    timeout = cfg.health_check_timeout

    router = APIRouter(tags=["health"])

    @router.get("/health")
    async def health():
        """Liveness probe. Returns 200 if the service process is alive."""
        return JSONResponse(
            status_code=200,
            content={
                "status": "alive",
                "service": service_name,
            },
        )

    @router.get("/ready")
    async def ready():
        """Readiness probe. Validates all backend dependencies.

        Returns 200 if all critical dependencies are reachable.
        Returns 503 if any critical dependency is unreachable.
        """
        checks: dict[str, bool] = {}
        start = time.perf_counter()

        async def _run_check(name: str, fn: Callable[[], Awaitable[bool]]) -> None:
            try:
                result = await asyncio.wait_for(fn(), timeout=timeout)
                checks[name] = result
            except asyncio.TimeoutError:
                checks[name] = False
                logger.warning("Health check '%s' timed out after %.1fs", name, timeout)
            except Exception as e:
                checks[name] = False
                logger.warning("Health check '%s' failed: %s", name, e)

        tasks = []
        if mongo_check:
            tasks.append(_run_check("mongodb", mongo_check))
        if qdrant_check:
            tasks.append(_run_check("qdrant", qdrant_check))
        if llm_check:
            tasks.append(_run_check("llm", llm_check))

        if tasks:
            await asyncio.gather(*tasks)

        elapsed_ms = (time.perf_counter() - start) * 1000
        all_ok = all(checks.values()) if checks else True
        status = "ready" if all_ok else "not_ready"
        http_status = 200 if all_ok else 503

        return JSONResponse(
            status_code=http_status,
            content={
                "status": status,
                "service": service_name,
                "checks": checks,
                "check_duration_ms": round(elapsed_ms, 2),
            },
        )

    return router
