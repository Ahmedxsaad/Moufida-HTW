# Knowledge Gap Service

Detects unresolved knowledge gaps from indexed memory metadata.

## Responsibilities

- Analyze memory/topic patterns in MongoDB.
- Detect multiple gap classes.
- Store unresolved gaps in a dedicated collection.
- Expose APIs to list/query/resolve gaps.

## Runtime

- Suggested port: `8000`
- Entry point: `app.py`
- Base API prefix: `/api`

## Setup

```bash
cd backend/knowledge_gap
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8000 --reload
```

## Detection strategies

Implemented in `service.py`:

- Topic sparsity
- Incomplete plans
- Unresolved questions
- Decision without justification
- Abandoned topics

Detection runs are intended to be scheduled via APScheduler and persisted in MongoDB.

## API endpoints

- `GET /api/knowledge-gaps`
- `GET /api/knowledge-gaps/high-severity`
- `GET /api/knowledge-gaps/{gap_id}`
- `POST /api/knowledge-gaps/{gap_id}/resolve`

## Configuration

From `kg_config.py`:

| Variable | Default |
|---|---|
| `KGAP_TOPIC_SPARSITY_THRESHOLD` | `0.2` |
| `KGAP_PLAN_COMPLETENESS_MIN_STEPS` | `3` |
| `KGAP_UNRESOLVED_QUESTION_LOOKBACK_DAYS` | `14` |
| `KGAP_DECISION_JUSTIFICATION_MIN_SUPPORT` | `1` |
| `KGAP_ABANDONED_TOPIC_DECAY_DAYS` | `14` |
| `KGAP_SPARSITY_WEIGHT` | `1.0` |
| `KGAP_ABANDONMENT_WEIGHT` | `1.0` |
| `KGAP_UNRESOLVED_WEIGHT` | `1.0` |
| `KGAP_JUSTIFICATION_WEIGHT` | `1.0` |
| `KGAP_DETECTION_INTERVAL_MINUTES` | `720` |
| `KGAP_MONGO_COLLECTION` | `knowledge_gaps` |

## Notes

- Service uses shared observability integration.
- Current test module imports may require path normalization when running from different working directories.

## Tests

```bash
cd backend/knowledge_gap
pytest tests -q
```
