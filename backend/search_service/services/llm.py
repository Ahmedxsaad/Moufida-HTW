"""
LLM client for the search agent.

Connects to the same external LLM as the organisation service (Qwen3 via ngrok).
Provides reasoning and explanation capabilities for semantic search.
"""

import asyncio
import json
import logging
import re
from typing import Any

import httpx

from config.settings import LLM_BASE_URL, LLM_MODEL, LLM_TIMEOUT

MAX_RETRIES = 3
RETRY_BACKOFF = 2.0  # seconds, doubles each retry

logger = logging.getLogger(__name__)

_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    """Get or create the httpx client."""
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
        logger.info(f"LLM client initialized: {LLM_BASE_URL}")
    return _client


async def close():
    """Close the HTTP client."""
    global _client
    if _client:
        await _client.aclose()
        _client = None
        logger.info("LLM client closed")


def _strip_think_tags(text: str) -> str:
    """Remove <think>...</think> blocks produced by Qwen3 thinking models."""
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL)
    return cleaned.strip()


async def chat_completion(
    messages: list[dict[str, str]],
    temperature: float = 0.3,
    max_tokens: int = 8192,
) -> str:
    """
    Send a chat completion request and return the assistant message text.

    Handles Qwen3-style thinking models with exponential backoff retry logic.
    
    Args:
        messages: OpenAI-compatible message list
        temperature: Sampling temperature (0.0-1.0)
        max_tokens: Maximum response tokens
        
    Returns:
        Assistant's response text (thinking tags stripped)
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

            # Qwen3 thinking models put reasoning in a separate field
            if not content.strip() and msg.get("reasoning"):
                reasoning = msg["reasoning"]
                logger.debug(f"Content empty, checking reasoning field ({len(reasoning)} chars)")
                content = reasoning

            return content
            
        except httpx.HTTPStatusError as exc:
            last_exc = exc
            status = exc.response.status_code
            
            # Retry on 502/503/504/404 (ngrok tunnel issues)
            if status in (502, 503, 504, 404) and attempt < MAX_RETRIES:
                wait = RETRY_BACKOFF * (2 ** (attempt - 1))
                logger.warning(
                    f"LLM HTTP {status} (attempt {attempt}/{MAX_RETRIES}), "
                    f"retrying in {wait:.1f}s..."
                )
                await asyncio.sleep(wait)
                continue
            
            logger.error(f"LLM HTTP error {status}: {exc.response.text[:500]}")
            raise
            
        except Exception as exc:
            last_exc = exc
            
            if attempt < MAX_RETRIES:
                wait = RETRY_BACKOFF * (2 ** (attempt - 1))
                logger.warning(
                    f"LLM request failed (attempt {attempt}/{MAX_RETRIES}): {exc}, "
                    f"retrying in {wait:.1f}s..."
                )
                await asyncio.sleep(wait)
                continue
            
            logger.error(f"LLM request failed: {exc}")
            raise
    
    raise last_exc  # safety net


def _extract_json(text: str) -> dict[str, Any] | None:
    """
    Try multiple strategies to extract a JSON object from text.
    
    Handles markdown code fences, embedded JSON, etc.
    """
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

    # 3. Find the first {...} block in the text
    match = re.search(r"(\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})", text, re.DOTALL)
    if match:
        try:
            return json.loads(match.group(1))
        except json.JSONDecodeError:
            pass

    return None


async def parse_json_response(
    messages: list[dict[str, str]],
    temperature: float = 0.3,
    max_tokens: int = 8192,
) -> dict[str, Any]:
    """
    Send a chat completion and parse the response as JSON.
    
    Raises ValueError if JSON parsing fails.
    """
    response = await chat_completion(messages, temperature, max_tokens)
    
    parsed = _extract_json(response)
    if parsed is None:
        logger.error(f"Failed to extract JSON from LLM response: {response[:500]}")
        raise ValueError("LLM response is not valid JSON")
    
    return parsed
