# Organisation Service

Intelligent filesystem organisation service for the COPP platform. It takes a directory full of fragmented, multimodal files (images, text documents, PDFs, audio…) and automatically restructures them into semantically meaningful folders. The service uses an LLM to understand the user's intent, embedding vectors from Qdrant and a pre-built similarity graph from MongoDB to cluster related files, and then physically moves files into named folders on disk.

---

## How It Works

The organisation pipeline runs in **7 steps**:

1. **Parse the user query** — The LLM interprets a natural-language instruction (e.g. *"Organise by topic"*) and maps it to a clustering strategy (`semantic_similarity`, `time`, `file_type`, or `custom`).
2. **Load file metadata** — Reads the `file_metadata` collection from MongoDB to discover every ingested file inside the target directory. Files present on disk but not yet in MongoDB are also picked up.
3. **Fetch embedding vectors** — For files that have a `qdrant_id`, the service batch-fetches their 512-dimensional CLIP vectors from Qdrant.
4. **Cluster files** — Depending on the strategy:
   - `semantic_similarity` — First tries **graph connected-component** clustering using the pre-built similarity edges in MongoDB (edges with `score ≥ 0.15`). Falls back to **DBSCAN** on the cosine-distance matrix of embedding vectors if no graph edges exist.
   - `time` — Groups files by creation/modification date.
   - `file_type` — Groups files by modality (image, text, pdf, audio, …).
   - `custom` — Falls back to embedding-based clustering with LLM-guided interpretation.
5. **Name folders** — The LLM generates short, filesystem-safe folder names from the file summaries in each cluster (e.g. `Space_Exploration`, `Cooking_Recipes`). Falls back to `Cluster_0`, `Cluster_1` … if the LLM is unavailable.
6. **Dry-run response** — If `dry_run=true` (the default), the service returns the proposed folder structure without touching the filesystem.
7. **Apply** — If `dry_run=false` (or via `/organise/confirm`), the service creates the folders, moves every file, updates file paths in MongoDB, and writes `node_moved` / `cluster_created` events to the timeline.

---

## Architecture

```
organisation_service/
├── main.py                      # FastAPI entry point (port 8200)
├── requirements.txt             # Python dependencies
├── config/
│   └── settings.py              # All external URLs, collection names, and tunables
├── storage/
│   ├── mongo.py                 # Async MongoDB client (Motor) — reads metadata & graph, writes timeline events
│   └── qdrant.py                # Async Qdrant client (httpx) — reads vectors for clustering
├── services/
│   ├── llm.py                   # LLM client — query parsing, folder naming, move explanations (with retry logic)
│   ├── clustering.py            # 4 clustering strategies: DBSCAN, graph components, time, file_type
│   ├── filesystem.py            # Safe file moves & directory creation (path-traversal protection)
│   └── organiser.py             # Main 7-step orchestrator pipeline
├── api/
│   └── routes.py                # FastAPI route handlers
├── tools/
│   └── agent_tools.py           # Agent-callable tool definitions & registry
└── test_organise/               # Sample test data directory
```

### Key Components

| Component | Role |
|---|---|
| **`organiser.py`** | The main pipeline that ties everything together — parses the query, loads metadata, fetches vectors, clusters, names folders, and optionally moves files. |
| **`clustering.py`** | Implements 4 clustering strategies. `cluster_by_graph()` uses NetworkX connected components on similarity edges. `cluster_by_embeddings()` runs scikit-learn DBSCAN on the cosine-distance matrix. |
| **`llm.py`** | Talks to the externally hosted LLM (Ollama via ngrok, OpenAI-compatible API). Handles Qwen3 `<think>` tag stripping, JSON extraction from various model output formats, and automatic retries with exponential backoff on 502/503/504 errors. |
| **`filesystem.py`** | All file operations are confined to the user-provided `root_directory` via `_assert_inside()` path validation. Handles name collisions by appending `_1`, `_2`, etc. |
| **`mongo.py`** | Reads from `file_metadata`, `similarity_graph`. Writes `node_moved` and `cluster_created` events to `timeline_events`. |
| **`qdrant.py`** | Read-only. Batch-fetches vectors by point ID, scrolls collections, runs similarity searches. Uses raw HTTP (httpx) because the Qdrant instance is a custom XQdrant fork. |

---

## Prerequisites

- **Python 3.11+**
- **MongoDB** running locally on `mongodb://localhost:27017` (or set `MONGO_URI`)
- **Qdrant** — the default points to the hosted XQdrant instance at `http://xqdrant.moetezfradi.me`
- **LLM endpoint** — an Ollama instance exposed via ngrok (or any OpenAI-compatible `/v1/chat/completions` API)
- **uv** — fast Python package manager ([install guide](https://docs.astral.sh/uv/getting-started/installation/))

---

## Setup & Run

### 1. Create the virtual environment

```bash
cd backend/organisation_service
uv venv .venv
```

This creates a `.venv/` directory inside `organisation_service/`.

### 2. Activate the virtual environment

```bash
source .venv/bin/activate
```

### 3. Install dependencies

```bash
uv pip install -r requirements.txt
```

This installs: FastAPI, Uvicorn, httpx, Motor (async MongoDB), pymongo, NumPy, scikit-learn, NetworkX, and python-multipart.

### 4. Start the server

```bash
python main.py
```

The server starts on **`http://0.0.0.0:8200`** with hot-reload enabled. You should see:

```
INFO      organisation_service  Starting Organisation Service …
INFO      organisation_service  MongoDB indexes ensured.
INFO      organisation_service  Connected to Qdrant (green).
INFO      organisation_service  LLM endpoint configured: https://...ngrok-free.app
INFO      organisation_service  Organisation Service ready.
INFO:     Uvicorn running on http://0.0.0.0:8200 (Press CTRL+C to quit)
```

Alternatively, using Uvicorn directly:

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8200
```

---

## API Endpoints

All endpoints are prefixed with **`/api`**.

### `GET /api/status`

Health-check endpoint. Verifies connectivity to both Qdrant and MongoDB.

**Request:**
```bash
curl http://localhost:8200/api/status
```

**Response:**
```json
{
  "service": "organisation_service",
  "qdrant_reachable": true,
  "points_in_qdrant": 7,
  "mongo_reachable": true
}
```

---

### `GET /api/metadata`

Browse all stored file metadata from the shared `file_metadata` MongoDB collection. Supports pagination.

**Query parameters:**
| Parameter | Type | Default | Description |
|---|---|---|---|
| `skip` | int | `0` | Number of documents to skip |
| `limit` | int | `100` | Maximum number of documents to return |

**Request:**
```bash
curl "http://localhost:8200/api/metadata?skip=0&limit=10"
```

**Response:**
```json
{
  "count": 5,
  "metadata": [
    {
      "_id": "...",
      "file_path": "/path/to/file.txt",
      "file_type": "text",
      "qdrant_id": 10,
      "summary": "Introduction to neural networks covering layers..."
    }
  ]
}
```

---

### `GET /api/metadata/directory`

List metadata only for files inside a specific directory (regex prefix match on `file_path`).

**Query parameters:**
| Parameter | Type | Required | Description |
|---|---|---|---|
| `root_directory` | string | Yes | Absolute path to the directory to query |

**Request:**
```bash
curl "http://localhost:8200/api/metadata/directory?root_directory=/home/user/test_organise"
```

**Response:** Same shape as `/api/metadata`, filtered to the given directory.

---

### `POST /api/organise`

The main endpoint. Organise files in a directory according to a natural-language query.

With `dry_run: true` (the default), the service returns a **proposed plan** without touching the filesystem. Set `dry_run: false` to apply immediately.

**Request body:**
| Field | Type | Required | Default | Description |
|---|---|---|---|---|
| `query` | string | Yes | — | Natural-language instruction, e.g. `"Organise by semantic similarity"`, `"Group by file type"`, `"Sort by date"` |
| `root_directory` | string | Yes | — | Absolute path to the directory containing the files |
| `dry_run` | boolean | No | `true` | If `true`, only return the proposed plan; if `false`, move files immediately |

**Request (dry-run preview):**
```bash
curl -X POST http://localhost:8200/api/organise \
  -H "Content-Type: application/json" \
  -d '{
    "query": "Organise my files by semantic similarity",
    "root_directory": "/home/user/test_organise",
    "dry_run": true
  }'
```

**Response (dry-run):**
```json
{
  "status": "dry_run",
  "interpreted_criteria": "semantic_similarity",
  "custom_description": "",
  "proposed_structure": {
    "Dashboard": ["screenshot1.png", "screenshot2.png"],
    "Neural_Networks_Optimization": ["intro_to_neural_networks.txt", "gradient_descent.txt"],
    "Space_Exploration": ["mars_colonisation.txt", "james_webb.txt"],
    "Cooking_Recipes": ["pasta_carbonara.txt", "sourdough_bread.txt"]
  },
  "total_files": 8,
  "total_folders": 4,
  "explanation": "Files grouped by semantic_similarity. 4 folders proposed for 8 files."
}
```

**Response (applied, `dry_run: false`):**
```json
{
  "status": "applied",
  "interpreted_criteria": "semantic_similarity",
  "folders_created": ["/home/user/test_organise/Dashboard", "..."],
  "files_moved": 8,
  "db_updated": true,
  "details": [
    {
      "old_path": "/home/user/test_organise/screenshot1.png",
      "new_path": "/home/user/test_organise/Dashboard/screenshot1.png",
      "folder": "Dashboard",
      "explanation": "This dashboard screenshot belongs in the Dashboard folder."
    }
  ]
}
```

---

### `POST /api/organise/confirm`

Apply an organisation plan. This is equivalent to calling `/api/organise` with `dry_run: false`. It is intended to be called **after** reviewing the dry-run output from `/api/organise`.

**Request body:**
| Field | Type | Required | Description |
|---|---|---|---|
| `query` | string | Yes | Same query used in the dry-run |
| `root_directory` | string | Yes | Same directory used in the dry-run |

**Request:**
```bash
curl -X POST http://localhost:8200/api/organise/confirm \
  -H "Content-Type: application/json" \
  -d '{
    "query": "Organise my files by semantic similarity",
    "root_directory": "/home/user/test_organise"
  }'
```

**Response:** Same shape as the applied response from `/api/organise`.

---

### `GET /api/tools`

List all agent-callable tools with their parameter schemas. Used by the COPP agent to discover available actions.

**Request:**
```bash
curl http://localhost:8200/api/tools
```

**Response:**
```json
{
  "tools": [
    {
      "name": "organise_directory",
      "description": "Organise files in a directory according to a natural-language instruction...",
      "parameters": {
        "query": { "type": "string", "description": "Natural language organisation instruction", "required": true },
        "root_directory": { "type": "string", "description": "Absolute path to the directory to organise", "required": true },
        "dry_run": { "type": "boolean", "description": "If true, only preview the plan; if false, apply it", "required": false }
      }
    },
    {
      "name": "preview_organisation",
      "description": "Preview how files in a directory would be reorganised without making any changes."
    },
    {
      "name": "apply_organisation",
      "description": "Apply the organisation plan — actually move files into folders and update the database."
    },
    {
      "name": "list_directory_files",
      "description": "List all ingested files inside a directory with their metadata, summaries, and types."
    }
  ]
}
```

---

### `POST /api/tools/call`

Generic tool-call endpoint for the COPP agent. Invokes one of the registered tools by name.

**Request body:**
| Field | Type | Required | Description |
|---|---|---|---|
| `tool_name` | string | Yes | Name of the tool (from `/api/tools`) |
| `arguments` | object | Yes | Key-value arguments matching the tool's parameter schema |

**Request:**
```bash
curl -X POST http://localhost:8200/api/tools/call \
  -H "Content-Type: application/json" \
  -d '{
    "tool_name": "list_directory_files",
    "arguments": {
      "root_directory": "/home/user/test_organise"
    }
  }'
```

**Response:**
```json
{
  "tool": "list_directory_files",
  "result": {
    "count": 6,
    "files": [
      {
        "file_path": "/home/user/test_organise/intro_to_neural_networks.txt",
        "file_type": "text",
        "summary": "Introduction to neural networks covering layers...",
        "qdrant_id": 10
      }
    ]
  }
}
```

---

## Organisation Criteria

| Criteria | Query Examples | How It Clusters |
|---|---|---|
| `semantic_similarity` | *"Organise by topic"*, *"Group similar files"* | Graph connected components (if edges exist) or DBSCAN on cosine-distance of CLIP embeddings |
| `time` | *"Sort by date"*, *"Group by when files were created"* | Groups by calendar date (year-month) |
| `file_type` | *"Organise by file type"*, *"Separate images from text"* | Groups by modality: image, text, pdf, audio, etc. |
| `custom` | *"Put meeting notes in one folder and invoices in another"* | LLM interprets the intent, falls back to embedding clustering |

---

## Shared Databases

This service connects to the **same** MongoDB database (`copp`) and Qdrant collection (`multimodal_knowledge`) as the retrieval service. It is read-heavy — the only writes are new timeline events.

### MongoDB Collections

| Collection | Read / Write | Purpose |
|---|---|---|
| `file_metadata` | Read + update `file_path` on move | Per-file metadata: path, type, summary, `qdrant_id` |
| `similarity_graph` | Read only | Pairwise similarity edges (`source_id`, `target_id`, `score`, `explanation`) |
| `timeline_events` | Read + write | Append-only event log. The service writes `node_moved` and `cluster_created` events |

### Qdrant

| Collection | Access | Purpose |
|---|---|---|
| `multimodal_knowledge` | Read only | 512-dim CLIP embedding vectors, fetched by point ID for clustering |

---

## Environment Variables

All configuration is in `config/settings.py` and can be overridden with environment variables:

| Variable | Default | Description |
|---|---|---|
| `QDRANT_URL` | `http://xqdrant.moetezfradi.me` | Qdrant HTTP endpoint |
| `QDRANT_COLLECTION` | `multimodal_knowledge` | Qdrant collection name |
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `MONGO_DB` | `copp` | MongoDB database name |
| `LLM_BASE_URL` | *(ngrok URL)* | LLM endpoint (must expose OpenAI-compatible `/v1/chat/completions`) |
| `LLM_MODEL` | `qwen3:4b-thinking-2507-q4_K_M` | Model name sent in API requests |
| `LLM_TIMEOUT` | `120` | HTTP timeout in seconds for LLM calls |
| `CLUSTER_DBSCAN_EPS` | `0.35` | DBSCAN epsilon (cosine distance threshold) |
| `CLUSTER_DBSCAN_MIN_SAMPLES` | `2` | DBSCAN minimum cluster size |
| `CLUSTER_MIN_SCORE` | `0.15` | Minimum edge score for graph-based clustering |
| `MAX_FILES_PER_RUN` | `5000` | Safety cap on files processed per request |
