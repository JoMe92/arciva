"""Exports and galleries wait for each other."""

import asyncio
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
    assert done["error_message"] == "The server has too little free space."
