"""
Audio processor – Whisper transcription → CLIP text embed.
"""

from pathlib import Path

from processors.base import ProcessedDocument, file_meta
from embeddings.manager import get_embedding_manager


def process_audio(path: Path) -> ProcessedDocument:
    mgr = get_embedding_manager()
    meta = file_meta(path, "audio")

    transcript = mgr.transcribe_audio(path)
    summary = mgr.summarise(transcript) if transcript else "(silence)"
    embedding = mgr.embed_text(
        summary if len(summary.split()) > 3 else transcript[:300]
    )

    return ProcessedDocument(
        file_path=meta["file_path"],
        file_type="audio",
        file_hash=meta["file_hash"],
        file_size=meta["file_size"],
        created_at=meta["created_at"],
        content_text=transcript[:10000],
        summary=summary,
        embedding=embedding.tolist(),
    )
