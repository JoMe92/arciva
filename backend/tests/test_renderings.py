"""Exports whose photos are rendered by other computers."""

from __future__ import annotations

import asyncio
from io import BytesIO
from uuid import UUID, uuid4

import numpy as np
import pytest
import pytest_asyncio
from PIL import Image, ImageChops
from sqlalchemy import delete, select

from backend.app import models, schemas
from backend.app.services import export_jobs, helpers, leases, lookup_tables
from backend.app.services import renderings, shared_work
from backend.helper import tasks

from test_accounts import account, browser, owner  # noqa: F401
from test_fast_import import _raw
from test_helpers import _claim, _until, connect, load  # noqa: F401
from test_helpers import only_own_work, run  # noqa: F401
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

    async def _export(*photos: bytes, edits=LOOK, **settings) -> models.ExportJob:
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
                state.edits = edits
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
        await _until(lambda: _has_rendered(helper))
    jobs = [await load(models.ExportJob, one.id) for one in (here, there)]
    assert [one.status.value for one in jobs] == ["completed"] * 2, jobs[1]
    first, second = map(_picture, jobs)
    assert ImageChops.difference(first, second).getbbox() is None
    assert await _is_empty(TestSessionLocal)


@pytest.mark.asyncio
async def test_a_helper_gets_the_lookup_table(
    run, export, load, TestSessionLocal  # noqa: F811
):
    storage = renderings.PosixStorage.from_env()
    # All colors become this one.
    table = np.tile(np.float32([0.2, 0.4, 0.6]), 8).astype("<f4").tobytes()
    content = lookup_tables.store(storage, table)
    edits = {"quick_fix": {"lut": {"externalId": content, "name": "Blue"}}}

    def render(folder, details):
        # Another computer does not have the files of the server.
        storage.lookup_table(content).unlink()
        return tasks.render(folder, details)

    async with run(work={helpers.RENDER: tasks.Work(render, 1)}) as helper:
        await _until(lambda: _covered(TestSessionLocal))
        job = await export(_raw(0.43), edits=edits)
        await export_jobs.process_export_job(job.id)
        await _until(lambda: _has_rendered(helper))
        assert helper.status.failed == 0
    job = await load(models.ExportJob, job.id)
    assert job.status.value == "completed", job.error_message
    middle = _picture(job).resize((1, 1)).getpixel((0, 0))
    assert middle == pytest.approx((51, 102, 153), abs=3)


def _has_rendered(helper) -> bool:
    # It also develops the photo, so the number of finished tasks says nothing.
    return any(path.endswith("/files/result") for path in helper.server.requests)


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


@pytest.mark.asyncio
@pytest.mark.parametrize("is_reserved", [False, True], ids=["missing", "reserved"])
async def test_the_server_says_what_is_wrong_without_the_file(
    export, TestSessionLocal, is_reserved
):
    job = await export(_jpeg())
    async with TestSessionLocal() as db:
        photo = await db.get_one(models.Asset, UUID(job.photo_ids[0]))
        row = models.Rendering(
            job_id=job.id,
            asset_id=photo.id,
            number=0,
            details={"edited": str(photo.id), "images": [], "table": None},
            target="unused",
            state=renderings.WAITING,
        )
        db.add(row)
        await db.commit()
        held = leases.Held(uuid4(), helpers.RENDER, row.id, None, {})
        path = renderings.PosixStorage.from_env().place_of(photo.storage_uri)
        path.write_bytes(b"") if is_reserved else path.unlink()
        assert await shared_work._render_task(db, held) is None
        # Otherwise, helpers would get it again and again.
        trouble = await db.get_one(models.WorkTrouble, (helpers.RENDER, row.id))
        assert trouble.tries == leases.MOST_HELPERS
