# COPP Copilot Voice Service

Local voice-enabled AI copilot with STT (Speech-to-Text) and TTS (Text-to-Speech).

## Prerequisites (Arch Linux)

### 1. Install Piper TTS

```bash
pip install piper-tts
```

### 2. Download a Piper voice model

```bash
mkdir -p models/piper
cd models/piper

# English US — Lessac (medium quality, good balance of speed/quality)
wget https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx
wget https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json
```

Other voices: https://github.com/rhasspy/piper/blob/master/VOICES.md

### 3. Install faster-whisper (STT)

```bash
pip install faster-whisper
```

The Whisper model (`base.en` ~150 MB) auto-downloads on first request.

### 4. System dependencies (Arch)

```bash
# onnxruntime for Piper
sudo pacman -S python-onnxruntime

# ffmpeg for faster-whisper audio decoding
sudo pacman -S ffmpeg
```

## Setup

```bash
cd backend/copilot_service
uv venv .venv
source .venv/bin/activate
uv pip install -r requirements.txt
```

## Running

```bash
python main.py
# or
uvicorn main:app --reload --port 8300
```

## Endpoints

| Method | Path          | Description                          |
|--------|---------------|--------------------------------------|
| POST   | `/api/chat`   | Chat with the LLM copilot           |
| POST   | `/api/stt`    | Upload audio → get transcribed text  |
| POST   | `/api/tts`    | Send text → get WAV audio back       |
| GET    | `/api/status` | Health check                         |

## Configuration (env vars)

| Variable              | Default                     | Description                  |
|-----------------------|-----------------------------|------------------------------|
| `COPILOT_SERVICE_PORT`| `8300`                      | Service port                 |
| `LLM_BASE_URL`       | ngrok URL                   | LLM endpoint                 |
| `LLM_MODEL`          | `qwen3:4b-thinking-…`      | LLM model name               |
| `PIPER_MODEL_DIR`    | `./models/piper`            | Directory with .onnx models  |
| `PIPER_VOICE`        | `en_US-lessac-medium`       | Piper voice model name       |
| `WHISPER_MODEL_SIZE` | `base.en`                   | Whisper model size            |
| `WHISPER_DEVICE`     | `cpu`                       | `cpu` or `cuda`              |
| `WHISPER_COMPUTE_TYPE`| `int8`                     | CTranslate2 compute type     |
