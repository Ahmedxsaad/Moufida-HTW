# AI-Minds-HTW (COPP Platform)

**Cognitive Organization & Processing Platform** – An intelligent multimodal knowledge management system that automatically ingests, organizes, searches, and analyzes your digital content using AI.

---

## 🌟 Overview

COPP is a microservices-based platform that transforms fragmented files (images, PDFs, text, audio, web pages) into an intelligently organized, semantically searchable knowledge base. It uses CLIP embeddings, LLM reasoning, and graph-based similarity to understand relationships between disparate content types and help you discover knowledge gaps.

### Key Features

✅ **Multimodal Ingestion** – Automatically process images, PDFs, text, audio, DOCX, HTML, and web pages  
✅ **Semantic Search** – Find content by meaning, not just keywords, with LLM-powered explanations  
✅ **Intelligent Organization** – AI automatically groups and organizes files by topic, time, or type  
✅ **Knowledge Gap Detection** – Identifies incomplete plans, unanswered questions, and sparse topics  
✅ **Similarity Graph** – Visualizes connections between all your content with natural language explanations  
✅ **Desktop Overlay UI** – Tauri-based transparent overlay for seamless integration with your workflow  
✅ **Production-Ready** – Built-in observability, metrics, health checks, and structured logging

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         COPP Platform                           │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│  │  Retrieval   │  │    Search    │  │ Organisation │         │
│  │   Service    │  │   Service    │  │   Service    │         │
│  │  (Port 8100) │  │  (Port 8400) │  │  (Port 8200) │         │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘         │
│         │                  │                  │                 │
│         │    ┌─────────────┼──────────────────┘                │
│         │    │             │                                    │
│  ┌──────┴────┴─┐    ┌──────┴───────┐                          │
│  │   XQdrant    │    │  Knowledge   │                          │
│  │ Vector Store │    │  Gap Service │                          │
│  │  (Port 6663) │    │  (Port 8000) │                          │
│  └──────┬───────┘    └──────────────┘                          │
│         │                                                       │
│  ┌──────┴───────┐    ┌──────────────┐                          │
│  │   MongoDB    │    │  LLM Service │                          │
│  │  (Port 27017)│    │  (Qwen3 via  │                          │
│  │              │    │    ngrok)    │                          │
│  └──────────────┘    └──────────────┘                          │
│                                                                 │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │              Tauri Desktop UI (Next.js)                  │  │
│  │             Transparent Overlay Interface                │  │
│  └──────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

### Services

| Service | Port | Description |
|---------|------|-------------|
| **Retrieval Service** | 8100 | Multimodal ingestion, embedding generation, similarity graph building |
| **Search Service** | 8400 | LLM-powered semantic search with explainability |
| **Organisation Service** | 8200 | Automatic file organization by topic, time, or type |
| **Knowledge Gap Service** | 8000 | Detects incomplete plans, sparse topics, unanswered questions |
| **UI (Tauri Desktop)** | 3000 | Next.js-based transparent overlay interface |

---

## 🚀 Quick Start

### Prerequisites

- **Python 3.11+**
- **Node.js 18+** and **npm**
- **MongoDB** (running on `localhost:27017`)
- **XQdrant** (custom fork at `http://xqdrant.moetezfradi.me` or local on port 6663)
- **LLM** (Qwen3 via ngrok or OpenAI-compatible endpoint)
- **Rust** (for Tauri builds) – Install from [rustup.rs](https://rustup.rs/)

### Option 1: Full Platform with Desktop UI

```bash
git clone https://github.com/Moetez-Fradi/AI-Minds-HTW.git
cd AI-Minds-HTW
./scripts/setup.sh
cd ui && npm run tauri:dev
```

This will:
1. Set up Python virtual environments for all backend services
2. Install dependencies
3. Start all backend services
4. Launch the Tauri desktop overlay

### Option 2: Web UI Only (Development)

```bash
git clone https://github.com/Moetez-Fradi/AI-Minds-HTW.git
cd AI-Minds-HTW
./scripts/setup.sh --ui
cd ui && npm run dev
```

### Option 3: Individual Services

Each service can be started independently:

```bash
# Retrieval Service
cd backend/retrieval_service
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python main.py

# Search Service
cd backend/search_service
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python main.py

# Organisation Service
cd backend/organisation_service
uv venv .venv && source .venv/bin/activate
uv pip install -r requirements.txt
python main.py

# Knowledge Gap Service
cd backend/knowledge_gap
pip install -r requirements.txt
uvicorn backend.knowledge_gap.app:app --reload
```

---

## 📁 Project Structure

```
AI-Minds-HTW/
├── backend/                      # All microservices
│   ├── retrieval_service/        # Multimodal ingestion & embedding
│   ├── search_service/           # LLM-powered semantic search
│   ├── organisation_service/     # Intelligent file organization
│   └── knowledge_gap/            # Knowledge gap detection
├── ui/                           # Tauri + Next.js desktop interface
│   ├── app/                      # Next.js pages
│   ├── components/               # React components
│   ├── lib/                      # API clients, state management
│   └── src-tauri/                # Rust Tauri backend
├── infrastructure/               # Shared observability layer
│   └── observability/            # Logging, metrics, health checks
├── data/                         # Seed data and test files
└── scripts/                      # Setup and deployment scripts
```

---

## 📚 Documentation

Detailed documentation is available for each component:

- **[Retrieval Service](./backend/retrieval_service/README.md)** – Ingestion pipeline and embedding generation
- **[Search Service](./backend/search_service/README.md)** – Semantic search with LLM explanations
- **[Organisation Service](./backend/organisation_service/README.md)** – Automated file organization
- **[Knowledge Gap Service](./backend/knowledge_gap/README.md)** – Knowledge gap detection
- **[UI](./ui/README.md)** – Desktop overlay interface
- **[Infrastructure](./infrastructure/README.md)** – Observability and monitoring

---

## 🔧 Configuration

### Environment Variables

Each service can be configured via environment variables:

**Retrieval Service:**
```bash
MONGO_URI=mongodb://localhost:27017
QDRANT_URL=http://localhost:6663
QDRANT_COLLECTION=multimodal_knowledge
```

**Search Service:**
```bash
LLM_BASE_URL=https://your-ngrok-url.ngrok.io
LLM_MODEL=qwen3
```

**Organisation Service:**
```bash
MONGO_URI=mongodb://localhost:27017
QDRANT_URL=http://xqdrant.moetezfradi.me
LLM_BASE_URL=https://your-ngrok-url.ngrok.io
```

**Knowledge Gap Service:**
```bash
MONGO_URI=mongodb://localhost:27017
DETECTION_INTERVAL_MINUTES=60
```

See individual service READMEs for complete configuration options.

---

## 🛠️ Development

### Running Tests

```bash
# Knowledge Gap Service tests
cd backend/knowledge_gap
pytest tests/

# Add more test suites as they're created
```

### Code Style

The project uses:
- **Python**: Type hints, async/await, Pydantic models
- **TypeScript**: Strict mode, React 19, Next.js 16
- **Formatting**: Follow existing patterns in each service

### Adding a New Service

1. Create service directory in `backend/`
2. Add `requirements.txt` and `README.md`
3. Implement FastAPI app with lifespan management
4. Import and use `infrastructure.observability.integration.setup_observability()`
5. Add to `scripts/setup.sh`

---

## 🎯 Use Cases

### Personal Knowledge Management
- Ingest your notes, screenshots, PDFs, and bookmarks
- Automatically organize by topic
- Search across everything semantically
- Find knowledge gaps in your understanding

### Research
- Collect papers, images, and web pages
- Build a similarity graph of concepts
- Search by ideas, not keywords
- Identify unexplored areas

### Content Creation
- Organize reference materials automatically
- Find related content quickly
- Get AI explanations for connections
- Track incomplete projects

---

## 🔗 Tech Stack

### Backend
- **FastAPI** – High-performance async Python web framework
- **Motor** – Async MongoDB driver
- **httpx** – Async HTTP client for Qdrant
- **CLIP** (openai/clip-vit-base-patch32) – Multimodal embeddings
- **Whisper** – Audio transcription
- **BLIP** – Image captioning
- **NetworkX** – Graph algorithms
- **APScheduler** – Background task scheduling

### Frontend
- **Next.js 16** – React framework
- **Tauri 2** – Rust-based desktop framework
- **Zustand** – State management
- **Sigma.js** – Graph visualization
- **TailwindCSS** – Styling

### Infrastructure
- **MongoDB** – Document storage
- **XQdrant** – Vector database with explainability
- **Prometheus** – Metrics
- **Grafana** – Dashboards (optional)

---

## 🤝 Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## 📄 License

This project is part of the HTW Berlin AI-Minds initiative.

---

## 🙏 Acknowledgments

- **HTW Berlin** – Academic support and infrastructure
- **OpenAI** – CLIP model for embeddings
- **Alibaba DAMO Academy** – Qwen3 LLM
- **Qdrant Team** – Vector database foundation (XQdrant fork)

---

## 📧 Contact

For questions or support, please open an issue on GitHub.

**Built with ❤️ by the AI-Minds team at HTW Berlin**  