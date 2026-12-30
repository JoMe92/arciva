"""Hands work to the worker, which runs on its own or inside this process."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone
from itertools import batched
from typing import Any, Protocol
from uuid import UUID, uuid4

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings
from arq.constants import (
    default_queue_name,
    health_check_key_suffix,
    job_key_prefix,
)
from arq.jobs import DeserializationError, deserialize_job
from redis.exceptions import RedisError

from ..deps import get_settings

logger = logging.getLogger("arciva.jobs")

WORKER_SIGN_KEY = default_queue_name + health_check_key_suffix
# The sign outlives the interval by a second.
WORKER_SIGN_SECONDS = 20
_WORKER_CHECK_SECONDS = 2
_JOB_BATCH = 256
# arq starts the job with the earliest time. A job of this time overtakes all others.
FIRST = datetime(2000, 1, 1, tzinfo=timezone.utc)
KEEP_JOB = timedelta(days=1)


def pack(job: dict[str, Any]) -> bytes:
    """Jobs as text. arq would use `pickle`, and whoever can write to Redis could then
    run code in the worker."""
    return json.dumps(job, default=str).encode()


def unpack(data: bytes) -> dict[str, Any]:
    """Raises ValueError for jobs of earlier versions. Their photos are queued again,
    see `enqueue_lost`."""
    return json.loads(data)


async def connect(settings: RedisSettings | None = None) -> ArqRedis:
    return await create_pool(
        settings or RedisSettings.from_dsn(get_settings().redis_url),
        job_serializer=pack,
        job_deserializer=unpack,
    )


class JobQueue(Protocol):
    async def enqueue_job(
        self, function: str, *args: str, first: bool = False
    ) -> object: ...


# Set while this process does the work itself, see backend/worker/local.py.
_local: JobQueue | None = None


def use_local_queue(queue: JobQueue | None) -> None:
    global _local
    _local = queue


# Opening a connection takes longer than sending a job. Imports send thousands.
_pool: tuple[asyncio.AbstractEventLoop, ArqRedis] | None = None


async def _shared_pool(*, probe: bool = False) -> ArqRedis:
    global _pool
    loop = asyncio.get_running_loop()
    # A connection belongs to the loop in which it was opened.
    if _pool is not None and _pool[0] is loop:
        return _pool[1]
    if probe:
        # Only the initial ping uses this setting. Sending jobs can still retry.
        settings = RedisSettings.from_dsn(get_settings().redis_url)
        settings.conn_retries = 0
        redis = await connect(settings)
    else:
        redis = await connect()
    if _pool is not None and _pool[0] is loop:
        # Another request was faster.
        other = _pool[1]
        await redis.close()
        return other
    _pool = (loop, redis)
    return redis


async def close() -> None:
    """Before the process ends, or if the connection broke."""
    global _pool
    pool, _pool = _pool, None
    if pool is not None and pool[0] is asyncio.get_running_loop():
        await pool[1].close()


async def enqueue(function: str, *args: str, first: bool = False) -> None:
    """`first` is for single tasks somebody waits for. They overtake hundreds of
    imported photos, but no job that is already running."""
    if _local is not None:
        await _local.enqueue_job(function, *args, first=first)
        return
    # Without its own limit, arq would count it from the earlier time.
    options = {"_defer_until": FIRST, "_expires": KEEP_JOB} if first else {}
    # If only the answer got lost, the second try finds the job.
    options["_job_id"] = uuid4().hex
    redis = await _shared_pool()
    try:
        await redis.enqueue_job(function, *args, **options)
    except (RedisError, OSError):
        logger.warning("The connection to Redis broke, trying again")
        # Unless another request was faster.
        if _pool is not None and _pool[1] is redis:
            await close()
        # Redis may be starting again. Only a new connection waits some seconds for it.
        redis = await _shared_pool()
        await redis.enqueue_job(function, *args, **options)


async def worker_is_running() -> bool:
    """Whether somebody does the work. Jobs are accepted without a worker, too."""
    if _local is not None:
        return True
    try:
        async with asyncio.timeout(_WORKER_CHECK_SECONDS):
            redis = await _shared_pool(probe=True)
            return bool(await redis.exists(WORKER_SIGN_KEY))
    except (RedisError, OSError, TimeoutError):
        # The pool reconnects. Closing it here could interrupt an upload.
        logger.warning("Redis does not answer, photos are not processed")
        return False


async def _queued_photos(redis: ArqRedis) -> set[str]:
    # Read the IDs together. As workers finish, jobs would move between pages.
    ids = await redis.zrange(default_queue_name, 0, -1)
    photos = set()
    prefix = job_key_prefix.encode()
    for batch in batched(ids, _JOB_BATCH):
        # Bound the reply size. arq's queued_jobs() fails on a single expired job.
        for stored in await redis.mget([prefix + job_id for job_id in batch]):
            if stored is None:
                continue
            try:
                job = deserialize_job(stored, deserializer=unpack)
            except DeserializationError:
                continue
            if (
                job.function == "ingest_asset"
                and isinstance(job.args, (tuple, list))
                and len(job.args) == 1
                and isinstance(job.args[0], str)
            ):
                photos.add(job.args[0])
    return photos


async def without_job(redis: ArqRedis, photos: list[UUID]) -> list[UUID]:
    """Those that nobody processes, and that do not wait for it either."""
    queued = await _queued_photos(redis) if photos else set()
    return [asset_id for asset_id in photos if str(asset_id) not in queued]


async def enqueue_lost(redis: ArqRedis, waiting: list[UUID]) -> int:
    """Queue photos again whose job is gone. Redis drops jobs after a day."""
    lost = await without_job(redis, waiting)
    for asset_id in lost:
        await redis.enqueue_job("ingest_asset", str(asset_id))
    if lost:
        logger.info("queued again: photos=%s", len(lost))
    return len(lost)
