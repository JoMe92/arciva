"""Uploads that broke off, as they do on phones."""

import asyncio
import hashlib
import os
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import ANY, AsyncMock

import pytest
from starlette.requests import ClientDisconnect

from backend.app import models
from backend.app.services.uploads import UploadError
from backend.app.storage import PosixStorage

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


@pytest.fixture
def queue(monkeypatch):
    from backend.app.services import jobs

    pool = AsyncMock()
    monkeypatch.setattr(jobs, "create_pool", AsyncMock(return_value=pool))
    return pool.enqueue_job


@pytest.fixture
def send(client):
    async def _send(data, finish=True):
        body = {"filename": "p.jpg", "size_bytes": len(data), "mime": "image/jpeg"}
        start = (await client.post("/v1/uploads/init", json=body)).json()
        url = f"/v1/uploads/{start['asset_id']}"
        headers = {"X-Upload-Token": start["upload_token"]}
        assert (await client.put(url, content=data, headers=headers)).is_success
        if not finish:
            return start["asset_id"], None
        body = {"asset_id": start["asset_id"]}
        done = await client.post("/v1/uploads/complete", json=body)
        assert done.status_code == 200, done.text
        return start["asset_id"], done.json()

    return _send


@pytest.mark.asyncio
async def test_photo_is_imported_again_after_its_upload_broke_off(
    send, queue, TestSessionLocal
):
    data = uuid.uuid4().bytes
    first, _ = await send(data, finish=False)
    second, done = await send(data)

    assert done == {"status": "QUEUED", "asset_id": first}
    queue.assert_awaited_once_with("ingest_asset", first, _job_id=ANY)
    assert PosixStorage.from_env().temp_path_for(first).read_bytes() == data
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(first))
        assert asset.status == models.AssetStatus.QUEUED
        assert await db.get(models.Asset, uuid.UUID(second)) is None


@pytest.mark.asyncio
async def test_too_large_file_leaves_nothing_behind(client, monkeypatch):
    from backend.app.routers import uploads

    body = {"filename": "p.jpg", "size_bytes": 3, "mime": "image/jpeg"}
    start = (await client.post("/v1/uploads/init", json=body)).json()
    monkeypatch.setattr(
        uploads, "get_settings", lambda: SimpleNamespace(max_upload_mb=0)
    )
    response = await client.put(
        f"/v1/uploads/{start['asset_id']}",
        content=b"abc",
        headers={"X-Upload-Token": start["upload_token"]},
    )
    assert response.status_code == 413
    folder = PosixStorage.from_env().uploads
    assert not list(folder.glob(f"{start['asset_id']}*"))


@pytest.mark.asyncio
async def test_worker_tidies_up_unfinished_uploads(
    client, send, TestSessionLocal, monkeypatch
):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    body = {"filename": "p.jpg", "size_bytes": 3, "mime": "image/jpeg"}

    async def begin():
        return (await client.post("/v1/uploads/init", json=body)).json()["asset_id"]

    recent, broken = await begin(), await begin()
    arrived, _ = await send(uuid.uuid4().bytes, finish=False)
    async with TestSessionLocal() as db:
        for asset_id in (broken, arrived):
            asset = await db.get(models.Asset, uuid.UUID(asset_id))
            asset.created_at = datetime.now(timezone.utc) - timedelta(days=2)
        await db.commit()

    redis = AsyncMock()
    await worker.delete_expired_photos({"redis": redis})

    redis.enqueue_job.assert_awaited_once_with("ingest_asset", arrived)
    async with TestSessionLocal() as db:
        assert await db.get(models.Asset, uuid.UUID(broken)) is None
        assert await db.get(models.Asset, uuid.UUID(recent))
        assert await db.get(models.Asset, uuid.UUID(arrived))


@pytest.fixture
def begin(client):
    async def _begin(data, **more):
        body = {"filename": "p.jpg", "size_bytes": len(data), "mime": "image/jpeg"}
        start = (await client.post("/v1/uploads/init", json=body | more)).json()
        url = f"/v1/uploads/{start['asset_id']}"
        headers = {"X-Upload-Token": start["upload_token"]}

        async def put(part, offset=None):
            extra = {} if offset is None else {"Upload-Offset": str(offset)}
            return await client.put(url, content=part, headers=headers | extra)

        async def state():
            response = await client.get(url, headers=headers)
            assert response.status_code == 200, response.text
            return response.json()

        async def complete():
            body = {"asset_id": start["asset_id"]}
            return await client.post("/v1/uploads/complete", json=body)

        return SimpleNamespace(**start, put=put, state=state, complete=complete)

    return _begin


@pytest.mark.asyncio
async def test_upload_goes_on_where_it_broke_off(begin, queue, TestSessionLocal):
    data = uuid.uuid4().bytes * 100
    upload = await begin(data, sha256=hashlib.sha256(data).hexdigest())

    async def breaks_off():
        yield data[:500]
        raise ClientDisconnect

    async def receive(chunks, offset):
        from backend.app.services import uploads

        async with TestSessionLocal() as db:
            found = await uploads.find(db, uuid.UUID(upload.asset_id), USER)
            storage = PosixStorage.from_env()
            await uploads.receive(
                db, storage, found, chunks, offset=offset, max_bytes=10_000
            )

    with pytest.raises(UploadError):
        await receive(breaks_off(), None)
    assert await upload.state() == {"received": 500, "complete": False}
    assert (await upload.complete()).status_code == 409
    # Too early, too late, and the right place.
    assert (await upload.put(data[400:], 400)).status_code == 409
    assert (await upload.put(data[600:], 600)).status_code == 409
    middle = (await upload.put(data[500:900], 500)).json()
    assert (middle["bytes"], middle["complete"]) == (900, False)
    assert (await upload.put(data[900:], 900)).json()["complete"]

    assert await upload.state() == {"received": len(data), "complete": True}
    assert (await upload.complete()).json() == {"status": "QUEUED"}
    queue.assert_awaited_once_with("ingest_asset", upload.asset_id, _job_id=ANY)
    file = PosixStorage.from_env().temp_path_for(upload.asset_id)
    assert file.read_bytes() == data


@pytest.mark.asyncio
async def test_old_request_does_not_write_into_the_new_one(begin, TestSessionLocal):
    from backend.app.services import uploads

    data = uuid.uuid4().bytes * 100
    upload = await begin(data)
    storage = PosixStorage.from_env()
    waiting, taken_over = asyncio.Event(), asyncio.Event()

    async def slow():
        yield data[:500]
        waiting.set()
        await taken_over.wait()
        yield data[500:]

    async def old_request():
        async with TestSessionLocal() as db:
            found = await uploads.find(db, uuid.UUID(upload.asset_id), USER)
            await uploads.receive(
                db, storage, found, slow(), offset=0, max_bytes=10_000
            )

    old = asyncio.create_task(old_request())
    await waiting.wait()
    assert (await upload.put(data[500:700], 500)).is_success
    taken_over.set()
    with pytest.raises(UploadError):
        await old
    assert (await upload.state())["received"] == 700
    assert (await upload.put(data[700:], 700)).json()["complete"]
    assert storage.temp_path_for(upload.asset_id).read_bytes() == data


@pytest.mark.asyncio
async def test_server_stopped_before_the_file_was_checked(begin):
    data = uuid.uuid4().bytes
    upload = await begin(data)
    part = PosixStorage.from_env().part_path_for(upload.asset_id)
    part.write_bytes(data)
    assert await upload.state() == {"received": len(data), "complete": False}
    # Also if the answer got lost, and the device asks once more.
    for _ in range(2):
        assert (await upload.put(b"", len(data))).json()["complete"]
    assert await upload.state() == {"received": len(data), "complete": True}


@pytest.mark.asyncio
async def test_damaged_and_too_long_files_are_refused(begin):
    data = uuid.uuid4().bytes
    upload = await begin(data, sha256=hashlib.sha256(data).hexdigest())
    assert (await upload.put(data[::-1])).status_code == 422
    assert await upload.state() == {"received": 0, "complete": False}
    assert (await upload.put(data + b"more", 0)).status_code == 413
    assert (await upload.put(data)).json()["complete"]


@pytest.mark.asyncio
async def test_known_file_is_not_sent_again(
    begin, send, queue, client, TestSessionLocal
):
    from backend.app.services import trash

    data = uuid.uuid4().bytes
    first, _ = await send(data)
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(first)], USER)

    upload = await begin(
        data, sha256=hashlib.sha256(data).hexdigest(), folder="Holiday"
    )
    assert upload.known
    assert (await upload.state())["complete"]
    assert (await upload.complete()).json()["asset_id"] == first
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(first))
        assert asset.trashed_at is None
        assert await db.get(models.AssetFolder, (asset.id, "Holiday"))
        assert await db.get(models.Asset, uuid.UUID(upload.asset_id)) is None
    assert (await upload.complete()).status_code == 400
    assert not (await begin(uuid.uuid4().bytes, sha256="0" * 64)).known


@pytest.mark.asyncio
async def test_uploads_of_other_accounts_stay_hidden(begin, client, TestSessionLocal):
    data = uuid.uuid4().bytes
    upload = await begin(data)
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="-")
        db.add(other)
        await db.flush()
        asset = await db.get(models.Asset, uuid.UUID(upload.asset_id))
        asset.user_id = other.id
        await db.commit()
    url = f"/v1/uploads/{upload.asset_id}"
    headers = {"X-Upload-Token": upload.upload_token}
    assert (await client.get(url, headers=headers)).status_code == 403
    assert (await upload.put(data)).status_code == 403
    assert (await upload.complete()).status_code == 400


@pytest.mark.asyncio
async def test_wrong_token_is_refused(begin, client):
    upload = await begin(b"abc")
    url = f"/v1/uploads/{upload.asset_id}"
    headers = {"X-Upload-Token": "wrong"}
    assert (await client.get(url, headers=headers)).status_code == 403
    assert (await client.put(url, content=b"abc", headers=headers)).status_code == 403


@pytest.mark.asyncio
async def test_large_file_that_still_arrives_is_kept(begin, TestSessionLocal):
    from backend.app.services import trash

    storage = PosixStorage.from_env()
    growing, left = await begin(b"abcdef"), await begin(b"abcdef")
    for upload in (growing, left):
        assert (await upload.put(b"abc", 0)).is_success
    old = (datetime.now(timezone.utc) - timedelta(days=2)).timestamp()
    os.utime(storage.part_path_for(left.asset_id), (old, old))
    async with TestSessionLocal() as db:
        for upload in (growing, left):
            asset = await db.get(models.Asset, uuid.UUID(upload.asset_id))
            asset.created_at = datetime.now(timezone.utc) - timedelta(days=2)
        await db.commit()
        await trash.tidy_unfinished_uploads(db, storage)
    assert (await growing.state())["received"] == 3
    assert not storage.part_path_for(left.asset_id).exists()
    # Other tests look for files that were left behind.
    storage.part_path_for(growing.asset_id).unlink()


@pytest.fixture
def space_left(monkeypatch, TestSessionLocal):
    """Limits the account to what it uses now and some bytes."""
    from sqlalchemy import func, select

    from backend.app.services import storage_space

    async def _limit(more):
        async with TestSessionLocal() as db:
            used = await db.scalar(
                select(func.sum(models.Asset.size_bytes)).where(
                    models.Asset.user_id == USER
                ),
                execution_options={"include_deleted": True},
            )
            music = await db.scalar(
                select(func.sum(models.Sound.size_bytes)).where(
                    models.Sound.user_id == USER
                )
            )
        limit = ((used or 0) + (music or 0) + more) / 1024**3
        monkeypatch.setattr(
            storage_space,
            "get_settings",
            lambda: SimpleNamespace(max_storage_gb_per_account=limit),
        )

    return _limit


@pytest.mark.asyncio
async def test_account_without_space(client, send, queue, space_left):
    data = uuid.uuid4().bytes * 10
    await send(data)
    await space_left(100)

    body = {"filename": "p.jpg", "size_bytes": 200, "mime": "image/jpeg"}
    assert (await client.post("/v1/uploads/init", json=body)).status_code == 507


@pytest.mark.asyncio
async def test_upload_must_not_take_more_space_than_the_account_has(begin, space_left):
    await space_left(300)
    upload = await begin(b"a" * 200)

    # A wrong size was announced.
    assert (await upload.put(b"a" * 400)).status_code == 507
    assert await upload.state() == {"received": 0, "complete": False}


@pytest.mark.asyncio
async def test_uploads_at_the_same_time_share_the_space(begin, space_left):
    """Each fits on its own. Both announce less than they send."""
    await space_left(300)
    first, second = await begin(b"a" * 10), await begin(b"b" * 10)
    both_arrive = asyncio.Barrier(2)

    async def late(data: bytes):
        yield data[:-1]
        await both_arrive.wait()
        yield data[-1:]

    answers = await asyncio.gather(
        first.put(late(uuid.uuid4().bytes * 12)),
        second.put(late(uuid.uuid4().bytes * 12)),
    )
    codes = sorted(answer.status_code for answer in answers)
    assert codes in ([200, 507], [507, 507])


@pytest.mark.asyncio
async def test_parts_of_a_file_count_together(begin, space_left):
    data = uuid.uuid4().bytes * 20
    upload = await begin(data)
    assert (await upload.put(data[:160], 0)).is_success
    await space_left(-20)

    assert (await upload.put(data[160:], 160)).status_code == 507


@pytest.mark.asyncio
async def test_photo_deleted_while_it_arrives(begin, TestSessionLocal):
    from backend.app.services import uploads

    upload = await begin(b"abc")
    asset_id = uuid.UUID(upload.asset_id)
    storage = PosixStorage.from_env()

    async def chunks():
        yield b"abc"
        async with TestSessionLocal() as other:
            await other.delete(await other.get(models.Asset, asset_id))
            await other.commit()

    async with TestSessionLocal() as db:
        found = await uploads.find(db, asset_id, USER)
        with pytest.raises(UploadError) as error:
            await uploads.receive(
                db, storage, found, chunks(), offset=None, max_bytes=10
            )
    assert error.value.status == 404
    assert not list(storage.uploads.glob(f"{asset_id}*"))
