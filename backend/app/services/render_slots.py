"""Capacity for rendering photos and for running exports and galleries.

A single account must leave memory and threads for other people's requests.
"""

from __future__ import annotations

import asyncio
import threading
from collections import Counter, deque
from collections.abc import AsyncIterator, Callable, Iterator
from concurrent.futures import Future
from contextlib import asynccontextmanager, contextmanager
from time import monotonic
from typing import NamedTuple, TypeVar
from uuid import UUID

from ..deps import Settings
from ..resources import (
    RENDERED_AT_ONCE,
    MemoryMonitor,
    MemorySample,
    memory_bytes,
    render_budget,
)

AT_ONCE = 4
#: So that the others need not wait for the long exports of one account.
AT_ONCE_PER_ACCOUNT = 2
#: Including those that wait for their turn.
MAX_PER_ACCOUNT = 10


# Use the same queue choice as the server, including .env, without opening its
# storage or database when a standalone tool only needs the renderer.
_BUDGET = render_budget(memory_bytes(), separate_worker=bool(Settings().redis_url))
CACHE_BYTES = min(630_000_000, _BUDGET // 8)
WORK_BYTES = _BUDGET - CACHE_BYTES
_monitor = MemoryMonitor()
# An ordinary photo, including the buffers it needs while being rendered.
PHOTO_BYTES = 512 * 1024**2
_BURST = 3
_T = TypeVar("_T")


def has_pressure() -> bool:
    """Whether idle zoom data should be released and warmups deferred."""
    return _monitor.read(RENDERED_AT_ONCE)[0].pressure


def photo_bytes(pixels: int, *, adjusted: bool, raw: bool) -> int:
    """Allowance for source, working channels and output before a full decode."""
    per_pixel = 32 if raw else 16 if adjusted else 6
    return max(PHOTO_BYTES, pixels * per_pixel)


class _Turn(NamedTuple):
    size: int
    estimate: int
    queued: float
    ready: Future[None]


class FairLimit:
    """Reserve both a worker and its working memory before starting a photo.

    Exports and galleries wait in their own threads. A zoom or import must wait
    without tying up an executor thread that could be needed to finish another job.
    """

    def __init__(
        self,
        places: int,
        budget: int = WORK_BYTES,
        *,
        monitor: MemoryMonitor | None = None,
    ) -> None:
        self._monitor = monitor
        self._places = self._free = places
        self._started = self._cancelled = 0
        self._estimated = self._peak = 0
        self._wait_seconds = 0.0
        self.budget = self._bytes = budget
        self._waiting: deque[_Turn] = deque()
        self._visible: deque[_Turn] = deque()
        self._ahead = 0
        self._lock = threading.Lock()

    def _capacity(self) -> tuple[MemorySample, int]:
        if self._monitor is None:
            return MemorySample(), self._places
        return self._monitor.read(self._places)

    def snapshot(self) -> dict[str, int | float | None]:
        """Process-local measurements. No job, photo or account identifiers."""
        with self._lock:
            memory, allowed = self._capacity()
            return {
                "pressure": memory.pressure,
                "resident_bytes": memory.resident_bytes,
                "available_bytes": memory.available_bytes,
                "budget_bytes": self.budget,
                "reserved_bytes": self.budget - self._bytes,
                "estimated_bytes": self._estimated,
                "peak_estimated_bytes": self._peak,
                "places": allowed,
                "running": self._places - self._free,
                "waiting": len(self._waiting) + len(self._visible),
                "started": self._started,
                "cancelled": self._cancelled,
                "wait_seconds": self._wait_seconds,
            }

    def _next(self) -> None:
        if not (self._waiting or self._visible):
            return
        _, allowed = self._capacity()
        while self._places - self._free < allowed and (self._waiting or self._visible):
            priority = bool(self._visible) and (
                not self._waiting or self._ahead < _BURST
            )
            queue = self._visible if priority else self._waiting
            # Reserve the next turn even when smaller jobs would fit before it.
            if queue[0].size > self._bytes:
                return
            turn = queue.popleft()
            self._free -= 1
            self._bytes -= turn.size
            self._started += 1
            self._estimated += turn.estimate
            self._peak = max(self._peak, self._estimated)
            self._wait_seconds += monotonic() - turn.queued
            self._ahead = self._ahead + 1 if priority and self._waiting else 0
            turn.ready.set_result(None)

    def _join(self, size: int, visible: bool) -> _Turn:
        # A single large render still has to make progress on a small computer.
        turn = _Turn(min(size, self.budget), size, monotonic(), Future())
        with self._lock:
            (self._visible if visible else self._waiting).append(turn)
            self._next()
        return turn

    def _release(self, turn: _Turn) -> None:
        self._free += 1
        self._bytes += turn.size
        self._estimated -= turn.estimate

    def _leave(self, turn: _Turn) -> None:
        with self._lock:
            self._release(turn)
            self._next()

    @contextmanager
    def reserve(self, size: int = PHOTO_BYTES) -> Iterator[None]:
        turn = self._join(size, False)
        turn.ready.result()
        try:
            yield
        finally:
            self._leave(turn)

    def spare(self, size: int) -> bool:
        """Would preparing a whole photo leave a place for the next request?"""
        with self._lock:
            _, allowed = self._capacity()
            return (
                allowed == self._places
                and self._free > 1
                and self._bytes >= size + PHOTO_BYTES
                and not self._waiting
                and not self._visible
            )

    async def run(
        self,
        work: Callable[[], _T],
        *,
        size: int = PHOTO_BYTES,
        visible: bool = False,
        started: Callable[[], None] | None = None,
    ) -> _T:
        turn = self._join(size, visible)
        if not turn.ready.done():
            try:
                await asyncio.shield(asyncio.wrap_future(turn.ready))
            except asyncio.CancelledError:
                with self._lock:
                    self._cancelled += 1
                    if turn.ready.done():
                        # The turn was granted just as the caller went away.
                        self._release(turn)
                    else:
                        (self._visible if visible else self._waiting).remove(turn)
                    self._next()
                raise

        def render() -> _T:
            try:
                return work()
            finally:
                # The native call can outlive a disconnected browser.
                self._leave(turn)

        try:
            if started:
                started()
        except BaseException:
            self._leave(turn)
            raise
        try:
            return await asyncio.shield(asyncio.to_thread(render))
        except asyncio.CancelledError:
            with self._lock:
                self._cancelled += 1
            raise


one_photo = FairLimit(RENDERED_AT_ONCE, monitor=_monitor)

_running: Counter[UUID] = Counter()
_present: Counter[UUID] = Counter()
_waiting: list[tuple[UUID, asyncio.Future[None]]] = []


def is_full(user_id: UUID) -> bool:
    """Whether the account has to wait before it asks for more."""
    return _present[user_id] >= MAX_PER_ACCOUNT


def _is_free(user_id: UUID) -> bool:
    return _running.total() < AT_ONCE and _running[user_id] < AT_ONCE_PER_ACCOUNT


def _call_next() -> None:
    for entry in list(_waiting):
        user_id, turn = entry
        if turn.done():
            _waiting.remove(entry)
        elif _is_free(user_id):
            _waiting.remove(entry)
            _running[user_id] += 1
            turn.set_result(None)


def _leave(counter: Counter[UUID], user_id: UUID) -> None:
    counter[user_id] -= 1
    if not counter[user_id]:
        del counter[user_id]


@asynccontextmanager
async def slot(user_id: UUID) -> AsyncIterator[None]:
    """Waits until it is the turn of this account."""
    _present[user_id] += 1
    try:
        turn: asyncio.Future[None] = asyncio.get_running_loop().create_future()
        _waiting.append((user_id, turn))
        _call_next()
        try:
            await turn
            yield
        finally:
            if turn.done() and not turn.cancelled():
                _leave(_running, user_id)
            else:
                turn.cancel()
            _call_next()
    finally:
        _leave(_present, user_id)
