# COPP Retrieval Service

Multimodal ingestion, embedding, similarity-graph, and search service with **agent tools** for cross-modal search and content-based file organization.

## Features

✅ **Cross-modal embeddings** – Images, text, PDFs, audio, DOCX, HTML in a single CLIP vector space  
✅ **XQdrant explainability** – Understand *why* two items are similar (dimension-level contributions)  
✅ **Agent tools** – Search by text/image, organize files by semantic content, find similar items  
✅ **Similarity graph** – Auto-generated multimodal knowledge graph with natural-language explanations  
✅ **Animated timeline** – Replay graph construction point-by-point (Obsidian-style)  
✅ **Directory watcher** – Auto-ingest new files from configured directories  
✅ **Temporal ordering** – Track ingestion & edge creation order for animation  
✅ **Modality colors** – Visualize graph nodes by data type (image=blue, text=green, pdf=orange, …)

## Architecture

```
retrieval_service/
├── main.py                     # FastAPI entry point + lifespan
├── requirements.txt
├── config/
│   ├── settings.py             # All constants (ports, models, extensions)
│   ├── manager.py              # Read/write watched_dirs.json
│   └── watched_dirs.json       # User-configured directories
├── embeddings/
│   └── manager.py              # CLIP, BLIP, Whisper, DistilBART (all local)
├── processors/
│   ├── base.py                 # ProcessedDocument dataclass
│   ├── dispatch.py             # Routes files to the right processor
│   ├── image.py                # BLIP caption + CLIP embed
│   ├── text.py                 # Summarise + CLIP text embed
│   ├── pdf.py                  # pdfplumber → summarise → embed
│   ├── docx_proc.py            # python-docx → summarise → embed
│   ├── audio.py                # Whisper transcribe → embed
│   ├── html.py                 # BeautifulSoup → summarise → embed
│   └── webpage.py              # Fetch URL → same as html
├── storage/
│   ├── qdrant.py               # Raw HTTP to XQdrant on port 6663
│   └── mongo.py                # Motor (async) metadata + graph edges
├── graph/
│   └── builder.py              # Build top-K similarity graph with explanations
├── watcher/
│   └── monitor.py              # Watchdog directory monitoring
└── api/
    ├── routes.py               # All FastAPI endpoints
    └── ingest.py               # Ingestion pipeline
```

---

## 🚀 Quick Start

### Prerequisites

| Service | Port | Notes |
|---------|------|-------|
| **XQdrant** | 6663 | Custom fork with `with_explanation` |
| **MongoDB** | 27017 | Default |
| **Python** | 3.11+ | Required |

### Installation

```bash
cd backend/retrieval_service
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
```

### Start the Service

```bash
# Development mode (port 8100)
python main.py

# Or with uvicorn
uvicorn main:app --reload --port 8100
```

### Verify Installation

```bash
# Check service health
curl http://localhost:8100/api/status

# View API documentation
open http://localhost:8100/docs
```

---

---

## ⚙️ Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `QDRANT_URL` | `http://xqdrant.moetezfradi.me` | XQdrant endpoint |
| `QDRANT_COLLECTION` | `multimodal_knowledge` | Vector collection name |
| `SERVICE_PORT` | `8100` | HTTP server port |
| `GRAPH_TOP_K` | `5` | Number of neighbors per node |
| `SIMILARITY_THRESHOLD` | `0.15` | Minimum edge score |

### Watched Directories

Configure via `config/watched_dirs.json`:

```json
{
  "directories": [
    {
      "path": "/home/user/Documents",
      "recursive": true,
      "extensions": ["pdf", "txt", "md", "png", "jpg"]
    },
    {
      "path": "/home/user/Downloads",
      "recursive": false,
      "extensions": ["pdf"]
    }
  ]
}
```

**Update via API:**

```bash
# Add directory
curl -X POST http://localhost:8100/api/config/directories \
  -H "Content-Type: application/json" \
  -d '{
    "path": "/path/to/watch",
    "recursive": true
  }'

# Remove directory
curl -X DELETE http://localhost:8100/api/config/directories \
  -H "Content-Type: application/json" \
  -d '{"path": "/path/to/watch"}'
```

---

### Config
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/config/directories` | List watched dirs |
| POST | `/api/config/directories` | Add a directory |
| DELETE | `/api/config/directories` | Remove a directory |

### Ingest
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/ingest/file` | Ingest a single file |
| POST | `/api/ingest/directory` | Ingest a whole directory |
| POST | `/api/ingest/url` | Ingest a web page |
| POST | `/api/ingest/watched` | Ingest all watched directories |

### Search
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/search/text` | Search by text query |
| POST | `/api/search/image` | Search by image upload |

### Graph
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/graph` | Full graph (nodes + edges) |
| GET | `/api/graph/{id}` | Sub-graph around a node |
| POST | `/api/graph/rebuild` | Rebuild entire graph |

### System
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/status` | Health + stats |
| GET | `/api/metadata` | Browse stored metadata |
| POST | `/api/watcher/refresh` | Re-read config & restart watcher |

---

## 🤖 Agent Tools

The service exposes **8 agent-ready tools** for LLM integration:

| Tool | Description |
|------|-------------|
| `search_by_text` | Cross-modal search by natural language |
| `search_by_image` | Cross-modal search by image file |
| `search_similar_to_file` | Find items similar to an ingested file |
| `organize_files_by_query` | Move/copy files into folders by semantic content |
| `classify_files_by_query` | Classify files without moving them |
| `list_files_by_type` | List all files of a modality |
| `get_file_info` | Get metadata for a specific file |
| `get_neighbors` | Get similarity graph neighbors with explanations |

### Tool Endpoints

| Method | Path | Use Case |
|--------|------|----------|
| GET | `/api/tools` | List all tools + schemas |
| POST | `/api/tools/call` | Generic tool dispatcher |
| POST | `/api/tools/search/text` | Text-based search |
| POST | `/api/tools/search/image` | Image-based search (upload) |
| POST | `/api/tools/search/similar` | Find items similar to a file |
| POST | `/api/tools/classify` | Classify files by semantic content |
| POST | `/api/tools/organize` | Organize files into folders |
| GET | `/api/tools/files/{type}` | List files by modality |
| GET | `/api/tools/file-info?file_path=...` | Get file metadata |
| GET | `/api/tools/neighbors?file_path=...` | Get similarity neighbors |

### Example: Organize Images by Content

**Request:**
```bash
curl -X POST http://localhost:8100/api/tools/organize \
  -H "Content-Type: application/json" \
  -d '{
    "source_directory": "/path/to/photos",
    "categories": {
      "people": "images with people in them",
      "nature": "landscapes and nature photos",
      "other": "everything else"
    },
    "copy_files": false
  }'
```

**Response:**
```json
{
  "action": "move",
  "source": "/path/to/photos",
  "output": "/path/to/photos",
  "result": {
    "people": ["/path/to/photos/people/img1.jpg", ...],
    "nature": ["/path/to/photos/nature/sunset.png", ...],
    "other": [...]
  },
  "total_files": 42
}
```

---

## 📊 Visualization & Animation

### Graph Visualization

**GET** `/api/graph/visualization`

Returns the full graph with:
- **Nodes**: `id`, `file_path`, `file_type`, `summary`, `color` (hex by modality), `ingestion_order`, `ingested_at`
- **Edges**: `source`, `target`, `score`, `natural_explanation`, `created_at`

### Animation Timeline

**GET** `/api/graph/timeline?limit=5000`

Returns an ordered sequence of events for replaying graph construction:

```json
{
  "timeline": [
    {
      "seq": 0,
      "event_type": "node_added",
      "qdrant_id": 0,
      "file_type": "image",
      "color": "#4FC3F7",
      "summary": "A photo of a sunset...",
      "timestamp": "2026-02-14T18:00:00.123Z"
    },
    {
      "seq": 1,
      "event_type": "edge_added",
      "source_id": 0,
      "target_id": 1,
      "score": 0.87,
      "natural_explanation": "Both relate to landscapes...",
      "timestamp": "2026-02-14T18:00:01.456Z"
    },
    ...
  ]
}
```

Replay these events in order (by `seq`) to animate the graph being built point-by-point.

### Modality Colors

**GET** `/api/graph/modality-colors`

```json
{
  "colors": {
    "image": "#4FC3F7",
    "text": "#81C784",
    "pdf": "#FF8A65",
    "docx": "#BA68C8",
    "audio": "#FFD54F",
    "html": "#F06292"
  }
}
```

## Models (all local)

| Model | Purpose | Dim |
|-------|---------|-----|
| `openai/clip-vit-base-patch32` | Cross-modal embeddings | 512 |
| `Salesforce/blip-image-captioning-base` | Image descriptions | — |
| `openai/whisper-base` | Audio transcription | — |
| `sshleifer/distilbart-cnn-12-6` | Text summarisation | — |

## How It Works

1. **Watcher** monitors configured directories via `watchdog`.
2. New/modified files of supported types trigger the **ingest pipeline**.
3. Each file is **processed** (text extracted, images captioned, audio transcribed).
4. A **CLIP embedding** is generated — everything lives in the same 512-d space,
   enabling cross-modal similarity (image ↔ text ↔ audio).
5. The vector is **upserted into XQdrant** (port 6663) with metadata payload.
6. Metadata is also stored in **MongoDB** for fast lookups.
7. A **similarity graph** is built: for each point, the top-K nearest neighbors
   are found (with XQdrant's explainability showing which dimensions contribute).
8. Natural-language explanations are generated for each edge (e.g. *"this image
   is similar to this PDF because they both relate to neural networks"*).

## XQdrant Explainability

When `with_explanation=true` is sent in a search request, the custom Qdrant fork
returns:

```json
{
  "score_explanation": {
    "top_dimensions": [
      {"dimension": 1160, "contribution": 0.878},
      {"dimension": 234, "contribution": 0.059}
    ]
  }
}
```

These dimension contributions are stored on graph edges and surfaced in the API.
