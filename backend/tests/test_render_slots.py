"""Exports and galleries wait for each other."""

import asyncio
import threading
import time
import uuid
from types import SimpleNamespace

import pytest

from backend.app.services import export_jobs, render_slots
from backend.tests.test_image_pipeline import (  # noqa: F401  fixture
    _jpeg,
    add_photo,
)


@pytest.mark.asyncio
async def test_no_account_keeps_the_others_waiting():
    mine, others = uuid.uuid4(), [uuid.uuid4() for _ in range(3)]
    running, order = [], []
    leave = asyncio.Event()

    async def work(user):
        async with render_slots.slot(user):
            running.append(user)
            order.append(user)
            await leave.wait()
            running.remove(user)

    tasks = [asyncio.create_task(work(mine)) for _ in range(5)]
    tasks += [asyncio.create_task(work(user)) for user in others]
    await asyncio.sleep(0.05)
    assert running.count(mine) == render_slots.AT_ONCE_PER_ACCOUNT
    assert len(running) == render_slots.AT_ONCE
    assert not render_slots.is_full(mine)

    # Who gives up while waiting leaves no gap, and neither do those that fail.
    tasks[4].cancel()
    leave.set()
    await asyncio.gather(*tasks, return_exceptions=True)
    assert (order.count(mine), len(order)) == (4, 7)
    assert not (render_slots._running or render_slots._present or render_slots._waiting)


async def _export(client, photos) -> None:
    body = {"photo_ids": [str(photo.id) for photo in photos], "settings": {}}
    job = (await client.post("/v1/export-jobs", json=body)).json()
    done = (await client.get(f"/v1/export-jobs/{job['id']}")).json()
    assert done["status"] == "completed", done["error_message"]


async def _gallery(client, photos) -> None:
    body = {"photo_ids": [str(photo.id) for photo in photos], "title": "Norway"}
    gallery = await client.post("/v1/galleries", json=body)
    assert gallery.status_code == 201, gallery.text


@pytest.mark.asyncio
@pytest.mark.parametrize("make", [_export, _gallery])
async def test_photos_are_rendered_without_a_connection(
    client, add_photo, monkeypatch, TestSessionLocal, make  # noqa: F811
):
    """There are few of them for all requests, and an export can take hours."""
    pool = TestSessionLocal.kw["bind"].pool
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    render = export_jobs.render_image
    others, kept = pool.checkedout(), []

    def _render(*args):
        # The photo before this one is still being noted.
        until = time.monotonic() + 5
        while pool.checkedout() > others and time.monotonic() < until:
            time.sleep(0.01)
        kept.append(pool.checkedout() - others)
        return render(*args)

    monkeypatch.setattr(export_jobs, "render_image", _render)
    # One after the other, so that the last ones follow a photo that is done.
    monkeypatch.setattr(render_slots, "one_photo", render_slots.FairLimit(1))
    await make(client, photos)
    assert len(kept) == 3 and max(kept) <= 0


@pytest.mark.asyncio
async def test_all_exports_share_the_memory(
    client, add_photo, monkeypatch  # noqa: F811
):
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    render = export_jobs.render_image
    running, most = [], []

    def _render(*args):
        running.append(None)
        most.append(len(running))
        time.sleep(0.05)
        try:
            return render(*args)
        finally:
            running.pop()

    monkeypatch.setattr(export_jobs, "render_image", _render)
    monkeypatch.setattr(render_slots, "one_photo", render_slots.FairLimit(1))
    await asyncio.gather(*(_export(client, photos) for _ in range(2)))
    assert most == [1] * 6


def test_the_longest_waiting_photo_is_next():
    limit, order = render_slots.FairLimit(1), []

    def small_export():
        with limit.reserve():
            order.append("small")

    thread = threading.Thread(target=small_export)
    with limit.reserve():
        thread.start()
        while not limit._waiting:
            time.sleep(0.001)
    with limit.reserve():
        order.append("large")
    thread.join()
    assert order == ["small", "large"]


@pytest.mark.asyncio
async def test_too_many_exports_are_refused(
    client, add_photo, monkeypatch  # noqa: F811
):
    asset = await add_photo(_jpeg())
    monkeypatch.setattr(render_slots, "MAX_PER_ACCOUNT", 0)
    photos = {"photo_ids": [str(asset.id)]}
    answers = [
        await client.post("/v1/export-jobs", json={**photos, "settings": {}}),
        await client.post("/v1/galleries", json={**photos, "title": "Norway"}),
    ]
    assert [answer.status_code for answer in answers] == [409, 409]


@pytest.mark.asyncio
async def test_exports_leave_space_on_the_disk(
    client, add_photo, monkeypatch  # noqa: F811
):
    asset = await add_photo(_jpeg())
    monkeypatch.setattr(
        export_jobs.shutil, "disk_usage", lambda _: SimpleNamespace(free=10**8)
    )
    # Named twice, but exported once.
    body = {"photo_ids": [str(asset.id)] * 2, "settings": {}}
    job = (await client.post("/v1/export-jobs", json=body)).json()
    assert job["total_photos"] == 1
    done = (await client.get(f"/v1/export-jobs/{job['id']}")).json()
    assert done["status"] == "failed"
    assert done["error_message"] == "The disk of the server is full."


@pytest.mark.asyncio
async def test_zoom_has_priority_but_the_next_export_gets_a_turn() -> None:
    limit = render_slots.FairLimit(1)
    order: list[int] = []

    async def work(index: int) -> None:
        await limit.run(lambda: order.append(index), visible=index > 0)

    with limit.reserve():
        tasks = [asyncio.create_task(work(index)) for index in range(6)]
        await asyncio.sleep(0)
        assert not order
        assert len(limit._waiting) == 1 and len(limit._visible) == 5
    await asyncio.gather(*tasks)
    assert order == [1, 2, 3, 0, 4, 5]


@pytest.mark.asyncio
async def test_render_memory_is_reserved_before_starting_work() -> None:
    limit = render_slots.FairLimit(3, budget=100)
    started, release = asyncio.Event(), threading.Event()
    loop = asyncio.get_running_loop()

    def hold() -> None:
        loop.call_soon_threadsafe(started.set)
        release.wait()

    first = asyncio.create_task(limit.run(hold, size=75))
    try:
        await started.wait()
        assert await limit.run(lambda: 42, size=25) == 42
        queued = asyncio.create_task(limit.run(lambda: pytest.fail("ran"), size=26))
        await asyncio.sleep(0)
        assert len(limit._waiting) == 1
        queued.cancel()
        with pytest.raises(asyncio.CancelledError):
            await queued
        # The caller can give up before the native thread has returned.
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first
        assert not limit._waiting and limit._bytes == 25
    finally:
        release.set()
    # A job too big for the budget can run by itself. Failure returns its turn.
    with pytest.raises(ValueError):
        await limit.run(lambda: int("bad"), size=120)
    assert limit._bytes == 100 and limit._free == 3


@pytest.mark.asyncio
async def test_a_turn_cancelled_on_handover_is_returned() -> None:
    limit = render_slots.FairLimit(1)
    with limit.reserve():
        task = asyncio.create_task(limit.run(lambda: pytest.fail("ran"), visible=True))
        await asyncio.sleep(0)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert limit._free == 1 and limit._bytes == limit.budget
