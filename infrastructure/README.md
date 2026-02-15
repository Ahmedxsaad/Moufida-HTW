# Infrastructure (Observability)

Shared observability layer for backend services.

## What it provides

- Structured logging configuration.
- Request instrumentation middleware.
- Prometheus metrics exposure.
- Liveness/readiness endpoints.
- One-call integration for FastAPI services.

## Integration pattern

```python
from infrastructure.observability.integration import setup_observability

setup_observability(
    app,
    service_name="retrieval_service",
    mongo_check=my_mongo_ping,
    qdrant_check=my_qdrant_ping,
    llm_check=my_llm_ping,
)
```

What `setup_observability(...)` wires:

1. Logging setup from env.
2. Observability middleware.
3. `/metrics` mount (when enabled).
4. `/health` and `/ready` routes.
5. Global exception handlers.

## Health endpoints behavior

From `health.py`:

- `GET /health` → liveness (`alive`).
- `GET /ready` → readiness check using optional async dependency probes (Mongo/Qdrant/LLM) with timeout.

## Configuration

From `observability/config.py`:

| Variable | Default |
|---|---|
| `OBSERVABILITY_SERVICE_NAME` | `copp` |
| `OBSERVABILITY_ENV` | `development` |
| `LOG_LEVEL` | `INFO` |
| `LOG_FORMAT` | `json` |
| `LOG_FILE` | empty |
| `LOG_MAX_BYTES` | `52428800` |
| `LOG_BACKUP_COUNT` | `5` |
| `METRICS_ENABLED` | `true` |
| `METRICS_NAMESPACE` | `copp` |
| `METRICS_SUBSYSTEM` | empty |
| `HEALTH_CHECK_TIMEOUT` | `5.0` |

## Package layout

```text
infrastructure/observability/
├── config.py
├── logging.py
├── metrics.py
├── middleware.py
├── health.py
├── integration.py
├── alerting.py
└── grafana/
```

## Notes

- This package is designed to be added to services without changing business logic.
- Grafana dashboards and PromQL references are under `observability/grafana/`.
