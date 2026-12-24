from __future__ import annotations

import shutil
import uuid
from collections import namedtuple

import pytest

from backend.app import models
from backend.app.services import storage_space
from backend.app.storage import PosixStorage

from test_agent_tools import chat  # noqa: F401

GB = 1024**3
MB = 1024**2
Disk = namedtuple("Disk", "total used free")


@pytest.fixture
def disk(monkeypatch):
    """Sets the size of the disk. A part belongs to the system, as on Linux."""

    def _set(free):
        usage = Disk(100 * GB, 95 * GB - free, free)
        monkeypatch.setattr(shutil, "disk_usage", lambda _: usage)

    _set(21 * GB)
    return _set


@pytest.fixture
def user_id(app, monkeypatch):
    """An account of its own. The photos of the other tests would count otherwise."""
    from backend.app.routers import hub, storage_space as router

    user = models.User(id=uuid.uuid4(), email="space@example.com", password_hash="x")
    for module in (hub, router):
        monkeypatch.setitem(
            app.dependency_overrides, module.get_current_user, lambda: user
        )
    return user.id


@pytest.fixture
def add(TestSessionLocal, user_id):
    own = user_id

    async def _add(size, *, user_id=own, previews=0, **values):
        sha = uuid.uuid4().hex * 2
        values = {"status": models.AssetStatus.READY, **values}
        async with TestSessionLocal() as db:
            if not await db.get(models.User, user_id):
                email = f"{user_id.hex}@example.com"
                db.add(models.User(id=user_id, email=email, password_hash="x"))
                await db.flush()
            asset = models.Asset(
                user_id=user_id,
                sha256=sha,
                original_filename="a.jpg",
                mime="image/jpeg",
                size_bytes=size,
                storage_uri=f"originals/{sha}.jpg",
                **values,
            )
            db.add(asset)
            await db.commit()
        if previews:
            path = PosixStorage.from_env().derivative_path(sha, "preview", "jpg")
            path.write_bytes(bytes(previews))

    return _add


async def space(client):
    response = await client.get("/v1/storage-space")
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_no_guess_without_photos(client, disk, add):
    # Those of another account do not count.
    await add(5 * MB, user_id=uuid.uuid4())
    assert await space(client) == {
        "total_bytes": 100 * GB,
        "used_bytes": 79 * GB,
        "free_bytes": 21 * GB,
        "photo_bytes": None,
        "photos_left": None,
    }


@pytest.mark.asyncio
async def test_estimates_from_own_photos_with_previews(client, disk, add):
    await add(9 * MB, previews=MB)
    await add(5 * MB, previews=MB)
    await add(500 * MB, user_id=uuid.uuid4())
    await add(500 * MB, status=models.AssetStatus.UPLOADING)
    found = await space(client)
    assert found["photo_bytes"] == 8 * MB
    # 20 GB are 2560 of them. The last GB stays free.
    assert found["photos_left"] == 2500
    disk(GB // 2)
    assert (await space(client))["photos_left"] == 0


@pytest.mark.asyncio
async def test_disk_that_cannot_be_read(client, monkeypatch):
    def fail(_):
        raise OSError("/secret/path")

    monkeypatch.setattr(shutil, "disk_usage", fail)
    response = await client.get("/v1/storage-space")
    assert response.status_code == 503
    assert "secret" not in response.text


@pytest.mark.asyncio
async def test_assistant_knows_the_space(chat, disk, add):  # noqa: F811
    call = await chat()
    assert "No photos yet" in await call("storage_space")
    await add(8 * MB)
    said = await call("storage_space")
    assert "79.0 GB of 100 GB used, 21.0 GB free" in said
    assert "1 photo, 8.00 MB" in said
    assert "about 2,500 photos" in said


@pytest.mark.parametrize(
    "number, rounded", [(0, 0), (7, 7), (99, 99), (101, 100), (12_999, 12_000)]
)
def test_rounds_down(number, rounded):
    assert storage_space._rounded_down(number) == rounded
