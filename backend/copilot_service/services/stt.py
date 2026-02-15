"""
STT service — Speech-to-Text using faster-whisper (CTranslate2).

Transcribes audio files (WAV, WebM, OGG, MP3) to text using a local
Whisper model.  The model is loaded lazily on first request.
"""

import io
import logging
import tempfile
from pathlib import Path

from config.settings import WHISPER_MODEL_SIZE, WHISPER_DEVICE, WHISPER_COMPUTE_TYPE

logger = logging.getLogger(__name__)

_model = None


def _get_model():
    """Lazy-load the faster-whisper model."""
    global _model
    if _model is None:
        from faster_whisper import WhisperModel

        logger.info(
            "Loading Whisper model '%s' on %s (%s) …",
            WHISPER_MODEL_SIZE, WHISPER_DEVICE, WHISPER_COMPUTE_TYPE,
        )
        _model = WhisperModel(
            WHISPER_MODEL_SIZE,
            device=WHISPER_DEVICE,
            compute_type=WHISPER_COMPUTE_TYPE,
        )
        logger.info("Whisper model loaded.")
    return _model


def transcribe(audio_bytes: bytes, content_type: str = "audio/webm") -> str:
    """Transcribe raw audio bytes to text.

    Args:
        audio_bytes: Raw audio data.
        content_type: MIME type of the audio (used to pick the right suffix).

    Returns:
        Transcribed text string.
    """
    suffix_map = {
        "audio/webm": ".webm",
        "audio/ogg": ".ogg",
        "audio/wav": ".wav",
        "audio/x-wav": ".wav",
        "audio/mpeg": ".mp3",
        "audio/mp3": ".mp3",
        "audio/mp4": ".m4a",
        "audio/flac": ".flac",
    }
    suffix = suffix_map.get(content_type, ".webm")

    # faster-whisper needs a file path, so write to a temp file
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as tmp:
        tmp.write(audio_bytes)
        tmp.flush()

        model = _get_model()
        segments, _info = model.transcribe(
            tmp.name,
            beam_size=5,
            language="en",
            vad_filter=False,
        )
        text = " ".join(segment.text.strip() for segment in segments)

    return text.strip()
