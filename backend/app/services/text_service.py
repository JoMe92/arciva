"""Embeddings and short answers from a service like TensorX, for texts only.

It must offer the interface of OpenAI. Photos never go there, only their descriptions.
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


def configured() -> bool:
    return bool(get_settings().ai_service_key.get_secret_value())


def name() -> str:
    """Who receives the texts."""
    host = urlsplit(get_settings().ai_service_url).hostname or ""
    return "TensorX" if host.endswith("tensorx.ai") else host


def embedding_model() -> str:
    """Vectors of different models cannot be compared."""
    return f"{get_settings().ai_embedding_model}:{DIMENSIONS}"


async def _post(path: str, body: dict[str, Any], timeout: float) -> dict[str, Any]:
    settings = get_settings()
    key = settings.ai_service_key.get_secret_value()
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
        raise Unavailable(f"{name()} answered {exc.response.status_code}") from exc
    except (httpx.HTTPError, ValueError) as exc:
        raise Unavailable(f"{name()}: {type(exc).__name__}") from exc


async def embed(texts: Sequence[str], timeout: float = 60) -> np.ndarray:
    """One row per text, each of length 1."""
    answer = await _post(
        "embeddings",
        {
            "model": get_settings().ai_embedding_model,
            "input": list(texts),
            "dimensions": DIMENSIONS,
        },
        timeout,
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
    *, instructions: str, text: str, schema: dict[str, Any], timeout: float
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
    )
    try:
        result = json.loads(answer["choices"][0]["message"]["content"])
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise Unavailable("the answer has the wrong form") from exc
    if not isinstance(result, dict):
        raise Unavailable("the answer has the wrong form")
    return result
