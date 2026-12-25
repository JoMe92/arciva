"""How many exports and galleries are made at the same time.

Each one needs memory for its photos and a thread that other requests need too. Without a
limit, one account could keep the server busy for all others.
"""

from __future__ import annotations

import asyncio
import threading
from collections import Counter, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import UUID

from ..resources import RENDERED_AT_ONCE

AT_ONCE = 4
#: So that the others need not wait for the long exports of one account.
AT_ONCE_PER_ACCOUNT = 2
#: Including those that wait for their turn.
MAX_PER_ACCOUNT = 10


class FairLimit:
    """Lets some threads in at the same time. Who waits longest is next.

    A semaphore does not promise that: a thread of a large export would get in again
    before one that waits has noticed, and a small export would wait for all its photos.
    """

    def __init__(self, places: int) -> None:
        self._free = places
        self._waiting: deque[threading.Event] = deque()
        self._lock = threading.Lock()

    def __enter__(self) -> None:
        with self._lock:
            if self._free:
                self._free -= 1
                return
            turn = threading.Event()
            self._waiting.append(turn)
        turn.wait()

    def __exit__(self, *_: object) -> None:
        with self._lock:
            if self._waiting:
                # The place is handed over, and never free for others in between.
                self._waiting.popleft().set()
            else:
                self._free += 1


#: Each export has its own threads, so that none waits for the end of another. All of them
#: together have the memory for these photos only.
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
