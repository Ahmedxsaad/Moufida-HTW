# Knowledge Gap Detection Service

This service provides automated detection and reporting of knowledge gaps in your cognitive memory system. It is designed to run independently as a FastAPI microservice, using MongoDB for persistent storage and Qdrant for semantic analysis.

## Features

- **Topic Sparsity Detection:** Identifies underdeveloped topics compared to dominant ones.
- **Incomplete Plan Detection:** Finds plans missing logical steps.
- **Unresolved Question Detection:** Flags questions that have not been answered.
- **Decision Without Justification:** Detects decisions lacking supporting reasoning.
- **Abandoned Topic Detection:** Finds topics with strong initial activity but no closure.
- **Configurable thresholds and scoring.**
- **REST API** for querying and resolving detected gaps.
- **Periodic background detection** (APScheduler).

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

## Running the Service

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

## Configuration

All detection thresholds, scoring weights, and scheduler intervals are configurable via environment variables. See `config.py` for details.

## Testing

Unit tests are provided in `tests/`. Run with:
```
pytest backend/knowledge_gap/tests/
```

## Extensibility

- Add new detection strategies by extending `service.py`.
- Adjust scoring and thresholds in `config.py`.
- Integrate with other services via REST API.

---

**This service is modular, scalable, and designed for production environments.**
