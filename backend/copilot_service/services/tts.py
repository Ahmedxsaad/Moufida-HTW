"""
TTS service — Text-to-Speech using Piper (local ONNX voice models).

Synthesises speech from text and returns raw WAV audio bytes.
The Piper voice model is loaded lazily on first request.
"""

import io
import logging
import wave
from pathlib import Path

from config.settings import PIPER_MODEL_PATH, PIPER_MODEL_DIR, PIPER_VOICE

logger = logging.getLogger(__name__)

_voice = None


def _get_voice():
    """Lazy-load the Piper voice model."""
    global _voice
    if _voice is None:
        from piper import PiperVoice

        model_path = PIPER_MODEL_PATH
        if not model_path.exists():
            # Try to find any .onnx in the model dir
            candidates = list(PIPER_MODEL_DIR.glob("*.onnx"))
            if candidates:
                model_path = candidates[0]
                logger.info("Using discovered Piper model: %s", model_path)
            else:
                raise FileNotFoundError(
                    f"Piper model not found at {PIPER_MODEL_PATH}. "
                    f"Download a voice model into {PIPER_MODEL_DIR}/. "
                    f"See: https://github.com/rhasspy/piper/blob/master/VOICES.md"
                )

        logger.info("Loading Piper voice model: %s …", model_path)
        _voice = PiperVoice.load(str(model_path))
        logger.info("Piper voice model loaded.")
    return _voice


def synthesize(text: str) -> bytes:
    """Convert text to WAV audio bytes.

    Args:
        text: The text to speak.

    Returns:
        Raw WAV audio bytes (16-bit PCM, 22050 Hz mono).
    """
    voice = _get_voice()

    # Piper synthesize_stream_raw yields raw int16 PCM chunks
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        wav_file.setnchannels(1)
        wav_file.setsampwidth(2)  # 16-bit
        wav_file.setframerate(voice.config.sample_rate)

        for audio_chunk in voice.synthesize_stream_raw(text):
            wav_file.writeframes(audio_chunk)

    return buf.getvalue()
