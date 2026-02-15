"""
LLM client — talks to the externally hosted model via ngrok.

Same pattern as organisation_service/services/llm.py but simplified
for copilot chat (no JSON parsing, just plain text responses).
"""

import asyncio
import logging
import re
from typing import AsyncIterator

import httpx

from config.settings import LLM_BASE_URL, LLM_MODEL, LLM_TIMEOUT

MAX_RETRIES = 3
RETRY_BACKOFF = 2.0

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
    return re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()


async def chat_completion(
    messages: list[dict[str, str]],
    temperature: float = 0.5,
    max_tokens: int = 4096,
) -> str:
    """Send a chat completion request and return the assistant message text."""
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

            if not content.strip() and msg.get("reasoning"):
                content = msg["reasoning"]

            return content
        except httpx.HTTPStatusError as exc:
            last_exc = exc
            status = exc.response.status_code
            if status in (502, 503, 504, 404) and attempt < MAX_RETRIES:
                wait = RETRY_BACKOFF * (2 ** (attempt - 1))
                logger.warning(
                    "LLM HTTP %d (attempt %d/%d), retrying in %.1fs …",
                    status, attempt, MAX_RETRIES, wait,
                )
                await asyncio.sleep(wait)
                continue
            logger.error("LLM HTTP error %s: %s", status, exc.response.text[:500])
            raise
        except Exception as exc:
            last_exc = exc
            if attempt < MAX_RETRIES:
                wait = RETRY_BACKOFF * (2 ** (attempt - 1))
                logger.warning(
                    "LLM request failed (attempt %d/%d): %s, retrying …",
                    attempt, MAX_RETRIES, exc,
                )
                await asyncio.sleep(wait)
                continue
            raise
    raise last_exc  # type: ignore[misc]


async def chat_completion_stream(
    messages: list[dict[str, str]],
    temperature: float = 0.5,
    max_tokens: int = 4096,
) -> AsyncIterator[str]:
    """Stream chat completion tokens."""
    client = _get_client()
    body = {
        "model": LLM_MODEL,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": True,
    }
    async with client.stream("POST", "/v1/chat/completions", json=body) as response:
        response.raise_for_status()
        async for line in response.aiter_lines():
            if not line.startswith("data: "):
                continue
            payload = line[6:].strip()
            if payload == "[DONE]":
                break
            try:
                import json
                chunk = json.loads(payload)
                delta = chunk.get("choices", [{}])[0].get("delta", {})
                token = delta.get("content", "")
                if token:
                    cleaned = _strip_think_tags(token)
                    if cleaned:
                        yield cleaned
            except Exception:
                continue
