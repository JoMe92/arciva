"""Embeddings and short answers from a service like TensorX, for texts only.

It must offer the interface of OpenAI. Photos never go there, only their descriptions.
The key is that of the user or, without one, that of the server.
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any
from urllib.parse import urlsplit

import httpx
import numpy as np

from ..deps import get_settings

#: As good as the full 4096 in our measurements.
DIMENSIONS = 1024
MAX_TOKENS = 2000


class Unavailable(Exception):
    """The service gave no usable answer."""


class KeyRefused(Unavailable):
    """The key is wrong or blocked, or there is no credit left."""


def server_key() -> str | None:
    return get_settings().ai_service_key.get_secret_value() or None


def name() -> str:
    """Who receives the texts."""
    host = urlsplit(get_settings().ai_service_url).hostname or ""
    return "TensorX" if host.endswith("tensorx.ai") else host


def embedding_model() -> str:
    """Vectors of different models cannot be compared."""
    return f"{get_settings().ai_embedding_model}:{DIMENSIONS}"


async def _post(
    path: str, body: dict[str, Any], timeout: float, key: str
) -> dict[str, Any]:
    settings = get_settings()
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                f"{settings.ai_service_url.rstrip('/')}/{path}",
                json=body,
                headers={"Authorization": f"Bearer {key}"},
            )
        response.raise_for_status()
        return response.json()
    except httpx.HTTPStatusError as exc:
        if exc.response.status_code in (401, 402, 403):
            raise KeyRefused(
                f"{name()} does not accept the key. Check the key and your credit there."
            ) from exc
        raise Unavailable(f"{name()} answered {exc.response.status_code}") from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise Unavailable(f"{name()}: {type(exc).__name__}") from exc


async def embed(texts: Sequence[str], key: str, timeout: float = 60) -> np.ndarray:
    """One row per text, each of length 1."""
    answer = await _post(
        "embeddings",
        {
            "model": get_settings().ai_embedding_model,
            "input": list(texts),
            "dimensions": DIMENSIONS,
        },
        timeout,
        key,
    )
    try:
        rows = sorted(answer["data"], key=lambda row: row["index"])
        vectors = np.array([row["embedding"] for row in rows], dtype=np.float32)
    except (KeyError, TypeError, ValueError) as exc:
        raise Unavailable("the vectors have the wrong form") from exc
    if vectors.shape != (len(texts), DIMENSIONS):
        raise Unavailable("the vectors have the wrong form")
    return vectors


async def ask(
    *, key: str, instructions: str, text: str, schema: dict[str, Any], timeout: float
) -> dict[str, Any]:
    answer = await _post(
        "chat/completions",
        {
            "model": get_settings().ai_text_model,
            "messages": [
                {"role": "system", "content": instructions},
                {"role": "user", "content": text},
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {"name": "answer", "strict": True, "schema": schema},
            },
            "temperature": 0,
            "max_tokens": MAX_TOKENS,
            # Somebody waits, and the task is simple.
            "chat_template_kwargs": {"enable_thinking": False},
        },
        timeout,
        key,
    )
    try:
        result = json.loads(answer["choices"][0]["message"]["content"])
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise Unavailable("the answer has the wrong form") from exc
    if not isinstance(result, dict):
        raise Unavailable("the answer has the wrong form")
    return result
