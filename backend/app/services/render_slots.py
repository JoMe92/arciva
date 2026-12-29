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
from typing import NamedTuple, TypeVar
from uuid import UUID

from ..resources import RENDERED_AT_ONCE, memory_bytes

AT_ONCE = 4
#: So that the others need not wait for the long exports of one account.
AT_ONCE_PER_ACCOUNT = 2
#: Including those that wait for their turn.
MAX_PER_ACCOUNT = 10


# Reserve half the machine for other processes and a separate share for cached RGB.
_MEMORY = memory_bytes() or 2 * 1024**3
CACHE_BYTES = min(630_000_000, _MEMORY // 16)
WORK_BYTES = _MEMORY // 2 - CACHE_BYTES
# An ordinary photo, including the buffers it needs while being rendered.
PHOTO_BYTES = 512 * 1024**2
_BURST = 3
_T = TypeVar("_T")


def photo_bytes(pixels: int, *, adjusted: bool, raw: bool) -> int:
    """Allowance for source, working channels and output before a full decode."""
    per_pixel = 32 if raw else 16 if adjusted else 6
    return max(PHOTO_BYTES, pixels * per_pixel)


class _Turn(NamedTuple):
    size: int
    ready: Future[None]


class FairLimit:
    """Reserve both a worker and its working memory before starting a photo.

    Exports and galleries wait in their own threads. A zoom or import must wait
    without tying up an executor thread that could be needed to finish another job.
    """

    def __init__(self, places: int, budget: int = WORK_BYTES) -> None:
        self._free = places
        self.budget = self._bytes = budget
        self._waiting: deque[_Turn] = deque()
        self._visible: deque[_Turn] = deque()
        self._ahead = 0
        self._lock = threading.Lock()

    def _next(self) -> None:
        while self._free and (self._waiting or self._visible):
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
            self._ahead = self._ahead + 1 if priority and self._waiting else 0
            turn.ready.set_result(None)

    def _join(self, size: int, visible: bool) -> _Turn:
        # A single large render still has to make progress on a small computer.
        turn = _Turn(min(size, self.budget), Future())
        with self._lock:
            (self._visible if visible else self._waiting).append(turn)
            self._next()
        return turn

    def _leave(self, size: int) -> None:
        with self._lock:
            self._free += 1
            self._bytes += size
            self._next()

    @contextmanager
    def reserve(self, size: int = PHOTO_BYTES) -> Iterator[None]:
        turn = self._join(size, False)
        turn.ready.result()
        try:
            yield
        finally:
            self._leave(turn.size)

    def spare(self, size: int) -> bool:
        """Would preparing a whole photo leave a place for the next request?"""
        with self._lock:
            return self._free > 1 and self._bytes >= size + PHOTO_BYTES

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
                    if turn.ready.done():
                        # The turn was granted just as the caller went away.
                        self._free += 1
                        self._bytes += turn.size
                    else:
                        (self._visible if visible else self._waiting).remove(turn)
                    self._next()
                raise

        def render() -> _T:
            try:
                return work()
            finally:
                # The native call can outlive a disconnected browser.
                self._leave(turn.size)

        if started:
            started()
        return await asyncio.shield(asyncio.to_thread(render))


one_photo = FairLimit(RENDERED_AT_ONCE)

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
