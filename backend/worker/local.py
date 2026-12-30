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
RECOVERY_BATCH = 128


class LocalJobs:
    def __init__(self, concurrency: int) -> None:
        self._concurrency = max(1, concurrency)
        self._functions = {f.__name__: f for f in worker.WorkerSettings.functions}
        self._functions["recover_imports"] = self._recover
        self._after: worker.WaitingPhoto | None = None
        # The priority and number of the queued job, or None while it is running.
        self._imports: dict[str, tuple[int, int] | None] = {}
        # Within the same rank, the number keeps the order.
        self._queue: asyncio.PriorityQueue[
            tuple[int, int, str, tuple[str | None, ...]]
        ] = asyncio.PriorityQueue()
        self._numbers = itertools.count()
        self._tasks: list[asyncio.Task[None]] = []
        self._later: set[asyncio.Task[None]] = set()
        self._context: dict[str, Any] = {"redis": self, "local": True}

    async def enqueue_job(
        self,
        function: str,
        *args: str | None,
        first: bool = False,
        _defer_by: float = 0,
    ) -> None:
        """Like that of arq, so that jobs need not know which one they have."""
        if function not in self._functions:
            raise ValueError(f"unknown job: {function}")
        if _defer_by:
            later = asyncio.create_task(self._enqueue_later(_defer_by, function, *args))
            self._later.add(later)
            later.add_done_callback(self._later.discard)
            return
        number = next(self._numbers)
        importing = function in ("ingest_asset", "recover_imports")
        rank = 0 if first else 1 if importing else 2
        if function == "ingest_asset":
            photo = args[0]
            assert photo is not None
            if photo in self._imports:
                previous = self._imports[photo]
                if previous is None or previous[0] <= rank:
                    return
            # A request with priority supersedes the older entry in the queue.
            self._imports[photo] = (rank, number)
        self._queue.put_nowait((rank, number, function, args))

    async def _enqueue_later(
        self, seconds: float, function: str, *args: str | None
    ) -> None:
        await asyncio.sleep(seconds)
        await self.enqueue_job(function, *args)

    async def _recover(self, _ctx: dict[str, Any]) -> None:
        try:
            page = await worker.waiting_batch(self._after, RECOVERY_BATCH)
        except Exception:
            logger.exception("Could not read pending imports, trying again")
            await self.enqueue_job("recover_imports", _defer_by=worker.WATCH_SECONDS)
            return
        for _, photo in page:
            await self.enqueue_job("ingest_asset", str(photo))
        if len(page) == RECOVERY_BATCH:
            # At the back of this batch, so start never waits for the scan and
            # join cannot see an empty queue between pages.
            self._after = page[-1]
            await self.enqueue_job("recover_imports")

    async def start(self) -> None:
        self._after = None
        await self.enqueue_job("recover_imports")
        await worker.startup(self._context)
        self._tasks = [
            asyncio.create_task(self._work()) for _ in range(self._concurrency)
        ]
        cleaning = self._repeat("delete_expired_photos", CLEANUP_SECONDS)
        self._tasks.append(asyncio.create_task(cleaning))

    async def stop(self) -> None:
        tasks = [*self._tasks, *self._later]
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        self._tasks = []
        await worker.shutdown(self._context)
        while not self._queue.empty():
            self._queue.get_nowait()
            self._queue.task_done()
        self._imports.clear()

    async def join(self) -> None:
        """Wait until nothing is left to do."""
        await self._queue.join()

    async def _work(self) -> None:
        while True:
            rank, number, function, args = await self._queue.get()
            photo = args[0] if function == "ingest_asset" else None
            if photo is not None:
                if self._imports.get(photo) != (rank, number):
                    self._queue.task_done()
                    continue
                self._imports[photo] = None
            try:
                await self._functions[function](self._context, *args)
            except (asyncio.CancelledError, KeyboardInterrupt, SystemExit):
                raise
            except BaseException:
                # A panic in native code is no `Exception`, and it must not end the
                # loop: all photos after this one would wait for ever.
                logger.exception("job failed: %s%s", function, args)
            finally:
                if photo is not None:
                    del self._imports[photo]
                self._queue.task_done()

    async def _repeat(self, function: str, seconds: int) -> None:
        while True:
            await asyncio.sleep(seconds)
            await self.enqueue_job(function)
