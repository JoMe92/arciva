"""Runs the jobs of the worker inside the API process, without Redis.

For installations on one computer. Jobs are not stored: which photos still wait is
known from the database, so a new start continues where the last one stopped.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from sqlalchemy import select

from backend.app import models
from backend.app.db import SessionLocal

from . import worker

logger = logging.getLogger("arciva.worker.local")

CLEANUP_SECONDS = 24 * 60 * 60


class LocalJobs:
    def __init__(self, concurrency: int) -> None:
        self._concurrency = max(1, concurrency)
        self._functions = {f.__name__: f for f in worker.WorkerSettings.functions}
        self._queue: asyncio.Queue[tuple[str, tuple[str, ...]]] = asyncio.Queue()
        self._tasks: list[asyncio.Task[None]] = []
        self._context: dict[str, Any] = {"redis": self}

    async def enqueue_job(self, function: str, *args: str) -> None:
        if function not in self._functions:
            raise ValueError(f"unknown job: {function}")
        self._queue.put_nowait((function, args))

    async def start(self) -> None:
        async with SessionLocal() as db:
            waiting = await db.scalars(
                select(models.Asset.id)
                .where(
                    models.Asset.status.in_(
                        [models.AssetStatus.QUEUED, models.AssetStatus.PROCESSING]
                    )
                )
                .order_by(models.Asset.queued_at),
                execution_options={"include_deleted": True},
            )
            for asset_id in waiting:
                await self.enqueue_job("ingest_asset", str(asset_id))
        await worker.startup(self._context)
        self._tasks = [
            asyncio.create_task(self._work()) for _ in range(self._concurrency)
        ]
        self._tasks.append(asyncio.create_task(self._clean_up_daily()))

    async def stop(self) -> None:
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks = []
        await worker.shutdown(self._context)

    async def join(self) -> None:
        """Wait until nothing is left to do."""
        await self._queue.join()

    async def _work(self) -> None:
        while True:
            function, args = await self._queue.get()
            try:
                await self._functions[function](self._context, *args)
            except Exception:
                logger.exception("job failed: %s%s", function, args)
            finally:
                self._queue.task_done()

    async def _clean_up_daily(self) -> None:
        while True:
            await asyncio.sleep(CLEANUP_SECONDS)
            await self.enqueue_job("delete_expired_photos")
