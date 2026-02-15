"""
CLIP text embedding manager for search queries.

Uses the same CLIP model (openai/clip-vit-base-patch32) as the retrieval service
to ensure query embeddings match the vector space of stored documents.
"""

import torch
import numpy as np
from typing import List
from transformers import CLIPProcessor, CLIPModel

from config.settings import CLIP_MODEL_NAME, EMBEDDING_DIM

import logging
logger = logging.getLogger(__name__)


class EmbeddingManager:
    """Lazy-loaded CLIP text encoder for search queries."""

    def __init__(self):
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info(f"EmbeddingManager initialized on device: {self.device}")
        
        # Lazy-loaded
        self._clip_model = None
        self._clip_processor = None

    def _load_clip(self):
        """Load CLIP model and processor (lazy initialization)."""
        if self._clip_model is None:
            logger.info(f"Loading CLIP model: {CLIP_MODEL_NAME}")
            self._clip_processor = CLIPProcessor.from_pretrained(CLIP_MODEL_NAME)
            self._clip_model = CLIPModel.from_pretrained(CLIP_MODEL_NAME).to(self.device)
            self._clip_model.eval()
            logger.info("CLIP model loaded successfully")

    @torch.no_grad()
    def embed_text(self, text: str) -> np.ndarray:
        """
        Return a 512-d normalized CLIP text embedding.
        
        Args:
            text: Natural language query string
            
        Returns:
            Normalized 512-dimensional numpy array (float32)
        """
        self._load_clip()
        
        inputs = self._clip_processor(
            text=[text],
            return_tensors="pt",
            padding=True,
            truncation=True,
            max_length=77  # CLIP max token length
        ).to(self.device)
        
        feats = self._clip_model.get_text_features(**inputs)
        
        # Handle different output types (BaseModelOutputWithPooling vs Tensor)
        if hasattr(feats, 'pooler_output'):
            feats = feats.pooler_output
        elif not isinstance(feats, torch.Tensor):
            feats = feats[0] if hasattr(feats, '__getitem__') else feats
        
        # L2 normalize (cosine similarity)
        feats = feats / feats.norm(dim=-1, keepdim=True)
        
        return feats.cpu().numpy().flatten().astype(np.float32)

    @torch.no_grad()
    def embed_texts_batch(self, texts: List[str]) -> np.ndarray:
        """
        Batch-embed multiple texts.
        
        Args:
            texts: List of query strings
            
        Returns:
            Normalized embeddings of shape (N, 512)
        """
        self._load_clip()
        
        inputs = self._clip_processor(
            text=texts,
            return_tensors="pt",
            padding=True,
            truncation=True,
            max_length=77
        ).to(self.device)
        
        feats = self._clip_model.get_text_features(**inputs)
        
        # Handle different output types
        if hasattr(feats, 'pooler_output'):
            feats = feats.pooler_output
        elif not isinstance(feats, torch.Tensor):
            feats = feats[0] if hasattr(feats, '__getitem__') else feats
        
        # L2 normalize
        feats = feats / feats.norm(dim=-1, keepdim=True)
        
        return feats.cpu().numpy().astype(np.float32)


# ── Singleton instance ────────────────────────────────────────────────

_embedding_manager: EmbeddingManager | None = None


def get_embedding_manager() -> EmbeddingManager:
    """Get or create the singleton EmbeddingManager."""
    global _embedding_manager
    if _embedding_manager is None:
        _embedding_manager = EmbeddingManager()
    return _embedding_manager
