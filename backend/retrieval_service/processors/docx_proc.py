"""
DOCX processor – python-docx for extraction, summarise, CLIP text embed.
"""

from pathlib import Path
from docx import Document

from processors.base import ProcessedDocument, file_meta
from embeddings.manager import get_embedding_manager


def process_docx(path: Path) -> ProcessedDocument:
    mgr = get_embedding_manager()
    meta = file_meta(path, "docx")

    doc = Document(str(path))
    paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
    all_text = "\n".join(paragraphs)

    summary = mgr.summarise(all_text) if all_text else "(empty document)"
    embedding = mgr.embed_text(
        summary if len(summary.split()) > 3 else all_text[:300]
    )

    return ProcessedDocument(
        file_path=meta["file_path"],
        file_type="docx",
        file_hash=meta["file_hash"],
        file_size=meta["file_size"],
        created_at=meta["created_at"],
        content_text=all_text[:10000],
        summary=summary,
        embedding=embedding.tolist(),
        extra_meta={"paragraph_count": len(paragraphs)},
    )
