from __future__ import annotations

import asyncio
import hashlib
import subprocess
import threading
import time
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest
import pytest_asyncio
from PIL import Image, ImageStat
from sqlalchemy import select, text, update
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from backend.app import models
from backend.app.decoding.raw import RawDecoder
from backend.app.db import configure_sqlite
from backend.app.exiftool import ExifTool
from backend.app.imaging import _get_exiftool_cmd
from backend.app.services import derivatives
from backend.app.services.pairing import pair_photos
from backend.app.storage import PosixStorage

USER_ID = uuid.UUID("12345678-1234-5678-1234-567812345678")


def _jpeg(size=(600, 400), color=(90, 80, 70), **kwargs) -> bytes:
    with BytesIO() as buffer:
        Image.new("RGB", size, color).save(buffer, format="JPEG", **kwargs)
        return buffer.getvalue()


@pytest_asyncio.fixture
async def add_photo(client, TestSessionLocal):
    response = await client.post("/v1/projects", json={"title": "Pipeline"})
    project_id = uuid.UUID(response.json()["id"])

    async def _add(data: bytes, name: str = "photo.jpg", *, imported: bool = True):
        storage = PosixStorage.from_env()
        sha = hashlib.sha256(data + uuid.uuid4().bytes).hexdigest()
        asset = models.Asset(
            id=uuid.uuid4(),
            user_id=USER_ID,
            format="JPEG",
            original_filename=name,
            mime="image/jpeg",
            size_bytes=len(data),
            status=models.AssetStatus.QUEUED,
        )
        if imported:
            path = storage.original_path_for(sha, "." + name.rsplit(".", 1)[1])
            path.write_bytes(data)
            asset.sha256 = sha
            asset.storage_uri = storage.storage_key_for(path)
            asset.status = models.AssetStatus.READY
        else:
            path = storage.temp_path_for(str(asset.id))
            path.write_bytes(data)
        async with TestSessionLocal() as db:
            db.add(asset)
            link = models.ProjectAsset(
                user_id=USER_ID, project_id=project_id, asset_id=asset.id
            )
            db.add(link)
            await db.flush()
            db.add(models.MetadataState(link_id=link.id))
            await db.commit()
            # As after an import.
            await pair_photos(db, [asset.id])
        return asset

    _add.project_id = project_id
    return _add


async def _export(client, project_id, asset, **settings):
    response = await client.post(
        "/v1/export-jobs",
        json={
            "project_id": str(project_id),
            "photo_ids": [str(asset.id)],
            "settings": settings,
        },
    )
    assert response.status_code in {200, 201, 202}, response.text
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    if job["status"] != "completed":
        return job, None
    download = await client.get(job["download_url"])
    with Image.open(BytesIO(download.content)) as image:
        image.load()
        assert download.headers["content-type"] == image.get_format_mimetype()
        return job, image


@pytest.mark.asyncio
async def test_export_with_contact_sheet_is_an_archive(client, add_photo):
    asset = await add_photo(_jpeg())
    response = await client.post(
        "/v1/export-jobs",
        json={
            "project_id": str(add_photo.project_id),
            "photo_ids": [str(asset.id)],
            "settings": {"contact_sheet_enabled": True},
        },
    )
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    download = await client.get(job["download_url"])
    assert job["artifact_filename"].endswith(".zip")
    assert download.headers["content-type"] == "application/zip"
    with zipfile.ZipFile(BytesIO(download.content)) as files:
        assert len(files.namelist()) == 2
        assert files.testzip() is None


@pytest.mark.asyncio
async def test_export_contains_the_saturation(client, add_photo):
    asset = await add_photo(_jpeg(color=(200, 90, 40)))
    url = f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/quick-fix"
    spreads = []
    for color in ({"saturation": -1}, {}, {"vibrance": 0.5}):
        adjustments = {"color": color, "exposure": {"exposure": 0.01}}
        saved = await client.patch(url, json=adjustments)
        assert saved.is_success, saved.text
        _, image = await _export(client, add_photo.project_id, asset)
        red, _, blue = image.convert("RGB").getpixel((300, 200))
        spreads.append(red - blue)
    assert abs(spreads[0]) <= 2
    assert spreads[0] < spreads[1] < spreads[2]


@pytest.mark.asyncio
async def test_exported_files_keep_their_names(client, add_photo):
    async def export(names, **settings):
        photos = [await add_photo(_jpeg(exif=_camera_exif()), name) for name in names]
        response = await client.post(
            "/v1/export-jobs",
            json={
                "project_id": str(add_photo.project_id),
                "photo_ids": [str(photo.id) for photo in photos],
                "settings": settings,
            },
        )
        job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
        assert job["status"] == "completed", job
        return job, (await client.get(job["download_url"])).content

    job, data = await export(["Error_Zoë & Jörg (1).JPG"])
    assert job["artifact_filename"] == "Error_Zoë & Jörg (1).jpg"
    with Image.open(BytesIO(data)) as image:
        assert image.getexif()[0x010F] == "Fujifilm"

    names = ["IMG_1.jpg", "img_1.JPG", "a:b?.jpg", "山.jpg", "ä" * 150 + ".jpg"]
    _, data = await export(names, contact_sheet_enabled=True)
    with zipfile.ZipFile(BytesIO(data)) as files:
        assert set(files.namelist()) == {
            "IMG_1.jpg",
            "img_1-1.jpg",
            "a-b-.jpg",
            "山.jpg",
            "ä" * 100 + ".jpg",
            "contact-sheet.pdf",
        }


@pytest.mark.asyncio
async def test_state_of_an_export_waits_for_news(
    client, add_photo, TestSessionLocal, monkeypatch
):
    monkeypatch.setattr("backend.app.routers.export_jobs.WAIT_SECONDS", 0.3)
    asset = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        job = models.ExportJob(
            user_id=USER_ID,
            project_id=add_photo.project_id,
            photo_ids=[str(asset.id)] * 2,
            settings={},
            status=models.ExportJobStatus.RUNNING,
            total_photos=2,
        )
        db.add(job)
        await db.commit()

        async def state(known_files):
            begin = time.monotonic()
            response = await client.get(
                f"/v1/export-jobs/{job.id}", params={"known_files": known_files}
            )
            return response.json(), time.monotonic() - begin

        # Nothing new: the answer comes when the time is over.
        answer, seconds = await state(0)
        assert (answer["exported_files"], seconds >= 0.3) == (0, True)

        monkeypatch.setattr("backend.app.routers.export_jobs.WAIT_SECONDS", 20)
        waiting = asyncio.create_task(state(0))
        await asyncio.sleep(0.1)
        assert not waiting.done()
        job.exported_files = 1
        await db.commit()
        answer, seconds = await waiting
        assert (answer["exported_files"], seconds < 10) == (1, True)

        waiting = asyncio.create_task(state(1))
        await asyncio.sleep(0.1)
        job.status = models.ExportJobStatus.FAILED
        await db.commit()
        answer, seconds = await waiting
        assert (answer["status"], seconds < 10) == ("failed", True)


@pytest.mark.asyncio
async def test_metadata_is_written_by_one_process(tmp_path, monkeypatch):
    from backend.app.services import export_metadata

    starts = []

    def command():
        starts.append(1)
        return _get_exiftool_cmd()

    writer = ExifTool(command, messages=True)
    monkeypatch.setattr(export_metadata, "_WRITER", writer)
    source = tmp_path / "source.jpg"
    source.write_bytes(_jpeg(exif=_camera_exif()))
    try:
        for name in ("a.jpg", "ü ö.jpg"):
            rendered = tmp_path / name
            rendered.write_bytes(_jpeg())
            file = export_metadata.ExportedFile(source, rendered, False)
            export_metadata.write_metadata([file], False)
            with Image.open(rendered) as image:
                assert image.getexif()[0x010F] == "Fujifilm"
        # Whatever cannot be read may still contain a place.
        broken = tmp_path / "broken.jpg"
        broken.write_bytes(b"no photo")
        for path in (broken, tmp_path / "gone.jpg"):
            with pytest.raises(RuntimeError, match="location"):
                export_metadata.write_metadata(
                    [export_metadata.ExportedFile(path, path, True)], False
                )
    finally:
        writer.close()
    assert len(starts) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "step", ["render_image", "write_metadata", "_make_zip_archive"]
)
async def test_cancelled_export_stops(
    client, add_photo, TestSessionLocal, monkeypatch, test_settings, step
):
    from backend.app.services import export_jobs

    assets = [await add_photo(_jpeg()) for _ in range(12)]
    calls = []
    cancelled = threading.Event()
    original = getattr(export_jobs, step)

    def slow(*args):
        calls.append(args)
        # Otherwise a busy computer finishes the step before it is cancelled.
        cancelled.wait(30)
        time.sleep(0.05)
        return original(*args)

    monkeypatch.setattr(export_jobs, step, slow)
    async with TestSessionLocal() as db:
        job = models.ExportJob(
            user_id=USER_ID,
            project_id=add_photo.project_id,
            photo_ids=[str(asset.id) for asset in assets],
            settings={},
            total_photos=len(assets),
        )
        db.add(job)
        await db.commit()
    task = asyncio.create_task(export_jobs.process_export_job(job.id))
    while not calls:
        await asyncio.sleep(0.005)
    response = await client.post(f"/v1/export-jobs/{job.id}:cancel")
    cancelled.set()
    assert response.json()["status"] == "cancelled"
    await task
    assert len(calls) < len(assets)
    state = (await client.get(f"/v1/export-jobs/{job.id}")).json()
    assert state["status"] == "cancelled"
    assert state["download_url"] is None
    assert not (Path(test_settings.fs_exports_dir) / job.id.hex).exists()


@pytest.mark.asyncio
async def test_export_cancelled_before_it_starts(
    client, add_photo, TestSessionLocal, monkeypatch
):
    from backend.app.services import export_jobs

    asset = await add_photo(_jpeg())
    load, render = export_jobs.load_edits, MagicMock()

    async def cancel_and_load(db, job, asset_ids):
        assert (await client.post(f"/v1/export-jobs/{job.id}:cancel")).is_success
        return await load(db, job, asset_ids)

    monkeypatch.setattr(export_jobs, "load_edits", cancel_and_load)
    monkeypatch.setattr(export_jobs, "render_image", render)
    job, _ = await _export(client, add_photo.project_id, asset)
    assert job["status"] == "cancelled"
    render.assert_not_called()


@pytest.mark.asyncio
async def test_export_contains_saved_edits(client, add_photo):
    asset = await add_photo(_jpeg())
    url = f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/quick-fix"
    edits = {
        "crop": {"aspect_ratio": 1.0},
        "exposure": {"exposure": 1.0},
        "geometry": {"flipHorizontal": True},
    }
    saved = await client.patch(url, json=edits)
    assert saved.status_code == 200
    stored = saved.json()["metadata_state"]["edits"]["quick_fix"]
    assert stored["geometry"]["flipHorizontal"] is True

    _, image = await _export(client, add_photo.project_id, asset)
    assert image.size == (400, 400)
    assert ImageStat.Stat(image).mean[0] > 120

    _, image = await _export(
        client, add_photo.project_id, asset, size_mode="resize", long_edge=100
    )
    assert image.size == (100, 100)


@pytest.mark.asyncio
async def test_unedited_export_keeps_size_and_profile(client, add_photo):
    asset = await add_photo(_jpeg(icc_profile=b"display-p3"))
    _, image = await _export(client, add_photo.project_id, asset)
    assert image.size == (600, 400)
    assert image.info["icc_profile"] == b"display-p3"


@pytest.mark.asyncio
async def test_transparency_survives_export(client, add_photo):
    with BytesIO() as buffer:
        Image.new("RGBA", (60, 40), (200, 0, 0, 0)).save(buffer, format="PNG")
        asset = await add_photo(buffer.getvalue(), "logo.png")

    for output_format in ("PNG", "TIFF"):
        _, image = await _export(
            client, add_photo.project_id, asset, output_format=output_format
        )
        assert (image.mode, image.getpixel((5, 5))[3]) == ("RGBA", 0)

    _, image = await _export(client, add_photo.project_id, asset, output_format="JPEG")
    assert min(image.convert("RGB").getpixel((5, 5))) > 250


@pytest.mark.asyncio
async def test_unedited_tiff_export_keeps_bit_depth(client, add_photo):
    with BytesIO() as buffer:
        Image.new("I;16", (60, 40), 12345).save(buffer, format="TIFF")
        asset = await add_photo(buffer.getvalue(), "scan.tif")

    _, image = await _export(client, add_photo.project_id, asset, output_format="TIFF")
    assert (image.mode, image.getpixel((5, 5))) == ("I;16", 12345)


def _camera_exif() -> Image.Exif:
    exif = Image.Exif()
    exif[0x010F] = "Fujifilm"
    exif[0x0112] = 6  # rotated by 90 degrees
    exif[0x8298] = "Someone"
    exif.get_ifd(0x8769)[0x9003] = "2024:05:01 10:20:30"
    exif.get_ifd(0x8769)[0xA002] = 600
    exif.get_ifd(0x8825).update({1: "N", 2: (52.0, 30.0, 0.0), 3: "E", 4: (13.0, 0, 0)})
    return exif


@pytest.mark.asyncio
@pytest.mark.parametrize("output_format", ["JPEG", "PNG", "TIFF", "AVIF"])
async def test_export_keeps_capture_data(client, add_photo, output_format):
    asset = await add_photo(_jpeg(exif=_camera_exif()))
    for include_location in (False, True):
        _, image = await _export(
            client,
            add_photo.project_id,
            asset,
            output_format=output_format,
            include_location=include_location,
        )
        exif = image.getexif()
        assert image.size == (400, 600)
        assert exif.get(0x0112, 1) == 1
        assert (exif[0x010F], exif[0x8298]) == ("Fujifilm", "Someone")
        assert exif.get_ifd(0x8769)[0x9003] == "2024:05:01 10:20:30"
        assert 0xA002 not in exif.get_ifd(0x8769)
        assert (2 in exif.get_ifd(0x8825)) == include_location


@pytest.mark.asyncio
async def test_copied_export_loses_the_location(
    client, add_photo, monkeypatch, tmp_path
):
    scan = tmp_path / "scan.tif"
    Image.new("I;16", (60, 40), 12345).save(scan)
    tags = ["-Make=Fujifilm", "-GPSLatitude=52.5", "-GPSLatitudeRef=N", "-IPTC:City=B"]
    subprocess.run([*_get_exiftool_cmd(), "-q", *tags, str(scan)], check=True)
    asset = await add_photo(scan.read_bytes(), "scan.tif")

    _, image = await _export(client, add_photo.project_id, asset, output_format="TIFF")
    assert not image.getexif().get_ifd(0x8825)
    assert image.getexif()[0x010F] == "Fujifilm"
    assert (image.mode, image.getpixel((5, 5))) == ("I;16", 12345)

    _, image = await _export(
        client,
        add_photo.project_id,
        asset,
        output_format="TIFF",
        include_location=True,
    )
    assert image.getexif().get_ifd(0x8825)

    # Without exiftool the location must not slip through.
    monkeypatch.setattr(
        "backend.app.services.export_metadata._WRITER",
        ExifTool(lambda: ["missing"], messages=True),
    )
    job, _ = await _export(client, add_photo.project_id, asset, output_format="TIFF")
    assert job["status"] == "failed"
    assert "location" in job["error_message"]

    photo = await add_photo(_jpeg(exif=_camera_exif()))
    job, _ = await _export(client, add_photo.project_id, photo)
    assert job["status"] == "completed"


@pytest.mark.asyncio
async def test_raw_photo_is_developed_for_export(client, add_photo, monkeypatch):
    developed = b"P6 300 200 255\n" + bytes((200, 40, 40)) * (300 * 200)
    monkeypatch.setattr(
        RawDecoder, "develop", lambda self, path, deep=False, profile=None: developed
    )
    asset = await add_photo(b"sensor data", "photo.arw")
    job, image = await _export(client, add_photo.project_id, asset)
    assert job["status"] == "completed"
    assert (image.format, image.size) == ("JPEG", (300, 200))
    assert ImageStat.Stat(image).mean[0] > 180


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["broken.jpg", "broken.arw"])
async def test_unreadable_photo_fails_the_job(client, add_photo, name):
    asset = await add_photo(b"damaged", name)
    job, _ = await _export(client, add_photo.project_id, asset)
    assert job["status"] == "failed"
    assert name in job["error_message"]


@pytest.mark.asyncio
async def test_preview_improves_and_is_cached(client, add_photo, TestSessionLocal):
    asset = await add_photo(_jpeg(size=(3000, 2000)))
    storage = PosixStorage.from_env()
    fallback = storage.derivative_path(asset.sha256, "thumb_1024", "jpg")
    fallback.write_bytes(_jpeg(size=(1024, 683)))
    old_url = derivatives.derivative_urls(asset, storage).preview_url

    async with TestSessionLocal() as db:
        merged = await db.merge(asset)
        assert await derivatives.create_missing_derivatives(db, merged, storage)
        assert not await derivatives.create_missing_derivatives(db, merged, storage)
        await db.commit()

    url = derivatives.derivative_urls(asset, storage).preview_url
    assert url != old_url
    response = await client.get(url)
    assert Image.open(BytesIO(response.content)).size == (2048, 1365)
    assert "immutable" in response.headers["cache-control"]

    plain = url.split("?")[0]
    response = await client.get(plain)
    assert response.headers["cache-control"] == "private, no-cache"
    again = await client.get(plain, headers={"If-None-Match": response.headers["etag"]})
    assert again.status_code == 304
    assert again.content == b""


@pytest.mark.asyncio
async def test_same_derivative_can_be_stored_concurrently(add_photo, TestSessionLocal):
    asset = await add_photo(_jpeg())
    storage = PosixStorage.from_env()

    async def store(data: bytes) -> None:
        async with TestSessionLocal() as db:
            await derivatives.store_derivative(
                db,
                asset,
                storage,
                sha256=asset.sha256,
                variant="thumb_256",
                data=data,
                size=(256, 171),
            )
            await db.commit()

    contents = [bytes([i]) * 100_000 for i in range(8)]
    await asyncio.gather(*(store(data) for data in contents))

    path = storage.derivative_path(asset.sha256, "thumb_256", "jpg")
    assert path.read_bytes() in contents
    assert not list(path.parent.glob("*.tmp"))


@pytest.mark.asyncio
async def test_damaged_photo_does_not_stop_the_preview_job(
    add_photo, TestSessionLocal, monkeypatch
):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(worker, "IMPORTS", worker._Imports())
    storage = PosixStorage.from_env()
    photos = [await add_photo(_jpeg()) for _ in range(3)]
    first, *others = sorted(photos, key=lambda photo: photo.id.hex)
    storage.path_from_key(first.storage_uri).write_bytes(b"damaged")

    # Small batches, so the job also has to continue after a full one.
    monkeypatch.setattr(worker, "PREVIEW_BACKFILL_BATCH", 2)
    redis = AsyncMock()
    batch: tuple = ()
    while batch is not None:
        redis.enqueue_job.reset_mock()
        await worker.create_missing_previews({"redis": redis}, *batch)
        queued = redis.enqueue_job.await_args
        batch = queued.args[1:] if queued else None

    def has_preview(photo):
        return all(
            storage.find_derivative(photo.sha256, variant, "jpg")
            for variant in derivatives.BACKFILLED_VARIANTS
        )

    assert not has_preview(first)
    assert all(has_preview(photo) for photo in others)

    # The next start does not try it again, but one after some days does.
    make = AsyncMock(return_value=False)
    monkeypatch.setattr(worker, "create_missing_derivatives", make)
    await worker.create_missing_previews({"redis": redis})
    assert first.id not in [call.args[1].id for call in make.await_args_list]
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id == first.id)
            .values(given_up_at=datetime.now(timezone.utc) - timedelta(days=8))
        )
        await db.commit()
    monkeypatch.setattr(worker, "PREVIEW_BACKFILL_BATCH", 1000)
    await worker.create_missing_previews({"redis": redis})
    assert first.id in [call.args[1].id for call in make.await_args_list]


@pytest.mark.asyncio
async def test_older_photos_wait_for_an_import(
    add_photo, TestSessionLocal, monkeypatch
):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(worker, "IMPORTS", worker._Imports())
    make = AsyncMock(return_value=True)
    monkeypatch.setattr(worker, "create_missing_derivatives", make)
    photo = await add_photo(_jpeg())
    before = str(uuid.UUID(int=photo.id.int - 1))
    redis = AsyncMock()
    with worker.IMPORTS.one():
        await worker.create_missing_previews({"redis": redis}, before)
    make.assert_not_awaited()
    redis.enqueue_job.assert_awaited_once_with(
        "create_missing_previews", before, _defer_by=worker.IMPORT_PAUSE_SECONDS
    )


@pytest.mark.asyncio
async def test_photos_that_are_not_here_now_are_tried_again(
    add_photo, TestSessionLocal, monkeypatch
):
    from backend.app.originals import OriginalAtHome
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(worker, "IMPORTS", worker._Imports())
    tried = []

    async def away(_db, asset, _storage):
        tried.append(asset.id)
        raise OriginalAtHome("On its way")

    monkeypatch.setattr(worker, "create_missing_derivatives", away)
    photo = await add_photo(_jpeg())
    before = str(uuid.UUID(int=photo.id.int - 1))
    await worker.create_missing_previews({"redis": AsyncMock()}, before)
    assert photo.id in tried
    async with TestSessionLocal() as db:
        assert (await db.get(models.Asset, photo.id)).given_up_at is None


@pytest.mark.asyncio
async def test_medium_size_is_made_from_the_preview(
    client, add_photo, TestSessionLocal, monkeypatch
):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    photo = await add_photo(_jpeg(color=(5, 60, 90)), imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    storage = PosixStorage.from_env()
    url = f"/v1/projects/{add_photo.project_id}/assets"

    async def medium():
        items = (await client.get(url)).json()
        return next(i.get("medium_url") for i in items if i["id"] == str(photo.id))

    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, photo.id)
        # As before the update, and with an original that cannot be read.
        storage.find_derivative(asset.sha256, "thumb_512", "jpg").unlink()
        storage.path_from_key(asset.storage_uri).write_bytes(b"damaged")
        assert await medium() is None
        assert await derivatives.create_missing_derivatives(db, asset, storage)
        await db.commit()
    assert (await client.get(await medium())).status_code == 200


@pytest.mark.asyncio
async def test_metadata_is_read_once_without_a_capture_date(
    client, add_photo, TestSessionLocal, monkeypatch
):
    from backend.app.services import assets as assets_service

    photo = await add_photo(_jpeg(color=(77, 1, 90)))
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, photo.id)
        asset.taken_at, asset.width, asset.height = None, 40, 30
        asset.metadata_json = {
            "File:FileType": "JPEG",
            "File:Directory": "/srv/photos",
            "ExifTool:ExifToolVersion": 13.25,
        }
        await db.commit()

    read_exif = MagicMock(return_value=(None, (40, 30), None, []))
    monkeypatch.setattr(assets_service, "read_exif", read_exif)
    response = await client.get(f"/v1/assets/{photo.id}")
    assert response.status_code == 200
    assert response.json()["metadata"] == {"File:FileType": "JPEG"}
    read_exif.assert_not_called()


@pytest.mark.asyncio
async def test_import_keeps_similar_photos(
    client, add_photo, TestSessionLocal, monkeypatch
):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    # Flat images of nearly the same colour, like two shots of a burst.
    shots = [
        await add_photo(_jpeg(color=(50, 60, blue)), imported=False)
        for blue in (100, 110)
    ]
    for shot in shots:
        result = await worker.ingest_asset({}, str(shot.id))
        assert result.get("ok"), result

    copy = await add_photo(_jpeg(color=(50, 60, 100), comment=b"copy"), imported=False)
    result = await worker.ingest_asset({}, str(copy.id))
    assert result == {"duplicate_of": str(shots[0].id), "pixel": True}

    async with TestSessionLocal() as db:
        rows = await db.execute(
            select(models.Derivative.variant).where(
                models.Derivative.asset_id == shots[0].id
            )
        )
        assert set(rows.scalars()) == set(derivatives.DERIVATIVE_SIZES)


@pytest.mark.asyncio
async def test_sqlite_reads_do_not_wait_for_writers(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'wal.db'}")
    configure_sqlite(engine)
    async with engine.begin() as setup:
        await setup.execute(text("CREATE TABLE t (n INTEGER)"))
    async with engine.connect() as writer, engine.connect() as reader:
        await writer.execute(text("INSERT INTO t VALUES (1)"))
        assert (await reader.execute(text("SELECT count(*) FROM t"))).scalar() == 0
        await writer.commit()
    await engine.dispose()


@pytest.mark.asyncio
async def test_library_projects_have_a_cover(client, add_photo):
    from backend.worker import worker

    asset = await add_photo(_jpeg(color=(20, 90, 40)), imported=False)
    result = await worker.ingest_asset({}, str(asset.id))
    assert result.get("ok"), result
    response = await client.get("/v1/image-hub/projects?limit=200")
    project = next(
        item
        for item in response.json()["projects"]
        if item["project_id"] == str(add_photo.project_id)
    )
    assert str(asset.id) in project["cover_thumb"]


@pytest.mark.asyncio
async def test_two_accounts_import_the_same_photo(
    client, add_photo, TestSessionLocal, monkeypatch
):
    from backend.app.services import jobs
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(jobs, "create_pool", AsyncMock())
    data = _jpeg(color=(200, 10, 120))
    sha = hashlib.sha256(data).hexdigest()
    storage = PosixStorage.from_env()

    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="-")
        db.add(other)
        await db.flush()
        path = storage.original_path_for(sha, ".jpg")
        path.write_bytes(data)
        db.add(
            models.Asset(
                user_id=other.id,
                sha256=sha,
                original_filename="other.jpg",
                mime="image/jpeg",
                size_bytes=len(data),
                storage_uri=storage.storage_key_for(path),
                status=models.AssetStatus.READY,
            )
        )
        await db.commit()

    async def upload():
        body = {
            "filename": "mine.jpg",
            "size_bytes": len(data),
            "mime": "image/jpeg",
        }
        start = (await client.post("/v1/uploads/init", json=body)).json()
        response = await client.put(
            f"/v1/uploads/{start['asset_id']}",
            content=data,
            headers={"X-Upload-Token": start["upload_token"]},
        )
        assert response.status_code == 200, response.text
        done = await client.post(
            "/v1/uploads/complete", json={"asset_id": start["asset_id"]}
        )
        assert done.status_code == 200, done.text
        return start["asset_id"], done.json()

    mine, _ = await upload()
    result = await worker.ingest_asset({}, mine)
    assert result.get("ok"), result
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(mine))
        assert asset.status == models.AssetStatus.READY
        assert asset.sha256 != sha
        assert storage.path_from_key(asset.storage_uri) != path
    # Processing it again keeps the files where they are.
    assert (await worker.ingest_asset({}, mine))["sha256"] == asset.sha256

    _, repeated = await upload()
    assert repeated == {"status": "DUPLICATE", "asset_id": mine}


@pytest.mark.asyncio
async def test_project_lists_all_photos(client, add_photo, TestSessionLocal):
    async with TestSessionLocal() as db:
        ids = [uuid.uuid4() for _ in range(1200)]
        db.add_all(
            models.Asset(
                id=asset_id,
                user_id=USER_ID,
                original_filename=f"{number}.jpg",
                mime="image/jpeg",
                size_bytes=1,
                status=models.AssetStatus.READY,
            )
            for number, asset_id in enumerate(ids)
        )
        await db.flush()
        db.add_all(
            models.ProjectAsset(
                project_id=add_photo.project_id, asset_id=asset_id, user_id=USER_ID
            )
            for asset_id in ids
        )
        await db.commit()

    url = f"/v1/projects/{add_photo.project_id}/assets"
    photos = (await client.get(url)).json()
    assert {photo["id"] for photo in photos} == {str(asset_id) for asset_id in ids}
    assert len((await client.get(url, params={"limit": 200})).json()) == 200
    await client.request(
        "DELETE",
        f"/v1/projects/{add_photo.project_id}",
        json={"confirm_title": "Pipeline", "delete_assets": True},
    )


@pytest.mark.asyncio
async def test_worker_corrects_stored_capture_dates(
    add_photo, TestSessionLocal, monkeypatch
):
    from backend.worker import worker

    changed = datetime(2024, 12, 24, 10, tzinfo=timezone.utc)
    dated, other, undated = [await add_photo(_jpeg()) for _ in range(3)]
    async with TestSessionLocal() as db:
        for photo, metadata in (
            (dated, {"EXIF:DateTimeOriginal": "2020:06:01 23:30:00"}),
            (other, {"EXIF:DateTimeOriginal": "2021:06:01 23:30:00"}),
            (undated, {"EXIF:Make": "Fujifilm"}),
        ):
            stored = await db.get(models.Asset, photo.id)
            stored.taken_at, stored.metadata_json = changed, metadata
        await db.commit()

    commits = []

    class Session(AsyncSession):
        async def commit(self):
            commits.append(1)
            await super().commit()

    monkeypatch.setattr(
        worker,
        "SessionLocal",
        async_sessionmaker(TestSessionLocal.kw["bind"], class_=Session),
    )
    monkeypatch.setattr(worker, "DATES_STEP", 1)
    steps = []
    store = worker._store_dates

    async def note(db, dates):
        # Nothing of an earlier step is still open.
        steps.append((len(commits), len(dates)))
        await store(db, dates)

    monkeypatch.setattr(worker, "_store_dates", note)
    await worker.correct_capture_dates({})
    # Others can write after each step.
    assert len(steps) == 2 and {size for _, size in steps} == {1}
    assert len({before for before, _ in steps}) == len(steps)

    async with TestSessionLocal() as db:
        taken_at = (await db.get(models.Asset, dated.id)).taken_at
        assert taken_at.replace(tzinfo=None) == datetime(2020, 6, 1, 23, 30)
        taken_at = (await db.get(models.Asset, undated.id)).taken_at
        assert taken_at.replace(tzinfo=None) == changed.replace(tzinfo=None)


@pytest.mark.asyncio
async def test_times_name_their_time_zone(client, add_photo, TestSessionLocal):
    photo = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        stored = await db.get(models.Asset, photo.id)
        stored.created_at = stored.completed_at = datetime(
            2024, 5, 1, 22, 10, tzinfo=timezone.utc
        )
        await db.commit()

    detail = (await client.get(f"/v1/assets/{photo.id}")).json()
    assert detail["completed_at"] == "2024-05-01T22:10:00Z"
    items = (await client.get(f"/v1/projects/{add_photo.project_id}/assets")).json()
    assert items[0]["created_at"] == "2024-05-01T22:10:00Z"
    project = (await client.get(f"/v1/projects/{add_photo.project_id}")).json()
    assert project["created_at"].endswith("Z")
