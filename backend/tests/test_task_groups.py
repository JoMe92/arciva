"""Loops that run together until one fails or somebody ends all of them."""

from __future__ import annotations

import asyncio

import pytest

from backend.app.task_groups import cancellation_first, problems_of, together


@pytest.mark.asyncio
async def test_a_loop_that_fails_ends_the_others():
    ended = asyncio.Event()

    async def goes_on():
        try:
            await asyncio.sleep(60)
        finally:
            ended.set()

    async def fails():
        await asyncio.sleep(0)
        raise ValueError("no")

    for _ in range(2):
        ended.clear()
        with pytest.raises(BaseExceptionGroup) as found:
            await together(goes_on(), fails())
        assert [type(problem) for problem in problems_of(found.value)] == [ValueError]
        assert ended.is_set()
        # Otherwise the next request that breaks would end the program.
        assert not asyncio.current_task().cancelling()


@pytest.mark.asyncio
@pytest.mark.parametrize("steps", range(8))
async def test_ends_also_if_a_loop_fails_at_the_same_moment(steps):
    breaks = asyncio.Event()

    async def fails_once():
        await breaks.wait()
        breaks.clear()
        raise ConnectionError("cut")

    async def tries_again():
        while True:
            try:
                await together(fails_once(), asyncio.sleep(60))
            except BaseExceptionGroup:
                continue

    program = asyncio.create_task(tries_again())
    await asyncio.sleep(0.01)
    breaks.set()
    for _ in range(steps):
        await asyncio.sleep(0)
    program.cancel()
    await asyncio.wait({program}, timeout=5)
    ended = program.cancelled()
    program.cancel()
    assert ended


@pytest.mark.asyncio
async def test_a_request_that_breaks_while_its_task_ends():
    async def asks():
        while True:
            try:
                with cancellation_first():
                    try:
                        await asyncio.sleep(60)
                    except asyncio.CancelledError:
                        raise ConnectionError("cut") from None
            except ConnectionError:
                continue

    task = asyncio.create_task(asks())
    await asyncio.sleep(0.01)
    task.cancel()
    await asyncio.wait({task}, timeout=5)
    assert task.cancelled()

    with pytest.raises(ConnectionError):
        with cancellation_first():
            raise ConnectionError("cut")
