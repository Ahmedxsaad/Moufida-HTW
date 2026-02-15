# Organisation Service

Natural-language filesystem organisation service.

## Responsibilities

- Parse user intent into organisation criteria.
- Group files by semantic similarity, file type, time, or custom criteria.
- Return dry-run plans before applying changes.
- Apply moves and update metadata/timeline collections.
- Expose agent-callable tools for orchestration.

## Runtime

- Default port: `8200`
- Entry point: `main.py`
- Base API prefix: `/api`
- Health/status: `GET /api/status`

## Setup

```bash
cd backend/organisation_service
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py
```

Alternative:

```bash
uvicorn main:app --host 0.0.0.0 --port 8200 --reload
```

## Main workflow

1. User sends `query` + `root_directory`.
2. Service interprets criteria (LLM-assisted).
3. Metadata/vectors/graph context are fetched.
4. Proposed structure is generated (`dry_run=true`).
5. Plan can be confirmed and applied (`dry_run=false` or `/organise/confirm`).

## API endpoints

- `POST /api/organise`
- `POST /api/organise/confirm`
- `GET /api/status`
- `GET /api/metadata`
- `GET /api/metadata/directory`

Tool discovery/dispatch:

- `GET /api/tools`
- `POST /api/tools/call`

## Agent tools

The service registers these tools:

- `organise_directory`
- `preview_organisation`
- `apply_organisation`
- `list_directory_files`

## Configuration

From `config/settings.py`:

| Variable | Default |
|---|---|
| `QDRANT_URL` | `http://xqdrant.moetezfradi.me` |
| `QDRANT_COLLECTION` | `multimodal_knowledge` |
| `MONGO_URI` | `mongodb://localhost:27017` |
| `MONGO_DB` | `copp` |
| `LLM_BASE_URL` | `https://...ngrok-free.app` |
| `LLM_MODEL` | `qwen3:4b-thinking-2507-q4_K_M` |
| `LLM_TIMEOUT` | `120` |
| `CLUSTER_MIN_SCORE` | `0.15` |
| `CLUSTER_DBSCAN_EPS` | `0.35` |
| `CLUSTER_DBSCAN_MIN_SAMPLES` | `2` |
| `MAX_FILES_PER_RUN` | `5000` |

## Notes

- Recommended UX flow: preview first, then apply.
- LLM responses are parsed defensively (JSON extraction + retries).
- Service integrates shared observability (`/health`, `/ready`, `/metrics`).
