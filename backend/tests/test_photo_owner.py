"""A process that reads photos gets only those of one account, see `photo_owner`."""

from __future__ import annotations

import asyncio
import uuid
from contextvars import Context
from io import BytesIO
from pathlib import Path
from typing import NamedTuple

import numpy as np
import pytest
import pytest_asyncio
from fastapi import Depends
from httpx import AsyncClient
from PIL import Image

from backend.app import models, photo_owner
from backend.app.decoding import pool
from backend.app.exiftool import ExifTool
from backend.app.services import lost_previews, raw_development
from backend.app.services.annotations import finish_writing, write_photo_metadata
from backend.app.storage import PosixStorage
from backend.helper import tasks

from raw_files import dng
from test_accounts import _login, account, browser, owner  # noqa: F401
from test_helpers import _claim, connect, only_own_work  # noqa: F401
from test_raw_profiles import VIVID

OWNER = uuid.UUID("12345678-1234-5678-1234-567812345678")


def _photo() -> bytes:
    """No two are the same. The picture of the camera is large enough to be shown."""
    noise = np.random.default_rng().integers(60, 190, (8, 12, 3), np.uint8)
    picture = Image.fromarray(noise)
    buffer = BytesIO()
    picture.resize((1500, 1000)).save(buffer, "JPEG")
    scene = np.asarray(picture.resize((1200, 800))) / 255
    return dng(scene, preview=buffer.getvalue())


class Library(NamedTuple):
    """An account with one photo that still waits for its import."""

    user_id: uuid.UUID
    client: AsyncClient
    project_id: str
    asset_id: uuid.UUID


class Read(NamedTuple):
    by: str
    path: Path
    #: The only account whose photos this process gets.
    owner: uuid.UUID | None


async def _apart(work):
    """Like in the server, where a request finds nothing of an earlier one."""
    return await asyncio.create_task(work, context=Context())


@pytest.fixture
def read(monkeypatch) -> list[Read]:
    """What the processes have read since the start or the last `clear`."""
    found: list[Read] = []
    ask, run = pool._Process.ask, ExifTool.run

    def asked(self, source, request):
        found.append(Read("decoder", source, self.owner))
        return ask(self, source, request)

    def ran(self, arguments, *, reads=(), writes=()):
        whose = photo_owner.current()
        found.extend(Read("exiftool", path, whose) for path in {*reads, *writes})
        return run(self, arguments, reads=reads, writes=writes)

    monkeypatch.setattr(pool._Process, "ask", asked)
    monkeypatch.setattr(ExifTool, "run", ran)
    return found


@pytest_asyncio.fixture
async def libraries(
    app,
    owner,  # noqa: F811
    account,  # noqa: F811
    browser,  # noqa: F811
    only_own_work,  # noqa: F811
    monkeypatch,
    TestSessionLocal,
) -> list[Library]:
    from backend.app import security
    from backend.worker import worker

    async def signed_in(session=Depends(security.require_session)):
        return session.user

    for module in (worker, lost_previews):
        monkeypatch.setattr(module, "SessionLocal", TestSessionLocal)
    # Ratings of an earlier test may still be on their way into its files, by the same program.
    await finish_writing()
    # The real one, as it is what notes the account of a request.
    monkeypatch.setitem(app.dependency_overrides, security.get_current_user, signed_in)
    second = browser()
    assert (await _login(second, account)).status_code == 200
    found = []
    for client, user_id in ((owner, OWNER), (second, uuid.UUID(account["id"]))):
        project = await client.post("/v1/projects", json={"title": "Photos"})
        assert project.status_code == 201, project.text
        data = _photo()
        asset = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename="photo.DNG",
            mime="image/x-adobe-dng",
            size_bytes=len(data),
            status=models.AssetStatus.QUEUED,
        )
        PosixStorage.from_env().temp_path_for(str(asset.id)).write_bytes(data)
        async with TestSessionLocal() as db:
            db.add(asset)
            link = models.ProjectAsset(
                user_id=user_id,
                project_id=uuid.UUID(project.json()["id"]),
                asset_id=asset.id,
            )
            db.add(link)
            await db.flush()
            db.add(models.MetadataState(link_id=link.id))
            await db.commit()
        only_own_work.append(asset.id)
        found.append(Library(user_id, client, project.json()["id"], asset.id))
    return found


async def _import(libraries: list[Library]) -> None:
    from backend.worker import worker

    for library in libraries:
        result = await _apart(worker.ingest_asset({}, str(library.asset_id)))
        assert result.get("ok"), result


@pytest.mark.asyncio
async def test_imports(libraries, read, TestSessionLocal):
    await _import(libraries)
    assert {each.by for each in read} == {"decoder", "exiftool"}
    for library in libraries:
        async with TestSessionLocal() as db:
            asset = await db.get(models.Asset, library.asset_id)
        names = (str(asset.id), asset.sha256)
        own = [r for r in read if any(name in str(r.path) for name in names)]
        assert own and {each.owner for each in own} == {library.user_id}
        read[:] = [each for each in read if each not in own]
    assert not read


@pytest.mark.asyncio
async def test_what_somebody_asks_for(libraries, read):
    await _import(libraries)
    look = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 300}
    # Otherwise, the picture of the camera would do.
    look["adjustments"] = {"profile": VIVID}
    for user_id, client, project_id, asset_id in libraries:
        photos = {"photo_ids": [str(asset_id)]}
        export = {**photos, "project_id": project_id, "settings": {}}
        requests = {
            f"/v1/assets/{asset_id}/region": look,
            "/v1/export-jobs": export,
            "/v1/galleries": {**photos, "title": "Shared"},
        }
        for url, body in requests.items():
            read.clear()
            answer = await _apart(client.post(url, json=body))
            assert answer.is_success, answer.text
            assert {each.owner for each in read} == {user_id}, url


@pytest.mark.asyncio
async def test_work_for_everybody(libraries, read, TestSessionLocal):
    """One task develops all photos, and another one writes all ratings."""
    await _import(libraries)
    storage = PosixStorage.from_env()

    async def work() -> None:
        read.clear()
        for _ in libraries:
            assert await raw_development.develop_next()
        assert [each.owner for each in read] == [each.user_id for each in libraries]
        for library in libraries:
            async with TestSessionLocal() as db:
                asset = await db.get(models.Asset, library.asset_id)
            read.clear()
            await write_photo_metadata(asset, models.MetadataState(rating=3), None)
            assert read and {each.owner for each in read} == {library.user_id}

            read.clear()
            storage.remove_derivatives(asset.sha256)
            assert await lost_previews._one(asset.id)
            assert read and {each.owner for each in read} == {library.user_id}
        assert photo_owner.current() is None

    await _apart(work())


@pytest.mark.asyncio
async def test_on_other_computers(libraries, read, connect, tmp_path):  # noqa: F811
    await _import(libraries)
    helper = await connect()
    for library in libraries:
        work = (await _claim(helper))["work"]
        folder = tmp_path / work["id"]
        folder.mkdir()
        for name in work["files"]:
            url = f"/v1/helper/work/{work['id']}/files/{name}"
            (folder / name).write_bytes((await helper.get(url)).content)
        read.clear()
        develop = tasks.Work(tasks.develop, 1)
        await asyncio.to_thread(tasks.calculate, develop, folder, work["details"])
        assert [each.owner for each in read] == [library.user_id]


def test_a_server_that_does_not_say_whose_photo_it_is(tmp_path):
    asked = []

    def run(folder, details):
        asked.append(photo_owner.current())
        return tasks.Result({})

    with photo_owner.photos_of(uuid.uuid4()):
        tasks.calculate(tasks.Work(run, 1), tmp_path, {"turn": 0})
    assert asked == [None]


def test_photos_that_are_read_at_home(monkeypatch, tmp_path):
    from backend.app.services import photo_readings
    from backend.storage_agent.incoming import Incoming
    from backend.storage_agent.vault import INCOMING, Vault

    seen = {}

    def read_photo(path):
        seen[path.relative_to(tmp_path / INCOMING).as_posix()] = photo_owner.current()
        return photo_readings.Reading({"warnings": []}, {})

    monkeypatch.setattr(photo_readings, "read_photo", read_photo)
    incoming = Incoming(Vault(tmp_path, Vault.prepare(tmp_path, take_over=False)))
    for name in ("a.jpg", "Trip/b.jpg", "@mia/c.jpg", "@mia/Trip/d.jpg", "@ben/e.jpg"):
        path = tmp_path / INCOMING / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"photo")
        incoming.look()
        incoming.read(path)
    own, _, mia, _, ben = seen.values()
    assert list(seen.values()) == [own, own, mia, mia, ben]
    assert len({own, mia, ben}) == 3 and None not in seen.values()
