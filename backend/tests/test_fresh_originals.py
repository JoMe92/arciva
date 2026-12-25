"""New RAW photos stay on the disk of the server until they are developed."""

from __future__ import annotations

import os
import shutil
import time
import uuid
from types import SimpleNamespace

import pytest

from backend.app import models
from backend.app.services import fresh_originals, raw_development
from backend.app.storage import PosixStorage
from backend.worker import worker

from test_fast_import import _raw
from test_image_pipeline import add_photo  # noqa: F401


@pytest.fixture
def storage(app, monkeypatch, TestSessionLocal) -> PosixStorage:
    storage = PosixStorage.from_env()
    monkeypatch.setattr(fresh_originals, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(raw_development, "SessionLocal", TestSessionLocal)
    yield storage
    shutil.rmtree(storage.root / "fresh", ignore_errors=True)


@pytest.fixture
def disk(storage, monkeypatch):
    """The originals look as if they were on another drive, with much room here."""
    state = SimpleNamespace(free=10**12, same=False)
    monkeypatch.setattr(
        fresh_originals.shutil, "disk_usage", lambda _: SimpleNamespace(free=state.free)
    )
    stat = fresh_originals.Path.stat

    def _stat(path, **options):
        found = stat(path, **options)
        if state.same or not path.is_relative_to(storage.location.folder):
            return found
        # Only the device differs.
        return os.stat_result([*found[:2], found[2] + 1, *found[3:]])

    monkeypatch.setattr(fresh_originals.Path, "stat", _stat)
    return state


def _kept(storage) -> list[str]:
    folder = storage.root / "fresh"
    return sorted(os.listdir(folder)) if folder.is_dir() else []


async def _source(TestSessionLocal, asset_id):
    async with TestSessionLocal() as db:
        return (await raw_development.source_of(db, asset_id)).original


@pytest.mark.asyncio
async def test_kept_until_developed(
    storage, disk, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_raw(0.42), "a.dng", imported=False)
    assert (await worker.ingest_asset({}, str(asset.id)))["ok"]
    assert _kept(storage) == [f"{asset.id}.dng"]
    local = await _source(TestSessionLocal, asset.id)
    assert local.parent == storage.root / "fresh"

    await fresh_originals.tidy()
    assert _kept(storage), "it still waits"
    async with TestSessionLocal() as db:
        photo = await db.get(models.Asset, asset.id)
        original = storage.path_from_key(photo.storage_uri)
        assert original.read_bytes() == local.read_bytes()
        # A file that was replaced on the drive counts, not the old one.
        size, photo.size_bytes = photo.size_bytes, 1
        await db.commit()
        assert await _source(TestSessionLocal, asset.id) == original
        photo.size_bytes = size
        photo.developed = None
        await db.commit()
    await fresh_originals.tidy()
    assert _kept(storage) == [] and original.is_file()
    assert await _source(TestSessionLocal, asset.id) == original


@pytest.mark.asyncio
async def test_not_kept_without_a_reason(
    storage, disk, add_photo, tmp_path  # noqa: F811
):
    received = tmp_path / "received"
    received.write_bytes(b"raw")
    folder = storage.location.folder

    def _keep(name: str) -> list[str]:
        fresh_originals.keep(storage, uuid.uuid4(), received, folder / name)
        return _kept(storage)

    assert _keep("a.jpg") == []
    disk.free = fresh_originals.ROOM_BYTES
    assert _keep("a.dng") == []
    disk.free, disk.same = 10**12, True
    assert _keep("a.dng") == []
    disk.same = False
    assert len(_keep("a.dng")) == 1


@pytest.mark.asyncio
async def test_makes_room(
    storage, disk, add_photo, monkeypatch, TestSessionLocal  # noqa: F811
):
    ids = []
    for number in range(2):
        asset = await add_photo(_raw(0.42) + bytes([number]), f"{number}.dng")
        ids.append(asset.id)
        path = storage.root / "fresh" / f"{asset.id}.dng"
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(b"raw")
    async with TestSessionLocal() as db:
        for asset_id in ids:
            (await db.get(models.Asset, asset_id)).developed = False
        now = raw_development.leases.now()
        await db.commit()
    # Of a photo that is gone, and of nobody.
    for name in (f"{uuid.uuid4()}.dng", "other"):
        (storage.root / "fresh" / name).write_bytes(b"raw")
    await fresh_originals.tidy()
    assert _kept(storage) == sorted(f"{one}.dng" for one in ids)

    # Too old.
    old = time.time() - 8 * 24 * 3600
    os.utime(storage.root / "fresh" / f"{ids[0]}.dng", (old, old))
    await fresh_originals.tidy()
    assert _kept(storage) == [f"{ids[1]}.dng"]

    # In work, and then in the way.
    disk.free = 0
    async with TestSessionLocal() as db:
        held = await raw_development.leases.take(
            db,
            "develop",
            lambda: raw_development.waiting().where(models.Asset.id == ids[1]),
            models.Asset.id,
        )
    assert held is not None, now
    await fresh_originals.tidy()
    assert _kept(storage)
    async with TestSessionLocal() as db:
        await raw_development.leases.give_back(db, held)
    await fresh_originals.tidy()
    assert _kept(storage) == []
