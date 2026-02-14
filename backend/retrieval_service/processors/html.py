"""
HTML processor – extract text from local .html/.htm files, summarise, embed.
"""

from pathlib import Path
from bs4 import BeautifulSoup

from processors.base import ProcessedDocument, file_meta
from embeddings.manager import get_embedding_manager


def process_html(path: Path) -> ProcessedDocument:
    mgr = get_embedding_manager()
    meta = file_meta(path, "html")

    raw = path.read_text(errors="replace")
    soup = BeautifulSoup(raw, "html.parser")

    # Remove script/style
    for tag in soup(["script", "style"]):
        tag.decompose()

    text = soup.get_text(separator="\n", strip=True)
    title = soup.title.string.strip() if soup.title and soup.title.string else ""

    summary = mgr.summarise(text) if text else "(empty page)"
    embedding = mgr.embed_text(
        summary if len(summary.split()) > 3 else text[:300]
    )

    return ProcessedDocument(
        file_path=meta["file_path"],
        file_type="html",
        file_hash=meta["file_hash"],
        file_size=meta["file_size"],
        created_at=meta["created_at"],
        content_text=text[:10000],
        summary=summary,
        embedding=embedding.tolist(),
        extra_meta={"title": title},
    )
