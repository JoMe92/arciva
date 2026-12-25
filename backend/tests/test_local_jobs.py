import asyncio
import sqlite3
import uuid

import pytest

from backend.app import models
from backend.app.services import jobs, original_places
from backend.worker import local, worker

from test_image_pipeline import _jpeg, add_photo  # noqa: F401


@pytest.fixture
def local_jobs(client, TestSessionLocal, monkeypatch):
    async def no_startup(_ctx):
        return None

    monkeypatch.setattr(worker, "startup", no_startup)
    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    queue = local.LocalJobs(2)
    jobs.use_local_queue(queue)
    yield queue
    jobs.use_local_queue(None)


@pytest.mark.asyncio
async def test_upload_is_processed_without_redis(client, local_jobs):
    await local_jobs.start()
    data = _jpeg((640, 360), (10, 200, 77))
    body = {"filename": "p.jpg", "size_bytes": len(data), "mime": "image/jpeg"}
    start = (await client.post("/v1/uploads/init", json=body)).json()
    headers = {"X-Upload-Token": start["upload_token"]}
    url = f"/v1/uploads/{start['asset_id']}"
    assert (await client.put(url, content=data, headers=headers)).is_success
    response = await client.post("/v1/uploads/complete", json=start)
    assert response.is_success, response.text
    await local_jobs.join()
    await local_jobs.stop()
    detail = (await client.get(f"/v1/assets/{start['asset_id']}")).json()
    assert (detail["status"], detail["width"]) == ("READY", 640)


@pytest.mark.asyncio
async def test_a_panic_does_not_stop_the_queue(client, local_jobs, monkeypatch):
    class Panic(BaseException):
        """Like that of native code, which is no `Exception`."""

    done = []

    async def work(_ctx, name):
        if name == "broken":
            raise Panic
        done.append(name)

    monkeypatch.setitem(local_jobs._functions, "ingest_asset", work)
    await local_jobs.start()
    # More than there are workers.
    for name in ("broken", "broken", "broken", "good"):
        await local_jobs.enqueue_job("ingest_asset", name)
    await asyncio.wait_for(local_jobs.join(), 10)
    await local_jobs.stop()
    assert done[-1:] == ["good"]


@pytest.mark.asyncio
async def test_a_job_can_wait(client, local_jobs, monkeypatch):
    done = []

    async def work(_ctx, name):
        done.append(name)

    monkeypatch.setitem(local_jobs._functions, "create_missing_previews", work)
    await local_jobs.start()
    await local_jobs.enqueue_job("create_missing_previews", "soon", _defer_by=0.2)
    await local_jobs.enqueue_job("create_missing_previews", "tomorrow", _defer_by=9e4)
    await local_jobs.enqueue_job("create_missing_previews", None)
    for _ in range(100):
        if len(done) > 1:
            break
        await asyncio.sleep(0.1)
    await asyncio.wait_for(local_jobs.stop(), 10)
    assert done == [None, "soon"]


@pytest.mark.asyncio
async def test_photo_without_pixels_fails_alone(
    client, local_jobs, add_photo, TestSessionLocal  # noqa: F811
):
    broken = await add_photo(b"P6 0 0 255\n", "a.ppm", imported=False)
    good = await add_photo(_jpeg((646, 360), (3, 22, 177)), imported=False)
    await local_jobs.start()
    await asyncio.wait_for(local_jobs.join(), 60)
    await local_jobs.stop()
    async with TestSessionLocal() as db:
        assert (await db.get(models.Asset, good.id)).status == models.AssetStatus.READY
        assert (await db.get(models.Asset, broken.id)).width is None


@pytest.mark.asyncio
async def test_photo_that_waits_for_its_name_lets_others_write(
    client,
    local_jobs,
    add_photo,  # noqa: F811
    TestSessionLocal,
    test_settings,
    monkeypatch,
):
    waits = asyncio.Event()

    class Names(asyncio.Lock):
        async def acquire(self):
            waits.set()
            return await super().acquire()

    names = Names()
    monkeypatch.setattr(original_places, "_choosing", names)
    asset = await add_photo(_jpeg((648, 360), (3, 24, 177)), imported=False)
    async with names:
        # Another photo chooses its name now, and wants to note it.
        waits.clear()
        await local_jobs.start()
        await asyncio.wait_for(waits.wait(), 60)
        other = sqlite3.connect(test_settings.app_db_path, timeout=1)
        try:
            other.execute("BEGIN IMMEDIATE")
        finally:
            other.close()
    await asyncio.wait_for(local_jobs.join(), 60)
    await local_jobs.stop()
    async with TestSessionLocal() as db:
        stored = await db.get(models.Asset, asset.id)
        assert stored.status == models.AssetStatus.READY


@pytest.mark.asyncio
async def test_photo_does_not_wait_for_ever_after_an_error_of_the_database(
    client, local_jobs, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    async def refused(db, *_args):
        db.add(models.ProjectAsset())
        await db.flush()

    monkeypatch.setattr(original_places, "store_new", refused)
    asset = await add_photo(_jpeg((650, 360), (3, 26, 177)), imported=False)
    await local_jobs.start()
    await asyncio.wait_for(local_jobs.join(), 60)
    await local_jobs.stop()
    async with TestSessionLocal() as db:
        stored = await db.get(models.Asset, asset.id)
        assert stored.status == models.AssetStatus.ERROR
        assert stored.last_error.startswith("IntegrityError")


@pytest.mark.asyncio
async def test_new_start_continues(
    client, local_jobs, add_photo, TestSessionLocal  # noqa: F811
):
    # Waited when the program ended.
    asset = await add_photo(_jpeg((644, 360), (3, 20, 177)), imported=False)
    await local_jobs.start()
    await local_jobs.join()
    await local_jobs.stop()
    async with TestSessionLocal() as db:
        stored = await db.get(models.Asset, asset.id)
        assert stored.status == models.AssetStatus.READY


@pytest.mark.asyncio
async def test_endless_work_ends_with_the_program(client, local_jobs, monkeypatch):
    async def startup(ctx):
        for name in ("analysis", "vectors"):
            ctx[name] = asyncio.create_task(asyncio.sleep(3600))

    monkeypatch.setattr(worker, "startup", startup)
    await local_jobs.start()
    await local_jobs.stop()
    assert local_jobs._context["analysis"].cancelled()
    assert local_jobs._context["vectors"].cancelled()


@pytest.mark.asyncio
async def test_broken_job_does_not_stop_the_others(client, local_jobs, monkeypatch):
    done = []

    async def job(_ctx, name):
        if name == "bad":
            raise RuntimeError("bad")
        done.append(name)

    local_jobs._functions["job"] = job
    await local_jobs.start()
    for name in ("bad", "bad", "bad", "good"):
        await jobs.enqueue("job", name)
    await local_jobs.join()
    await local_jobs.stop()
    assert done == ["good"]
    with pytest.raises(ValueError):
        await jobs.enqueue(f"unknown-{uuid.uuid4()}")


@pytest.mark.asyncio
async def test_a_task_somebody_waits_for_overtakes_the_others():
    order = []

    async def job(_ctx, name):
        order.append(name)

    queue = local.LocalJobs(concurrency=1)
    queue._functions["job"] = job
    for name in ("import 1", "import 2"):
        await queue.enqueue_job("job", name)
    for name in ("merge 1", "merge 2"):
        await queue.enqueue_job("job", name, first=True)
    work = asyncio.create_task(queue._work())
    await queue.join()
    work.cancel()
    assert order == ["merge 1", "merge 2", "import 1", "import 2"]
