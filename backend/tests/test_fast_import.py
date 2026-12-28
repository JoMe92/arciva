"""New RAW photos are shown with the picture of the camera and developed afterwards."""

import asyncio
from io import BytesIO
from uuid import uuid4

import arciva_imaging
import numpy as np
import pytest
from PIL import Image
from sqlalchemy import select

from backend.app import models
from backend.app.services import annotations, helpers, leases, photo_readings
from backend.app.services import raw_development
from backend.app.services.metadata_states import ensure_states_for_links
from backend.app.storage import PosixStorage

from raw_files import dng
from test_image_pipeline import add_photo  # noqa: F401


def _picture(color: tuple[int, int, int], orientation: int = 1) -> bytes:
    """What the camera made of a photo in portrait or landscape format."""
    buffer = BytesIO()
    exif = Image.Exif()
    exif[274] = orientation
    image = Image.new("RGB", (1500, 1000), color)
    image.save(buffer, "JPEG", quality=95, exif=exif.tobytes())
    return buffer.getvalue()


def _raw(gray: float, orientation: int = 1, picture: bytes | None = None) -> bytes:
    """The sensor saw gray. The picture is red, to tell both apart."""
    scene = np.full((800, 1200, 3), gray)
    # Developed photos are as bright as their picture, so another gray is not enough to
    # make another photo.
    scene[:, : round(gray * 2000)] *= 0.7
    return dng(
        scene,
        orientation,
        picture or _picture((200, 40, round(gray * 100)), orientation),
    )


@pytest.fixture
def worker(monkeypatch, TestSessionLocal):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(raw_development, "SessionLocal", TestSessionLocal)
    return worker


@pytest.fixture
def load(TestSessionLocal):
    async def load(asset_id) -> models.Asset | None:
        async with TestSessionLocal() as db:
            return await db.get(models.Asset, asset_id)

    return load


async def _develop_all() -> set:
    """The photos that failed, which get another chance afterwards."""
    while await raw_development.develop_next():
        pass
    async with raw_development.SessionLocal() as db:
        failed = set(await db.scalars(select(models.WorkTrouble.subject_id)))
        await leases.try_again(db, helpers.DEVELOP)
    return failed


async def _shown(client, project_id, photo_id) -> tuple[dict, Image.Image]:
    items = (await client.get(f"/v1/projects/{project_id}/assets")).json()
    item = next(item for item in items if item["id"] == str(photo_id))
    response = await client.get(item["preview_url"])
    assert "immutable" in response.headers["cache-control"]
    return item, Image.open(BytesIO(response.content)).convert("RGB")


def _is_red(image: Image.Image) -> bool:
    red, green, _ = image.resize((1, 1)).getpixel((0, 0))
    return red > green + 60


@pytest.mark.asyncio
async def test_photo_appears_before_it_is_developed(
    client, add_photo, worker, load, monkeypatch  # noqa: F811
):
    def develop(*_):
        raise AssertionError("nobody waits for this")

    with monkeypatch.context() as patch:
        patch.setattr(worker.RAW_READER, "develop", develop)
        photo = await add_photo(_raw(0.31), "event.DNG", imported=False)
        assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    asset = await load(photo.id)
    assert (asset.status.value, asset.developed) == ("READY", False)
    # That of the photo, not of the picture.
    assert (asset.width, asset.height, asset.pixel_hash) == (1200, 800, None)
    before, image = await _shown(client, add_photo.project_id, photo.id)
    assert _is_red(image)

    assert not await _develop_all()
    asset = await load(photo.id)
    assert asset.developed is None and asset.pixel_hash
    assert (asset.width, asset.height) == (1200, 800)
    after, image = await _shown(client, add_photo.project_id, photo.id)
    assert not _is_red(image) and image.size == (1200, 800)
    # Browsers keep images forever, so another one needs another address.
    assert all(before[name] != after[name] for name in ("thumb_url", "preview_url"))
    names = PosixStorage.from_env().derivative_names(asset.sha256)
    assert "preview_raw.jpg" in names and not [n for n in names if ".camera" in n]


@pytest.mark.asyncio
async def test_photo_that_was_turned_and_rated_stays_so(
    client, add_photo, worker, load, monkeypatch  # noqa: F811
):
    photo = await add_photo(_raw(0.32), "turned.DNG", imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    url = f"/v1/projects/{add_photo.project_id}"
    rating = {"asset_ids": [str(photo.id)], "rating": 2}
    assert (
        await client.post(f"{url}/assets/interactions:apply", json=rating)
    ).is_success

    async def turn() -> None:
        body = {"asset_ids": [str(photo.id)], "quarters": 1}
        answer = await client.post(f"{url}/assets:turn", json=body)
        assert len(answer.json()["items"]) == 1

    await turn()
    _, image = await _shown(client, add_photo.project_id, photo.id)
    assert _is_red(image) and image.size == (1000, 1500)

    # Once more while it is developed: that result does not fit any more.
    store, attempts = raw_development.store, []

    async def store_late(*args) -> bool:
        if not attempts:
            await turn()
        attempts.append(args[1])
        return await store(*args)

    monkeypatch.setattr(raw_development, "store", store_late)
    assert not await _develop_all()
    assert attempts == [1, 2]
    asset = await load(photo.id)
    assert (asset.turn, asset.width, asset.height) == (2, 1200, 800)
    item, image = await _shown(client, add_photo.project_id, photo.id)
    assert not _is_red(image) and image.size == (1200, 800)
    assert item["rating"] == 2
    left, right = (image.getpixel((x, 400))[0] for x in (100, 1100))
    assert left > right


@pytest.mark.asyncio
async def test_portrait_format(client, add_photo, worker, load):  # noqa: F811
    photo = await add_photo(_raw(0.33, 6), "portrait.DNG", imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    asset = await load(photo.id)
    assert (asset.developed, asset.width, asset.height) == (False, 800, 1200)
    _, image = await _shown(client, add_photo.project_id, photo.id)
    assert image.size == (1000, 1500)
    assert not await _develop_all()

    # The picture does not say that it lies on its side.
    lying = _raw(0.34, 6, _picture((200, 40, 40)))
    photo = await add_photo(lying, "lying.DNG", imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    asset = await load(photo.id)
    assert (asset.developed, asset.width, asset.height) == (None, 800, 1200)


@pytest.mark.asyncio
async def test_picture_stays_if_the_file_cannot_be_developed(
    client, add_photo, worker, load, monkeypatch  # noqa: F811
):
    monkeypatch.setattr(raw_development.RawReaderService, "develop", lambda *_: None)
    photo = await add_photo(_raw(0.35), "unknown.DNG", imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    assert not await _develop_all()
    asset = await load(photo.id)
    assert asset.developed is None and (asset.width, asset.height) == (1500, 1000)
    _, image = await _shown(client, add_photo.project_id, photo.id)
    assert _is_red(image)


@pytest.mark.asyncio
async def test_failure_does_not_stop_the_others(
    add_photo, worker, load, monkeypatch, TestSessionLocal  # noqa: F811
):
    photos = [
        await add_photo(_raw(gray), f"f{gray}.DNG", imported=False)
        for gray in (0.36, 0.37)
    ]
    for photo in photos:
        assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    broken = (await load(photos[0].id)).storage_uri
    develop = raw_development.develop_file

    def fail_once(source, *args):
        if str(source).endswith(broken.rsplit("/", 1)[-1]):
            raise OSError("disk")
        return develop(source, *args)

    monkeypatch.setattr(raw_development, "develop_file", fail_once)
    assert await _develop_all() == {photos[0].id}
    assert [(await load(photo.id)).developed for photo in photos] == [False, None]
    monkeypatch.undo()
    monkeypatch.setattr(raw_development, "SessionLocal", TestSessionLocal)
    assert not await _develop_all()


@pytest.mark.asyncio
async def test_same_photo_with_other_metadata_is_merged(
    add_photo, worker, load, TestSessionLocal  # noqa: F811
):
    assert not await _develop_all()
    first, again, rated, named, saved = [
        await add_photo(_raw(0.38) + bytes(extra), "same.DNG", imported=False)
        for extra in (0, 2, 4, 6, 8)
    ]
    for photo in (first, again, rated, named, saved):
        assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    async with TestSessionLocal() as db:
        states = await _states(db, rated.id)
        states[0].rating = 3
        (await db.get_one(models.Asset, named.id)).texts = {"title": "Bridge"}
        (state,) = await _states(db, saved.id)
        db.add(models.EditVersion(link_id=state.link_id, name="Warm", edits={}))
        await db.commit()
    assert not await _develop_all()
    assert await load(first.id) and await load(again.id) is None
    # What the user has done to a photo does not disappear.
    for photo in (rated, named, saved):
        assert (await load(photo.id)).developed is None


def _shot(number: int, name: str) -> bytes:
    """Different photos that contain the same picture of the camera."""
    picture = _picture((200, 40, 60))
    if name.endswith(".DNG"):
        # Lying on its side, it is developed during the import and not afterwards.
        orientation = 6 if name.startswith("lying") else 1
        return _raw(0.2125 + number / 50, orientation, picture)
    # LibRaw cannot open it at all, and other programs find the picture in it.
    return picture + bytes([number]) * 500


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["later.DNG", "lying.DNG", "unknown.X3F"])
async def test_raw_files_with_the_same_picture_are_all_kept(
    name, add_photo, worker, load, monkeypatch  # noqa: F811
):
    assert not await _develop_all()
    monkeypatch.setattr(raw_development.RawReaderService, "develop", lambda *_: None)
    contents = [_shot(number, name) for number in (1, 2, 1)]
    assert contents[0] == contents[2] != contents[1]
    photos, answers = [], []
    for content in contents:
        photo = await add_photo(content, name, imported=False)
        photos.append(photo)
        answers.append(await worker.ingest_asset({}, str(photo.id)))
    assert not await _develop_all()

    storage = PosixStorage.from_env()
    for photo, content in zip(photos[:2], contents):
        asset = await load(photo.id)
        assert asset.status.value == "READY" and asset.pixel_hash is None
        assert storage.path_from_key(asset.storage_uri).read_bytes() == content
    # The same file is still recognised.
    assert answers[2].get("duplicate_of") == str(photos[0].id)
    assert await load(photos[2].id) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("can_be_developed", [False, True])
async def test_a_stored_fingerprint_of_the_picture_merges_nothing(
    can_be_developed,
    add_photo,  # noqa: F811
    worker,
    load,
    monkeypatch,
    TestSessionLocal,
):
    """Earlier versions have left such fingerprints in the database."""
    assert not await _develop_all()
    # Files of its own for each run, as the library stays.
    first = 5 if can_be_developed else 3
    before, new = _shot(first, "before.DNG"), _shot(first + 1, "new.DNG")
    old = await add_photo(before, "before.DNG", imported=False)
    assert (await worker.ingest_asset({}, str(old.id))).get("ok")
    assert not await _develop_all()
    _, _, of_the_picture, _ = arciva_imaging.process_photo(
        _picture((200, 40, 60)), [256], 0, None
    )
    async with TestSessionLocal() as db:
        (await db.get_one(models.Asset, old.id)).pixel_hash = of_the_picture
        await db.commit()

    if not can_be_developed:
        service = raw_development.RawReaderService
        monkeypatch.setattr(service, "develop", lambda *_: None)
    photo = await add_photo(new, "new.DNG", imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    assert not await _develop_all()
    storage = PosixStorage.from_env()
    for photo_id, content in ((old.id, before), (photo.id, new)):
        asset = await load(photo_id)
        assert storage.path_from_key(asset.storage_uri).read_bytes() == content


def test_warnings_do_not_stay_for_the_next_photo(tmp_path):
    damaged, whole = tmp_path / "damaged.jpg", tmp_path / "whole.jpg"
    content = _picture((90, 80, 70))
    damaged.write_bytes(content[: len(content) * 2 // 3])
    whole.write_bytes(content)
    incomplete = photo_readings.broken_photos.INCOMPLETE
    assert incomplete in photo_readings.read_photo(damaged).facts["warnings"]
    assert incomplete not in photo_readings.read_photo(whole).facts["warnings"]


def test_only_developed_raw_files_have_a_fingerprint_at_home(tmp_path, monkeypatch):
    path = tmp_path / "a.DNG"
    path.write_bytes(_raw(0.27))
    facts = photo_readings.read_photo(path).facts
    assert facts["developed"] and facts["pixel_hash"]
    monkeypatch.setattr(photo_readings.RawReaderService, "develop", lambda *_: None)
    facts = photo_readings.read_photo(path).facts
    assert not facts["developed"] and facts["pixel_hash"] is None


async def _states(db, asset_id):
    links = await db.scalars(
        select(models.ProjectAsset).where(models.ProjectAsset.asset_id == asset_id)
    )
    return list((await ensure_states_for_links(db, links.all())).values())


def test_imports_come_first(worker, monkeypatch):
    imports = worker._Imports()
    now = 100.0
    monkeypatch.setattr(worker.time, "monotonic", lambda: now)
    assert imports.pause()
    with imports.one():
        now += 60
        assert not imports.pause()
    assert not imports.pause()
    now += imports.QUIET_SECONDS
    assert imports.pause()


@pytest.mark.asyncio
async def test_only_the_last_rating_is_written(monkeypatch):
    written, wait = [], asyncio.Event()

    async def write(asset, state, _):
        await wait.wait()
        written.append((asset.original_filename, state.rating))

    monkeypatch.setattr(annotations, "write_photo_metadata", write)
    later = annotations._Later()
    a, b = (
        models.Asset(id=uuid4(), original_filename=name) for name in ("a.jpg", "b.jpg")
    )
    later.add([(a, models.MetadataState(rating=1))])
    await asyncio.sleep(0)
    for rating in (2, 3):
        later.add([(b, models.MetadataState(rating=rating))])
    wait.set()
    await later.finish()
    assert written == [("a.jpg", 1), ("b.jpg", 3)]


@pytest.mark.asyncio
async def test_ratings_that_were_left_behind_are_written(monkeypatch):
    written, begun = [], asyncio.Event()

    async def write(asset, *_):
        written.append(asset.original_filename)
        if not begun.is_set():
            begun.set()
            await asyncio.Event().wait()

    monkeypatch.setattr(annotations, "write_photo_metadata", write)
    later = annotations._Later()
    names = ("a.jpg", "b.jpg", "c.jpg")
    photos = [models.Asset(id=uuid4(), original_filename=name) for name in names]
    later.add((photo, models.MetadataState(rating=1)) for photo in photos)
    await begun.wait()
    # As the end of an event loop does.
    later._task.cancel()
    await asyncio.wait([later._task])
    # Otherwise the next import would write them, whoever they belong to.
    await later.finish()
    assert written == list(names)


@pytest.mark.parametrize("name", ["photo.raf", "photo.arw", "photo.jpg"])
@pytest.mark.parametrize("beside", [False, True])
def test_a_photo_deleted_meanwhile_leaves_nothing(tmp_path, name, beside):
    # Deleted for good after its rating was given, and before exiftool had its turn.
    state = models.MetadataState(rating=4)
    annotations._write_annotations_sync(tmp_path / name, state, beside=beside)
    assert list(tmp_path.iterdir()) == []


@pytest.mark.asyncio
async def test_rating_given_during_the_import_reaches_the_file(
    client, add_photo, worker, load  # noqa: F811
):
    from backend.app.imaging import read_exif

    photo = await add_photo(_picture((10, 90, 160)), "early.jpg", imported=False)
    body = {"asset_ids": [str(photo.id)], "rating": 4}
    url = f"/v1/projects/{add_photo.project_id}/assets/interactions:apply"
    assert (await client.post(url, json=body)).is_success
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    await annotations.finish_writing()
    path = PosixStorage.from_env().path_from_key((await load(photo.id)).storage_uri)
    metadata = read_exif(path)[2]
    if not metadata or "File:FileType" not in metadata:
        pytest.skip("exiftool is missing")
    assert metadata["XMP:Rating"] == 4
