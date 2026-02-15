# Copilot Voice Service

Voice-enabled copilot service for chat + speech interactions.

## Responsibilities

- Text chat endpoint backed by OpenAI-compatible LLM.
- Speech-to-text transcription.
- Text-to-speech generation.
- End-to-end voice roundtrip endpoint for UI simplicity.

## Runtime

- Default port: `8300`
- Entry point: `main.py`
- Base API prefix: `/api`
- Health/status: `GET /api/status`

## Setup

```bash
cd backend/copilot_service
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python main.py
```

Alternative:

```bash
uvicorn main:app --host 0.0.0.0 --port 8300 --reload
```

## API endpoints

- `POST /api/chat` — text conversation
- `POST /api/stt` — audio upload to text
- `POST /api/tts` — text to WAV audio
- `POST /api/voice` — full pipeline (audio → STT → LLM → TTS)
- `GET /api/status` — service readiness indicators

## Voice flow (`/api/voice`)

1. Receive uploaded audio.
2. Transcribe with STT.
3. Send transcript and history to LLM.
4. Synthesize assistant reply to WAV.
5. Return transcription + reply + base64 audio payload.

## Configuration

From `config/settings.py`:

| Variable | Default |
|---|---|
| `COPILOT_SERVICE_PORT` | `8300` |
| `LLM_BASE_URL` | `https://...ngrok-free.app` |
| `LLM_MODEL` | `qwen3:4b-thinking-2507-q4_K_M` |
| `LLM_TIMEOUT` | `120` |
| `PIPER_MODEL_DIR` | `backend/copilot_service/models/piper` |
| `PIPER_VOICE` | `en_US-lessac-medium` |
| `WHISPER_MODEL_SIZE` | `base.en` |
| `WHISPER_DEVICE` | `cpu` |
| `WHISPER_COMPUTE_TYPE` | `int8` |

## Dependencies and system notes

- `ffmpeg` is required for robust audio decode paths.
- Ensure a valid Piper `.onnx` model exists for TTS.
- LLM client includes retry/backoff and strips thinking tags from model output.
