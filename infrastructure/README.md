# Infrastructure — Observability Layer

Production-grade observability for the COPP platform. Provides structured
logging, Prometheus metrics, health probes, and request instrumentation
across all backend services with **zero changes to business logic**.

---

## Directory Structure

```
infrastructure/
├── __init__.py
└── observability/
    ├── __init__.py            # Public API — re-exports all top-level symbols
    ├── config.py              # Environment-driven configuration (no hardcoded values)
    ├── logging.py             # Structured JSON logging + correlation IDs
    ├── metrics.py             # Prometheus registry, counters/histograms/gauges, @track_duration
    ├── middleware.py           # FastAPI request instrumentation middleware
    ├── health.py              # /health and /ready endpoint factory
    ├── integration.py         # One-call setup_observability() wiring function
    ├── alerting.py            # Extensible alert hook stubs
    └── grafana/
        ├── dashboard.json     # Importable Grafana dashboard (14 panels)
        └── promql_queries.txt # 30+ curated PromQL query reference
```

---

## Quick Start

A single function call wires up the full observability stack for any
FastAPI service:

```python
from infrastructure.observability.integration import setup_observability

app = FastAPI(...)

setup_observability(
    app,
    service_name="retrieval_service",
    mongo_check=my_mongo_ping,     # async () -> bool
    qdrant_check=my_qdrant_ping,   # async () -> bool
    llm_check=my_llm_ping,         # async () -> bool  (optional)
)
```

This registers:

| What                          | Detail                                                  |
|-------------------------------|---------------------------------------------------------|
| Structured logging            | JSON or text formatter on the root logger                |
| Correlation IDs               | `X-Request-ID` propagated through contextvars            |
| Request metrics middleware    | Counters, histograms, in-progress gauge per endpoint     |
| `GET /health`                 | Liveness probe (always 200)                              |
| `GET /ready`                  | Readiness probe (checks MongoDB, Qdrant, LLM)           |
| `GET /metrics`                | Prometheus exposition endpoint                           |
| Global exception handler      | Catches unhandled errors, records `errors_total` counter |

---

## Services Integrated

| Service               | Port | `service_name`          | Health Checks         |
|-----------------------|------|-------------------------|-----------------------|
| Retrieval Service     | 8100 | `retrieval_service`     | MongoDB, Qdrant       |
| Search Service        | 8400 | `search_service`        | MongoDB, Qdrant       |
| Organisation Service  | 8200 | `organisation_service`  | MongoDB, Qdrant       |
| Knowledge Gap Service | —    | `knowledge_gap_service` | *(none configured)*   |

---

## Configuration

Every setting is read from environment variables with sensible defaults.
Nothing is hardcoded.

| Variable                     | Default        | Description                                       |
|------------------------------|----------------|---------------------------------------------------|
| `OBSERVABILITY_SERVICE_NAME` | `copp`         | Service identity in structured logs               |
| `OBSERVABILITY_ENV`          | `development`  | Environment tag (`development`, `staging`, `prod`)|
| `LOG_LEVEL`                  | `INFO`         | Python log level (`DEBUG`, `INFO`, `WARNING`, …)  |
| `LOG_FORMAT`                 | `json`         | Log output format: `json` or `text`               |
| `LOG_FILE`                   | *(empty)*      | Path for optional rotating file handler            |
| `LOG_MAX_BYTES`              | `52428800`     | Max log file size before rotation (50 MB)          |
| `LOG_BACKUP_COUNT`           | `5`            | Number of rotated log files to keep                |
| `METRICS_ENABLED`            | `true`         | Enable/disable Prometheus metrics endpoint         |
| `METRICS_NAMESPACE`          | `copp`         | Prefix for all Prometheus metric names             |
| `METRICS_SUBSYSTEM`          | *(empty)*      | Optional subsystem segment in metric names         |
| `HEALTH_CHECK_TIMEOUT`       | `5.0`          | Seconds before a readiness check times out         |

### Example: Production

```bash
export OBSERVABILITY_ENV=production
export LOG_LEVEL=WARNING
export LOG_FORMAT=json
export LOG_FILE=/var/log/copp/retrieval.log
export METRICS_NAMESPACE=copp
```

### Example: Local Development

```bash
export LOG_FORMAT=text
export LOG_LEVEL=DEBUG
export METRICS_ENABLED=false
```

---

## Modules

### `config.py` — Configuration

Frozen dataclass loaded entirely from environment variables.

```python
from infrastructure.observability.config import ObservabilityConfig

# With service name override
config = ObservabilityConfig.from_env(service_name="search_service")

print(config.metrics_namespace)  # "copp"
print(config.log_level)          # "INFO"
```

---

### `logging.py` — Structured Logging

JSON formatter that enriches every log line with request context
propagated through `contextvars`.

**JSON output example:**

```json
{
  "timestamp": "2026-02-15T10:23:45.123+00:00",
  "level": "INFO",
  "logger": "retrieval_service",
  "message": "POST /api/ingest/file 200 142.50ms",
  "service": "retrieval_service",
  "environment": "production",
  "request_id": "a1b2c3d4e5f67890",
  "route": "/api/ingest/file",
  "duration_ms": 142.503
}
```

**Error output includes stack traces:**

```json
{
  "timestamp": "2026-02-15T10:23:46.789+00:00",
  "level": "ERROR",
  "logger": "infrastructure.observability.middleware",
  "message": "Unhandled exception in POST /api/ingest/file: ...",
  "service": "retrieval_service",
  "request_id": "a1b2c3d4e5f67890",
  "error": {
    "type": "ConnectionError",
    "message": "Qdrant unreachable"
  },
  "stack_trace": ["Traceback (most recent call last):", "..."]
}
```

**Key functions:**

| Function               | Purpose                                          |
|------------------------|--------------------------------------------------|
| `setup_logging(config)` | Configure root logger (idempotent, first-call-only)|
| `get_logger(name)`     | Return a named `logging.Logger`                  |
| `set_request_context()` | Set `request_id`, `user_id`, `route` for the current async context |
| `get_request_id()`     | Read the current correlation ID                  |

---

### `metrics.py` — Prometheus Metrics

Singleton `MetricsRegistry` that lazily creates and caches metrics.
All names are prefixed with `METRICS_NAMESPACE` (default `copp`).

**Automatically recorded by middleware:**

| Metric                                  | Type      | Labels                              |
|-----------------------------------------|-----------|--------------------------------------|
| `copp_http_requests_total`              | Counter   | `method`, `endpoint`, `status_code`  |
| `copp_http_request_duration_seconds`    | Histogram | `method`, `endpoint`                 |
| `copp_http_requests_in_progress`        | Gauge     | `method`, `endpoint`                 |
| `copp_errors_total`                     | Counter   | `error_type`, `component`            |

**Available for service-level instrumentation:**

| Metric                                  | Type      | Labels          |
|-----------------------------------------|-----------|-----------------|
| `copp_llm_call_duration_seconds`        | Histogram | `operation`     |
| `copp_llm_calls_total`                  | Counter   | `operation`, `status` |
| `copp_embedding_duration_seconds`       | Histogram | `modality`      |
| `copp_embeddings_generated_total`       | Counter   | `modality`      |
| `copp_qdrant_query_duration_seconds`    | Histogram | `operation`     |
| `copp_retrieval_duration_seconds`       | Histogram | `operation`     |
| `copp_mongo_query_duration_seconds`     | Histogram | `operation`     |
| `copp_background_job_duration_seconds`  | Histogram | `job_name`      |
| `copp_background_jobs_total`            | Counter   | `job_name`, `status` |
| `copp_ingestion_duration_seconds`       | Histogram | `file_type`     |
| `copp_ingestions_total`                 | Counter   | `file_type`, `status` |
| `copp_active_memory_count`              | Gauge     | —               |
| `copp_knowledge_gap_count`              | Gauge     | —               |
| `copp_digest_count`                     | Gauge     | —               |

**`@track_duration` decorator:**

Instrument any sync or async function without modifying its body:

```python
from infrastructure.observability.metrics import track_duration

@track_duration(
    "chat_completion",
    metric_attr="llm_call_duration_seconds",
    counter_attr="llm_calls_total",
    label_key="operation",
)
async def chat_completion(messages, temperature=0.3):
    ...

@track_duration(
    "text_embedding",
    metric_attr="embedding_duration_seconds",
    counter_attr="embeddings_total",
    label_key="modality",
)
def embed_text(self, text):
    ...

@track_duration("weekly_digest")
async def generate_and_store_digest():
    ...
```

**Direct access:**

```python
from infrastructure.observability.metrics import get_metrics

metrics = get_metrics()
metrics.active_memory_count.set(42000)
metrics.ingestions_total.labels(file_type="pdf", status="success").inc()
```

---

### `middleware.py` — Request Instrumentation

`ObservabilityMiddleware` is a Starlette `BaseHTTPMiddleware` that wraps
every incoming request. It is registered automatically by
`setup_observability()`.

**Per-request behaviour:**

1. Reads or generates `X-Request-ID` (correlation ID).
2. Sets `contextvars` so all downstream log calls include `request_id` and `route`.
3. Increments the in-progress gauge.
4. Times the request and records the histogram + counter on completion.
5. Catches unhandled exceptions, records `errors_total`, and returns a
   structured 500 response with the `request_id`.
6. Logs an access line at `INFO` (or `WARNING` for 4xx/5xx).

Route labels use the matched route template (e.g. `/api/documents/{qdrant_id}`)
to prevent high-cardinality metric explosion.

---

### `health.py` — Health & Readiness Probes

Factory function that creates a FastAPI `APIRouter` with two endpoints:

| Endpoint      | Purpose                     | Status Codes |
|---------------|-----------------------------|--------------|
| `GET /health` | Liveness — is the process alive? | Always `200` |
| `GET /ready`  | Readiness — are backends reachable? | `200` or `503` |

Dependency checks run concurrently with a configurable timeout
(`HEALTH_CHECK_TIMEOUT`, default 5 s).

**Response example (`GET /ready`):**

```json
{
  "status": "ready",
  "service": "retrieval_service",
  "checks": {
    "mongodb": true,
    "qdrant": true
  },
  "check_duration_ms": 12.34
}
```

---

### `alerting.py` — Alert Hook Stubs

Provides an extensible `AlertHook` base class. The default
`NoOpAlertHook` discards all alerts silently (suitable for development).

Swap it at startup for production backends:

```python
from infrastructure.observability.alerting import set_alert_hook, AlertHook

class SlackAlertHook(AlertHook):
    async def send(self, severity, title, message, metadata=None):
        await slack_client.post(channel, text=f"[{severity}] {title}: {message}")

set_alert_hook(SlackAlertHook())
```

---

### `integration.py` — One-Call Setup

`setup_observability()` is the single entry point that wires everything
together. It is idempotent for logging (only the first call configures
the root logger).

```python
def setup_observability(
    app: FastAPI,
    service_name: str,
    mongo_check=None,    # async () -> bool
    qdrant_check=None,   # async () -> bool
    llm_check=None,      # async () -> bool
) -> ObservabilityConfig:
```

**What it does, in order:**

1. Calls `setup_logging()` with the resolved config.
2. Adds `ObservabilityMiddleware` to the app.
3. Mounts a Prometheus ASGI app on `/metrics`.
4. Includes the health router (`/health`, `/ready`).
5. Registers a global exception handler.

---

## Grafana

### Importing the Dashboard

1. Open Grafana → **Dashboards → Import**.
2. Upload `infrastructure/observability/grafana/dashboard.json`.
3. Select your Prometheus data source.

### Panels Included

| Panel                        | Type       | Metric                                        |
|------------------------------|------------|------------------------------------------------|
| API Request Rate             | Timeseries | `copp_http_requests_total`                     |
| API Latency (p50/p95/p99)    | Timeseries | `copp_http_request_duration_seconds`           |
| LLM Call Latency             | Timeseries | `copp_llm_call_duration_seconds`               |
| Embedding Generation Latency | Timeseries | `copp_embedding_duration_seconds`              |
| Qdrant Query Latency         | Timeseries | `copp_qdrant_query_duration_seconds`           |
| Retrieval Pipeline Latency   | Timeseries | `copp_retrieval_duration_seconds`              |
| Background Job Duration      | Timeseries | `copp_background_job_duration_seconds`         |
| Error Rate by Type           | Timeseries | `copp_errors_total`                            |
| Active Memory Count          | Stat       | `copp_active_memory_count`                     |
| Knowledge Gap Count          | Stat       | `copp_knowledge_gap_count`                     |
| Weekly Digest Count          | Stat       | `copp_digest_count`                            |
| Requests In-Progress         | Gauge      | `copp_http_requests_in_progress`               |
| Ingestion Rate & Status      | Timeseries | `copp_ingestions_total`                        |
| Memory Growth Over Time      | Timeseries | `copp_active_memory_count`                     |

### Sample PromQL Queries

See `infrastructure/observability/grafana/promql_queries.txt` for the
full reference. A few highlights:

```promql
# p95 API latency per endpoint
histogram_quantile(0.95,
  sum(rate(copp_http_request_duration_seconds_bucket[5m])) by (le, endpoint)
)

# LLM error rate
sum(rate(copp_llm_calls_total{status="error"}[5m])) by (operation)

# API availability (% non-5xx)
1 - (
  sum(rate(copp_http_requests_total{status_code=~"5.."}[5m]))
  / sum(rate(copp_http_requests_total[5m]))
)

# Memory growth rate per hour
deriv(copp_active_memory_count[1h])
```

---

## Architecture Principles

| Principle              | How it's enforced                                              |
|------------------------|----------------------------------------------------------------|
| No hardcoded values    | All settings from `os.getenv()` with defaults                  |
| No business logic changes | Middleware + decorators only; no imports added to service code |
| No tight coupling      | Services call `setup_observability()` with dependency-injected checks |
| No metric re-registration | Lazy creation with `_get_or_create()` cache in `MetricsRegistry` |
| Thread / async safe    | `prometheus_client` is thread-safe; context via `contextvars`  |
| Low cardinality labels | Route template extraction prevents per-ID label explosion      |
| Minimal overhead       | In-memory counters, `time.perf_counter()`, no blocking I/O    |
| Idempotent setup       | `setup_logging()` uses a module-level `_configured` guard      |

---

## Dependencies

Only one new dependency is required, added to each service's
`requirements.txt`:

```
prometheus-client>=0.20
```

All other imports (`logging`, `contextvars`, `dataclasses`, `time`,
`uuid`, `json`, `traceback`) are from the Python standard library.

---

## Extending

### Adding a new metric

1. Add a `@property` to `MetricsRegistry` in `metrics.py`.
2. Use it anywhere via `get_metrics().your_new_metric.labels(...).inc()`.

### Adding a new health check

Pass an additional `async () -> bool` callable to `setup_observability()`
or `create_health_router()`. It will run concurrently with existing
checks under the configured timeout.

### Adding `@track_duration` to a function

```python
from infrastructure.observability.metrics import track_duration

@track_duration("my_operation", metric_attr="background_job_duration_seconds")
async def my_function():
    ...
```

No other changes needed — the decorator handles timing, histogram
recording, and success/error counting.
