"""Originals on a drive of their own, which can be gone."""

from __future__ import annotations

import errno
import os
import shutil
import threading
import uuid
from pathlib import Path

import pytest
from sqlalchemy import select

from backend.app import models, storage as storage_module
from backend.app.deps import _validate_originals_dir
from backend.app.originals import (
    LocationState,
    OriginalsLocation,
    OriginalsUnavailable,
)
from backend.app.services import export_jobs, raw_development, trash
from backend.app.storage import PosixStorage, copy_checked
from backend.tools.move_originals import KEPT, MoveError, move_originals
from backend.worker import worker

from test_fast_import import _raw
from test_image_pipeline import _jpeg, add_photo  # noqa: F401
from test_trash import USER, make  # noqa: F401


class Drive:
    """A folder that stands for a network drive."""

    def __init__(self, folder, away):
        self.folder, self._away = folder, away

    def disconnect(self):
        self.folder.rename(self._away)
        # What remains of a mount point.
        self.folder.mkdir()
        self.storage.location._look_and_note()

    def connect(self):
        self.folder.rmdir()
        self._away.rename(self.folder)
        self.storage.location._look_and_note()

    @property
    def storage(self):
        return PosixStorage.from_env()


@pytest.fixture
def drive(test_settings, app, tmp_path, monkeypatch):
    folder = tmp_path / "nas" / "photos"
    folder.mkdir(parents=True)
    # The tests share the folder with the media, which is not to know this drive later.
    media = tmp_path / "media"
    for name in ("uploads", "originals", "derivatives", "exports"):
        (media / name).mkdir(parents=True)
        monkeypatch.setattr(test_settings, f"fs_{name}_dir", str(media / name))
    monkeypatch.setattr(test_settings, "fs_root", str(media))
    monkeypatch.setattr(test_settings, "fs_originals_dir", str(folder))
    monkeypatch.setattr(test_settings, "originals_dir", str(folder), raising=False)
    # Which one the module has depends on what was imported first.
    monkeypatch.setattr(storage_module, "get_settings", lambda: test_settings)
    drive = Drive(folder, tmp_path / "away")
    drive.storage.location.mark()
    yield drive
    worker._waiting_for_originals.clear()


async def _stored(db, asset):
    return await db.get(models.Asset, asset.id, populate_existing=True)


class Queue:
    def __init__(self):
        self.jobs = []

    async def enqueue_job(self, function, *args):
        self.jobs.append((function, *args))


def test_keys_do_not_depend_on_the_place(drive):
    storage = drive.storage
    path = storage.original_path_for("ab" * 32, ".jpg")
    key = storage.storage_key_for(path)
    assert path.parent == drive.folder
    assert key == f"originals/{'ab' * 32}.jpg"
    assert storage.path_from_key(key) == path
    with pytest.raises(ValueError):
        storage.path_from_key("originals/../../secret")


@pytest.mark.parametrize("raw", ["photos", "/data/media/nas", "/data"])
def test_unsuitable_folders_are_refused(raw, tmp_path):
    from pathlib import Path

    with pytest.raises(RuntimeError, match="ORIGINALS_DIR"):
        _validate_originals_dir(raw, Path("/data/media"))


def test_a_folder_counts_only_after_the_move(tmp_path):
    location = OriginalsLocation(tmp_path / "nas", tmp_path, chosen=True)
    assert location.state() == LocationState.NOT_PREPARED


def test_another_drive_at_the_same_place_is_noticed(drive):
    location = drive.storage.location
    assert location.state() == LocationState.CONNECTED
    location.marker.write_text("another")
    with pytest.raises(OriginalsUnavailable):
        location.check_now()


def test_a_forgotten_setting_is_noticed(drive):
    media = drive.storage.root
    location = OriginalsLocation(media / "originals", media, chosen=False)
    assert location.state() == LocationState.NOT_CONNECTED


def test_a_drive_that_does_not_answer_blocks_nobody(tmp_path, monkeypatch):
    location = OriginalsLocation(tmp_path / "nas", tmp_path, chosen=True)
    answer = threading.Event()
    monkeypatch.setattr("backend.app.originals.FIRST_ANSWER_SECONDS", 0.05)
    monkeypatch.setattr(location, "look", lambda: answer.wait(10) and None)
    assert location.state() == LocationState.NOT_CONNECTED
    looking = location._looking
    assert location.state() == LocationState.NOT_CONNECTED
    # No second thread for the same question.
    assert location._looking is looking
    monkeypatch.setattr(location, "look", lambda: LocationState.CONNECTED)
    answer.set()
    looking.join()
    location._look_and_note()
    assert location.state() == LocationState.CONNECTED


def test_a_sleeping_drive_still_counts_as_connected(drive, monkeypatch):
    location = drive.storage.location
    assert location.state() == LocationState.CONNECTED
    answer = threading.Event()
    monkeypatch.setattr(
        location, "look", lambda: answer.wait(10) and LocationState.CONNECTED
    )
    location._asked = 0
    assert location.state() == LocationState.CONNECTED
    monkeypatch.setattr("backend.app.originals.ANSWER_SECONDS", 0)
    assert location.state() == LocationState.NOT_CONNECTED
    answer.set()


def test_a_damaged_copy_is_not_used(tmp_path, monkeypatch):
    source, target = tmp_path / "source", tmp_path / "target.jpg"
    source.write_bytes(b"photo")
    monkeypatch.setattr(storage_module, "_checksum", lambda _path: "another")
    with pytest.raises(OSError, match="differs"):
        copy_checked(source, target)
    assert [path.name for path in tmp_path.iterdir()] == ["source"]


@pytest.mark.asyncio
async def test_import_to_another_disk(
    drive,
    add_photo,  # noqa: F811
    db_session,
    monkeypatch,
):
    replace = os.replace

    def replace_here(source, target):
        if drive.storage.uploads in Path(source).parents:
            raise OSError(errno.EXDEV, "another disk")
        replace(source, target)

    monkeypatch.setattr(os, "replace", replace_here)
    asset = await add_photo(_jpeg(color=(11, 90, 30)), imported=False)
    await worker.ingest_asset({}, str(asset.id))
    asset = await _stored(db_session, asset)
    assert asset.status == models.AssetStatus.READY
    assert drive.storage.path_from_key(asset.storage_uri).is_relative_to(drive.folder)
    assert not drive.storage.temp_path_for(str(asset.id)).exists()
    assert not list((drive.storage.root / "originals").iterdir())


@pytest.mark.asyncio
async def test_import_waits_for_the_drive(
    drive,
    add_photo,  # noqa: F811
    db_session,
):
    asset = await add_photo(_jpeg(color=(12, 190, 30)), imported=False)
    drive.disconnect()
    assert await worker.ingest_asset({}, str(asset.id)) == {"waiting": "originals"}
    asset = await _stored(db_session, asset)
    assert asset.status == models.AssetStatus.QUEUED
    assert drive.storage.temp_path_for(str(asset.id)).exists()
    assert not list(drive.folder.iterdir())

    queue = Queue()
    assert await worker.continue_waiting(queue) == 0
    drive.connect()
    assert await worker.continue_waiting(queue) == 1
    assert queue.jobs == [("ingest_asset", str(asset.id))]
    await worker.ingest_asset({}, str(asset.id))
    asset = await _stored(db_session, asset)
    assert asset.status == models.AssetStatus.READY


@pytest.mark.asyncio
async def test_drive_disappears_during_the_import(
    drive,
    add_photo,  # noqa: F811
    db_session,
    monkeypatch,
):
    asset = await add_photo(_jpeg(color=(213, 90, 130)), imported=False)
    move = PosixStorage.move_to_originals

    def _move(self, *args):
        drive.disconnect()
        return move(self, *args)

    monkeypatch.setattr(PosixStorage, "move_to_originals", _move)
    assert await worker.ingest_asset({}, str(asset.id)) == {"waiting": "originals"}
    asset = await _stored(db_session, asset)
    assert asset.status == models.AssetStatus.QUEUED
    assert drive.storage.temp_path_for(str(asset.id)).exists()
    assert not list(drive.folder.iterdir())


@pytest.mark.asyncio
async def test_raw_photo_is_developed_once_the_drive_is_back(
    drive,
    add_photo,  # noqa: F811
    db_session,
    monkeypatch,
    TestSessionLocal,
):
    monkeypatch.setattr(raw_development, "SessionLocal", TestSessionLocal)
    asset = await add_photo(_raw(0.44), "waits.DNG", imported=False)
    assert (await worker.ingest_asset({}, str(asset.id))).get("ok")
    # Those of other tests are in another folder.
    others = await db_session.scalars(
        select(models.Asset.id)
        .where(models.Asset.developed.is_(False), models.Asset.id != asset.id)
        .execution_options(include_deleted=True)
    )
    skipped = set(others)
    failed = set(skipped)

    drive.disconnect()
    assert not await raw_development.develop_next(failed)
    drive.connect()

    # Gone while it is developed: the picture of the camera must not stay for good.
    with monkeypatch.context() as patch:

        def develop(_self, _path):
            drive.disconnect()

        patch.setattr(raw_development.RawReaderService, "develop", develop)
        assert not await raw_development.develop_next(failed)
    asset = await _stored(db_session, asset)
    assert asset.developed is False and failed == skipped

    drive.connect()
    assert await raw_development.develop_next(failed)
    asset = await _stored(db_session, asset)
    assert asset.developed is None and failed == skipped


@pytest.mark.asyncio
async def test_nothing_is_deleted_while_the_drive_is_gone(
    drive,
    make,  # noqa: F811
    client,
    TestSessionLocal,
):
    asset, _, original = await make("Trip")
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [asset.id], USER)
    drive.disconnect()
    body = {"asset_ids": [str(asset.id)]}
    response = await client.post("/v1/trash/delete", json=body)
    assert response.status_code == 503
    assert "not connected" in response.json()["detail"]
    drive.connect()
    assert original.exists()
    response = await client.post("/v1/trash/delete", json=body)
    assert response.json()["changed"] == 1
    assert not original.exists()


@pytest.mark.asyncio
async def test_status(drive, client, app, monkeypatch):
    # Not before the app: that replaces how the account is found.
    from backend.app.routers import processing

    data = (await client.get("/v1/processing/originals")).json()
    assert data["chosen"] and data["state"] == "connected"
    assert data["folder"] == str(drive.folder)
    assert (await client.get("/v1/storage-space")).status_code == 200
    member = models.User(id=USER, is_owner=False)
    monkeypatch.setitem(
        app.dependency_overrides, processing.get_current_user, lambda: member
    )
    data = (await client.get("/v1/processing/originals")).json()
    assert data["state"] == "connected" and data["folder"] is None
    drive.disconnect()
    data = (await client.get("/v1/processing/originals")).json()
    assert data["state"] == "not_connected"
    # Not the space of the disk that the empty folder is on.
    assert (await client.get("/v1/storage-space")).status_code == 503
    assert (await client.get("/v1/processing")).json()["originals"] == "not_connected"
    # Previews are on this computer.
    assert (await client.get("/v1/projects")).status_code == 200


@pytest.mark.asyncio
async def test_download_of_all_originals_says_why(
    drive,
    make,  # noqa: F811
    client,
):
    await make("Trip")
    drive.disconnect()
    response = await client.get("/v1/image-hub/originals.zip")
    assert response.status_code == 503


@pytest.mark.asyncio
@pytest.mark.parametrize("during_the_export", [False, True])
async def test_an_export_does_not_call_photos_damaged_without_the_drive(
    drive, add_photo, client, monkeypatch, during_the_export  # noqa: F811
):
    asset = await add_photo(_jpeg(), "a.jpg")
    if during_the_export:

        def render(*_):
            drive.disconnect()
            raise FileNotFoundError("a.jpg")

        monkeypatch.setattr(export_jobs, "render_image", render)
    else:
        drive.disconnect()
    response = await client.post(
        "/v1/export-jobs", json={"photo_ids": [str(asset.id)], "settings": {}}
    )
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    assert (job["status"], job["skipped"]) == ("failed", [])
    assert job["error_message"] == str(OriginalsUnavailable())


@pytest.fixture
def before(tmp_path):
    media, target = tmp_path / "media", tmp_path / "nas"
    (media / "originals").mkdir(parents=True)
    target.mkdir()
    for name in ("a.jpg", "b.raf", "b.raf.xmp"):
        (media / "originals" / name).write_text(name)
    return OriginalsLocation(target, media, chosen=True), media


def _move(before, **options):
    return move_originals(*before, tell=lambda _text: None, **options)


def test_move(before):
    location, media = before
    with pytest.raises(MoveError, match="same disk"):
        _move(before)
    assert _move(before, same_disk=True) == 3
    assert location.state() == LocationState.CONNECTED
    assert (location.folder / "b.raf.xmp").read_text() == "b.raf.xmp"
    # Nothing is deleted.
    assert len(list((media / KEPT).iterdir())) == 3
    # Once more changes nothing.
    assert _move(before, same_disk=True) == 0


def test_move_continues_after_an_interruption(before):
    location, media = before
    shutil.copy(media / "originals" / "a.jpg", location.folder)
    assert _move(before, same_disk=True) == 3


def test_move_replaces_nothing(before):
    location, media = before
    (location.folder / "a.jpg").write_text("other")
    with pytest.raises(MoveError, match="another content"):
        _move(before, same_disk=True)
    assert location.state() == LocationState.NOT_PREPARED
    assert (media / "originals" / "a.jpg").exists()


def test_drive_of_another_arciva(before):
    location, _ = before
    location.marker.write_text(uuid.uuid4().hex)
    with pytest.raises(MoveError, match="--adopt"):
        _move(before, same_disk=True)
    assert _move(before, same_disk=True, adopt=True) == 3


def test_move_without_the_drive(before):
    location, _ = before
    location.folder.rmdir()
    with pytest.raises(MoveError, match="connected"):
        _move(before, same_disk=True)
