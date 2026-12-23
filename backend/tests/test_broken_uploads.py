"""Uploads that broke off, as they do on phones."""

import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from backend.app import models
from backend.app.storage import PosixStorage


@pytest.fixture
def queue(monkeypatch):
    from backend.app.routers import uploads

    pool = AsyncMock()
    monkeypatch.setattr(uploads, "create_pool", AsyncMock(return_value=pool))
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
    queue.assert_awaited_once_with("ingest_asset", first)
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
