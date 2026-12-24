import uuid
from datetime import datetime
from io import BytesIO

import numpy as np
import pytest
from PIL import Image, ImageFilter
from sqlalchemy import select, update

from backend.app import models
from backend.app.storage import PosixStorage
from backend.app.imaging import read_exif
from backend.worker import worker

from raw_files import dng
from test_image_pipeline import add_photo  # noqa: F401

SIZE = (640, 480)


def _scene(seed: int) -> Image.Image:
    """Something with corners everywhere."""
    random = np.random.default_rng(seed)
    small = random.integers(20, 236, (60, 120, 3), dtype=np.uint8)
    large = Image.fromarray(small).resize((1200, 600), Image.Resampling.NEAREST)
    return large.filter(ImageFilter.GaussianBlur(1.5))


def _view(scene: Image.Image, left: int, light: float = 1.0) -> bytes:
    part = scene.crop((left, 60, left + SIZE[0], 60 + SIZE[1]))
    part = part.point(lambda value: min(255, int(value * light)))
    exif = Image.Exif()
    exif[0x010F] = "Maker"
    details = exif.get_ifd(0x8769)
    details[0x9003] = "2024:05:01 10:00:00"
    # So long that turning the camera only moves the picture.
    details[0xA405] = 300
    with BytesIO() as buffer:
        part.save(buffer, "JPEG", quality=95, exif=exif)
        return buffer.getvalue()


@pytest.fixture
def ready(client, add_photo, TestSessionLocal, monkeypatch):  # noqa: F811
    """Imports photos, and tells what happens to those that are merged."""
    from backend.app.services import jobs

    queued = []

    async def enqueue(function, *args, first=False):
        assert first, "somebody waits for the result"
        queued.append((function, *args))

    monkeypatch.setattr(jobs, "enqueue", enqueue)
    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)

    async def add(*photos: bytes, names: list[str] | None = None) -> list[str]:
        ids = []
        for number, data in enumerate(photos):
            name = names[number] if names else f"IMG_{number}.jpg"
            asset = await add_photo(data, name, imported=False)
            assert (await worker.ingest_asset({}, str(asset.id)))["ok"]
            ids.append(str(asset.id))
        return ids

    add.url = f"/v1/projects/{add_photo.project_id}/merges"
    add.queued = queued
    return add


async def _work(ready) -> dict:
    function, asset_id = ready.queued.pop()
    assert function == "ingest_asset"
    return await worker.ingest_asset({}, asset_id)


@pytest.mark.asyncio
async def test_panorama(client, ready, TestSessionLocal, caplog):
    scene = _scene(1)
    ids = await ready(_view(scene, 0), _view(scene, 260), _view(scene, 520))
    body = {"kind": "panorama", "asset_ids": ids}
    answer = await client.post(f"{ready.url}:preview", json=body)
    assert answer.status_code == 200, answer.text
    assert answer.headers["content-type"] == "image/jpeg"
    with Image.open(BytesIO(answer.content)) as picture:
        assert picture.width > 1000 and picture.height > 400

    answer = await client.post(ready.url, json={**body, "stack": True})
    assert answer.status_code == 201, answer.text
    made = answer.json()["asset_id"]
    project = ready.url.removesuffix("/merges")
    stacks = (await client.get(f"{project}/stacks")).json()
    assert [stack["cover_id"] for stack in stacks] == [made]
    assert set(stacks[0]["asset_ids"]) == {made, *ids}

    assert (await _work(ready))["ok"]
    storage = PosixStorage.from_env()
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(made))
        assert asset.status == models.AssetStatus.READY
        assert asset.original_filename == "IMG_0-Panorama.jpg"
        assert asset.width > 1000 and asset.size_bytes > 1000
        assert asset.taken_at.replace(tzinfo=None) == datetime(2024, 5, 1, 10)
        path = storage.path_from_key(asset.storage_uri)
        sources = list(
            await db.scalars(
                select(models.Asset).where(
                    models.Asset.id.in_([uuid.UUID(id_) for id_ in ids])
                )
            )
        )
        # The originals are still there, and nothing else is left behind.
        assert all(storage.has_original(source.storage_uri) for source in sources)
    assert read_exif(path)[2]["EXIF:Make"] == "Maker"
    # exiftool may write the file and still not answer in time.
    assert "no metadata" not in caplog.text
    assert not list(storage.temp_path_for(made).parent.glob(".merge-*"))


@pytest.mark.asyncio
async def test_exposures(client, ready, TestSessionLocal):
    scene = _scene(2)
    ids = await ready(*(_view(scene, 100, light) for light in (0.4, 1.0, 2.2)))
    body = {"kind": "hdr", "asset_ids": ids}
    assert (await client.post(ready.url, json=body)).status_code == 201
    assert (await _work(ready))["ok"]
    async with TestSessionLocal() as db:
        names = await db.scalars(
            select(models.Asset.original_filename).where(
                models.Asset.pixel_hash.is_not(None),
                models.Asset.width == SIZE[0],
                models.Asset.original_filename.like("%-HDR.jpg"),
            )
        )
        assert "IMG_0-HDR.jpg" in set(names)


@pytest.mark.asyncio
async def test_photos_that_do_not_fit(client, ready, TestSessionLocal):
    scene = _scene(3)
    ids = await ready(_view(scene, 0), _view(scene, 200), _view(_scene(4), 0))
    for kind in ("panorama", "hdr"):
        body = {"kind": kind, "asset_ids": ids}
        answer = await client.post(f"{ready.url}:preview", json=body)
        assert answer.status_code == 422
        assert answer.json()["detail"].startswith("“IMG_2.jpg” has too little")
    # Without a preview, the photo itself says what is wrong.
    made = (await client.post(ready.url, json=body)).json()["asset_id"]
    assert "IMG_2.jpg" in (await _work(ready))["error"]
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(made))
        assert asset.status == models.AssetStatus.ERROR
        assert "IMG_2.jpg" in asset.last_error


@pytest.mark.asyncio
async def test_photo_that_is_gone(client, ready, TestSessionLocal):
    scene = _scene(5)
    ids = await ready(_view(scene, 0), _view(scene, 200))
    body = {"kind": "panorama", "asset_ids": ids}
    await client.post(ready.url, json=body)
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id == uuid.UUID(ids[0]))
            .values(storage_uri=None)
        )
        await db.commit()
    assert (await _work(ready))["error"] == "Some of the photos are gone."


@pytest.mark.asyncio
async def test_only_own_photos(client, ready, TestSessionLocal):
    scene = _scene(6)
    ids = await ready(_view(scene, 0), _view(scene, 200))
    unknown = [ids[0], str(uuid.uuid4())]
    paths = (ready.url, f"{ready.url}:preview")
    for path in paths:
        for asset_ids, status in ((unknown, 404), ([ids[0]], 422), (ids[:1] * 2, 422)):
            body = {"kind": "hdr", "asset_ids": asset_ids}
            assert (await client.post(path, json=body)).status_code == status
    async with TestSessionLocal() as db:
        other = models.User(
            id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
        )
        db.add(other)
        await db.flush()
        await db.execute(
            update(models.Project)
            .where(models.Project.id == uuid.UUID(ready.url.split("/")[3]))
            .values(user_id=other.id)
        )
        await db.commit()
    for path in paths:
        body = {"kind": "hdr", "asset_ids": ids}
        assert (await client.post(path, json=body)).status_code == 404
    assert not ready.queued


@pytest.mark.asyncio
async def test_merged_twice(client, ready):
    """The second photo is the same as the first, which then goes on the stack."""
    scene = _scene(7)
    ids = await ready(_view(scene, 0), _view(scene, 200))
    body = {"kind": "panorama", "asset_ids": ids}
    first = (await client.post(ready.url, json=body)).json()["asset_id"]
    assert (await _work(ready))["ok"]
    await client.post(ready.url, json={**body, "stack": True})
    assert (await _work(ready))["duplicate_of"] == first
    project = ready.url.removesuffix("/merges")
    stacks = (await client.get(f"{project}/stacks")).json()
    assert [stack["cover_id"] for stack in stacks] == [first]
    assert set(stacks[0]["asset_ids"]) == {first, *ids}


@pytest.mark.asyncio
async def test_all_kinds_of_files(client, ready, TestSessionLocal):
    """RAW, HEIC-like and turned photos are upright before they are merged."""
    scene = _scene(8).crop((0, 0, 640, 480))
    linear = (np.asarray(scene) / 255.0) ** 2.2
    with BytesIO() as buffer:
        scene.save(buffer, "AVIF", quality=95)
        modern = buffer.getvalue()
    with BytesIO() as buffer:
        # The camera was held upright, and wrote that into the file.
        exif = Image.Exif()
        exif[0x0112] = 6
        turned = scene.transpose(Image.Transpose.ROTATE_90)
        turned.save(buffer, "JPEG", quality=95, exif=exif)
        rotated = buffer.getvalue()
    files = {"1.dng": dng(linear), "2.avif": modern, "3.jpg": rotated}
    ids = await ready(*files.values(), names=list(files))
    body = {"kind": "hdr", "asset_ids": ids}
    answer = await client.post(f"{ready.url}:preview", json=body)
    assert answer.status_code == 200, answer.text
    made = (await client.post(ready.url, json=body)).json()["asset_id"]
    assert (await _work(ready))["ok"]
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(made))
        path = PosixStorage.from_env().path_from_key(asset.storage_uri)
    with Image.open(path) as picture:
        assert picture.width > 600 and picture.height > 440
        size = (64, 48)
        difference = np.abs(
            np.asarray(picture.convert("L").resize(size), float)
            - np.asarray(scene.convert("L").resize(size), float)
        )
    assert difference.mean() < 25
