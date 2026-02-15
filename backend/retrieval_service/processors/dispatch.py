"""
Dispatcher that picks the right processor based on file extension.
"""

from pathlib import Path
from typing import Optional

from processors.base import ProcessedDocument
from config.settings import (
    IMAGE_EXTENSIONS,
    TEXT_EXTENSIONS,
    PDF_EXTENSIONS,
    DOCX_EXTENSIONS,
    AUDIO_EXTENSIONS,
    VIDEO_EXTENSIONS,
    HTML_EXTENSIONS,
    ALL_EXTENSIONS,
)


def is_supported(path: Path) -> bool:
    return path.suffix.lower() in ALL_EXTENSIONS


def process_file(path: Path) -> Optional[ProcessedDocument]:
    """Route a file to the appropriate processor.  Returns None if unsupported."""
    ext = path.suffix.lower()

    if ext in IMAGE_EXTENSIONS:
        from processors.image import process_image
        return process_image(path)

    if ext in TEXT_EXTENSIONS:
        from processors.text import process_text
        return process_text(path)

    if ext in PDF_EXTENSIONS:
        from processors.pdf import process_pdf
        return process_pdf(path)

    if ext in DOCX_EXTENSIONS:
        from processors.docx_proc import process_docx
        return process_docx(path)

    if ext in AUDIO_EXTENSIONS:
        from processors.audio import process_audio
        return process_audio(path)

    if ext in VIDEO_EXTENSIONS:
        from processors.video import process_video
        return process_video(path)

    if ext in HTML_EXTENSIONS:
        from processors.html import process_html
        return process_html(path)

    return None
