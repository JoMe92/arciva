"""Films and merged photos that a helper makes."""

from __future__ import annotations

import asyncio
import uuid

import numpy as np
import pytest
import pytest_asyncio
from sqlalchemy import delete, select, update

from backend.app import models
from backend.app.services import helpers, leases, makings, photo_merges
from backend.app.storage import PosixStorage
from backend.helper import tasks

from test_accounts import account, browser, owner  # noqa: F401
from test_creations import _draft, _export, _photo
from test_film_sound import _clip, _film, _heard, _song, _upload, _video
from test_helpers import _claim, _until, connect, load, run  # noqa: F401
from test_image_pipeline import _jpeg, add_photo  # noqa: F401
from test_photo_merges import _scene, _view, _work, ready  # noqa: F401


#: Other tests count on names that nobody has used.
NAMES = ["left.jpg", "right.jpg"]


@pytest_asyncio.fixture(autouse=True)
async def tidy(app, monkeypatch, TestSessionLocal):
    from backend.app.routers import helper_work

    monkeypatch.setattr(makings, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(makings, "LOOK_SECONDS", 0.05)
    monkeypatch.setattr(helper_work, "WAIT_SECONDS", 0)
    yield
    async with TestSessionLocal() as db:
        # Nothing is left behind, whatever has happened.
        for table in (models.Making, models.Lease, models.WorkTrouble):
            assert not (await db.scalars(select(table))).all()
        for table in (models.WorkDay, models.HelperWork, models.Helper):
            await db.execute(delete(table))
        await db.commit()


def _only(work=tasks.combine) -> dict[str, tasks.Work]:
    return {helpers.COMBINE: tasks.Work(work, 1)}


async def _is_there(TestSessionLocal) -> bool:
    async with TestSessionLocal() as db:
        return await helpers.is_covered(db, helpers.COMBINE)


async def _merge(client, ready, load, number=11):  # noqa: F811
    scene = _scene(number)
    ids = await ready(_view(scene, 0), _view(scene, 260), names=NAMES)
    body = {"kind": "panorama", "asset_ids": ids}
    made = (await client.post(ready.url, json=body)).json()["asset_id"]
    result = await _work(ready)
    asset = await load(models.Asset, uuid.UUID(made))
    path = PosixStorage.from_env().path_from_key(asset.storage_uri or "")
    return result, path


def _not_here(*_, **__):
    raise AssertionError("the server did it itself")


@pytest.mark.asyncio
async def test_a_helper_merges_photos(
    client, ready, run, load, monkeypatch, TestSessionLocal  # noqa: F811
):
    done = []

    def merge(folder, details):
        done.append(details)
        return tasks.combine(folder, details)

    async with run(work=_only(merge)):
        await _until(lambda: _is_there(TestSessionLocal))
        result, path = await _merge(client, ready, load)
    assert result.get("ok"), result
    assert len(done) == 1 and path.stat().st_size > 1000
    assert [one["focal"] for one in done[0]["photos"]] == [300, 300]
    from backend.app.imaging import read_exif

    assert read_exif(path)[2]["EXIF:Make"] == "Maker"


@pytest.mark.asyncio
async def test_a_helper_makes_a_film(
    client, add_photo, run, monkeypatch, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_jpeg())
    draft = _draft([_photo(asset.id, width=640, height=360)], size=(640, 360, "px"))
    draft["kind"] = "film"
    draft["document"]["film"] = {"seconds": 1, "transition": "none", "motion": True}
    _, here = await _export(client, draft, "MP4")
    async with run(work=_only()) as helper:
        await _until(lambda: _is_there(TestSessionLocal))
        job, there = await _export(client, draft, "MP4")
        await _until(lambda: helper.status.done == 1)
    assert (job["status"], job["artifact_filename"]) == ("completed", "Summer.mp4")
    assert there == here


@pytest.mark.asyncio
@pytest.mark.parametrize("what", ["music", "video"])
async def test_the_server_makes_films_with_sound(
    what, client, add_photo, run, TestSessionLocal  # noqa: F811
):
    """Helpers only get the photos, so nobody would hear anything."""
    asked = []

    def combine(folder, details):
        asked.append(details)
        return tasks.combine(folder, details)

    music = None
    if what == "music":
        asset = await add_photo(_jpeg())
        music = {"sound_id": (await _upload(client, _song()))["id"]}
    else:
        asset = await _video(add_photo, TestSessionLocal, _clip())
    draft = _film([_photo(asset.id, width=320, height=240)], music=music)
    async with run(work=_only(combine)):
        await _until(lambda: _is_there(TestSessionLocal))
        _, film = await _export(client, draft, "MP4")
    assert not asked
    # The music fades out during all of this short film.
    assert np.abs(_heard(film)).max() > 0.05


@pytest.mark.asyncio
@pytest.mark.parametrize("what", ["breaks", "sends nonsense"])
async def test_the_server_does_it_instead(
    what, client, ready, run, load, TestSessionLocal  # noqa: F811
):
    def bad(folder, _):
        if what == "breaks":
            raise MemoryError("too large")
        (folder / makings.RESULT).write_bytes(b"<script>")
        return tasks.Result({}, (makings.RESULT,))

    async with run(work=_only(bad)):
        await _until(lambda: _is_there(TestSessionLocal))
        result, path = await _merge(client, ready, load, 20 + len(what))
    assert result.get("ok"), result
    assert path.read_bytes()[:2] == b"\xff\xd8"


@pytest.mark.asyncio
async def test_photos_that_do_not_fit_are_named(
    client, ready, run, load, TestSessionLocal  # noqa: F811
):
    async with run(work=_only()):
        await _until(lambda: _is_there(TestSessionLocal))
        ids = await ready(_view(_scene(12), 0), _view(_scene(13), 0), names=NAMES)
        body = {"kind": "panorama", "asset_ids": ids}
        await client.post(ready.url, json=body)
        assert "has too little in common" in (await _work(ready))["error"]


@pytest.mark.asyncio
async def test_a_helper_is_gone_or_busy(
    connect, tmp_path, monkeypatch, TestSessionLocal  # noqa: F811
):
    client = await connect()
    await _claim(client, helpers.COMBINE)
    source = tmp_path / "a.jpg"
    source.write_bytes(_jpeg())

    def begin():
        files, target = {"photo-0": source}, tmp_path / "result"
        making = makings.make_there(makings.MERGE, {}, files, target)
        return asyncio.create_task(making)

    # Nobody takes it.
    monkeypatch.setattr(makings, "PATIENCE_SECONDS", 1)
    assert await asyncio.wait_for(begin(), 10) is False

    # It takes too long.
    monkeypatch.setitem(makings.LONGEST_SECONDS, makings.MERGE, 0)
    assert await asyncio.wait_for(begin(), 10) is False
    monkeypatch.setitem(makings.LONGEST_SECONDS, makings.MERGE, 60)

    # Taken, and then the helper disappears.
    running, found = begin(), {}

    async def has_claimed():
        found.update(await _claim(client, helpers.COMBINE))
        return found["work"]

    await _until(has_claimed)
    await asyncio.sleep(0.5)
    assert not running.done()
    async with TestSessionLocal() as db:
        await db.execute(update(models.Lease).values(expires_at=leases.now()))
        await db.commit()
    assert await asyncio.wait_for(running, 10) is False
    url = f"/v1/helper/work/{found['work']['id']}/files/result"
    assert (await client.put(url, content=b"late")).status_code == 409


@pytest.mark.asyncio
async def test_not_needed_any_more(connect, tmp_path):  # noqa: F811
    client = await connect()
    await _claim(client, helpers.COMBINE)

    async def cancelled():
        raise photo_merges.MergeError("cancelled")

    with pytest.raises(photo_merges.MergeError):
        await makings.make_there(makings.FILM, {}, {}, tmp_path / "x", cancelled)
