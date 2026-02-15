# Search Service

Semantic search and agent-powered explainability over the shared multimodal index.

## Responsibilities

- Embed user queries in CLIP text space.
- Query nearest vectors from Qdrant.
- Enrich result documents with MongoDB metadata.
- Provide optional LLM-assisted analysis and natural-language explanations.

## XQdrant explainability

Search runs on XQdrant (the modified Qdrant fork used by Moufida) so similarity can be explainable, not only ranked.

- `POST /api/search` supports `with_explanation`.
- Explainability metadata is returned in `score_explanation`.
- Agent mode can combine LLM narrative explanations with XQdrant score-level explainability.

## Runtime

- Default port: `8400`
- Entry point: `main.py`
- Base API prefix: `/api`
- Health/status: `GET /api/status`

## Setup

```bash
cd backend/search_service
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py
```

Alternative:

```bash
uvicorn main:app --host 0.0.0.0 --port 8400 --reload
```

## Search modes

### 1) Basic semantic search

- Endpoint: `POST /api/search`
- Uses CLIP embedding + Qdrant + metadata enrichment.
- Works without LLM explanations.
- Can return XQdrant explainability when `with_explanation=true`.

### 2) Agent search

- Endpoint: `POST /api/agent/search`
- Adds LLM reasoning (query analysis, reformulation, per-result explanations, summary insights).
- Uses OpenAI-compatible chat completions endpoint (`/v1/chat/completions`).

## API endpoints

- `POST /api/agent/search`
- `POST /api/search`
- `GET /api/search/similar/{qdrant_id}`
- `GET /api/documents/{qdrant_id}`
- `GET /api/documents`
- `GET /api/status`
- `GET /api/stats`

## Configuration

From `config/settings.py`:

| Variable | Default |
|---|---|
| `SEARCH_SERVICE_PORT` | `8400` |
| `SEARCH_SERVICE_HOST` | `0.0.0.0` |
| `QDRANT_URL` | `http://xqdrant.moetezfradi.me` |
| `QDRANT_COLLECTION` | `multimodal_knowledge` |
| `MONGO_URI` | `mongodb://localhost:27017` |
| `MONGO_DB` | `copp` |
| `LLM_BASE_URL` | `https://...ngrok-free.app` |
| `LLM_MODEL` | `qwen3:4b-thinking-2507-q4_K_M` |
| `LLM_TIMEOUT` | `120` |

Supported file type filters:

- `image`, `text`, `pdf`, `docx`, `audio`, `html`, `webpage`

## Notes

- Retrieval service must ingest data first (vectors + metadata).
- If LLM is unavailable, non-agent endpoints remain usable.
- LLM client includes retry/backoff and strips `<think>...</think>` blocks from thinking-model output.
