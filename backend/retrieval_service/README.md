# Retrieval Service

Core multimodal ingestion and indexing service.

This service is the data backbone for the rest of the platform: it processes files/URLs, generates embeddings, stores metadata/vectors, and maintains similarity graph structures used by UI, search, and organisation workflows.

## Responsibilities

- Ingest files and watched directories.
- Ingest webpages by URL.
- Generate multimodal embeddings in shared CLIP space.
- Produce summaries/previews and persist metadata.
- Build and serve similarity graph + timeline data.
- Provide agent-friendly tool endpoints.
- Persist copilot chat conversations for the UI.

## XQdrant explainability

This service is wired to XQdrant (the modified Qdrant fork) for explainable similarity.

- Standard vector retrieval is unchanged.
- When `with_explanation=true` is used on supported search/tool routes, result payloads include `score_explanation` details.
- These explanations are reused by higher-level graph and agent workflows.

## Runtime

- Default port: `8100`
- App entrypoint: `main.py`
- Base API prefix: `/api`
- Health: `GET /api/health` and `GET /api/status`

## Setup

```bash
cd backend/retrieval_service
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py
```

Alternative:

```bash
uvicorn main:app --host 0.0.0.0 --port 8100 --reload
```

## Processing pipeline

For each supported file:

1. Resolve and validate path.
2. Detect modality by extension.
3. Extract content (text/image/audio/video/html/docx/pdf).
4. Generate summary and embedding.
5. Upsert vector to Qdrant.
6. Upsert metadata to MongoDB.
7. Update graph edges and timeline events.

### Video support

Video ingestion supports:

- Audio extraction + Whisper transcription (when available).
- Frame sampling + BLIP image captioning for visual semantics.
- Silent-video fallback using visual captions for summary/embedding.

## API surface

### Config

- `GET /api/config/directories`
- `POST /api/config/directories`
- `DELETE /api/config/directories`

### Ingest

- `POST /api/ingest/file`
- `POST /api/ingest/directory`
- `POST /api/ingest/url`
- `POST /api/ingest/watched`

### Search (lightweight)

- `POST /api/search/text`
- `POST /api/search/image`

Both routes support explainability flags (`with_explanation`) via request payload/params.

### Graph + visualization

- `GET /api/graph`
- `GET /api/graph/{qdrant_id}`
- `POST /api/graph/rebuild`
- `GET /api/graph/visualization`
- `GET /api/graph/timeline`
- `GET /api/graph/modality-colors`

### Metadata + files

- `GET /api/metadata`
- `GET /api/metadata/{qdrant_id}`
- `POST /api/file/serve`

### Chat persistence

- `GET /api/chat/conversations`
- `GET /api/chat/conversations/{conversation_id}`
- `POST /api/chat/conversations/{conversation_id}`
- `PATCH /api/chat/conversations/{conversation_id}`
- `POST /api/chat/conversations/{conversation_id}/messages`
- `DELETE /api/chat/conversations/{conversation_id}`

### Agent tooling

- `GET /api/tools`
- `POST /api/tools/call`
- `POST /api/tools/search/text`
- `POST /api/tools/search/image`
- `POST /api/tools/search/similar`
- `POST /api/tools/classify`
- `POST /api/tools/organize`
- `GET /api/tools/files/{file_type}`
- `GET /api/tools/file-info`
- `GET /api/tools/neighbors`

Tool search routes (`/api/tools/search/*`) can also request XQdrant explanations.

### Weekly digest

- `GET /api/weekly-digest/latest`
- `GET /api/weekly-digest/{week_start}`
- `POST /api/weekly-digest/generate`

## Configuration

Important variables from `config/settings.py`:

| Variable | Default |
|---|---|
| `QDRANT_HOST` | `https://xqdrant.moetezfradi.me` |
| `QDRANT_PORT` | `443` |
| `QDRANT_COLLECTION` | `multimodal_knowledge` |
| `MONGO_URI` | `mongodb://127.0.0.1:27017` |
| `MONGO_DB` | `copp` |
| `GRAPH_TOP_K` | `10` |
| `GRAPH_EDGE_MIN_SCORE` | `0.15` |

Supported extensions include image, text, pdf, docx, audio, video, and html.

## Related modules

- `api/ingest.py` — ingestion orchestration
- `processors/*` — modality-specific processing
- `graph/builder.py` — similarity graph construction
- `storage/mongo.py`, `storage/qdrant.py` — persistence layer
- `watcher/monitor.py` — filesystem watcher

## Notes

- Directory watch list is stored in `config/watched_dirs.json`.
- Watcher can be refreshed at runtime via `POST /api/watcher/refresh`.
- Service integrates shared observability (`/health`, `/ready`, `/metrics`).
