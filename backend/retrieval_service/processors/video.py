"""
Video processor.

Builds video understanding from both audio and visuals:
- extracts/transcribes audio when available
- samples video frames and captions them with BLIP

This supports silent videos and image-heavy videos where the main signal is visual.
"""

from pathlib import Path
import subprocess
import tempfile
from typing import List

from PIL import Image

from processors.base import ProcessedDocument, file_meta
from embeddings.manager import get_embedding_manager


def _extract_visual_captions(video_path: Path, max_frames: int = 6) -> List[str]:
    captions: List[str] = []
    mgr = get_embedding_manager()

    try:
        with tempfile.TemporaryDirectory() as tmp_dir:
            output_pattern = f"{tmp_dir}/frame_%03d.jpg"

            sample_cmd = [
                "ffmpeg",
                "-y",
                "-i",
                str(video_path),
                "-vf",
                "fps=1/8",
                "-frames:v",
                str(max_frames),
                output_pattern,
            ]
            result = subprocess.run(
                sample_cmd,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )

            if result.returncode != 0:
                return captions

            frame_files = sorted(Path(tmp_dir).glob("frame_*.jpg"))
            for frame in frame_files:
                try:
                    img = Image.open(frame).convert("RGB")
                    caption = mgr.describe_image(img).strip()
                    if caption:
                        captions.append(caption)
                except Exception:
                    continue
    except Exception:
        return captions

    return captions


def process_video(path: Path) -> ProcessedDocument:
    mgr = get_embedding_manager()
    meta = file_meta(path, "video")

    transcript = ""
    summary = ""
    visual_captions: List[str] = _extract_visual_captions(path)

    try:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=True) as tmp_audio:
            extract_cmd = [
                "ffmpeg",
                "-y",
                "-i",
                str(path),
                "-vn",
                "-acodec",
                "pcm_s16le",
                "-ar",
                "16000",
                "-ac",
                "1",
                tmp_audio.name,
            ]
            result = subprocess.run(
                extract_cmd,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )

            if result.returncode == 0:
                transcript = mgr.transcribe_audio(tmp_audio.name).strip()

    except Exception:
        transcript = ""

    visual_text = ""
    if visual_captions:
        unique_captions = []
        seen = set()
        for caption in visual_captions:
            lowered = caption.lower()
            if lowered not in seen:
                unique_captions.append(caption)
                seen.add(lowered)
        visual_text = "; ".join(unique_captions[:6])

    if transcript and visual_text:
        combined = f"Audio transcript: {transcript}\nVisual scenes: {visual_text}"
        summary = mgr.summarise(combined)
    elif transcript:
        summary = mgr.summarise(transcript)
    elif visual_text:
        summary = f"Video scenes: {visual_text}"
    else:
        summary = f"Video file: {path.name}"

    content_parts = []
    if transcript:
        content_parts.append(transcript)
    if visual_text:
        content_parts.append(f"Visual: {visual_text}")
    content_text = "\n\n".join(content_parts)

    embed_source = summary if len(summary.split()) > 3 else content_text or f"{path.stem} video"
    embedding = mgr.embed_text(embed_source)

    return ProcessedDocument(
        file_path=meta["file_path"],
        file_type="video",
        file_hash=meta["file_hash"],
        file_size=meta["file_size"],
        created_at=meta["created_at"],
        content_text=content_text[:10000],
        summary=summary,
        embedding=embedding.tolist(),
        extra_meta={
            "visual_captions": visual_captions[:6],
            "has_audio_transcript": bool(transcript),
        },
    )
