import asyncio
import shutil
import uuid
from datetime import datetime, timedelta, timezone

import arciva_imaging
import pytest
from arq.constants import default_queue_name, job_key_prefix
from arq.jobs import DeserializationError, deserialize_job, serialize_job
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy import insert

from backend.app import models
from backend.app.native_module import (
    NATIVE_FOLDER,
    ensure_matching_build,
    source_stamp,
)
from backend.app.services import jobs
from backend.worker import worker

from test_image_pipeline import _jpeg, add_photo  # noqa: F401


class FakeRedis:
    def __init__(self) -> None:
        self.queue: list[bytes] = []
        self.reads: list[int] = []
        self.values: dict[str, bytes] = {}
        self.added: list[tuple[str, ...]] = []

    def store(self, function: str, *args: str) -> str:
        job_id = uuid.uuid4().hex
        self.queue.append(job_id.encode())
        self.values[job_key_prefix + job_id] = serialize_job(
            function, args, {}, 1, 0, serializer=jobs.pack
        )
        return job_id

    async def zrange(self, name, _start, _end):
        assert name == default_queue_name
        return self.queue

    async def mget(self, keys: list[bytes]) -> list[bytes | None]:
        self.reads.append(len(keys))
        return [self.values.get(key.decode()) for key in keys]

    async def exists(self, key):
        return int(key in self.values)

    async def enqueue_job(self, function, *args):
        self.added.append((function, *args))

    async def close(self):
        pass


@pytest.fixture
def copied_sources(tmp_path):
    shutil.copytree(NATIVE_FOLDER / "src", tmp_path / "src")
    shutil.copy(NATIVE_FOLDER / "Cargo.toml", tmp_path)
    return tmp_path


def test_module_carries_the_stamp_of_its_sources():
    assert arciva_imaging.SOURCE == source_stamp(NATIVE_FOLDER)


def test_binary_profile_data_has_no_line_endings(copied_sources):
    with (copied_sources / "src" / "fuji.bin").open("ab") as file:
        file.write(b"\r")
    assert arciva_imaging.SOURCE != source_stamp(copied_sources)


def test_module_from_other_sources_is_refused(copied_sources):
    ensure_matching_build(copied_sources)
    with (copied_sources / "src" / "lib.rs").open("a") as file:
        file.write("// changed\n")
    with pytest.raises(RuntimeError, match="Build it again"):
        ensure_matching_build(copied_sources)


def test_module_without_a_stamp_is_refused(copied_sources, monkeypatch):
    monkeypatch.delattr(arciva_imaging, "SOURCE")
    with pytest.raises(RuntimeError, match="Build it again"):
        ensure_matching_build(copied_sources)


def test_installation_without_sources_is_accepted(tmp_path, monkeypatch):
    monkeypatch.delattr(arciva_imaging, "SOURCE")
    ensure_matching_build(tmp_path)


@pytest.mark.asyncio
async def test_only_photos_without_a_job_are_queued_again():
    redis = FakeRedis()
    queued, expired, lost = (uuid.uuid4() for _ in range(3))
    redis.store("ingest_asset", str(queued))
    redis.store("index_photos")
    del redis.values[job_key_prefix + redis.store("ingest_asset", str(expired))]
    assert await jobs.enqueue_lost(redis, [queued, expired, lost]) == 2
    assert redis.added == [("ingest_asset", str(expired)), ("ingest_asset", str(lost))]


@pytest.mark.asyncio
async def test_pending_jobs_are_read_in_bounded_batches() -> None:
    redis = FakeRedis()
    photos = [uuid.uuid4() for _ in range(1025)]
    for photo in photos:
        redis.store("ingest_asset", str(photo))

    # These two jobs expired or became unreadable on either side of a batch.
    del redis.values[job_key_prefix + redis.queue[255].decode()]
    redis.values[job_key_prefix + redis.queue[256].decode()] = b"corrupt"
    assert await jobs.without_job(redis, []) == []
    assert redis.reads == []
    assert await jobs.without_job(redis, photos) == photos[255:257]
    assert redis.reads == [256, 256, 256, 256, 1]


@pytest.mark.asyncio
async def test_ingest_job_without_an_id_does_not_hide_later_jobs() -> None:
    redis = FakeRedis()
    redis.store("ingest_asset")
    queued, lost = uuid.uuid4(), uuid.uuid4()
    redis.store("ingest_asset", str(queued))
    assert await jobs.without_job(redis, [queued, lost]) == [lost]


@pytest.mark.asyncio
async def test_worker_start_queues_lost_photos(
    client, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    async def no_startup(_ctx):
        return None

    monkeypatch.setattr(worker, "startup", no_startup)
    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    asset = await add_photo(_jpeg((646, 360), (31, 20, 77)), imported=False)
    async with TestSessionLocal() as db:
        stored = await db.get(models.Asset, asset.id)
        stored.status = models.AssetStatus.PROCESSING
        stored.queued_at = datetime.now(timezone.utc)
        await db.commit()
    redis = FakeRedis()
    ctx = {"redis": redis}
    await worker.WorkerSettings.on_startup(ctx)
    # Beside the queue, in which it would wait for all other photos.
    assert not ctx["lost"].done()
    ctx["lost"].cancel()
    assert ("ingest_asset", str(asset.id)) in redis.added
    assert await worker.ingest_asset({"redis": redis}, str(asset.id))
    assert asset.id not in await worker.waiting_photos()


@pytest.mark.asyncio
async def test_regular_work_goes_on_after_an_error():
    turns = []
    again = asyncio.Event()

    async def work(name):
        turns.append(name)
        if len(turns) == 1:
            raise ValueError
        again.set()

    task = asyncio.create_task(worker._repeat(0, work, "statistics"))
    await asyncio.wait_for(again.wait(), 10)
    task.cancel()
    assert set(turns) == {"statistics"}


@pytest.mark.asyncio
async def test_photo_whose_job_reached_its_limit_is_no_longer_in_work(
    client, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    redis = FakeRedis()
    old = datetime.now(timezone.utc) - timedelta(hours=1)
    colors = {"lost": 31, "queued": 32, "running": 33}
    photos = {}
    for name, red in colors.items():
        asset = await add_photo(_jpeg((646, 360), (red, 90, 7)), imported=False)
        photos[name] = asset.id
        async with TestSessionLocal() as db:
            stored = await db.get(models.Asset, asset.id)
            stored.status = models.AssetStatus.PROCESSING
            stored.processing_started_at = old
            if name == "running":
                stored.processing_started_at = datetime.now(timezone.utc)
            await db.commit()
    redis.store("ingest_asset", str(photos["queued"]))

    await worker.give_up_lost({"redis": redis})

    async with TestSessionLocal() as db:
        states = {
            name: (await db.get(models.Asset, id_)).status
            for name, id_ in photos.items()
        }
    assert states == {
        "lost": models.AssetStatus.ERROR,
        "queued": models.AssetStatus.PROCESSING,
        "running": models.AssetStatus.PROCESSING,
    }
    # The user can try it again.
    assert (await worker.ingest_asset({}, str(photos["lost"]))).get("ok")


@pytest.mark.asyncio
async def test_error_of_the_database_is_noted(
    client, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    asset = await add_photo(_jpeg((646, 360), (34, 91, 8)), imported=False)

    async def fail(db, *_args, **_values):
        # The session refuses everything after this, until it is rolled back.
        await db.execute(insert(models.Derivative).values(asset_id=asset.id))

    with monkeypatch.context() as patch:
        patch.setattr(worker, "store_derivative", fail)
        assert "error" in await worker.ingest_asset({}, str(asset.id))
    async with TestSessionLocal() as db:
        stored = await db.get(models.Asset, asset.id)
        assert stored.status == models.AssetStatus.ERROR
        # Without the statement and its values.
        assert stored.last_error == "IntegrityError"
    assert (await worker.ingest_asset({}, str(asset.id))).get("ok")


@pytest.mark.asyncio
async def test_api_tells_whether_the_worker_runs(client, monkeypatch):
    redis = FakeRedis()
    connections = []

    async def connect(settings, **_serializers):
        connections.append(settings.conn_retries)
        return redis

    monkeypatch.setattr(jobs, "create_pool", connect)
    assert (await client.get("/v1/processing")).json()["running"] is False
    redis.values[jobs.WORKER_SIGN_KEY] = b"here"
    assert (await client.get("/v1/processing")).json()["running"] is True
    assert connections == [0]


@pytest.mark.asyncio
async def test_api_answers_without_redis(client, monkeypatch):
    async def connect(_settings, **_serializers):
        raise RedisConnectionError("down")

    monkeypatch.setattr(jobs, "create_pool", connect)
    response = await client.get("/v1/processing")
    assert (response.status_code, response.json()["running"]) == (200, False)


def test_jobs_are_no_code():
    """A `pickle` could run anything when it is read."""
    settings = worker.WorkerSettings.__dict__
    assert (settings["job_serializer"], settings["job_deserializer"]) == (
        jobs.pack,
        jobs.unpack,
    )
    with pytest.raises(DeserializationError):
        deserialize_job(
            serialize_job("ingest_asset", ("1",), {}, 1, 0), deserializer=jobs.unpack
        )


@pytest.mark.asyncio
async def test_photos_with_jobs_of_an_earlier_version_are_queued_again():
    redis = FakeRedis()
    photo = uuid.uuid4()
    job_id = redis.store("ingest_asset", str(photo))
    redis.values[job_key_prefix + job_id] = serialize_job(
        "ingest_asset", (str(photo),), {}, 1, 0
    )
    assert await jobs.enqueue_lost(redis, [photo]) == 1


def test_worker_gives_its_sign_in_time():
    assert worker.WorkerSettings.health_check_interval == jobs.WORKER_SIGN_SECONDS


@pytest.mark.asyncio
async def test_a_task_somebody_waits_for_is_queued_first(monkeypatch):
    options = {}

    class Redis:
        async def enqueue_job(self, function, *args, **given):
            options[args[0]] = given

        async def close(self):
            pass

    opened = []

    async def connect():
        opened.append(1)
        return Redis()

    monkeypatch.setattr(jobs, "connect", connect)
    await jobs.enqueue("ingest_asset", "import")
    await jobs.enqueue("ingest_asset", "merge", first=True)
    assert set(options["import"]) == {"_job_id"}
    assert options["merge"]["_defer_until"] < datetime.now(timezone.utc)
    # Without it, arq would drop the job as expired.
    assert options["merge"]["_expires"] > timedelta(0)
    # Thousands of imported photos share one connection.
    assert len(opened) == 1
    await jobs.close()


@pytest.mark.asyncio
async def test_photos_are_queued_although_redis_was_started_again(monkeypatch):
    connections = []

    class Redis:
        broken = closed = False

        def __init__(self):
            self.jobs = []

        async def enqueue_job(self, function, *args, **given):
            self.jobs.append((*args, given["_job_id"]))
            await asyncio.sleep(0)
            if self.broken:
                raise RedisConnectionError("Connection refused")

        async def exists(self, key: str) -> int:
            if self.broken:
                raise RedisConnectionError("Connection refused")
            return 1

        async def close(self):
            self.closed = True

    async def connect():
        redis = Redis()
        connections.append(redis)
        await asyncio.sleep(0)
        return redis

    monkeypatch.setattr(jobs, "connect", connect)
    await jobs.enqueue("ingest_asset", "1")
    connections[0].broken = True
    assert not await jobs.worker_is_running()
    assert not connections[0].closed
    await asyncio.gather(
        jobs.enqueue("ingest_asset", "2"), jobs.enqueue("ingest_asset", "3")
    )
    assert connections[0].closed
    assert await jobs.worker_is_running()
    # The same job, so that it does not run twice if only the answer got lost.
    queued = [job for redis in connections[1:] for job in redis.jobs]
    assert len(queued) == 2
    assert sorted(queued) == sorted(connections[0].jobs[1:])
    # Those that were opened at the same time are closed again.
    assert sum(not redis.closed for redis in connections) == 1
    await jobs.close()


@pytest.mark.asyncio
async def test_worker_check_timeout_leaves_an_upload_in_progress(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sending, finish = asyncio.Event(), asyncio.Event()

    class Redis:
        closed = False

        async def enqueue_job(self, *args, **kwargs) -> None:
            sending.set()
            await finish.wait()
            assert not self.closed

        async def exists(self, key: str) -> int:
            await asyncio.sleep(0)
            return 1

        async def close(self) -> None:
            self.closed = True

    redis = Redis()

    async def connect() -> Redis:
        return redis

    monkeypatch.setattr(jobs, "connect", connect)
    upload = asyncio.create_task(jobs.enqueue("ingest_asset", "1"))
    await sending.wait()
    try:
        with monkeypatch.context() as patch:
            patch.setattr(jobs, "_WORKER_CHECK_SECONDS", 0)
            assert not await jobs.worker_is_running()
        assert await jobs.worker_is_running()
    finally:
        finish.set()
        await upload
        await jobs.close()
    assert redis.closed


@pytest.mark.asyncio
async def test_uploads_of_other_windows_are_reported(client, TestSessionLocal):
    async def uploading() -> int:
        return (await client.get("/v1/processing")).json()["uploading"]

    def photo(user_id, age):
        return models.Asset(
            user_id=user_id,
            original_filename="a.jpg",
            mime="image/jpeg",
            size_bytes=1,
            status=models.AssetStatus.UPLOADING,
            created_at=datetime.now(timezone.utc) - age,
        )

    me = uuid.UUID("12345678-1234-5678-1234-567812345678")
    before = await uploading()
    async with TestSessionLocal() as session:
        other = models.User(
            email=f"{uuid.uuid4().hex}@example.com", password_hash="mock"
        )
        session.add(other)
        await session.flush()
        session.add(photo(other.id, timedelta(0)))
        # Broke off long ago.
        session.add(photo(me, timedelta(hours=1)))
        await session.commit()
    assert await uploading() == before
    async with TestSessionLocal() as session:
        session.add(photo(me, timedelta(0)))
        await session.commit()
    assert await uploading() == before + 1
