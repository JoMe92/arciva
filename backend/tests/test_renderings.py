"""Exports whose photos are rendered by other computers."""

from __future__ import annotations

import asyncio
from io import BytesIO

import pytest
import pytest_asyncio
from PIL import Image, ImageChops
from sqlalchemy import delete, select

from backend.app import models, schemas
from backend.app.services import export_jobs, helpers, leases, renderings
from backend.helper import tasks

from test_accounts import account, browser, owner  # noqa: F401
from test_fast_import import _raw
from test_helpers import _claim, _until, connect, load, run  # noqa: F401
from test_image_pipeline import USER_ID, _jpeg, add_photo  # noqa: F401

LOOK = {"quick_fix": {"exposure": {"exposure": 0.5}}}


@pytest_asyncio.fixture(autouse=True)
async def tidy(app, monkeypatch, TestSessionLocal):
    for module in (export_jobs, renderings):
        monkeypatch.setattr(module, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(renderings, "LOOK_SECONDS", 0.05)
    from backend.app.routers import helper_work

    monkeypatch.setattr(helper_work, "WAIT_SECONDS", 0)
    yield
    async with TestSessionLocal() as db:
        tables = (models.Rendering, models.Lease, models.WorkTrouble, models.WorkDay)
        for table in (*tables, models.HelperWork, models.Helper):
            await db.execute(delete(table))
        await db.commit()


@pytest.fixture
def export(add_photo, TestSessionLocal):  # noqa: F811
    """Prepares an export of a few photos, without running it."""

    async def _export(*photos: bytes, **settings) -> models.ExportJob:
        ids = []
        for number, data in enumerate(photos):
            name = f"p{number}.{'jpg' if data[:2] == bytes([255, 216]) else 'DNG'}"
            asset = await add_photo(data, name)
            ids.append(asset.id)
            async with TestSessionLocal() as db:
                state = await db.scalar(
                    select(models.MetadataState)
                    .join(models.ProjectAsset)
                    .where(models.ProjectAsset.asset_id == asset.id)
                )
                state.edits = LOOK
                await db.commit()
        async with TestSessionLocal() as db:
            job = models.ExportJob(
                user_id=USER_ID,
                project_id=add_photo.project_id,
                photo_ids=[str(one) for one in ids],
                settings=schemas.ExportJobSettings(**settings).model_dump(mode="json"),
                status=models.ExportJobStatus.QUEUED,
            )
            db.add(job)
            await db.commit()
        return job

    return _export


async def _is_empty(TestSessionLocal) -> bool:
    async with TestSessionLocal() as db:
        tables = (models.Rendering, models.Lease, models.WorkTrouble)
        return not any([(await db.scalars(select(one))).all() for one in tables])


def _picture(job: models.ExportJob) -> Image.Image:
    path = renderings.PosixStorage.from_env().path_from_key(job.artifact_path)
    return Image.open(BytesIO(path.read_bytes())).convert("RGB")


@pytest.mark.asyncio
@pytest.mark.parametrize("output", ["JPEG", "TIFF"])
async def test_a_helper_renders_the_same_photo(
    run, export, load, output, TestSessionLocal  # noqa: F811
):
    here = await export(_raw(0.41), output_format=output)
    await export_jobs.process_export_job(here.id)
    async with run() as helper:
        await _until(lambda: _covered(TestSessionLocal))
        there = await export(_raw(0.41), output_format=output)
        await export_jobs.process_export_job(there.id)
        await _until(lambda: helper.status.done == 1)
    jobs = [await load(models.ExportJob, one.id) for one in (here, there)]
    assert [one.status.value for one in jobs] == ["completed"] * 2, jobs[1]
    first, second = map(_picture, jobs)
    assert ImageChops.difference(first, second).getbbox() is None
    assert await _is_empty(TestSessionLocal)


async def _covered(TestSessionLocal) -> bool:
    async with TestSessionLocal() as db:
        return await helpers.is_covered(db, helpers.RENDER)


@pytest.mark.asyncio
async def test_the_server_renders_what_a_helper_cannot(
    run, export, load, TestSessionLocal  # noqa: F811
):
    def broken(*_):
        raise MemoryError("too large")

    work = {helpers.RENDER: tasks.Work(broken, 1)}
    async with run(work=work) as helper:
        await _until(lambda: _covered(TestSessionLocal))
        job = await export(_jpeg(), _jpeg(color=(9, 9, 200)))
        await export_jobs.process_export_job(job.id)
        await _until(lambda: helper.status.failed >= 1)
    job = await load(models.ExportJob, job.id)
    assert (job.status.value, job.exported_files) == ("completed", 2)
    assert await _is_empty(TestSessionLocal)


@pytest.mark.asyncio
async def test_a_helper_disappears(
    connect, export, load, TestSessionLocal, monkeypatch  # noqa: F811
):
    client = await connect()
    # It has asked once, so it counts as there.
    assert (await _claim(client, helpers.RENDER))["work"] is None
    job = await export(_jpeg())
    running = asyncio.create_task(export_jobs.process_export_job(job.id))
    claimed = {}

    async def has_claimed():
        claimed.update(await _claim(client, helpers.RENDER))
        return claimed["work"]

    await _until(has_claimed)
    assert not running.done()
    details = claimed["work"]["details"]
    assert details["settings"]["creation"] is None
    async with TestSessionLocal() as db:
        await db.execute(
            models.Lease.__table__.update().values(expires_at=leases.now())
        )
        await db.execute(models.Helper.__table__.update().values(last_seen_at=None))
        await db.commit()
    await asyncio.wait_for(running, 20)
    assert (await load(models.ExportJob, job.id)).status.value == "completed"
    # What it still sends is not taken.
    url = f"/v1/helper/work/{claimed['work']['id']}/files/result"
    assert (await client.put(url, content=b"late")).status_code == 409


@pytest.mark.asyncio
async def test_only_pictures_come_back(connect, export, load, TestSessionLocal):  # noqa
    client = await connect()
    await _claim(client, helpers.RENDER)
    job = await export(_jpeg())
    running = asyncio.create_task(export_jobs.process_export_job(job.id))
    found = {}

    async def has_claimed():
        found.update(await _claim(client, helpers.RENDER))
        return found["work"]

    await _until(has_claimed)
    base = f"/v1/helper/work/{found['work']['id']}"
    await client.put(f"{base}/files/result", content=b"<script>")
    body = {"state": "done", "answer": {}}
    answer = await client.post(f"{base}/finish", json=body)
    assert answer.json() == {"stored": False}
    await asyncio.wait_for(running, 20)
    job = await load(models.ExportJob, job.id)
    assert _picture(job).size == (600, 400)


@pytest.mark.asyncio
async def test_a_cancelled_export_leaves_nothing(
    connect, export, load, TestSessionLocal  # noqa: F811
):
    client = await connect()
    await _claim(client, helpers.RENDER)
    job = await export(_jpeg(), _jpeg(color=(1, 2, 3)))
    running = asyncio.create_task(export_jobs.process_export_job(job.id))
    found = {}

    async def has_claimed():
        found.update(await _claim(client, helpers.RENDER))
        return found["work"]

    await _until(has_claimed)
    async with TestSessionLocal() as db:
        await db.execute(
            models.ExportJob.__table__.update()
            .where(models.ExportJob.id == job.id)
            .values(status=models.ExportJobStatus.CANCELLED)
        )
        await db.commit()
    await asyncio.wait_for(running, 20)
    assert await _is_empty(TestSessionLocal)
    url = f"/v1/helper/work/{found['work']['id']}/renew"
    assert (await client.post(url)).status_code == 409


@pytest.mark.asyncio
async def test_exports_go_on_after_a_restart(
    export, load, TestSessionLocal  # noqa: F811
):
    job = await export(_jpeg())
    twice = await export(_jpeg())
    async with TestSessionLocal() as db:
        for one in (job, twice):
            row = await db.get(models.ExportJob, one.id)
            row.status = models.ExportJobStatus.RUNNING
        row.error_message = export_jobs._SECOND_TRY
        await db.commit()
    await export_jobs.continue_unfinished()
    job, twice = [await load(models.ExportJob, one.id) for one in (job, twice)]
    assert (job.status.value, job.error_message) == ("completed", None)
    assert twice.status.value == "failed" and "ended twice" in twice.error_message
