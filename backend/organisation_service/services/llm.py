"""
LLM client — talks to the externally hosted model via ngrok.

The hosted endpoint is expected to expose an OpenAI-compatible
``/v1/chat/completions`` API.  We send structured prompts and parse
JSON responses for:
  - query interpretation (natural language → criteria enum)
  - cluster / folder naming
  - per-move explanations
"""

import asyncio
import json
import logging
from typing import Any

import httpx

from config.settings import LLM_BASE_URL, LLM_MODEL, LLM_TIMEOUT

MAX_RETRIES = 3
RETRY_BACKOFF = 2.0  # seconds, doubles each retry

logger = logging.getLogger(__name__)

_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None:
        _client = httpx.AsyncClient(
            base_url=LLM_BASE_URL,
            timeout=LLM_TIMEOUT,
            headers={
                "Content-Type": "application/json",
                "ngrok-skip-browser-warning": "true",
            },
        )
    return _client


async def close():
    global _client
    if _client:
        await _client.aclose()
        _client = None


def _strip_think_tags(text: str) -> str:
    """Remove ``<think>…</think>`` blocks produced by Qwen3 thinking models."""
    import re
    # Remove all <think>...</think> blocks (greedy, dotall)
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL)
    return cleaned.strip()


async def chat_completion(
    messages: list[dict[str, str]],
    temperature: float = 0.3,
    max_tokens: int = 8192,
) -> str:
    """Send a chat completion request and return the assistant message text.

    Handles Qwen3-style thinking models that put reasoning in a separate
    ``reasoning`` field and may return empty ``content`` if ``max_tokens``
    is too low for the thinking phase.
    """
    client = _get_client()
    body = {
        "model": LLM_MODEL,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    last_exc: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            r = await client.post("/v1/chat/completions", json=body)
            r.raise_for_status()
            data = r.json()
            msg = data["choices"][0]["message"]
            content = msg.get("content", "") or ""
            content = _strip_think_tags(content)

            # Qwen3 thinking models put reasoning in a separate field.
            # If content is empty, try to extract JSON from reasoning.
            if not content.strip() and msg.get("reasoning"):
                reasoning = msg["reasoning"]
                logger.debug("Content empty, checking reasoning field (%d chars)", len(reasoning))
                content = reasoning

            return content
        except httpx.HTTPStatusError as exc:
            last_exc = exc
            status = exc.response.status_code
            if status in (502, 503, 504, 404) and attempt < MAX_RETRIES:
                wait = RETRY_BACKOFF * (2 ** (attempt - 1))
                logger.warning("LLM HTTP %d (attempt %d/%d), retrying in %.1fs …",
                               status, attempt, MAX_RETRIES, wait)
                await asyncio.sleep(wait)
                continue
            logger.error("LLM HTTP error %s: %s", status, exc.response.text[:500])
            raise
        except Exception as exc:
            last_exc = exc
            if attempt < MAX_RETRIES:
                wait = RETRY_BACKOFF * (2 ** (attempt - 1))
                logger.warning("LLM request failed (attempt %d/%d): %s, retrying in %.1fs …",
                               attempt, MAX_RETRIES, exc, wait)
                await asyncio.sleep(wait)
                continue
            logger.error("LLM request failed: %s", exc)
            raise
    raise last_exc  # should not reach here, but safety net


def _extract_json(text: str) -> dict[str, Any] | None:
    """Try multiple strategies to extract a JSON object from *text*."""
    import re

    text = text.strip()
    if not text:
        return None

    # 1. Strip markdown code fences
    if text.startswith("```"):
        lines = text.splitlines()
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        text = "\n".join(lines).strip()

    # 2. Try direct parse
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass

    # 3. Find the first { … } block in the text
    match = re.search(r"(\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})", text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(1))
        except json.JSONDecodeError:
            pass

    return None


async def chat_json(
    messages: list[dict[str, str]],
    temperature: float = 0.1,
    max_tokens: int = 8192,
) -> dict[str, Any]:
    """Like ``chat_completion`` but parse the response as JSON.

    Handles markdown fences, ``<think>`` blocks, embedded JSON, and
    array-style responses (e.g. from tinyllama).
    """
    raw = await chat_completion(messages, temperature=temperature, max_tokens=max_tokens)
    result = _extract_json(raw)
    if result is not None:
        return result

    # Some models return a JSON array instead of an object — try to convert
    try:
        arr = json.loads(raw.strip())
        if isinstance(arr, list):
            converted = {}
            for item in arr:
                cid = str(item.get("cluster_id", ""))
                fname = item.get("folder_name", item.get("name", ""))
                if cid and fname:
                    converted[cid] = fname
            if converted:
                return converted
    except (json.JSONDecodeError, AttributeError):
        pass

    logger.warning("LLM returned non-JSON: %s", raw[:300])
    return {"raw": raw}


# ── High-level helpers ────────────────────────────────────────────────

PARSE_QUERY_SYSTEM = """\
You are a file-organisation assistant.  Given a user instruction, determine
the organisation criteria.  Reply with **only** a JSON object:

{
  "criteria": "<one of: semantic_similarity | time | file_type | custom>",
  "custom_description": "<if criteria=custom, describe what the user wants; else empty string>"
}

Rules:
- "semantic_similarity" → group by content similarity / topic.
- "time"                → group by creation or modification time.
- "file_type"           → group by file extension / modality.
- "custom"              → anything else; include the user's intent.
"""


async def parse_user_query(query: str) -> dict:
    """Convert a natural-language organisation query to a structured criteria dict."""
    messages = [
        {"role": "system", "content": PARSE_QUERY_SYSTEM},
        {"role": "user", "content": query},
    ]
    return await chat_json(messages)


NAME_CLUSTERS_SYSTEM = """\
You are a file-organisation assistant.  You will receive a JSON array of
clusters, where each cluster contains file summaries.

For each cluster, produce a short, filesystem-safe folder name (no spaces,
use underscores, ≤ 40 chars) that captures the shared theme.

Reply with **only** a JSON object mapping cluster_id (string) to folder name:
{
  "0": "Dashboard_Screenshots",
  "1": "Meeting_Notes",
  ...
}
"""


async def name_clusters(clusters: dict[int, list[str]]) -> dict[int, str]:
    """Given {cluster_id: [summary, …]}, ask the LLM for folder names.

    Returns {cluster_id: folder_name}.
    """
    # Build a compact representation
    payload = []
    for cid, summaries in clusters.items():
        # Send at most 10 summaries per cluster to keep the prompt small
        payload.append({
            "cluster_id": str(cid),
            "file_summaries": [s[:150] for s in summaries[:10]],
        })

    messages = [
        {"role": "system", "content": NAME_CLUSTERS_SYSTEM},
        {"role": "user", "content": json.dumps(payload, ensure_ascii=False)},
    ]
    result = await chat_json(messages, temperature=0.3)

    # Normalise keys back to int
    named: dict[int, str] = {}
    for k, v in result.items():
        if k == "raw":
            continue
        try:
            named[int(k)] = _sanitise_folder_name(str(v))
        except (ValueError, TypeError):
            continue
    return named


EXPLAIN_MOVE_SYSTEM = """\
You are a file-organisation assistant.  Given a file summary and the folder
it is being moved to, write a single concise sentence explaining why this
file belongs in that folder.  Reply with plain text only, no JSON.
"""


async def explain_move(file_summary: str, folder_name: str) -> str:
    """Generate a one-sentence explanation for why a file is moved to a folder."""
    messages = [
        {"role": "system", "content": EXPLAIN_MOVE_SYSTEM},
        {"role": "user", "content": (
            f"File summary: {file_summary[:200]}\n"
            f"Destination folder: {folder_name}"
        )},
    ]
    return await chat_completion(messages, temperature=0.3, max_tokens=2048)


def _sanitise_folder_name(name: str) -> str:
    """Make a folder name filesystem-safe."""
    import re
    name = name.strip().replace(" ", "_")
    name = re.sub(r"[^\w\-.]", "_", name)
    return name[:60] or "Unnamed_Folder"
