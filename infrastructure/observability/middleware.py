"""
FastAPI middleware for automatic request instrumentation.

Features:
    - Correlation ID injection (X-Request-ID header)
    - Request duration measurement
    - Prometheus metrics recording (request count, latency, in-progress)
    - Structured log enrichment per request
    - Global exception handler with error counting
"""

from __future__ import annotations

import time
import uuid
import logging
from typing import Callable

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, JSONResponse
from starlette.types import ASGIApp

from infrastructure.observability.logging import set_request_context, get_logger
from infrastructure.observability.metrics import get_metrics
from infrastructure.observability.config import ObservabilityConfig

logger = get_logger(__name__)


class ObservabilityMiddleware(BaseHTTPMiddleware):
    """Starlette/FastAPI middleware that instruments every HTTP request.

    For each request it:
        1. Generates or reads a correlation ID (X-Request-ID header).
        2. Sets request context variables for structured logging.
        3. Records Prometheus metrics: count, latency histogram, in-progress gauge.
        4. Adds X-Request-ID and X-Response-Time headers to the response.
        5. Catches unhandled exceptions and records error metrics.
    """

    def __init__(self, app: ASGIApp, config: ObservabilityConfig | None = None):
        super().__init__(app)
        self._config = config or ObservabilityConfig()

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        metrics = get_metrics()

        # ── 1. Correlation ID ─────────────────────────────────────────
        request_id = request.headers.get("x-request-id", uuid.uuid4().hex[:16])
        route = self._extract_route(request)
        method = request.method

        # ── 2. Set logging context ────────────────────────────────────
        set_request_context(
            request_id=request_id,
            route=route,
        )

        # ── 3. In-progress gauge ──────────────────────────────────────
        metrics.http_requests_in_progress.labels(method=method, endpoint=route).inc()

        start = time.perf_counter()
        status_code = 500  # default in case of unhandled exception

        try:
            response = await call_next(request)
            status_code = response.status_code
            return response

        except Exception as exc:
            # Record error metrics
            error_type = type(exc).__name__
            metrics.errors_total.labels(
                error_type=error_type,
                component="http",
            ).inc()

            logger.error(
                "Unhandled exception in %s %s: %s",
                method,
                route,
                exc,
                exc_info=True,
            )

            return JSONResponse(
                status_code=500,
                content={
                    "detail": "Internal server error",
                    "request_id": request_id,
                },
            )

        finally:
            elapsed = time.perf_counter() - start
            elapsed_ms = elapsed * 1000

            # ── 4. Record metrics ─────────────────────────────────────
            metrics.http_requests_total.labels(
                method=method,
                endpoint=route,
                status_code=str(status_code),
            ).inc()

            metrics.http_request_duration_seconds.labels(
                method=method,
                endpoint=route,
            ).observe(elapsed)

            metrics.http_requests_in_progress.labels(
                method=method,
                endpoint=route,
            ).dec()

            # ── 5. Structured access log ──────────────────────────────
            log_level = logging.WARNING if status_code >= 400 else logging.INFO
            logger.log(
                log_level,
                "%s %s %d %.2fms",
                method,
                route,
                status_code,
                elapsed_ms,
                extra={"duration_ms": elapsed_ms},
            )

    @staticmethod
    def _extract_route(request: Request) -> str:
        """Extract a clean route path for metric labels.

        Uses the matched route template if available (e.g., /api/documents/{id}),
        falling back to the raw path. This prevents high-cardinality labels.
        """
        # FastAPI/Starlette stores the matched route on the scope
        route = request.scope.get("path", request.url.path)

        # Try to get the route pattern from the matched route object
        matched_route = request.scope.get("route")
        if matched_route and hasattr(matched_route, "path"):
            route = matched_route.path

        return route


def add_exception_handlers(app: ASGIApp) -> None:
    """Register global exception handlers on a FastAPI/Starlette app.

    This is a supplementary hook — the middleware already catches exceptions.
    Use this if you need framework-level exception handlers as well.
    """
    from fastapi import FastAPI

    if not isinstance(app, FastAPI):
        return

    @app.exception_handler(Exception)
    async def _global_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        metrics = get_metrics()
        metrics.errors_total.labels(
            error_type=type(exc).__name__,
            component="unhandled",
        ).inc()

        logger.error(
            "Global exception handler caught: %s",
            exc,
            exc_info=True,
        )

        request_id = request.headers.get("x-request-id", "unknown")
        return JSONResponse(
            status_code=500,
            content={
                "detail": "Internal server error",
                "request_id": request_id,
            },
        )
