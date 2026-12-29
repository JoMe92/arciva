"""Stops work for a request once nobody waits for the answer."""

from __future__ import annotations

import asyncio
from collections.abc import Coroutine
from typing import Any, TypeVar

from fastapi import HTTPException, Request

T = TypeVar("T")

_LOOK_SECONDS = 0.25


async def _leaves(request: Request) -> None:
    while not await request.is_disconnected():
        await asyncio.sleep(_LOOK_SECONDS)


async def unless_left(request: Request, work: Coroutine[Any, Any, T]) -> T:
    """The result of `work`, which is cancelled when the client ends the request.

    The body of the request has to be read before.
    """
    task = asyncio.ensure_future(work)
    leaving = asyncio.ensure_future(_leaves(request))
    try:
        await asyncio.wait({task, leaving}, return_when=asyncio.FIRST_COMPLETED)
        if not task.done():
            # Only the log sees this answer.
            raise HTTPException(499, "The request was cancelled.")
        return task.result()
    finally:
        task.cancel()
        leaving.cancel()
        # Neither may be left behind without somebody who takes its error.
        await asyncio.gather(task, leaving, return_exceptions=True)
