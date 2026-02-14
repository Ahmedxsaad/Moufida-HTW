"""
Web-page processor – fetch a URL, extract text, summarise, embed.
"""

import httpx
from bs4 import BeautifulSoup
import datetime as dt
import hashlib

from processors.base import ProcessedDocument
from embeddings.manager import get_embedding_manager


def process_url(url: str) -> ProcessedDocument:
    mgr = get_embedding_manager()

    resp = httpx.get(url, follow_redirects=True, timeout=30)
    resp.raise_for_status()
    raw = resp.text
    content_hash = hashlib.sha256(raw.encode()).hexdigest()

    soup = BeautifulSoup(raw, "html.parser")
    for tag in soup(["script", "style"]):
        tag.decompose()

    text = soup.get_text(separator="\n", strip=True)
    title = soup.title.string.strip() if soup.title and soup.title.string else url

    summary = mgr.summarise(text) if text else "(empty page)"
    embedding = mgr.embed_text(
        summary if len(summary.split()) > 3 else text[:300]
    )

    return ProcessedDocument(
        file_path=url,
        file_type="webpage",
        file_hash=content_hash,
        file_size=len(raw),
        created_at=dt.datetime.utcnow().isoformat(),
        content_text=text[:10000],
        summary=summary,
        embedding=embedding.tolist(),
        extra_meta={"title": title, "url": url},
    )
