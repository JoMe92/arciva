import asyncio
import sqlite3
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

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


@pytest.mark.asyncio
async def test_recovery_reads_one_batch_at_a_time(
    local_jobs: local.LocalJobs,
    TestSessionLocal: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(local, "RECOVERY_BATCH", 2)
    local_jobs._concurrency = 1
    now = datetime.now(timezone.utc)
    me = uuid.UUID("12345678-1234-5678-1234-567812345678")
    other = uuid.uuid4()
    ids = sorted(uuid.uuid4() for _ in range(6))
    async with TestSessionLocal() as db:
        db.add(
            models.User(id=other, email=f"{other}@example.com", password_hash="mock")
        )
        await db.flush()
        for n in reversed(range(6)):
            db.add(
                models.Asset(
                    id=ids[n],
                    user_id=me if n % 2 else other,
                    original_filename="test.jpg",
                    size_bytes=1,
                    mime="image/jpeg",
                    status=(
                        models.AssetStatus.PROCESSING
                        if n == 1
                        else models.AssetStatus.QUEUED
                    ),
                    queued_at=None if n < 3 else now,
                    trashed_at=now if n == 2 else None,
                )
            )
        await db.commit()

    processed = []
    read = AsyncMock(wraps=worker.waiting_batch)
    monkeypatch.setattr(worker, "waiting_batch", read)

    async def work(_ctx: dict, photo: str) -> None:
        processed.append(photo)
        if photo == str(ids[0]):
            assert read.await_count == 1
            assert len(local_jobs._imports) == 2
            # One running duplicate, one waiting duplicate and a new upload.
            for name in (photo, str(ids[1]), "new"):
                await local_jobs.enqueue_job("ingest_asset", name)
            await local_jobs.enqueue_job("ingest_asset", "interactive", first=True)
        if photo in ("new", "interactive"):
            return
        async with TestSessionLocal() as db:
            stored = await db.get(
                models.Asset,
                uuid.UUID(photo),
                execution_options={"include_deleted": True},
            )
            stored.status = models.AssetStatus.READY
            await db.commit()

    local_jobs._functions["ingest_asset"] = work
    await local_jobs.start()
    try:
        assert not read.called
        await asyncio.wait_for(local_jobs.join(), 30)
        assert processed == [
            str(ids[0]),
            "interactive",
            str(ids[1]),
            "new",
            *map(str, ids[2:]),
        ]
        assert [call.args[1] for call in read.await_args_list] == [2] * 4
        assert not local_jobs._imports
        # A stale delivery after completion must not start a second decode.
        result = await worker.ingest_asset(local_jobs._context, str(ids[0]))
        assert result == {"skipped": "already processed"}
    finally:
        await local_jobs.stop()


@pytest.mark.asyncio
async def test_stop_cancels_recovery_and_the_next_start_resumes(
    local_jobs: local.LocalJobs, monkeypatch: pytest.MonkeyPatch
) -> None:
    reading = asyncio.Event()
    cancelled = asyncio.Event()
    photo = uuid.uuid4()

    async def page(
        after: worker.WaitingPhoto | None, limit: int
    ) -> list[worker.WaitingPhoto]:
        assert after is None
        if not reading.is_set():
            reading.set()
            try:
                await asyncio.Future()
            finally:
                cancelled.set()
        return [(None, photo)]

    monkeypatch.setattr(worker, "waiting_batch", page)
    ingest = AsyncMock()
    local_jobs._functions["ingest_asset"] = ingest
    await local_jobs.start()
    await asyncio.wait_for(reading.wait(), 10)
    await local_jobs.stop()
    assert cancelled.is_set()
    await asyncio.wait_for(local_jobs.join(), 10)
    await local_jobs.start()
    await asyncio.wait_for(local_jobs.join(), 10)
    await local_jobs.stop()
    ingest.assert_awaited_once_with(local_jobs._context, str(photo))


@pytest.mark.asyncio
@pytest.mark.parametrize("concurrency", [0, 5])
async def test_imports_always_share_render_capacity(
    monkeypatch: pytest.MonkeyPatch, concurrency: int
) -> None:
    monkeypatch.setattr(worker.SETTINGS, "worker_concurrency", concurrency)
    run = AsyncMock(return_value="rendered")
    monkeypatch.setattr(worker.render_slots.one_photo, "run", run)
    assert await worker._process_photo_async(b"test") == "rendered"
    run.assert_awaited_once()


@pytest.mark.asyncio
async def test_interactive_retry_promotes_a_waiting_import_only_once(
    local_jobs: local.LocalJobs,
) -> None:
    local_jobs._concurrency = 1
    processed = []

    async def work(_ctx: dict, photo: str) -> None:
        processed.append(photo)

    local_jobs._functions["ingest_asset"] = work
    await local_jobs.enqueue_job("ingest_asset", "ordinary")
    await local_jobs.enqueue_job("ingest_asset", "retry")
    await local_jobs.enqueue_job("ingest_asset", "retry", first=True)
    await local_jobs.enqueue_job("ingest_asset", "second", first=True)
    await local_jobs.enqueue_job("ingest_asset", "retry", first=True)
    await local_jobs.start()
    try:
        await asyncio.wait_for(local_jobs.join(), 10)
        assert processed == ["retry", "second", "ordinary"]
    finally:
        await local_jobs.stop()
