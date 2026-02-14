"""
Plain text / markdown / CSV / log processor.
"""

from pathlib import Path

from processors.base import ProcessedDocument, file_meta
from embeddings.manager import get_embedding_manager


def process_text(path: Path) -> ProcessedDocument:
    mgr = get_embedding_manager()
    meta = file_meta(path, "text")

    content = path.read_text(errors="replace")
    summary = mgr.summarise(content)
    embedding = mgr.embed_text(summary if len(summary.split()) > 3 else content[:300])

    return ProcessedDocument(
        file_path=meta["file_path"],
        file_type="text",
        file_hash=meta["file_hash"],
        file_size=meta["file_size"],
        created_at=meta["created_at"],
        content_text=content[:5000],  # cap stored text
        summary=summary,
        embedding=embedding.tolist(),
        extra_meta={"char_count": len(content)},
    )
