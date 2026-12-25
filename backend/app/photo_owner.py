"""Whose photo the running code works on.

`exiftool.py` and `decoding/` read files that anybody can prepare, in processes that are
locked in. Code from such a file cannot send anything away. But it could keep the photos
that the process reads afterwards, and put them into the answer for the next file of
whoever prepared it. So each process serves only one account.
"""

from __future__ import annotations

from collections.abc import Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar, copy_context
from functools import partial
from typing import Any, ParamSpec, TypeVar
from uuid import UUID

_P = ParamSpec("_P")
_R = TypeVar("_R")

_owner: ContextVar[UUID | None] = ContextVar("photo_owner", default=None)


def current() -> UUID | None:
    """None if nobody said it. A process then ends after the photo."""
    return _owner.get()


def begin(user_id: UUID) -> None:
    """For the rest of a request or job."""
    _owner.set(user_id)


@contextmanager
def photos_of(user_id: UUID | None) -> Iterator[None]:
    before = _owner.set(user_id)
    try:
        yield
    finally:
        _owner.reset(before)


def noted(details: dict[str, Any], owner: UUID | None = None) -> dict[str, Any]:
    """For another computer that shall do the work."""
    owner = owner or current()
    return {**details, "owner": str(owner)} if owner else details


def for_thread(function: Callable[_P, _R]) -> Callable[_P, _R]:
    """The function for `run_in_executor`, which forgets the owner otherwise."""
    return partial(copy_context().run, function)
