"""Hands work to the worker, which runs on its own or inside this process."""

from __future__ import annotations

from typing import Protocol

from arq import create_pool
from arq.connections import RedisSettings

from ..deps import get_settings


class JobQueue(Protocol):
    async def enqueue_job(self, function: str, *args: str) -> object: ...


# Set while this process does the work itself, see backend/worker/local.py.
_local: JobQueue | None = None


def use_local_queue(queue: JobQueue | None) -> None:
    global _local
    _local = queue


async def enqueue(function: str, *args: str) -> None:
    if _local is not None:
        await _local.enqueue_job(function, *args)
        return
    redis = await create_pool(RedisSettings.from_dsn(get_settings().redis_url))
    try:
        await redis.enqueue_job(function, *args)
    finally:
        await redis.close()
