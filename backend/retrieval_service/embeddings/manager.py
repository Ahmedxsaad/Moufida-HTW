"""
Unified embedding manager.

All modalities are projected into the same CLIP 512-d vector space so that
images, text, audio transcripts, PDFs, etc. can all be compared cross-modally.

Extra models:
  - BLIP  → image captioning  (descriptions)
  - Whisper → audio transcription
  - DistilBART → text summarisation  (summaries for long docs)
"""

import torch
import numpy as np
from PIL import Image
from pathlib import Path
from typing import List, Union
from io import BytesIO

from transformers import (
    CLIPProcessor,
    CLIPModel,
    BlipProcessor,
    BlipForConditionalGeneration,
    WhisperProcessor,
    WhisperForConditionalGeneration,
    pipeline,
)
import librosa

from config.settings import (
    CLIP_MODEL_NAME,
    BLIP_MODEL_NAME,
    WHISPER_MODEL_NAME,
    SUMMARIZER_MODEL_NAME,
    EMBEDDING_DIM,
)


class EmbeddingManager:
    """Lazy-loaded, singleton-style model hub."""

    def __init__(self):
        self.device = "cuda" if torch.cuda.is_available() else "cpu"

        # ── CLIP ──────────────────────────────────────────────────────
        self._clip_model = None
        self._clip_processor = None

        # ── BLIP (image captioning) ───────────────────────────────────
        self._blip_model = None
        self._blip_processor = None

        # ── Whisper (audio → text) ────────────────────────────────────
        self._whisper_model = None
        self._whisper_processor = None

        # ── Summariser ────────────────────────────────────────────────
        self._summariser = None

    # ─── lazy loaders ─────────────────────────────────────────────────

    def _load_clip(self):
        if self._clip_model is None:
            self._clip_processor = CLIPProcessor.from_pretrained(CLIP_MODEL_NAME)
            self._clip_model = CLIPModel.from_pretrained(CLIP_MODEL_NAME).to(
                self.device
            )
            self._clip_model.eval()

    def _load_blip(self):
        if self._blip_model is None:
            self._blip_processor = BlipProcessor.from_pretrained(BLIP_MODEL_NAME)
            self._blip_model = BlipForConditionalGeneration.from_pretrained(
                BLIP_MODEL_NAME
            ).to(self.device)
            self._blip_model.eval()

    def _load_whisper(self):
        if self._whisper_model is None:
            self._whisper_processor = WhisperProcessor.from_pretrained(
                WHISPER_MODEL_NAME
            )
            self._whisper_model = WhisperForConditionalGeneration.from_pretrained(
                WHISPER_MODEL_NAME
            ).to(self.device)
            self._whisper_model.eval()

    def _load_summariser(self):
        if self._summariser is None:
            # Try task names in priority order; newer transformers
            # removed "summarization" as a standalone task.
            for task in ("summarization", "text2text-generation"):
                try:
                    self._summariser = pipeline(
                        task,
                        model=SUMMARIZER_MODEL_NAME,
                        device=0 if self.device == "cuda" else -1,
                    )
                    return
                except (KeyError, ValueError):
                    continue
            # If no pipeline task works, set a sentinel so we skip later
            self._summariser = "UNAVAILABLE"

    # ─── CLIP embeddings ──────────────────────────────────────────────

    @torch.no_grad()
    def embed_image(self, image: Image.Image) -> np.ndarray:
        """Return a 512-d normalised CLIP embedding for an image."""
        self._load_clip()
        inputs = self._clip_processor(images=image, return_tensors="pt").to(
            self.device
        )
        feats = self._clip_model.get_image_features(**inputs)
        # Handle case where model returns BaseModelOutputWithPooling
        if hasattr(feats, 'pooler_output'):
            feats = feats.pooler_output
        elif not isinstance(feats, torch.Tensor):
            # Try to extract the first element if it's a tuple/list
            feats = feats[0] if hasattr(feats, '__getitem__') else feats
        feats = feats / feats.norm(dim=-1, keepdim=True)
        return feats.cpu().numpy().flatten().astype(np.float32)

    @torch.no_grad()
    def embed_text(self, text: str) -> np.ndarray:
        """Return a 512-d normalised CLIP text embedding."""
        self._load_clip()
        inputs = self._clip_processor(
            text=[text], return_tensors="pt", padding=True, truncation=True, max_length=77
        ).to(self.device)
        feats = self._clip_model.get_text_features(**inputs)
        # Handle case where model returns BaseModelOutputWithPooling
        if hasattr(feats, 'pooler_output'):
            feats = feats.pooler_output
        elif not isinstance(feats, torch.Tensor):
            feats = feats[0] if hasattr(feats, '__getitem__') else feats
        feats = feats / feats.norm(dim=-1, keepdim=True)
        return feats.cpu().numpy().flatten().astype(np.float32)

    @torch.no_grad()
    def embed_texts_batch(self, texts: List[str]) -> np.ndarray:
        """Batch-embed multiple texts, returns (N, 512)."""
        self._load_clip()
        inputs = self._clip_processor(
            text=texts, return_tensors="pt", padding=True, truncation=True, max_length=77
        ).to(self.device)
        feats = self._clip_model.get_text_features(**inputs)
        # Handle case where model returns BaseModelOutputWithPooling
        if hasattr(feats, 'pooler_output'):
            feats = feats.pooler_output
        elif not isinstance(feats, torch.Tensor):
            feats = feats[0] if hasattr(feats, '__getitem__') else feats
        feats = feats / feats.norm(dim=-1, keepdim=True)
        return feats.cpu().numpy().astype(np.float32)

    # ─── BLIP image captioning ────────────────────────────────────────

    @torch.no_grad()
    def describe_image(self, image: Image.Image) -> str:
        """Generate a natural-language description of an image."""
        self._load_blip()
        inputs = self._blip_processor(images=image, return_tensors="pt").to(
            self.device
        )
        out = self._blip_model.generate(**inputs, max_new_tokens=100)
        return self._blip_processor.decode(out[0], skip_special_tokens=True)

    # ─── Whisper audio transcription ──────────────────────────────────

    @torch.no_grad()
    def transcribe_audio(self, audio_path: Union[str, Path]) -> str:
        """Transcribe an audio file to text using Whisper."""
        self._load_whisper()
        audio, sr = librosa.load(str(audio_path), sr=16000)
        inputs = self._whisper_processor(
            audio, sampling_rate=16000, return_tensors="pt"
        ).input_features.to(self.device)
        predicted_ids = self._whisper_model.generate(inputs, max_new_tokens=448)
        return self._whisper_processor.batch_decode(
            predicted_ids, skip_special_tokens=True
        )[0].strip()

    # ─── Text summarisation ───────────────────────────────────────────

    def summarise(self, text: str, max_length: int = 150, min_length: int = 30) -> str:
        """Summarise long text using DistilBART.  Falls back to truncation."""
        if len(text.split()) < 50:
            return text  # already short enough
        self._load_summariser()
        if self._summariser == "UNAVAILABLE":
            return " ".join(text.split()[:max_length])
        # DistilBART max input is ~1024 tokens; truncate if needed
        truncated = " ".join(text.split()[:900])
        try:
            result = self._summariser(
                truncated, max_length=max_length, min_length=min_length, do_sample=False
            )
            return result[0]["summary_text"]
        except Exception:
            return truncated[:500]


# ── Module-level singleton ────────────────────────────────────────────
_manager: EmbeddingManager | None = None


def get_embedding_manager() -> EmbeddingManager:
    global _manager
    if _manager is None:
        _manager = EmbeddingManager()
    return _manager
