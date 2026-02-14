"""
Image processor – caption + CLIP embed.
"""

from pathlib import Path
from PIL import Image

from processors.base import ProcessedDocument, file_meta
from embeddings.manager import get_embedding_manager


def process_image(path: Path) -> ProcessedDocument:
    mgr = get_embedding_manager()
    meta = file_meta(path, "image")

    img = Image.open(path).convert("RGB")
    description = mgr.describe_image(img)
    embedding = mgr.embed_image(img)

    return ProcessedDocument(
        file_path=meta["file_path"],
        file_type="image",
        file_hash=meta["file_hash"],
        file_size=meta["file_size"],
        created_at=meta["created_at"],
        content_text=description,
        summary=description,
        embedding=embedding.tolist(),
        extra_meta={"width": img.width, "height": img.height},
    )
