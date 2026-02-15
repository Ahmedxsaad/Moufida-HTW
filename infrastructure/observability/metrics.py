"""
Prometheus metrics registry and instrumentation helpers.

Features:
    - Configurable namespace (no hardcoded metric names)
    - Counters, Histograms, Gauges for all critical paths
    - Safe re-registration protection
    - Thread-safe, async-compatible
    - Zero-cost @track_duration decorator
    - /metrics endpoint via make_asgi_app()
"""

from __future__ import annotations

import functools
import time
import logging
from typing import Any, Callable, Sequence

from prometheus_client import (
    CollectorRegistry,
    Counter,
    Histogram,
    Gauge,
    generate_latest,
    CONTENT_TYPE_LATEST,
    make_asgi_app,
)

from infrastructure.observability.config import ObservabilityConfig

logger = logging.getLogger(__name__)

# ── Default histogram buckets for different operation types ───────────
HTTP_LATENCY_BUCKETS = (
    0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0,
)
LLM_LATENCY_BUCKETS = (
    0.5, 1.0, 2.5, 5.0, 10.0, 15.0, 30.0, 60.0, 120.0, 300.0,
)
EMBEDDING_LATENCY_BUCKETS = (
    0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0,
)
STORAGE_LATENCY_BUCKETS = (
    0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1.0, 5.0, 10.0,
)
BACKGROUND_JOB_BUCKETS = (
    0.5, 1.0, 5.0, 10.0, 30.0, 60.0, 120.0, 300.0, 600.0, 1800.0,
)


class MetricsRegistry:
    """Centralised Prometheus metrics registry.

    All metric names are prefixed with the configured namespace.
    Metrics are created lazily and cached to prevent re-registration.
    """

    def __init__(self, config: ObservabilityConfig | None = None):
        self._config = config or ObservabilityConfig()
        self._registry = CollectorRegistry(auto_describe=True)
        self._ns = self._config.metrics_namespace
        self._subsystem = self._config.metrics_subsystem
        self._metrics: dict[str, Any] = {}

    @property
    def registry(self) -> CollectorRegistry:
        return self._registry

    # ── Private helper: get-or-create a metric ────────────────────────

    def _get_or_create(
        self,
        cls: type,
        name: str,
        documentation: str,
        labelnames: Sequence[str] = (),
        **kwargs: Any,
    ) -> Any:
        key = f"{cls.__name__}:{name}"
        if key not in self._metrics:
            self._metrics[key] = cls(
                name,
                documentation,
                labelnames=labelnames,
                namespace=self._ns,
                subsystem=self._subsystem,
                registry=self._registry,
                **kwargs,
            )
        return self._metrics[key]

    # ══════════════════════════════════════════════════════════════════
    #  HTTP / Request metrics
    # ══════════════════════════════════════════════════════════════════

    @property
    def http_requests_total(self) -> Counter:
        return self._get_or_create(
            Counter,
            "http_requests_total",
            "Total HTTP requests by method, endpoint, and status.",
            labelnames=("method", "endpoint", "status_code"),
        )

    @property
    def http_request_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "http_request_duration_seconds",
            "HTTP request latency in seconds.",
            labelnames=("method", "endpoint"),
            buckets=HTTP_LATENCY_BUCKETS,
        )

    @property
    def http_requests_in_progress(self) -> Gauge:
        return self._get_or_create(
            Gauge,
            "http_requests_in_progress",
            "Number of HTTP requests currently being processed.",
            labelnames=("method", "endpoint"),
        )

    # ══════════════════════════════════════════════════════════════════
    #  LLM metrics
    # ══════════════════════════════════════════════════════════════════

    @property
    def llm_call_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "llm_call_duration_seconds",
            "LLM API call duration in seconds.",
            labelnames=("operation",),
            buckets=LLM_LATENCY_BUCKETS,
        )

    @property
    def llm_calls_total(self) -> Counter:
        return self._get_or_create(
            Counter,
            "llm_calls_total",
            "Total LLM API calls by operation and status.",
            labelnames=("operation", "status"),
        )

    # ══════════════════════════════════════════════════════════════════
    #  Embedding metrics
    # ══════════════════════════════════════════════════════════════════

    @property
    def embedding_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "embedding_duration_seconds",
            "Embedding generation duration in seconds.",
            labelnames=("modality",),
            buckets=EMBEDDING_LATENCY_BUCKETS,
        )

    @property
    def embeddings_total(self) -> Counter:
        return self._get_or_create(
            Counter,
            "embeddings_generated_total",
            "Total embedding generations by modality.",
            labelnames=("modality",),
        )

    # ══════════════════════════════════════════════════════════════════
    #  Storage / Retrieval metrics
    # ══════════════════════════════════════════════════════════════════

    @property
    def qdrant_query_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "qdrant_query_duration_seconds",
            "Qdrant query duration in seconds.",
            labelnames=("operation",),
            buckets=STORAGE_LATENCY_BUCKETS,
        )

    @property
    def retrieval_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "retrieval_duration_seconds",
            "End-to-end retrieval pipeline duration in seconds.",
            labelnames=("operation",),
            buckets=STORAGE_LATENCY_BUCKETS,
        )

    @property
    def mongo_query_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "mongo_query_duration_seconds",
            "MongoDB query duration in seconds.",
            labelnames=("operation",),
            buckets=STORAGE_LATENCY_BUCKETS,
        )

    # ══════════════════════════════════════════════════════════════════
    #  Background job metrics
    # ══════════════════════════════════════════════════════════════════

    @property
    def background_job_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "background_job_duration_seconds",
            "Background job execution duration in seconds.",
            labelnames=("job_name",),
            buckets=BACKGROUND_JOB_BUCKETS,
        )

    @property
    def background_jobs_total(self) -> Counter:
        return self._get_or_create(
            Counter,
            "background_jobs_total",
            "Total background job executions by name and status.",
            labelnames=("job_name", "status"),
        )

    # ══════════════════════════════════════════════════════════════════
    #  Domain-specific gauges
    # ══════════════════════════════════════════════════════════════════

    @property
    def active_memory_count(self) -> Gauge:
        return self._get_or_create(
            Gauge,
            "active_memory_count",
            "Current number of memory entries in the knowledge base.",
        )

    @property
    def knowledge_gap_count(self) -> Gauge:
        return self._get_or_create(
            Gauge,
            "knowledge_gap_count",
            "Current number of unresolved knowledge gaps.",
        )

    @property
    def digest_count(self) -> Gauge:
        return self._get_or_create(
            Gauge,
            "digest_count",
            "Total number of generated weekly digests.",
        )

    # ══════════════════════════════════════════════════════════════════
    #  Error metrics
    # ══════════════════════════════════════════════════════════════════

    @property
    def errors_total(self) -> Counter:
        return self._get_or_create(
            Counter,
            "errors_total",
            "Total errors by error type and component.",
            labelnames=("error_type", "component"),
        )

    # ══════════════════════════════════════════════════════════════════
    #  Ingestion metrics
    # ══════════════════════════════════════════════════════════════════

    @property
    def ingestion_duration_seconds(self) -> Histogram:
        return self._get_or_create(
            Histogram,
            "ingestion_duration_seconds",
            "File ingestion pipeline duration in seconds.",
            labelnames=("file_type",),
            buckets=BACKGROUND_JOB_BUCKETS,
        )

    @property
    def ingestions_total(self) -> Counter:
        return self._get_or_create(
            Counter,
            "ingestions_total",
            "Total file ingestions by type and status.",
            labelnames=("file_type", "status"),
        )

    # ── Serialisation ─────────────────────────────────────────────────

    def generate_metrics(self) -> bytes:
        """Generate Prometheus exposition format output."""
        return generate_latest(self._registry)

    def get_content_type(self) -> str:
        return CONTENT_TYPE_LATEST

    def make_asgi_app(self):
        """Create an ASGI app that serves /metrics."""
        return make_asgi_app(registry=self._registry)


# ── Module-level singleton ────────────────────────────────────────────

_metrics: MetricsRegistry | None = None


def get_metrics(config: ObservabilityConfig | None = None) -> MetricsRegistry:
    """Get or create the global MetricsRegistry singleton."""
    global _metrics
    if _metrics is None:
        _metrics = MetricsRegistry(config)
    return _metrics


# ── @track_duration decorator ─────────────────────────────────────────

def track_duration(
    operation: str,
    metric_attr: str = "background_job_duration_seconds",
    counter_attr: str | None = "background_jobs_total",
    label_key: str = "job_name",
) -> Callable:
    """Decorator that records execution duration to a Prometheus histogram.

    Works with both sync and async functions.

    Args:
        operation: The operation label value (e.g., "llm_call", "embedding_generation").
        metric_attr: The MetricsRegistry histogram attribute name.
        counter_attr: The MetricsRegistry counter attribute name (optional).
        label_key: The label key used in the histogram/counter.

    Example:
        @track_duration("weekly_digest", metric_attr="background_job_duration_seconds")
        async def generate_and_store_digest():
            ...
    """
    def decorator(fn: Callable) -> Callable:
        import asyncio

        @functools.wraps(fn)
        async def async_wrapper(*args: Any, **kwargs: Any) -> Any:
            metrics = get_metrics()
            histogram = getattr(metrics, metric_attr)
            start = time.perf_counter()
            status = "success"
            try:
                return await fn(*args, **kwargs)
            except Exception:
                status = "error"
                raise
            finally:
                elapsed = time.perf_counter() - start
                histogram.labels(**{label_key: operation}).observe(elapsed)
                if counter_attr:
                    counter = getattr(metrics, counter_attr)
                    counter.labels(**{label_key: operation, "status": status}).inc()

        @functools.wraps(fn)
        def sync_wrapper(*args: Any, **kwargs: Any) -> Any:
            metrics = get_metrics()
            histogram = getattr(metrics, metric_attr)
            start = time.perf_counter()
            status = "success"
            try:
                return fn(*args, **kwargs)
            except Exception:
                status = "error"
                raise
            finally:
                elapsed = time.perf_counter() - start
                histogram.labels(**{label_key: operation}).observe(elapsed)
                if counter_attr:
                    counter = getattr(metrics, counter_attr)
                    counter.labels(**{label_key: operation, "status": status}).inc()

        if asyncio.iscoroutinefunction(fn):
            return async_wrapper
        return sync_wrapper

    return decorator
