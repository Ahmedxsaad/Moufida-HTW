"""
FastAPI routes for the Copilot Voice Service.

Endpoints:
  POST /chat          — text chat with the LLM
  POST /stt           — speech-to-text (audio → text)
  POST /tts           — text-to-speech (text → WAV audio)
  GET  /status        — health check
"""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, HTTPException, UploadFile, File, Form
from fastapi.responses import Response
from pydantic import BaseModel

from services import llm, stt, tts
from config.settings import COPILOT_SYSTEM_PROMPT

logger = logging.getLogger(__name__)
router = APIRouter()


# ── Pydantic models ──────────────────────────────────────────────────

class ChatRequest(BaseModel):
    """POST body for the /chat endpoint."""
    message: str
    history: list[dict[str, str]] = []
    temperature: float = 0.5
    max_tokens: int = 4096


class ChatResponse(BaseModel):
    reply: str


class TTSRequest(BaseModel):
    """POST body for the /tts endpoint."""
    text: str


class STTResponse(BaseModel):
    text: str


# ══════════════════════════════════════════════════════════════════════
#  CHAT
# ══════════════════════════════════════════════════════════════════════

@router.post("/chat", response_model=ChatResponse)
async def chat_endpoint(req: ChatRequest):
    """Chat with the LLM copilot. Optionally include conversation history."""
    messages = [{"role": "system", "content": COPILOT_SYSTEM_PROMPT}]

    # Add conversation history
    for msg in req.history[-20:]:  # cap at last 20 messages
        role = msg.get("role", "user")
        content = msg.get("content", "")
        if role in ("user", "assistant", "system") and content:
            messages.append({"role": role, "content": content})

    messages.append({"role": "user", "content": req.message})

    try:
        reply = await llm.chat_completion(
            messages,
            temperature=req.temperature,
            max_tokens=req.max_tokens,
        )
        return ChatResponse(reply=reply)
    except Exception as e:
        logger.error("Chat failed: %s", e)
        raise HTTPException(status_code=502, detail=f"LLM error: {e}")


# ══════════════════════════════════════════════════════════════════════
#  SPEECH-TO-TEXT
# ══════════════════════════════════════════════════════════════════════

@router.post("/stt", response_model=STTResponse)
async def stt_endpoint(audio: UploadFile = File(...)):
    """Transcribe an uploaded audio file to text using Whisper."""
    try:
        audio_bytes = await audio.read()
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty audio file")

        content_type = audio.content_type or "audio/webm"
        text = stt.transcribe(audio_bytes, content_type)

        if not text.strip():
            return STTResponse(text="")

        return STTResponse(text=text)
    except HTTPException:
        raise
    except Exception as e:
        logger.error("STT failed: %s", e)
        raise HTTPException(status_code=500, detail=f"STT error: {e}")


# ══════════════════════════════════════════════════════════════════════
#  TEXT-TO-SPEECH
# ══════════════════════════════════════════════════════════════════════

@router.post("/tts")
async def tts_endpoint(req: TTSRequest):
    """Convert text to speech, returns WAV audio."""
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Empty text")

    try:
        wav_bytes = tts.synthesize(req.text)
        return Response(
            content=wav_bytes,
            media_type="audio/wav",
            headers={"Content-Disposition": "inline; filename=speech.wav"},
        )
    except FileNotFoundError as e:
        logger.error("TTS model not found: %s", e)
        raise HTTPException(
            status_code=503,
            detail=str(e),
        )
    except Exception as e:
        logger.error("TTS failed: %s", e)
        raise HTTPException(status_code=500, detail=f"TTS error: {e}")


# ══════════════════════════════════════════════════════════════════════
#  STATUS
# ══════════════════════════════════════════════════════════════════════

@router.get("/status")
async def status():
    """Health-check endpoint."""
    piper_ok = False
    whisper_ok = False

    try:
        from config.settings import PIPER_MODEL_PATH
        piper_ok = PIPER_MODEL_PATH.exists()
    except Exception:
        pass

    try:
        # Check if whisper model can be loaded (don't actually load yet)
        from config.settings import WHISPER_MODEL_SIZE
        whisper_ok = True
    except Exception:
        pass

    return {
        "service": "copilot_service",
        "piper_tts_ready": piper_ok,
        "whisper_stt_ready": whisper_ok,
    }
