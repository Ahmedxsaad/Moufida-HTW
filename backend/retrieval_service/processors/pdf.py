"""
PDF processor – extract text, summarise, embed via CLIP text encoder.
"""

from pathlib import Path
import pdfplumber

from processors.base import ProcessedDocument, file_meta
from embeddings.manager import get_embedding_manager


def process_pdf(path: Path) -> ProcessedDocument:
    mgr = get_embedding_manager()
    meta = file_meta(path, "pdf")

    all_text = ""
    page_count = 0
    with pdfplumber.open(str(path)) as pdf:
        page_count = len(pdf.pages)
        for page in pdf.pages:
            text = page.extract_text()
            if text:
                all_text += text + "\n"

    all_text = all_text.strip()
    summary = mgr.summarise(all_text) if all_text else "(empty PDF)"
    embedding = mgr.embed_text(
        summary if len(summary.split()) > 3 else all_text[:300]
    )

    return ProcessedDocument(
        file_path=meta["file_path"],
        file_type="pdf",
        file_hash=meta["file_hash"],
        file_size=meta["file_size"],
        created_at=meta["created_at"],
        content_text=all_text[:10000],
        summary=summary,
        embedding=embedding.tolist(),
        extra_meta={"page_count": page_count},
    )
