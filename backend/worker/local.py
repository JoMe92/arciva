"""Runs the jobs of the worker inside the API process, without Redis.

For installations on one computer. Jobs are not stored: which photos still wait is
known from the database, so a new start continues where the last one stopped.
"""

from __future__ import annotations

import asyncio
import itertools
import logging
from typing import Any

from . import worker

logger = logging.getLogger("arciva.worker.local")

CLEANUP_SECONDS = 24 * 60 * 60
STATISTICS_SECONDS = 60 * 60


class LocalJobs:
    def __init__(self, concurrency: int) -> None:
        self._concurrency = max(1, concurrency)
        self._functions = {f.__name__: f for f in worker.WorkerSettings.functions}
        # Within the same rank, the number keeps the order.
        self._queue: asyncio.PriorityQueue[tuple[int, int, str, tuple[str, ...]]] = (
            asyncio.PriorityQueue()
        )
        self._numbers = itertools.count()
        self._tasks: list[asyncio.Task[None]] = []
        self._context: dict[str, Any] = {"redis": self}

    async def enqueue_job(self, function: str, *args: str, first: bool = False) -> None:
        if function not in self._functions:
            raise ValueError(f"unknown job: {function}")
        self._queue.put_nowait((0 if first else 1, next(self._numbers), function, args))

    async def start(self) -> None:
        for asset_id in await worker.waiting_photos():
            await self.enqueue_job("ingest_asset", str(asset_id))
        await worker.startup(self._context)
        self._tasks = [
            asyncio.create_task(self._work()) for _ in range(self._concurrency)
        ]
        for function, seconds in (
            ("delete_expired_photos", CLEANUP_SECONDS),
            ("refresh_statistics", STATISTICS_SECONDS),
        ):
            repeating = self._repeat(function, seconds)
            self._tasks.append(asyncio.create_task(repeating))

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
            _, _, function, args = await self._queue.get()
            try:
                await self._functions[function](self._context, *args)
            except (asyncio.CancelledError, KeyboardInterrupt, SystemExit):
                raise
            except BaseException:
                # A panic in native code is no `Exception`, and it must not end the
                # loop: all photos after this one would wait for ever.
                logger.exception("job failed: %s%s", function, args)
            finally:
                self._queue.task_done()

    async def _repeat(self, function: str, seconds: int) -> None:
        while True:
            await asyncio.sleep(seconds)
            await self.enqueue_job(function)
