"""For programs that run several loops at the same time until somebody ends them."""

from __future__ import annotations

import asyncio
from collections.abc import Coroutine, Iterator
from contextlib import contextmanager
from typing import Any


async def together(*loops: Coroutine[Any, Any, None]) -> None:
    """Runs all until one of them fails, and then ends the others. Raises their problems
    as a group.

    Not `asyncio.TaskGroup`: before Python 3.13, whoever waits for it does not notice being
    cancelled if a loop fails at the same moment, and tries again instead of ending. It
    also counts as cancelled for ever once a loop has failed.
    """
    tasks = [asyncio.create_task(loop) for loop in loops]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_EXCEPTION)
    finally:
        for task in tasks:
            task.cancel()
        results = await asyncio.gather(*tasks, return_exceptions=True)
    problems = [
        result
        for result in results
        if isinstance(result, BaseException)
        and not isinstance(result, asyncio.CancelledError)
    ]
    if problems:
        raise BaseExceptionGroup("a loop has failed", problems)


def problems_of(group: BaseExceptionGroup) -> list[BaseException]:
    """Why the loops have ended, also those of groups in the group.

    Not `except*`, which would only make another group of what is raised in it.
    """
    problems: list[BaseException] = []
    left: list[BaseException] = [group]
    while left:
        problem = left.pop()
        if isinstance(problem, BaseExceptionGroup):
            left.extend(problem.exceptions)
        else:
            problems.append(problem)
    return problems


@contextmanager
def cancellation_first() -> Iterator[None]:
    """Around requests of loops that try again after an error.

    A request that breaks while somebody ends its task may only raise its own error. The
    loop would take that for a bad line, and go on.
    """
    try:
        yield
    except Exception:
        task = asyncio.current_task()
        if task and task.cancelling():
            raise asyncio.CancelledError from None
        raise
