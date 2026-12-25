"""For programs whose loops run in an `asyncio.TaskGroup`."""

from __future__ import annotations

import asyncio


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


def end_if_cancelled() -> None:
    """For whoever goes on after an error. Raises ``CancelledError`` if somebody has ended
    the program meanwhile.

    A request that breaks at that moment only raises its own error. Before Python 3.13,
    a group with such a request also forgets that it was cancelled.
    """
    task = asyncio.current_task()
    if task and task.cancelling():
        raise asyncio.CancelledError
