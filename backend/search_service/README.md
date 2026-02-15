# Search Service

**AI-Powered Semantic Search Agent** for the COPP platform. Combines CLIP embeddings with LLM reasoning to provide explainable cross-modal search with natural language understanding.

---

## Overview

This service goes beyond traditional semantic search by integrating an **LLM agent** (Qwen3) that:
- **Understands user intent** (find specific items, explore topics, compare, recommend)
- **Analyzes and reformulates queries** for better embedding matches
- **Generates natural language explanations** for why results match
- **Provides cross-modal reasoning** (e.g., explains why an image matches a text query)
- **Identifies patterns and insights** across search results

---

## Architecture

```
User Query → LLM Analysis → Query Reformulation → CLIP Embedding → 
Qdrant Search → MongoDB Enrichment → LLM Explanations → Results
```

### Key Components

1. **LLM Agent** (`services/agent.py`, `services/llm.py`)
   - Query analysis and intent understanding
   - Natural language explanations
   - Cross-modal reasoning
   - Pattern recognition across results
   - Uses Qwen3 via ngrok (same as organisation service)

2. **CLIP Text Encoder** (`embeddings/manager.py`)
   - Converts text queries to 512-dimensional vectors
   - Same model as retrieval service: `openai/clip-vit-base-patch32`
   - Ensures query vectors match the embedding space of ingested documents

3. **Qdrant Vector DB** (`storage/qdrant.py`)
   - Performs cosine similarity search
   - Uses XQdrant fork with score explanations
   - Collection: `multimodal_knowledge` (shared with retrieval service)

4. **MongoDB** (`storage/mongo.py`)
   - Stores file metadata (path, type, summary, timestamps)
   - Enriches search results with detailed information

5. **FastAPI** (`api/routes.py`)
   - REST API for agent search and basic search
   - Health checks and statistics

---

## Features

### 🤖 Agent-Powered Search
✅ **Intent Understanding**: LLM analyzes what the user is really looking for  
✅ **Query Reformulation**: Automatically optimizes queries for better embeddings  
✅ **Smart Type Suggestions**: LLM suggests relevant file types based on query  

### 🔍 Explainability Layer
✅ **Per-Result Explanations**: Why each result matches the query  
✅ **Cross-Modal Reasoning**: Explains text→image, image→text matches  
✅ **Overall Insights**: Patterns, diversity, confidence analysis  
✅ **XQdrant Dimension Explanations**: Dimension-level similarity breakdown  

### 🌐 Cross-Modal Search
✅ **Unified Embedding Space**: Text queries find images, PDFs, audio, etc.  
✅ **Semantic Understanding**: Concept-based matching, not keyword matching  
✅ **LLM**: Qwen3 accessible via ngrok (same as organisation service)
- **Multi-Format Support**: Images, PDFs, text, audio, webpages, DOCX  

### ⚙️ Advanced Filtering
✅ **File Type Filters**: Restrict to images, PDFs, audio, etc.  
✅ **Score Thresholds**: Filter by minimum similarity confidence  
✅ **Pagination**: Efficient large result handling  

---

## Prerequisites

- **Python**: 3.10+
- **MongoDB**: Running on `localhost:27017` (documents metadata storage)
- **XQdrant**: Vector database at `http://xqdrant.moetezfradi.me` (or local Qdrant on port 6333)
- **Retrieval Service**: Must have ingested documents first to populate vectors
- **uv**: Fast Python package installer (recommended) - Install: `pip install uv`
- **LLM Service**: Qwen3 accessible via ngrok (configured in settings)

---

## Setup

### 1. Navigate to Service Directory

```bash
cd backend/search_service
```

### 2. Create Virtual Environment with uv

```bash
uv venv .venv
```

This creates a new virtual environment in the `.venv` directory using uv (much faster than standard venv).

### 3. Activate Virtual Environment

```bash
# Linux/Mac
source .venv/bin/activate

# Windows
.venv\Scripts\activate
```

You should see `(.venv)` in your terminal prompt.

### 4. Install Dependencies with uv

```bash
uv pip install -r requirements.txt
```

This installs all 70 required packages including:
- **FastAPI** & **Uvicorn**: Web framework and ASGI server
- **PyTorch** & **Transformers**: CLIP model for embeddings
- **httpx**: Async HTTP client for XQdrant and LLM
- **Motor** & **PyMongo**: MongoDB async and sync drivers
- **Pydantic**: Data validation

Installation takes ~30-60 seconds with uv (vs 5-10 minutes with pip).

### 5. Configure Environment (Optional)

The service works with default settings, but you can customize via environment variables or `.env` file:

```bash
# Create .env file (optional)
cat > .env << 'EOF'
# Service
SEARCH_SERVICE_PORT=8400
SEARCH_SERVICE_HOST=0.0.0.0

# XQdrant Vector Database
QDRANT_URL=http://xqdrant.moetezfradi.me
QDRANT_COLLECTION=multimodal_knowledge

# MongoDB
MONGO_URI=mongodb://localhost:27017
MONGO_DB=copp

# LLM (Qwen3 via ngrok)
LLM_BASE_URL=https://a34b-196-179-209-90.ngrok-free.app
LLM_MODEL=qwen3:4b-thinking-2507-q4_K_M
LLM_TIMEOUT=120

# CLIP Model
CLIP_MODEL_NAME=openai/clip-vit-base-patch32
EOF
```

### 6. Start the Service

**Method 1: Direct Python** (Recommended)
```bash
python main.py
```

**Method 2: Uvicorn with Auto-reload**
```bash
uvicorn main:app --host 0.0.0.0 --port 8400 --reload
```

**Method 3: Background Process**
```bash
nohup python main.py > search_service.log 2>&1 &
```

The service will start on **http://localhost:8400**

### 7. Verify Service is Running

```bash
curl http://localhost:8400/
```

Expected output:
```json
{
  "service": "COPP Search Service",
  "version": "1.0.0",
  "description": "Semantic search powered by CLIP embeddings",
  "endpoints": { ... }
}
```

### 8. Check Health Status

```bash
curl http://localhost:8400/api/status
```

Expected output:
```json
{
  "status": "healthy",
  "qdrant_connected": true,
  "mongodb_connected": true,
  "collection_exists": true,
  "total_documents": 1523
}
```

✅ If `status` is "healthy", you're ready to search!  
⚠️ If "degraded", check that MongoDB is running and XQdrant is accessible.

---

---

## API Endpoints Overview

The service provides **7 REST endpoints** for semantic search and document management:

| Endpoint | Method | Purpose | Requires LLM |
|----------|--------|---------|--------------|
| `/` | GET | Service info and API docs | No |
| `/api/agent/search` | POST | **AI-powered search with explanations** | Yes |
| `/api/search` | POST | Fast semantic search | No |
| `/api/search/similar/{id}` | GET | Find similar documents | No |
| `/api/documents/{id}` | GET | Get single document metadata | No |
| `/api/documents` | GET | List all documents (paginated) | No |
| `/api/status` | GET | Health check | No |
| `/api/stats` | GET | Database statistics | No |

---

## API Reference

### Base URL

```
http://localhost:8400
```

---

## Endpoints

### 1. Agent Search (Recommended)

**Endpoint**: `POST /api/agent/search`

LLM-powered semantic search with full explainability and reasoning.

**Request Body**:
```json
{
  "query": "neural networks and deep learning",
  "limit": 5,
  "file_type": null,
  "score_threshold": 0.3,
  "explain": true
}
```

**Parameters**:
- `query` (string, **required**): Natural language search query
- `limit` (int, default: 10): Maximum number of results (1-100)
- `file_type` (string, optional): Override LLM suggestions: `image`, `text`, `pdf`, `audio`, `docx`, `html`, `webpage`
- `score_threshold` (float, optional): Minimum cosine similarity (0.0-1.0)
- `explain` (bool, default: true): Generate LLM explanations (set false for faster search)

**Response**:
```json
{
  "query": "neural networks and deep learning",
  "reformulated_query": "neural network architectures deep learning models",
  "analysis": {
    "intent": "explore_topic",
    "suggested_file_types": ["pdf", "text"],
    "key_concepts": ["neural networks", "deep learning", "machine learning"],
    "reasoning": "User wants to explore academic/technical content about neural networks"
  },
  "results": [
    {
      "qdrant_id": 42,
      "score": 0.8523,
      "file_path": "/path/to/neural_networks.pdf",
      "file_type": "pdf",
      "summary": "Comprehensive introduction to neural networks...",
      "ingested_at": "2026-02-15T10:30:00",
      "explanation": "This PDF matches your query because it covers neural network architectures and deep learning fundamentals. The document discusses backpropagation, convolutional networks, and training techniques that align with your search intent. High confidence (85%) indicates strong semantic similarity.",
      "xqdrant_explanation": {
        "top_dimensions": [42, 156, 89, 312, 401]
      }
    }
  ],
  "explanation": {
    "overview": "Found 5 highly relevant documents about neural networks and deep learning, including PDFs and text files. Results show strong semantic alignment with your query (average 78% confidence).",
    "insights": [
      "All results are academic/technical content (PDFs and text files)",
      "High confidence scores (75-85%) indicate precise matches",
      "Cross-modal matches include diagrams and code examples",
      "Topics span theoretical foundations to practical implementations"
    ]
  },
  "count": 5,
  "execution_time_ms": 1234.56
}
```
3
**Example**:
```bash
curl -X POST http://localhost:8400/api/agent/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "how do transformers work in NLP",
    "limit": 5,
    "explain": true
  }'
```

**Agent Features**:
1. **Query Analysis**: Understands intent and extracts key concepts
2. **Query Reformulation**: Optimizes query for better embedding matches
3. **Smart Filtering**: Suggests relevant file types automatically
4. **Per-Result Explanations**: Natural language explanation for each match
5. **Overall Insights**: Summary and pattern analysis across all results
6. **Cross-Modal Reasoning**: Explains how text matches images, etc.

---

---

### 2. Basic Semantic Search

**Endpoint**: `POST /api/search`

Fast semantic search without LLM (50% faster, no explanations).

**Request Body**:
```json
{
  "query": "neural networks and deep learning",
  "limit": 10,
  "file_type": "pdf",
  "score_threshold": 0.3,
  "with_explanation": false
}
```

**Parameters**:
- `query` (string, **required**): Natural language search query
- `limit` (int, default: 10): Maximum number of results (1-100)
- `file_type` (string, optional): Filter by type: `image`, `text`, `pdf`, `audio`, `docx`, `html`, `webpage`
- `score_threshold` (float, optional): Minimum cosine similarity (0.0-1.0)
- `with_explanation` (bool, default: false): Include XQdrant dimension explanations

**Response**:
```json
{
  "query": "neural networks and deep learning",
  "results": [
    {
      "qdrant_id": 42,
      "score": 0.8523,
      "file_path": "/path/to/neural_networks.pdf",
      "file_type": "pdf",
      "summary": "Comprehensive introduction to neural networks...",
      "ingested_at": "2026-02-15T10:30:00",
      "score_explanation": null
    }
  ],
  "count": 5,
  "execution_time_ms": 123.45
}
```

**Example**:
```bash
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "machine learning papers",
    "limit": 5,
    "file_type": "pdf"
  }'
```

---

### 2. Find Similar Documents

**Endpoint**: `GET /api/search/similar/{qdrant_id}`
3. Find Similar Documents

**Endpoint**: `GET /api/search/similar/{qdrant_id}`

Find documents similar to a given document using vector similarity (e.g., "more like this").

**URL Parameters**:
- `qdrant_id` (int, **required**): ID of the source document

**Query Parameters**:
- `limit` (int, default: 10): Maximum number of results
- `with_explanation` (bool, default: false): Include XQdrant dimension explanations

**How it works**:
1. Retrieves the embedding vector of the source document
2. Searches for nearest neighbors in vector space
3. Returns similar documents ranked by cosine similarity

**Response**:
```json
{
  "source_qdrant_id": 42,
  "source_file_path": "/path/to/source.pdf",
  "results": [
    {
      "qdrant_id": 89,
      "score": 0.9201,
      "file_path": "/path/to/similar_doc.pdf",
      "file_type": "pdf",
      "summary": "Another paper on neural networks...",
      "ingested_at": "2026-02-15T10:30:00"
    },
    4. Get Document Metadata

**Endpoint**: `GET /api/documents/{qdrant_id}`

Retrieve complete metadata for a specific document by its Qdrant ID.

**URL Parameters**:
- `qdrant_id` (int, **required**): Unique identifier from Qdrant

**Response**:
```json
{
  "qdrant_id": 42,
  "file_path": "/home/user/Documents/ml_paper.pdf",
  "file_type": "pdf",
  "summary": "Comprehensive overview of neural network architectures...",
  "content_text": "",
  "ingested_at": "2026-02-15T10:30:00.123456",
  "created_at": "2026-02-15T10:30:00.123456",
  "file_size": 2048576,
  "file_hash": "sha256:abc123...",
  "ingestion_order": 42
}
```

**Example**:
```bash
curl http://localhost:8400/api/documents/42
```

**Response Fields**:
- `qdrant_id`: Vector database ID (matches Qdrant point ID)
- `file_path`: Absolute path to the file
- `file_type`: Detected type (image, pdf, text, audio, docx, html)
- `summary`: BLIP-generated caption (images) or extracted text (other types)
- `content_text`: Full text content (for text/pdf files)
- `ingested_at`: When file was processed
- `file_size`: Size in bytes
- `file_hash`: SHA-256 hash for deduplication

**Use Cases**:
- Get full details after a search result
- Retrieve file path for opening/viewing
- Check ingestion timestamp
- Verify file hashShow me more documents like this one"
- Clustering similar content
- Content-based recommendations
- Duplicate detection
### 3. Get Document Metadata

**Endpoint**: `GET /api/documents/{qdrant_id}`

Retrieve full metadata for a specific document.

**Response**:
```json
{
  "qdrant_id": 42,
  "file_path": "/pain the knowledge base with pagination and filtering.

**Query Parameters**:
- `limit` (int, default: 100, max: 1000): Maximum number of results per page
- `skip` (int, default: 0): Number of documents to skip (for pagination)
- `file_type` (string, optional): Filter by type: `image`, `pdf`, `text`, `audio`, `docx`, `html`

**Response**:
```json
{
  "documents": [
    {
      "qdrant_id": 0,
      "file_path": "/home/user/images/sunset.jpg",
      "file_type": "image",
      "summary": "beautiful sunset over the ocean",
      "ingested_at": "2026-02-14T17:37:28.031363"
    },
    {
      "qdrant_id": 1,
      "file_path": "/home/user/papers/ml.pdf",
      "file_type": "pdf",
      "summary": "Machine learning fundamentals and applications",
      "ingested_at": "2026-02-14T17:38:15.442891"
    }
  ],
  "count": 2,
  "total_documents": 1523,
  "limit": 100,
  "skip": 0
}
```

**Example 1: List first 20 documents**
```bash
curl "http://localhost:8400/api/documents?limit=20"
```

**Example 2: Pagination (page 2)**
```bash
curl "http://localhost:8400/api/documents?limit=20&skip=20"
```

**Example 3: List all images**
```bash
curl "http://localhost:8400/api/documents?file_type=image&limit=50"
```

**Example 4: List all PDFs**
```bash
curl "http://localhost:8400/api/documents?file_type=pdf&limit=100"
```

**Use Cases**:
- Browse all available documents
- Build a document explorer UI
- Count documents by type
- Bulk operations (export, backup)   "file_type": "pdf"
    },
    {
      "qdrant_id": 2,
      "file_path": "/path/to/image.jpg",
      "file_type": "image"
    }
  ],verify all dependencies are working.

**Response**:
```json
{
  "status": "healthy",
  "qdrant_connected": true,
  "mongodb_connected": true,
  "collection_exists": true,
  "total_documents": 1523
}
```

**Status Values**:
- `"healthy"`: All systems operational ✅
- `"degraded"`: Some components unavailable ⚠️
- `"unhealthy"`: Critical systems down ❌

**Response Fields**:
- `qdrant_connected`: Can reach XQdrant server
- `mongodb_connected`: Can reach MongoDB
- `collection_exists`: Qdrant collection `multimodal_knowledge` exists
- `total_documents`: Number of documents in MongoDB

**Example**:
```bash
curl http://localhost:8400/api/status
```

**Pretty-printed**:
```bash
curl http://localhost:8400/api/status | python -m json.tool
```

**Use Cases**:
- Health check in orchestration (Docker, Kubernetes)
- Monitoring and alerting
- Pre-flight checks before search
- Debugging connection issues

### 6. Health Check

**Endpoint**: `GET /api/status`

Check service health and database connections.

**Response**:statistics about vector database and document storage.

**Response**:
```json
{
  "service": "search_service",
  "qdrant": {
    "url": "http://xqdrant.moetezfradi.me",
    "collection": "multimodal_knowledge",
    "total_points": 1523,
    "vector_dimension": 512,
    "distance_metric": "Cosine",
    "status": "green"
  },
  "mongodb": {
    "uri": "mongodb://localhost:27017",
    "database": "copp",
    "collection": "file_metadata",
    "total_documents": 1523,
    "file_types": {
      "image": 842,
      "pdf": 456,
      "text": 189,
      "audio": 36
    }
  }
}
```

**Example**:
```bash
curl http://localhost:8400/api/stats
```

**Pretty-printed**:
```bash
curl http://localhost:8400/api/stats | python -m json.tool
```

**Use Cases**:
- Monitor database size
- Check vector count vs metadata count (should match)
- See distribution of file types
- Capacity planningndpoint**: `GET /api/stats`

Get detailed database statistics.

**Response**:
```json
{
  "qdrant": {
    "collection": "multimodal_knowledge",
    "points": 1523,
    "vector_size": 512
  },
  "mongodb": {
    "database": "copp",
    "metadata_count": 1523
  }
}
```

**Example**:
```bash
curl http://localhost:8400/api/stats
```

---

## Search Examples

### Agent Search with Explanations

Get intelligent search with LLM reasoning:

```bash
curl -X POST http://localhost:8400/api/agent/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "how do neural networks learn",
    "limit": 5,
    "explain": true
  }'
```

**What the agent does**:
1. Analyzes intent: "User wants to understand learning mechanisms"
2. Extracts concepts: ["neural networks", "learning", "backpropagation"]
3. Reformulates: "neural network learning algorithms backpropagation gradient descent"
4. Searches with optimized query
5. Explains each result with natural language
6. Provides insights about result patterns

---

### Cross-Modal Search with Explanations

Text query finding images:

```bash
curl -X POST http://localhost:8400/api/agent/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "sunset over the ocean",
    "limit": 10,
    "file_type": "image",
    "explain": true
  }'
```

**Agent explanation example**:
> "This image matches your query because it depicts a sunset scene over water, with warm orange and red hues in the sky reflecting on the ocean surface. CLIP embeddings capture the semantic concepts of 'sunset', 'ocean', and 'scenic landscape' that align with your search. High confidence (87%) indicates strong visual-textual alignment."

---

### Fast Search (No Explanations)

When you need speed over explainability:

```bAgent Search Pipeline

### Basic Search (No LLM)

When you submit a search query without the agent:
1. Text is tokenized and truncated to 77 tokens (CLIP limit)
2. CLIP text encoder generates a 512-dimensional vector
3. Vector is L2-normalized for cosine similarity

###
2. **Query Reformulation (LLM)**
   - Original: "how do neural networks learn?"
   - Reformulated: "neural network learning algorithms backpropagation training"
   - Optimized for CLIP embedding space

3. *ery Embedding (CLIP)**
   - Reformulated text → CLIP text encoder
   - Generate 512-dimensional normalized vector
   - Same embedding space as all ingested documents

4. **Vector Search (Qdrant)**
   - Cosine similarity search in Qdrant
   - Optional file type filtering
   - Optional score threshold
   Explainability Layer

### Three Levels of Explanation

#### 1. Query Analysis
```json
{
  "intent": "explore_topic",
  "key_concepts": ["neural networks", "deep learning"],
  "suggested_file_types": ["pdf", "text"],
  "reasoning": "User wants to explore academic content..."
}
```

**What it provides**: Understanding of what the user is looking for and how to optimize the search.

#### 2. Per-Result Explanation
```json
{
  "explanation": "This PDF matches your query because it covers neural network architectures and deep learning fundamentals. The document discusses backpropagation, convolutional networks, and training techniques that align with your search intent. High confidence (85%) indicates strong semantic similarity."
}
```

**What it provides**: Why each specific result matches, using natural language reasoning.

#### 3. Overall Insights
```json
{
  "overview": "Found 5 highly relevant documents...",
  "insights": [
    "All results are academic content (PDFs and text)",
    "High confidence scores (75-85%) indicate precise matches",
    "Cross-modal matches include diagrams and code examples"
  ]
}
```

**What it provides**: Patterns, diversity, and quality assessment of the result set.

---

### Cross-Modal Reasoning

The agent explains how text queries match images (or vice versa):

**Text Query**: "sunset over the ocean"  
**Image Result**: sunset_beach.jpg  

**Agent Explanation**:
> "This image matches your query because CLIP embeddings capture the semantic concepts of 'sunset', 'ocean', and 'scenic landscape' present in both the text query and the visual content. The shared embedding space allows the model to understand that the warm colors, water, and sky in the image correspond to your textual description. High confidence (87%) indicates strong visual-textual alignment."

---

### XQdrant Dimension Explanations

When `with_explanation=True`, XQdrant returns the top dimensions that contributed most to the similarity score:

```json
{
  "xqdrant_explanation": {
    "top_dimensions": [42, 156, 89, 312, 401],
    "contributions": [0.15, 0.12, 0.11, 0.09, 0.08]
  }
}
```

**Interpretation**: Dimensions 42, 156, and 89 are the most important for this match. These dimensions might encode concepts like "ocean", "sunset", or "landscape" in CLIP's latent space.

---

## - Returns top-k results with scores and XQdrant explanations

5. **Metadata Enrichment (MongoDB)**
   - Fetch full metadata for each result
   - File path, type, summary, timestamps

6. **Resagent search for:
- Finding similar files for intelligent clustering
- Semantic folder naming based on content patterns
- Explaining why files belong together

### LLM Service (Shared)

Both search and organisation services use the same LLM:
- **Model**: Qwen3 4B thinking edition
- **Endpoint**: ngrok tunnel (configurable)
- **Retry logic**: Handles intermittent tunnel errorstypes with 78% average confidence"

7. **Pattern Analysis (LLM)**
   - Identify result diversity (cross-modal matches)
   - Confidence distribution
   - Coverage of key concepts
   - Surprising or interesting matches

---

### Basic Search Pipeline
curl -X POST http://localhost:8400/api/agent/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "machine learning papers",
    "limit": 20,
    "explain": false
  }'
```

Sets `explain=false` to skip LLM calls (50% faster).

---

### Cross-Modal Search

Find images related to text queries:

```bash
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "sunset over the ocean",
    "limit": 10,
    "file_type": "image"
  }'
```

### High-Precision Search

Use score threshold to get only highly relevant results:

```bash
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "quantum computing algorithms",
    "limit": 5,
    "score_threshold": 0.7
  }'
```

### Explainable Search

Get dimension-level explanations:

```bash
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "deep learning frameworks",
    "limit": 3,
    "with_explanation": true
  }'
```

Response includes `score_explanation` with top contributing dimensions.

---

## How It Works

### 1. Query Embedding

When you submit a search query:
1. Text is tokenized and truncated to 77 tokens (CLIP limit)
2. CLIP text encoder generates a 512-dimensional vector
3. Vector is L2-normalized for cosine similarity

### 2. Vector Search
LLM Connection Failed

**Cause**: LLM calls add 1-3 seconds per search.

**Solutions**:
1. Set `explain=false` for faster search (no LLM calls)
2. Use basic `/api/search` endpoint for speed-critical queries
3. Enable caching for repeated queries (future enhancement)
4. Reduce `limit` to generate fewer explanations

### Slow Basic Search

**Solutions**:
1. Use GPU for CLIP inference (set `CUDA_VISIBLE_DEVICES`)
2. Reduce `limit` parameter
3. Add score threshold to reduce result size
4. Enable Qdrant indexing (HNSW)

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `SEARCH_SERVICE_PORT` | `8400` | Service port |
| `SEARCH_SERVICE_HOST` | `0.0.0.0` | Bind address |
| `QDRANT_HOST` | `http://localhost` | Qdrant host |
| `QDRANT_PORT` | `6333` | Qdrant port |
| `QDRANT_COLLECTION` | `multimodal_knowledge` | Collection name |
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB URI |
| `MONGO_DB` | `copp` | Database name |
| `CLIP_MODEL_NAME` | `openai/clip-vit-base-patch32` | HuggingFace model |
| `LLM_BASE_URL` | `https://...ngrok-free.app` | LLM endpoint URL |
| `LLM_MODEL` | `qwen3:4b-thinking-2507-q4_K_M` | LLM model name |
| `LLM_TIMEOUT` | `120` | LLM request timeout (seconds) |

---

## Performance

### Agent Search Benchmarks (CLIP + LLM, CPU)

| Operation | Time |
|-----------|------|
| Query analysis (LLM) | ~1-2s |
| Query embedding (CLIP) | ~50-100ms |
| Qdrant search (10k docs) | ~10-30ms |
| MongoDB metadata fetch | ~5-10ms per doc |
| Result explanations (LLM) | ~1-2s per 5 results |
| Overall insights (LLM) | ~1-2s |
| **Total (5 results with explanations)** | ~3-5s |

### Basic Search (No LLM, CPU)

| Operation | Time |
|-----------|------|
| Query embedding | ~50-100ms |
| Qdrant search (10k docs) | ~10-30ms |
| MongoDB metadata fetch | ~5-10ms per doc |
| **Total (10 results)** | ~100-200ms |

### With GPU

| Operation | Time |
|-----------|------|
| Agent search (5 results) | ~2-3s |
| Basic search (10 results) | ~50-100ms |

---

## Testing

### Agent Search Test

```bash
# Status check
curl http://localhost:8400/api/status

# Agent search with explanations
curl -X POST http:/Search Service (8400)                       │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌───────────┐    ┌──────────┐    ┌───────────┐           │
│  │  FastAPI  │───▶│ LLM Agent│───▶│   CLIP    │           │
│  │  Routes   │    │  (Qwen3) │    │  Encoder  │           │
│  └───────────┘    └──────────┘    └─────┬─────┘           │
│       │                ▲                 │                 │
│       │                │                 ▼                 │
│       │           ┌────┴────┐      ┌─────────┐            │
│       │           │   LLM   │      │ Qdrant  │            │
│       │           │Explain  │      │ Search  │            │
│       │           └─────────┘      └────┬────┘            │
│       │                                  │                │
│       └────────────────┬─────────────────┘                │
│                        │                                  │
│                   ┌────▼────┐                             │
│                   │ MongoDB │                             │
│                   │Metadata │                             │
│                   └─────────┘                             │
└─────────────────────────────────────────────────────────────┘

Agent Search Flow:
1. User → POST /api/agent/search {"query": "..."}
2. LLM → Analyze intent, reformulate query
3. CLIP → Embed reformulated query to 512-d vector
4. Qdrant → Cosine similarity search
5. MongoDB → Fetch metadata for results
6. LLM → Generate per-result explanations
7. LLQuery Caching**: Redis cache for popular queries and LLM explanations
2. **Personalization**: User-specific search preferences and history
3. **Faceted Search**: Aggregate by file_type, date, confidence
4. **Hybrid Search**: Combine vector + keyword search (BM25)
5. **Re-ranking**: Use cross-encoder for better result ordering
6. **Auto-complete**: LLM-powered query suggestions
7. **Multi-modal Input**: Image queries (upload image → find similar)
8. **Batch Search**: Process multiple queries in parallel
9. **Explanation Caching**: Store LLM explanations for repeated results
10. **Interactive Refinement**: "Search more like result #3"

---

## Agent Capabilities Summary

| Feature | Basic Search | Agent Search |
|---------|--------------|--------------|
| Query embedding | ✅ CLIP | ✅ CLIP |
| Vector search | ✅ | ✅ |
| Metadata enrichment | ✅ | ✅ |
| Intent understanding | ❌ | ✅ LLM |
| Questing

### Quick Test Suite

Run the automated test script:

```bash
cd backend/search_service
bash test_endpoints.sh
```

This tests all 7 endpoints and shows color-coded results.

### Manual Testing

#### Test 1: Check Service Health
```bash
curl http://localhost:8400/api/status
```

✅ Expected: `"status": "healthy"`

#### Test 2: List Documents
```bash
curl "http://localhost:8400/api/documents?limit=5" | python -m json.tool
```

✅ Expected: List of 5 documents with metadata

#### Test 3: Basic Search
```bash
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{"query": "machine learning", "limit": 3}' | python -m json.tool
```

✅ Expected: 3 search results with scores

#### Test 4: Agent Search with Explanations
```bash
curl -X POST http://localhost:8400/api/agent/search \
  -H "Content-Type: application/json" \
  -d '{"query": "neural networks", "limit": 3, "explain": true}' | python -m json.tool
```

✅ Expected: Results with LLM explanations

#### Test 5: Find Similar Documents
```bash
curl "http://localhost:8400/api/search/similar/0?limit=3" | python -m json.tool
```

✅ Expected: Documents similar to document ID 0

---

## Troubleshooting

### Issue: "Collection not found" Error

**Symptoms**: 
```json
{"detail": "Search error: Server error '530' for url..."}
```

**Cause**: Qdrant collection doesn't exist yet.

**Solution**: Run the retrieval service to create and populate the collection:
```bash
cd ../retrieval_service
source .venv/bin/activate
python main.py &

# Wait for service to start, then ingest files
curl -X POST http://localhost:8100/api/ingest/directory \
  -H "Content-Type: application/json" \
  -d '{"directory": "../organisation_service/test_organise"}'
```

---

### Issue: Empty Search Results

**Causes**:
1. No documents ingested yet
2. Score threshold too high
3. File type filter excludes all results
4. Query too specific

**Solution**:
```bash
# Check document count
curl http://localhost:8400/api/stats

# Try with no filters
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{"query": "test", "score_threshold": 0.0, "limit": 10}'

# List all available documents
curl "http://localhost:8400/api/documents?limit=20"
```

---

### Issue: MongoDB Connection Failed

**Symptoms**:
```json
{"status": "degraded", "mongodb_connected": false}
```

**Solution**: Check MongoDB is running:
```bash
# Test MongoDB connection
mongosh --eval "db.adminCommand('ping')"

# Start MongoDB if not running
sudo systemctl start mongod

# Or with Docker
docker run -d -p 27017:27017 mongo:latest
```

---

### Issue: XQdrant Connection Failed

**Symptoms**:
```json
{"status": "degraded", "qdrant_connected": false}
```

**Solution**: Verify XQdrant URL in config:
```bash
# Check settings
grep QDRANT_URL backend/search_service/config/settings.py

# Test XQdrant directly
curl http://xqdrant.moetezfradi.me/collections

# If using local Qdrant:
docker run -p 6333:6333 qdrant/qdrant
```

---

### Issue: LLM Connection Failed (Agent Search)

**Symptoms**: Agent search times out or returns generic explanations

**Causes**:
1. Ngrok tunnel down
2. LLM service not running
3. Network timeout

**Solution**:
```bash
# Test LLM endpoint
curl https://a34b-196-179-209-90.ngrok-free.app/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model": "qwen3:4b-thinking-2507-q4_K_M", "messages": [{"role": "user", "content": "test"}]}'

# Use basic search instead (no LLM required)
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{"query": "test", "limit": 5}'
```

---

### Issue: Slow Search Performance

**Agent Search** (3-5s):
- **Cause**: LLM calls add 1-3 seconds
- **Solution**: Set `"explain": false` for faster search

**Basic Search** (100-500ms):
- **Cause**: CLIP model on CPU
- **Solution**: Use GPU if available:
  ```bash
  CUDA_VISIBLE_DEVICES=0 python main.py
  ```

**Both**:
1. Reduce `limit` parameter (fewer results = faster)
2. Use `score_threshold` to filter low-quality results
3. Cache frequent queries (future enhancement)

---

### Issue: "Module not found" Errors

**Cause**: Virtual environment not activated or dependencies not installed

**Solution**:
```bash
cd backend/search_service
source .venv/bin/activate
uv pip install -r requirements.txt

# Verify installation
python -c "import fastapi, torch, transformers; print('All modules OK')"
```

---

### Issue: Port 8400 Already in Use

**Solution**:
```bash
# Find process using port 8400
lsof -i :8400

# Kill the process
kill -9 <PID>

# Or use a different port
SEARCH_SERVICE_PORT=8401 python main.py
```
```bash
# Check document count
curl http://localhost:8400/api/stats

# Lower score threshold
curl -X POST http://localhost:8400/api/search \
  -d '{"query": "test", "score_threshold": 0.0}'
```

### MongoDB Connection Failed

**Solution**: Check MongoDB is running:
```bash
mongosh --eval "db.adminCommand('ping')"
```

### Slow Search Performance

**Solutions**:
1. Use GPU for CLIP inference (set `CUDA_VISIBLE_DEVICES`)
2. Reduce `limit` parameter
3. Add score threshold to reduce result size
4. Enable Qdrant indexing (HNSW)

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `SEARCH_SERVICE_PORT` | `8400` | Service port |
| `SEARCH_SERVICE_HOST` | `0.0.0.0` | Bind address |
| `QDRANT_HOST` | `http://localhost` | Qdrant host |
| `QDRANT_PORT` | `6333` | Qdrant port |
| `QDRANT_COLLECTION` | `multimodal_knowledge` | Collection name |
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB URI |
| `MONGO_DB` | `copp` | Database name |
| `CLIP_MODEL_NAME` | `openai/clip-vit-base-patch32` | HuggingFace model |

---

## Performance

### Benchmarks (CLIP base model, CPU)

| Operation | Time |
|-----------|------|
| Query embedding | ~50-100ms |
| Qdrant search (10k docs) | ~10-30ms |
| MongoDB metadata fetch | ~5-10ms per doc |
| **Total (10 results)** | ~100-200ms |

### With GPU

| Operation | Time |
|-----------|------|
| Query embedding | ~10-20ms |
| **Total (10 results)** | ~50-100ms |

---

## Testing

### Basic Search Test

```bash
# Status check
curl http://localhost:8400/api/status

# Simple search
curl -X POST http://localhost:8400/api/search \
  -H "Content-Type: application/json" \
  -d '{"query": "test", "limit": 5}'
```

### Load Testing

```bash
# Install Apache Bench
sudo apt install apache2-utils

# 100 requests, 10 concurrent
ab -n 100 -c 10 -p search_payload.json \
   -T "application/json" \
   http://localhost:8400/api/search
```

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                     Search Service (8400)                   │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌───────────┐         ┌───────────┐        ┌───────────┐ │
│  │  FastAPI  │──────▶  │   CLIP    │──────▶ │  Qdrant   │ │
│  │  Routes   │         │  Encoder  │        │  Search   │ │
│  └───────────┘         └───────────┘        └─────┬─────┘ │
│       │                                            │       │
│       │                                            │       │
│       └────────────────┬───────────────────────────┘       │
│                        │                                   │
│                   ┌────▼────┐                              │
│                   │ MongoDB │                              │
│                   │Metadata │                              │
│                   └─────────┘                              │
└─────────────────────────────────────────────────────────────┘

Flow:
1. User → POST /api/search {"query": "..."}
2. CLIP → Embed query to 512-d vector
3. Qdrant → Cosine similarity search
4. MongoDB → Fetch metadata for results
5. Return enriched results with scores
```

---

## Future Enhancements

1. **Caching**: Redis cache for popular queries
2. **Faceted Search**: Aggregate by file_type, date, etc.
3. **Hybrid Search**: Combine vector + keyword search
4. **Re-ranking**: Use cross-encoder for better ranking
5. **Search History**: Track and optimize popular queries
6. **Auto-complete**: Suggest queries based on content
7. **Multi-modal Input**: Support image queries (upload image → find similar)
8. **Batch Search**: Process multiple queries in parallel

---

## Contributing

For questions or issues, contact the COPP development team.

---

## License

Part of the COPP platform. See main repository for license details.
