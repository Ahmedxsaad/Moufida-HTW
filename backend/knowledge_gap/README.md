# Knowledge Gap Detection Service

Automated knowledge gap detection and reporting service for the COPP platform. Analyzes your cognitive memory system to identify incomplete knowledge, sparse topics, unresolved questions, and abandoned plans.

---

## 🌟 Overview

The Knowledge Gap service continuously monitors your knowledge base and uses advanced detection algorithms to identify areas that need attention. It runs as an independent FastAPI microservice with scheduled background analysis.

### Detection Strategies

✅ **Topic Sparsity Detection** – Identifies underdeveloped topics compared to dominant ones  
✅ **Incomplete Plan Detection** – Finds plans missing logical steps or milestones  
✅ **Unresolved Question Detection** – Flags questions that haven't been answered  
✅ **Decision Without Justification** – Detects decisions lacking supporting reasoning  
✅ **Abandoned Topic Detection** – Finds topics with strong initial activity but no recent updates  
✅ **Configurable Thresholds** – All detection parameters are environment-configurable  
✅ **REST API** – Query and resolve detected gaps via HTTP endpoints  
✅ **Scheduled Detection** – Automatic periodic analysis using APScheduler

## Directory Structure

```
backend/knowledge_gap/
    ├── app.py           # FastAPI application entrypoint
    ├── config.py        # Configurable thresholds, weights, and MongoDB collection
    ├── models.py        # MongoDB model class
    ├── schema.py        # Pydantic schemas for API
    ├── service.py       # Detection logic and MongoDB integration
    ├── scheduler.py     # APScheduler integration
    ├── router.py        # FastAPI API endpoints
    └── tests/           # Unit tests for detection logic
```

## MongoDB Collections

- **file_metadata:** Stores all memory items, topics, plans, and summaries.
- **knowledge_gaps:** Stores detected knowledge gaps and their metadata.

## API Endpoints

- `GET /api/knowledge-gaps` — List all unresolved knowledge gaps
- `GET /api/knowledge-gaps/high-severity` — List only high-severity gaps
- `GET /api/knowledge-gaps/{gap_id}` — Get a specific gap by ID
- `POST /api/knowledge-gaps/{gap_id}/resolve` — Mark a gap as resolved

## 🚀 Getting Started

1. Ensure MongoDB is running and accessible.
2. Install dependencies:
   ```
   pip install fastapi uvicorn apscheduler motor pydantic
   ```
3. Start the service:
   ```bash
   cd backend/knowledge_gap
   uvicorn app:app --reload --port 8001
   ```
4. Access the API docs at `http://localhost:8001/docs`
### Prerequisites

- **Python 3.11+**
- **MongoDB** running on `localhost:27017` (or set `MONGO_URI`)
- **Retrieval Service** – Must be running and have ingested data

### Installation

1. **Navigate to service directory:**
   ```bash
   cd backend/knowledge_gap
   ```

2. **Create virtual environment:**
   ```bash
   python -m venv .venv
   source .venv/bin/activate  # On Windows: .venv\Scripts\activate
   ```

3. **Install dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Set environment variables (optional):**
   ```bash
   export MONGO_URI=mongodb://localhost:27017
   export KGAP_DETECTION_INTERVAL_MINUTES=60
   export KGAP_TOPIC_SPARSITY_THRESHOLD=0.2
   ```

5. **Start the service:**
   ```bash
   uvicorn backend.knowledge_gap.app:app --reload --port 8000
   ```

6. **Access the API docs:**
   - Swagger UI: http://localhost:8000/docs
   - ReDoc: http://localhost:8000/redoc

## ⚙️ Configuration

All detection parameters are configurable via environment variables:

### Detection Thresholds

| Variable | Default | Description |
|----------|---------|-------------|
| `KGAP_TOPIC_SPARSITY_THRESHOLD` | `0.2` | Minimum ratio of topic content vs. dominant topic |
| `KGAP_PLAN_COMPLETENESS_MIN_STEPS` | `3` | Minimum steps for a complete plan |
| `KGAP_UNRESOLVED_QUESTION_LOOKBACK_DAYS` | `14` | Days to look back for unanswered questions |
| `KGAP_DECISION_JUSTIFICATION_MIN_SUPPORT` | `1` | Minimum supporting items for a decision |
| `KGAP_ABANDONED_TOPIC_DECAY_DAYS` | `14` | Days of inactivity to flag abandonment |

### Scoring Weights

| Variable | Default | Description |
|----------|---------|-------------|
| `KGAP_SPARSITY_WEIGHT` | `1.0` | Weight for topic sparsity scores |
| `KGAP_ABANDONMENT_WEIGHT` | `1.0` | Weight for abandoned topic scores |
| `KGAP_UNRESOLVED_WEIGHT` | `1.0` | Weight for unresolved question scores |
| `KGAP_JUSTIFICATION_WEIGHT` | `1.0` | Weight for missing justification scores |

### Scheduler

| Variable | Default | Description |
|----------|---------|-------------|
| `KGAP_DETECTION_INTERVAL_MINUTES` | `720` | Detection interval (12 hours) |

### Database

| Variable | Default | Description |
|----------|---------|-------------|
| `MONGO_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `KGAP_MONGO_COLLECTION` | `knowledge_gaps` | Collection for storing detected gaps |

**Example `.env` file:**

```bash
# MongoDB
MONGO_URI=mongodb://localhost:27017

# Detection thresholds
KGAP_TOPIC_SPARSITY_THRESHOLD=0.15
KGAP_PLAN_COMPLETENESS_MIN_STEPS=3
KGAP_UNRESOLVED_QUESTION_LOOKBACK_DAYS=7
KGAP_ABANDONED_TOPIC_DECAY_DAYS=30

# Scheduler
KGAP_DETECTION_INTERVAL_MINUTES=360  # 6 hours
```

## Testing

Unit tests are provided in `tests/`. Run with:
```
pytest backend/knowledge_gap/tests/
```

## 🔌 Integration

The Knowledge Gap service integrates with other COPP services:

### With Retrieval Service
- Reads `file_metadata` collection to analyze content
- Uses ingestion timestamps for recency analysis
- Accesses document summaries and topics

### With UI
- Provides gap data for visualization
- Supports gap resolution workflows
- Enables real-time gap notifications

### Example API Usage

```python
import httpx

# Get all knowledge gaps
async with httpx.AsyncClient() as client:
    response = await client.get("http://localhost:8000/api/knowledge-gaps")
    gaps = response.json()

# Get high-severity gaps only
response = await client.get("http://localhost:8000/api/knowledge-gaps/high-severity")
critical_gaps = response.json()

# Resolve a gap
gap_id = "gap_12345"
response = await client.post(
    f"http://localhost:8000/api/knowledge-gaps/{gap_id}/resolve",
    json={"resolution_note": "Added missing steps to deployment plan"}
)
```

## 🧪 Testing

Unit tests are provided in the `tests/` directory:

```bash
# Run all tests
pytest backend/knowledge_gap/tests/ -v

# Run specific test file
pytest backend/knowledge_gap/tests/test_detection.py -v

# Run with coverage
pytest backend/knowledge_gap/tests/ --cov=backend.knowledge_gap --cov-report=html
```

## 🛠️ Extensibility

### Adding New Detection Strategies

1. **Define detection logic** in `service.py`:
   ```python
   async def detect_custom_gap(self) -> list[KnowledgeGap]:
       # Your detection logic
       pass
   ```

2. **Update config** in `config.py`:
   ```python
   CUSTOM_GAP_THRESHOLD = float(os.getenv("KGAP_CUSTOM_THRESHOLD", 0.5))
   ```

3. **Add to detection pipeline** in `service.py`:
   ```python
   async def detect_all_gaps(self) -> list[KnowledgeGap]:
       gaps = []
       gaps.extend(await self.detect_custom_gap())
       # ... existing detections
       return gaps
   ```

### Custom Scoring

Adjust weights in environment variables to prioritize certain gap types:

```bash
# Prioritize abandoned topics
KGAP_ABANDONMENT_WEIGHT=2.0
KGAP_SPARSITY_WEIGHT=0.5
```

## 📊 Observability

The service uses the shared observability infrastructure:

- **Structured logging** – JSON logs with correlation IDs
- **Prometheus metrics** – Request counts, latencies, error rates
- **Health checks** – `/health` and `/ready` endpoints
- **Request tracing** – Automatic instrumentation via middleware

**Metrics available:**

- `knowledge_gap_detections_total` – Total detection runs
- `knowledge_gap_found_total` – Total gaps found by type
- `knowledge_gap_resolution_total` – Total gaps resolved
- `knowledge_gap_detection_duration_seconds` – Detection runtime

## 🚨 Monitoring

### Health Endpoints

```bash
# Basic health check
curl http://localhost:8000/health

# Readiness check (includes DB connectivity)
curl http://localhost:8000/ready
```

### Metrics

```bash
# Prometheus metrics
curl http://localhost:8000/metrics
```

## 🔍 Gap Severity Levels

Gaps are scored and categorized by severity:

| Severity | Score Range | Description |
|----------|-------------|-------------|
| **Critical** | 0.8 - 1.0 | Requires immediate attention |
| **High** | 0.6 - 0.8 | Should be addressed soon |
| **Medium** | 0.4 - 0.6 | Consider addressing |
| **Low** | 0.0 - 0.4 | Optional improvements |

## 🤝 Contributing

When adding features:

1. Add new detection strategies to `service.py`
2. Update configuration in `config.py`
3. Add tests to `tests/test_detection.py`
4. Update API schemas in `schema.py`
5. Document new environment variables

---

**This service is modular, scalable, and designed for production environments.**
