"""Other computers that help: connecting them, their work, and what may go wrong."""

from __future__ import annotations

import asyncio
import hashlib
import sys
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport
from PIL import Image
from sqlalchemy import delete, select, update

from backend.app import models, resources
from backend.app.services import helpers, leases, photo_scan, raw_development
from backend.app.services import recognition_models, shared_work
from backend.app.services.model_files import ModelUnavailable
from backend.app.storage import PosixStorage
from backend.app.version import VERSION
from backend.helper import login as helper_login
from backend.helper import program, tasks

from test_accounts import (  # noqa: F401
    OLD,
    OWNER_PASSWORD,
    _login,
    account,
    browser,
    owner,
)
from test_fast_import import _raw
from test_image_pipeline import _jpeg, add_photo  # noqa: F401

PROGRAM = {"version": VERSION, "source": helpers.source_stamp(), "system": "win32"}
TABLES = (
    models.Lease,
    models.WorkTrouble,
    models.WorkDay,
    models.HelperWork,
    models.Helper,
)


@pytest_asyncio.fixture(autouse=True)
async def only_own_work(app, monkeypatch, TestSessionLocal):
    """What other tests left behind would be handed out first."""
    monkeypatch.setattr(raw_development, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(photo_scan, "SessionLocal", TestSessionLocal)
    from backend.app.routers import helper_work

    monkeypatch.setattr(helper_work, "WAIT_SECONDS", 0)
    ids: list[uuid.UUID] = []
    develop, scan = raw_development.waiting, photo_scan.waiting
    kinds = {
        helpers.DEVELOP: lambda: develop().where(models.Asset.id.in_(ids)),
        helpers.RECOGNIZE: lambda: scan().where(models.PhotoScan.asset_id.in_(ids)),
    }
    monkeypatch.setattr(raw_development, "waiting", kinds[helpers.DEVELOP])
    monkeypatch.setattr(photo_scan, "waiting", kinds[helpers.RECOGNIZE])
    for kind, waiting in kinds.items():
        work = shared_work.KINDS[kind]._replace(waiting=waiting)
        monkeypatch.setitem(shared_work.KINDS, kind, work)
    yield ids
    async with TestSessionLocal() as db:
        for table in TABLES:
            await db.execute(delete(table))
        await helpers.let_server_help_along(db, False)


@pytest.fixture
def raw_photo(add_photo, only_own_work, monkeypatch, TestSessionLocal):  # noqa: F811
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)

    async def _add(gray: float) -> models.Asset:
        asset = await add_photo(_raw(gray), f"raw{gray}.DNG", imported=False)
        assert (await worker.ingest_asset({}, str(asset.id))).get("ok")
        only_own_work.append(asset.id)
        return asset

    return _add


@pytest.fixture
def load(TestSessionLocal):
    async def _load(table, *key):
        async with TestSessionLocal() as db:
            return await db.get(table, key if len(key) > 1 else key[0])

    return _load


async def _code(owner) -> str:  # noqa: F811
    body = {"own_password": OWNER_PASSWORD}
    answer = await owner.post("/v1/helpers/code", json=body)
    assert answer.status_code == 201, answer.text
    return answer.json()["code"]


@pytest_asyncio.fixture
async def connect(owner, browser):  # noqa: F811
    """A computer that says what a helper says."""

    async def _connect(name: str = "Desk", **changes):
        client = browser()
        body = {"code": await _code(owner), "name": name, **PROGRAM, **changes}
        answer = await client.post("/v1/helper/connect", json=body)
        assert answer.status_code == 201, answer.text
        client.headers["Authorization"] = f"Bearer {answer.json()['token']}"
        client.helper_id = uuid.UUID(answer.json()["id"])
        hello = {**PROGRAM, "protocol": helpers.PROTOCOL, **changes}
        answer = await client.post("/v1/helper/hello", json=hello)
        assert answer.status_code == 200, answer.text
        return client

    return _connect


async def _claim(client, kind=helpers.DEVELOP) -> dict:
    answer = await client.post("/v1/helper/claim", json={"kind": kind})
    assert answer.status_code == 200, answer.text
    return answer.json()


async def _finish(client, work, state="done", **more) -> bool:
    url = f"/v1/helper/work/{work['id']}/finish"
    answer = await client.post(url, json={"state": state, **more})
    assert answer.status_code == 200, answer.text
    return answer.json()["stored"]


async def _develop(client, work, folder) -> dict:
    """Does the work and sends the files. The answer is left to the test."""
    folder = folder / work["id"]
    folder.mkdir()
    base = f"/v1/helper/work/{work['id']}/files"
    for name in work["files"]:
        (folder / name).write_bytes((await client.get(f"{base}/{name}")).content)
    result = await asyncio.to_thread(tasks.develop, folder, work["details"])
    for name in result.files:
        answer = await client.put(
            f"{base}/{name}", content=(folder / name).read_bytes()
        )
        assert answer.status_code == 204, answer.text
    return result.answer


# --- connecting ---


@pytest.mark.asyncio
async def test_a_code_connects_one_computer(owner, browser):  # noqa: F811
    wrong = await owner.post("/v1/helpers/code", json={"own_password": "guess guess"})
    assert wrong.status_code == 400
    code = await _code(owner)
    stranger = browser()
    body = {"code": "AAAA-AAAA", "name": "Desk", **PROGRAM}
    assert (await stranger.post("/v1/helper/connect", json=body)).status_code == 400
    # Typed by hand.
    body["code"] = f" {code.lower().replace('-', ' ')}"
    answer = await stranger.post("/v1/helper/connect", json=body)
    assert answer.status_code == 201
    assert answer.json()["name"] == "Desk"
    # Used once, it is worth nothing.
    assert (await stranger.post("/v1/helper/connect", json=body)).status_code == 400
    body["code"] = await _code(owner)
    second = await stranger.post("/v1/helper/connect", json=body)
    assert second.json()["name"] == "Desk 2"
    names = [one["name"] for one in (await owner.get("/v1/helpers")).json()["helpers"]]
    assert names == ["Desk", "Desk 2"]


@pytest.mark.asyncio
async def test_a_code_gets_old(owner, browser, monkeypatch):  # noqa: F811
    code = await _code(owner)
    later = leases.now() + helpers.CODE_LIFETIME + timedelta(seconds=1)
    monkeypatch.setattr(helpers, "now", lambda: later)
    body = {"code": code, "name": "Desk", **PROGRAM}
    assert (await browser().post("/v1/helper/connect", json=body)).status_code == 400


@pytest.mark.asyncio
async def test_codes_cannot_be_guessed(owner, browser):  # noqa: F811
    client = browser(address="203.0.113.8")
    body = {"code": "AAAA-AAAA", "name": "Desk", **PROGRAM}
    answers = [
        (await client.post("/v1/helper/connect", json=body)).status_code
        for _ in range(11)
    ]
    assert answers == [400] * 10 + [429]


@pytest.mark.asyncio
async def test_only_the_owner_sees_and_changes_helpers(
    account, browser, connect, load  # noqa: F811
):
    helper = await connect()
    other = browser()
    assert (await _login(other, account)).status_code == 200
    url = f"/v1/helpers/{helper.helper_id}"
    answers = [
        await other.get("/v1/helpers"),
        await other.post("/v1/helpers/code", json={"own_password": OLD}),
        await other.put("/v1/helpers/settings", json={"server_helps": True}),
        await other.post("/v1/helpers/try-again", json={"kind": "develop"}),
        await other.patch(url, json={"paused": True}),
        await other.delete(url),
    ]
    assert [answer.status_code for answer in answers] == [403] * 6
    assert (await browser().get("/v1/helpers")).status_code == 401
    assert not (await load(models.Helper, helper.helper_id)).paused


@pytest.mark.asyncio
async def test_a_helper_opens_nothing_else(connect, browser, app):  # noqa: F811
    from backend.app import security

    helper = await connect()
    header = {"authorization": helper.headers["authorization"]}
    request = httpx.Request("GET", "http://testserver", headers=header)
    scope = {"type": "http", "headers": request.headers.raw}
    from starlette.requests import Request

    # That of the application, which other tests replace.
    assert security.SESSION_COOKIE_NAME not in Request(scope).cookies
    assert (await helper.get("/v1/helpers")).status_code == 401
    assert (await helper.get("/auth/me")).status_code == 401
    for wrong in ("Bearer nonsense", header["authorization"] + "x", ""):
        answer = await browser().post(
            "/v1/helper/claim",
            json={"kind": "develop"},
            headers={"Authorization": wrong},
        )
        assert answer.status_code == 401


@pytest.mark.asyncio
async def test_a_removed_helper_loses_its_work(
    owner, connect, raw_photo, load  # noqa: F811
):
    photo = await raw_photo(0.523)
    helper = await connect()
    work = (await _claim(helper))["work"]
    assert work["details"]["turn"] == 0 and "original" in work["files"]
    url = f"/v1/helpers/{helper.helper_id}"
    assert (await owner.delete(url)).status_code == 204
    file = await helper.get(f"/v1/helper/work/{work['id']}/files/original")
    assert file.status_code == 401
    assert (await helper.post("/v1/helper/hello", json={})).status_code in (401, 422)
    # The server does it at once.
    assert await raw_development.develop_next()
    assert (await load(models.Asset, photo.id)).developed is None


@pytest.mark.asyncio
async def test_the_other_computer_can_end_the_connection(
    owner, connect, load  # noqa: F811
):
    helper = await connect()
    assert (await helper.delete("/v1/helper/me")).status_code == 204
    assert await load(models.Helper, helper.helper_id) is None
    assert (await _claim_status(helper)) == 401


async def _claim_status(client) -> int:
    body = {"kind": "develop"}
    return (await client.post("/v1/helper/claim", json=body)).status_code


# --- the work ---


@pytest.mark.asyncio
async def test_developed_by_a_helper(
    owner, connect, raw_photo, load, tmp_path  # noqa: F811
):
    photo, second = await raw_photo(0.526), await raw_photo(0.529)
    helper = await connect()
    work = (await _claim(helper))["work"]
    overview = (await owner.get("/v1/helpers")).json()
    assert overview["helpers"][0]["state"] == "working"
    develop = overview["work"][0]
    assert (develop["kind"], develop["waiting"], develop["in_work"]) == (
        "develop",
        1,
        1,
    )
    answer = await _develop(helper, work, tmp_path)
    assert await _finish(helper, work, answer=answer)
    asset = await load(models.Asset, photo.id)
    # The server only trusts its own fingerprints.
    assert asset.developed is None and asset.pixel_hash is None
    assert (asset.width, asset.height) == (1200, 800)
    path = PosixStorage.from_env().derivative_path(asset.sha256, "preview_raw", "jpg")
    with Image.open(path) as image:
        assert image.size == (1200, 800)
    assert not shared_work.folder_of(uuid.UUID(work["id"])).exists()

    # The same photo on the server gives the same pixels.
    async with raw_development.SessionLocal() as db:
        source = await raw_development.source_of(db, photo.id)
    here = await asyncio.to_thread(raw_development.develop_file, *source[:3])
    assert here.pixel_hash == answer["pixel_hash"]

    # It is there, so the server leaves the other one to it.
    assert not await raw_development.develop_next()
    assert (await load(models.Asset, second.id)).developed is False
    overview = (await owner.get("/v1/helpers")).json()
    assert overview["helpers"][0]["work"][0]["done_today"] == 1
    assert overview["work"][0]["done_today_here"] == 0
    # Unless the owner wants both to work.
    await owner.put("/v1/helpers/settings", json={"server_helps": True})
    assert await raw_development.develop_next()
    assert (await load(models.Asset, second.id)).developed is None
    assert (await owner.get("/v1/helpers")).json()["work"][0]["done_today_here"] == 1


@pytest.mark.asyncio
async def test_answers_of_a_helper_delete_no_photos(
    owner, connect, raw_photo, load, tmp_path  # noqa: F811
):
    photos = [await raw_photo(gray) for gray in (0.411, 0.417, 0.423)]
    storage = PosixStorage.from_env()
    originals = [
        storage.path_from_key((await load(models.Asset, photo.id)).storage_uri)
        for photo in photos
    ]
    helper = await connect()
    works = [(await _claim(helper))["work"] for _ in photos]
    answers = [await _develop(helper, work, tmp_path) for work in works]
    # Two get the fingerprint of the third, which the server develops itself.
    same = {"pixel_hash": answers[2]["pixel_hash"]}
    await _finish(helper, works[2], state="failed", reason="x")
    for work, answer in zip(works[:2], answers):
        assert await _finish(helper, work, answer={**answer, **same})
    await owner.put("/v1/helpers/settings", json={"server_helps": True})
    assert await raw_development.develop_next()

    for photo, original in zip(photos, originals):
        assert (await load(models.Asset, photo.id)).developed is None
        assert original.is_file()


@pytest.mark.asyncio
async def test_a_helper_can_only_use_the_picture_of_the_camera(
    connect, raw_photo, load, tmp_path, monkeypatch
):
    photo = await raw_photo(0.431)
    helper = await connect()
    work = (await _claim(helper))["work"]
    monkeypatch.setattr(raw_development.RawReaderService, "develop", lambda *_: None)
    answer = await _develop(helper, work, tmp_path)
    assert answer["pixel_hash"] is None
    assert await _finish(helper, work, answer=answer)
    asset = await load(models.Asset, photo.id)
    assert asset.developed is None and asset.pixel_hash is None


@pytest.mark.asyncio
async def test_a_photo_turned_meanwhile_comes_again(
    connect, raw_photo, load, tmp_path, TestSessionLocal
):
    photo = await raw_photo(0.532)
    helper = await connect()
    work = (await _claim(helper))["work"]
    answer = await _develop(helper, work, tmp_path)
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.Asset).where(models.Asset.id == photo.id).values(turn=1)
        )
        await db.commit()
    assert await _finish(helper, work, answer=answer)
    assert (await load(models.Asset, photo.id)).developed is False
    work = (await _claim(helper))["work"]
    assert work["details"]["turn"] == 1
    assert await _finish(helper, work, answer=await _develop(helper, work, tmp_path))
    asset = await load(models.Asset, photo.id)
    assert (asset.developed, asset.width, asset.height) == (None, 800, 1200)


@pytest.mark.asyncio
async def test_a_late_result_is_not_stored(
    connect, raw_photo, load, tmp_path, TestSessionLocal
):
    photo = await raw_photo(0.535)
    slow, other = await connect("Slow"), await connect("Other")
    work = (await _claim(slow))["work"]
    answer = await _develop(slow, work, tmp_path)
    assert (await _claim(other))["work"] is None
    past = leases.now() - timedelta(seconds=1)
    async with TestSessionLocal() as db:
        await db.execute(update(models.Lease).values(expires_at=past))
        await db.commit()
    again = (await _claim(other))["work"]
    assert again and again["id"] != work["id"]
    late = {"state": "done", "answer": answer}
    url = f"/v1/helper/work/{work['id']}"
    assert (await slow.post(f"{url}/finish", json=late)).status_code == 409
    assert (await slow.post(f"{url}/renew")).status_code == 409
    # Nor can it use the work of the other one.
    url = f"/v1/helper/work/{again['id']}"
    assert (await slow.post(f"{url}/finish", json=late)).status_code == 409
    assert (await load(models.Asset, photo.id)).developed is False
    assert (await other.post(f"{url}/renew")).status_code == 204
    # A sign of life does not help forever.
    async with TestSessionLocal() as db:
        await db.execute(update(models.Lease).values(ends_at=past))
        await db.commit()
    assert (await other.post(f"{url}/renew")).status_code == 409


@pytest.mark.asyncio
async def test_a_failure_goes_to_the_server(owner, connect, raw_photo, load):  # noqa
    photo = await raw_photo(0.538)
    first, second, third = [await connect(name) for name in ("A", "B", "C")]
    work = (await _claim(first))["work"]
    assert not await _finish(first, work, "failed", reason="out of memory")
    # Not again for the same one, and no third one.
    assert (await _claim(first))["work"] is None
    assert not await _finish(second, (await _claim(second))["work"], "failed")
    assert (await _claim(third))["work"] is None
    assert await raw_development.develop_next()
    assert (await load(models.Asset, photo.id)).developed is None
    assert await load(models.WorkTrouble, "develop", photo.id) is None


@pytest.mark.asyncio
async def test_failed_for_all_is_shown_and_tried_again(
    owner, raw_photo, monkeypatch, load  # noqa: F811
):
    photo = await raw_photo(0.541)

    def fail(*_):
        raise OSError("disk")

    with monkeypatch.context() as patch:
        patch.setattr(raw_development, "develop_file", fail)
        assert await raw_development.develop_next()
        assert not await raw_development.develop_next()
    work = (await owner.get("/v1/helpers")).json()["work"][0]
    assert (work["failed"], work["waiting"]) == (1, 0)
    assert work["failed_photos"] == [
        {"asset_id": str(photo.id), "name": photo.original_filename}
    ]
    answer = await owner.post("/v1/helpers/try-again", json={"kind": "develop"})
    assert answer.status_code == 204
    assert await raw_development.develop_next()
    assert (await load(models.Asset, photo.id)).developed is None


@pytest.mark.asyncio
async def test_failed_photos_of_others_have_no_name(
    owner, account, raw_photo, TestSessionLocal  # noqa: F811
):
    photo = await raw_photo(0.544)
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id == photo.id)
            .values(user_id=uuid.UUID(account["id"]))
        )
        db.add(models.WorkTrouble(kind="develop", subject_id=photo.id, failed=True))
        await db.commit()
    work = (await owner.get("/v1/helpers")).json()["work"][0]
    assert (work["failed"], work["failed_photos"]) == (1, [])


@pytest.mark.asyncio
async def test_a_broken_helper_rests(
    owner, connect, raw_photo, TestSessionLocal  # noqa: F811
):
    for gray in (0.547, 0.550, 0.553, 0.556):
        await raw_photo(gray)
    helper = await connect()
    for _ in range(leases.FAILURES_BEFORE_REST):
        await _finish(helper, (await _claim(helper))["work"], "failed", reason="boom")
    claim = await _claim(helper)
    assert claim["refused"] == "resting" and claim["retry_seconds"] > 30
    # So the server works itself.
    assert await raw_development.develop_next()
    (state,) = (await owner.get("/v1/helpers")).json()["helpers"]
    assert state["work"][0]["problem"] == "boom" and state["work"][0]["rests_until"]
    # Switched on again by the owner, it gets another chance.
    url = f"/v1/helpers/{helper.helper_id}"
    await owner.patch(url, json={"kinds": {"develop": True}})
    assert (await _claim(helper))["refused"] is None


@pytest.mark.asyncio
async def test_paused_off_and_outdated(owner, connect, raw_photo):  # noqa: F811
    await raw_photo(0.559)
    helper, old = await connect(), await connect("Old", version="0.1.0")
    url = f"/v1/helpers/{helper.helper_id}"
    assert (await _claim(old))["refused"] == "outdated"
    await owner.patch(url, json={"paused": True, "name": "  Studio  "})
    assert (await _claim(helper))["refused"] == "paused"
    states = {
        one["name"]: one["state"]
        for one in (await owner.get("/v1/helpers")).json()["helpers"]
    }
    assert states == {"Studio": "paused", "Old": "outdated"}
    await owner.patch(url, json={"paused": False, "kinds": {"develop": False}})
    assert (await _claim(helper))["refused"] == "off"
    assert (await owner.patch(url, json={"kinds": {"print": True}})).status_code == 422
    assert (await owner.patch(url, json={"name": " "})).status_code == 422
    # Nobody else does it.
    assert await raw_development.develop_next()


@pytest.mark.asyncio
async def test_goodbye_returns_the_work(connect, raw_photo, owner):  # noqa: F811
    await raw_photo(0.562)
    helper = await connect()
    assert (await _claim(helper))["work"]
    assert not await raw_development.develop_next()
    assert (await helper.post("/v1/helper/bye")).status_code == 204
    (state,) = (await owner.get("/v1/helpers")).json()["helpers"]
    assert state["state"] == "away"
    assert await raw_development.develop_next()


@pytest.mark.asyncio
async def test_a_missing_original_is_left_to_the_server(connect, raw_photo, load):
    photo = await raw_photo(0.565)
    asset = await load(models.Asset, photo.id)
    PosixStorage.from_env().path_from_key(asset.storage_uri).unlink()
    helper = await connect()
    assert (await _claim(helper))["work"] is None
    trouble = await load(models.WorkTrouble, "develop", photo.id)
    assert trouble.tries == leases.MOST_HELPERS and not trouble.failed
    # Which makes the best of the picture of the camera.
    assert await raw_development.develop_next()


@pytest.mark.asyncio
async def test_wrong_results_are_refused(connect, raw_photo, load, tmp_path):
    photos = [await raw_photo(gray) for gray in (0.568, 0.571)]
    helper = await connect()
    work = (await _claim(helper))["work"]
    base = f"/v1/helper/work/{work['id']}/files"
    answer = await _develop(helper, work, tmp_path)
    for name in ("original", "..%2Fx", "other"):
        put = await helper.put(f"{base}/{name}", content=b"x")
        assert put.status_code in (400, 404)
        if name != "original":
            assert (await helper.get(f"{base}/{name}")).status_code == 404
    assert not await _finish(helper, work, answer={**answer, "width": 5})
    trouble = await load(models.WorkTrouble, "develop", photos[0].id)
    assert "size" in trouble.reason
    work = (await _claim(helper))["work"]
    answer = await _develop(helper, work, tmp_path)
    page = b"<script>alert(1)</script>"
    await helper.put(f"/v1/helper/work/{work['id']}/files/preview_raw", content=page)
    assert not await _finish(helper, work, answer=answer)
    assert not (await load(models.Asset, photos[1].id)).pixel_hash


def _seen(**changes) -> dict:
    look = [1.0] + [0.0] * 767
    return {
        "kind": "photo",
        "label": None,
        "score": None,
        "box": [0, 0, 1, 1],
        "look": look,
        "face_box": None,
        "face": None,
        "face_clear": False,
        **changes,
    }


@pytest.mark.parametrize(
    "changes",
    [
        {"look": [1.0]},
        {"look": [9.0] + [0.0] * 767},
        {"kind": "Person"},
        {"label": "Nonsense"},
        {"box": [0, 0, 7, 1]},
        {"box": [0, 0, 1]},
        {"score": 2},
        {"user_id": "x"},
    ],
)
def test_wrong_things_are_refused(changes):
    with pytest.raises(ValueError):
        shared_work._read_seen({"seen": [_seen(**changes)]})
    assert len(shared_work._read_seen({"seen": [_seen()]})) == 1


# --- the program of the helper ---


class _Server(ASGITransport):
    """The network between both, which can fail."""

    def __init__(self, app) -> None:
        super().__init__(app=app, client=("192.0.2.7", 5000))
        self.is_down = False
        self.requests: list[str] = []

    async def handle_async_request(self, request):
        self.requests.append(request.url.path)
        if self.is_down:
            raise httpx.ConnectError("down")
        return await super().handle_async_request(request)


@pytest.mark.asyncio
async def test_connects_under_a_public_name(app, owner, monkeypatch):  # noqa: F811
    """A server that has just started does not know this name yet."""
    from backend.app import security
    from backend.app.middleware import KnownHostMiddleware

    monkeypatch.setattr(
        security, "has_signed_session", lambda request: bool(request.cookies)
    )

    def guarded():
        settings = SimpleNamespace(allowed_hosts="", allowed_origins=[])
        return ASGITransport(KnownHostMiddleware(app, settings))

    client = httpx.AsyncClient
    address = "https://photos.example.com"
    async with client(transport=guarded(), base_url=address) as stranger:
        assert (await stranger.get("/health")).status_code == 421
    monkeypatch.setattr(
        helper_login.httpx,
        "AsyncClient",
        lambda **options: client(**{"transport": guarded(), **options}),
    )
    login = await helper_login.connect(address, await _code(owner), "Desk")
    assert login.server == address
    assert await helper_login.disconnect(login)


@pytest.fixture
def run(app, owner, monkeypatch, tmp_path):  # noqa: F811
    """Ends inside of the test, because the event loop does as well."""
    server = _Server(app)
    monkeypatch.setattr(program.Awake, "set", lambda *_: None)
    client = httpx.AsyncClient
    monkeypatch.setattr(
        helper_login.httpx,
        "AsyncClient",
        lambda **options: client(**{**options, "transport": server}),
    )

    @asynccontextmanager
    async def _run(**options):
        login = await helper_login.connect("testserver/x", await _code(owner), "Desk")
        assert login.server == "http://testserver"
        one = program.HelperProgram(login, tmp_path, transport=server, **options)
        one.server = server
        one.task = asyncio.create_task(one.run())
        try:
            yield one
        finally:
            one.task.cancel()
            await asyncio.gather(one.task, return_exceptions=True)

    return _run


async def _until(is_so, seconds: float = 60) -> None:
    async with asyncio.timeout(seconds):
        while True:
            result = is_so()
            if await result if asyncio.iscoroutine(result) else result:
                return
            await asyncio.sleep(0.05)


@pytest.mark.asyncio
@pytest.mark.parametrize("request_of", ["/hello", "/claim"])
async def test_the_program_ends_even_if_the_line_breaks_at_that_moment(run, request_of):
    async with run() as helper:
        answer, asks = helper.server.handle_async_request, asyncio.Event()

        async def breaks(request):
            if request.url.path.endswith(request_of):
                asks.set()
                try:
                    await asyncio.sleep(60)
                except asyncio.CancelledError:
                    raise httpx.ReadError("cut") from None
            return await answer(request)

        helper.server.handle_async_request = breaks
        async with asyncio.timeout(30):
            await asks.wait()
        helper.task.cancel()
        await asyncio.wait({helper.task}, timeout=10)
        assert helper.task.cancelled()


@pytest.mark.asyncio
async def test_the_program_develops_all(run, raw_photo, load, tmp_path):
    photos = [await raw_photo(gray) for gray in (0.574, 0.577, 0.580)]
    async with run() as helper:
        await _until(lambda: helper.status.done == 3)
        for photo in photos:
            asset = await load(models.Asset, photo.id)
            assert asset.developed is None and asset.width
        await _until(lambda: helper.status.state == "ready")
        assert not list((tmp_path / "work").iterdir())
        assert helper.status.failed == 0


@pytest.mark.asyncio
async def test_the_program_recognizes(
    run, add_photo, only_own_work, load, monkeypatch, TestSessionLocal  # noqa: F811
):
    from backend.app.services.derivatives import LARGE_PREVIEW_VARIANT, file_variant
    from test_things import BIKE, FACE, PERSON, FakeModels

    fake = FakeModels()
    fake.found, fake.faces = [BIKE, PERSON], [FACE]
    fake.error = ModelUnavailable("x")
    for name in ("find_things", "find_faces", "describe", "describe_face"):
        monkeypatch.setattr(recognition_models, name, getattr(fake, name))
    monkeypatch.setattr(program, "_LATER", 0.2)
    asset = await add_photo(_jpeg((800, 400)))
    only_own_work.append(asset.id)
    settings = photo_scan.ScanSettings(things=True, people=True)
    async with TestSessionLocal() as db:
        await photo_scan.save_settings(db, asset.user_id, settings)
        row = await db.get(models.Asset, asset.id)
        variant = file_variant(LARGE_PREVIEW_VARIANT, row.turn, row.developed)
        path = PosixStorage.from_env().derivative_path(row.sha256, variant, "jpg")
        path.write_bytes(_jpeg((800, 400)))
        await photo_scan.queue_imported(db, row)
    try:
        async with run() as helper:
            await _until(lambda: helper.status.problem)
            assert "models" in helper.status.problem
            fake.error = None
            await _until(lambda: helper.status.done == 1)
            assert helper.status.problem is None
            async with TestSessionLocal() as db:
                things = list(
                    await db.scalars(
                        select(models.PhotoThing).where(
                            models.PhotoThing.asset_id == asset.id
                        )
                    )
                )
            assert sorted(thing.kind for thing in things) == [
                "person",
                "photo",
                "thing",
            ]
            assert (await load(models.PhotoScan, asset.id)).with_people
    finally:
        async with TestSessionLocal() as db:
            await photo_scan.forget_all(db, asset.user_id)
            await photo_scan.save_settings(db, asset.user_id, photo_scan.ScanSettings())
            await db.commit()


@pytest.mark.asyncio
async def test_the_program_survives_a_restart_of_the_server(
    run, raw_photo, load, monkeypatch
):
    async with run() as helper:
        await _until(lambda: helper.status.state == "ready")
        helper.server.is_down = True
        await _until(lambda: helper.status.state == "unreachable")
        photo = await raw_photo(0.583)
        helper.server.is_down = False
        await _until(lambda: helper.status.done == 1)
        assert (await load(models.Asset, photo.id)).developed is None


@pytest.mark.asyncio
async def test_a_failure_of_the_program(run, raw_photo, load):
    def fail(*_):
        raise MemoryError("too large")

    photo = await raw_photo(0.586)
    async with run(work={helpers.DEVELOP: tasks.Work(fail, 1)}) as helper:
        await _until(lambda: helper.status.failed == 1)
        trouble = await load(models.WorkTrouble, "develop", photo.id)
        assert "MemoryError" in trouble.reason
        assert await raw_development.develop_next()


@pytest.mark.asyncio
async def test_a_deleted_photo_does_not_end_the_connection(
    run, raw_photo, TestSessionLocal, monkeypatch
):
    photo = await raw_photo(0.589)
    load_file = program.HelperProgram._load

    async def late(self, client, path, target):
        async with TestSessionLocal() as db:
            await db.execute(
                delete(models.ProjectAsset).where(
                    models.ProjectAsset.asset_id == photo.id
                )
            )
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == photo.id)
                .values(storage_uri="originals/gone.dng", developed=None)
            )
            await db.commit()
        await load_file(self, client, path, target)

    monkeypatch.setattr(program.HelperProgram, "_load", late)
    async with run() as helper:
        await _until(lambda: any("finish" in path for path in helper.server.requests))
        await _until(lambda: helper.status.state == "ready")
        assert helper.server.requests.count("/v1/helper/hello") == 1
        assert (helper.status.done, helper.status.failed) == (0, 0)


@pytest.mark.asyncio
async def test_removed_at_the_server(run, owner, raw_photo):  # noqa: F811
    async with run() as helper:
        await _until(lambda: helper.status.state == "ready")
        (known,) = (await owner.get("/v1/helpers")).json()["helpers"]
        await owner.delete(f"/v1/helpers/{known['id']}")
        await _until(helper.task.done)
        assert isinstance(helper.task.exception(), program.Removed)
        assert helper.status.state == "removed"


@pytest.mark.asyncio
async def test_the_token_stays_away_from_another_server(run, monkeypatch):
    async def other(_client):
        return "of somebody else"

    monkeypatch.setattr(program, "identity_of", other)
    async with run() as helper:
        await _until(lambda: helper.status.state == "foreign")
        assert not [p for p in helper.server.requests if p == "/v1/helper/hello"]


def test_addresses():
    known = {
        "pi:8000": "http://pi:8000",
        " https://photos.example.com/devices ": "https://photos.example.com",
        "pi.tail1234.ts.net": "https://pi.tail1234.ts.net",
        "http://[fd00::1]:8000/": "http://[fd00::1]:8000",
    }
    assert {typed: helper_login.address_of(typed) for typed in known} == known
    for wrong in ("", "ftp://pi", "pi:port", "http://"):
        with pytest.raises(helper_login.ConnectError):
            helper_login.address_of(wrong)


def test_as_many_photos_as_the_computer_can_take():
    gib = 1024**3
    assert resources.photos_at_once(4, 8 * gib) == 1
    assert resources.photos_at_once(16, 32 * gib) == 4
    assert resources.photos_at_once(16, 8 * gib) == 2
    assert resources.photos_at_once(2, 0) == 1


@pytest.mark.asyncio
async def test_a_larger_server_develops_several_photos(monkeypatch):
    # Two that develop, and this test.
    meeting = asyncio.Barrier(3)
    others = asyncio.all_tasks()

    async def develop_next() -> bool:
        await meeting.wait()
        return True

    monkeypatch.setattr(raw_development, "DEVELOPED_AT_ONCE", 2)
    monkeypatch.setattr(raw_development, "develop_next", develop_next)
    work = asyncio.create_task(raw_development.develop_forever(lambda: True))
    async with asyncio.timeout(10):
        await meeting.wait()
    work.cancel()
    with pytest.raises(asyncio.CancelledError):
        await work
    assert asyncio.all_tasks() <= others


def test_a_container_can_have_less_than_the_computer(tmp_path, monkeypatch):
    monkeypatch.setattr(resources, "_CONTROL_GROUP", tmp_path)
    cores, memory = resources.core_count(), resources.memory_bytes()
    assert cores >= 1 and memory > 0
    (tmp_path / "cpu.max").write_text("max 100000\n")
    (tmp_path / "memory.max").write_text("max\n")
    assert (resources.core_count(), resources.memory_bytes()) == (cores, memory)
    (tmp_path / "cpu.max").write_text("50000 100000\n")
    (tmp_path / "memory.max").write_text("1048576\n")
    assert (resources.core_count(), resources.memory_bytes()) == (1, 1048576)


def test_a_container_of_an_older_system_has_its_limits(tmp_path, monkeypatch):
    monkeypatch.setattr(resources, "_CONTROL_GROUP", tmp_path)
    everything = (resources.core_count(), resources.memory_bytes())
    for folder in ("cpu", "memory"):
        (tmp_path / folder).mkdir()
    quota = tmp_path / "cpu" / "cpu.cfs_quota_us"
    limit = tmp_path / "memory" / "memory.limit_in_bytes"
    (tmp_path / "cpu" / "cpu.cfs_period_us").write_text("100000\n")
    # What it says without a limit.
    quota.write_text("-1\n")
    limit.write_text("9223372036854771712\n")
    assert (resources.core_count(), resources.memory_bytes()) == everything
    quota.write_text("100000\n")
    limit.write_text("1048576\n")
    assert (resources.core_count(), resources.memory_bytes()) == (1, 1048576)


def test_only_this_user_reads_the_login(tmp_path):
    login = helper_login.Login("http://pi", "Desk", "secret", "key")
    helper_login.save(tmp_path / "new", login)
    assert helper_login.load(tmp_path / "new") == login
    if sys.platform != "win32":
        # Windows keeps others away from the folders of a user in another way.
        assert (tmp_path / "new" / "login.json").stat().st_mode & 0o077 == 0
    helper_login.forget(tmp_path / "new")
    assert helper_login.load(tmp_path / "new") is None


@pytest.mark.asyncio
async def test_a_helper_beside_the_storage_takes_the_original_there(
    run, raw_photo, load, tmp_path, TestSessionLocal
):
    photo = await raw_photo(0.595)
    # As it is after the import.
    photo = await load(models.Asset, photo.id)
    original = PosixStorage.from_env().path_from_key(photo.storage_uri)
    # The storage has the names of today, which photos of tests lack.
    key = f"originals/a/2024/{original.stem}.dng"
    there = tmp_path / "nas" / "a/2024" / f"{original.stem}.dng"
    there.parent.mkdir(parents=True)
    there.write_bytes(original.read_bytes())
    moment = datetime.now(timezone.utc)
    async with TestSessionLocal() as db:
        agent = models.StorageAgent(
            name="NAS",
            public_key="",
            folder_mark="0" * 32,
            commitment="",
            number="",
            confirmed_at=moment,
        )
        db.add(agent)
        await db.flush()
        db.add(
            models.HomeCopy(
                agent_id=agent.id,
                asset_id=photo.id,
                key=key,
                size=there.stat().st_size,
                sha256=hashlib.sha256(there.read_bytes()).hexdigest(),
                stored_at=moment,
                checked_at=moment,
            )
        )
        await db.commit()
    try:
        async with run(originals=tmp_path / "nas") as helper:
            await _until(lambda: helper.status.done == 1)
            loaded = [p for p in helper.server.requests if p.endswith("/original")]
            assert not loaded
        assert (await load(models.Asset, photo.id)).developed is None
        # Another file with this name is not used.
        there.write_bytes(b"x" * there.stat().st_size)
        other = program.HelperProgram(None, tmp_path, originals=tmp_path / "nas")
        known = {"key": key, "size": there.stat().st_size, "sha256": "0" * 64}
        assert not other._take_from_home(known, tmp_path / "out")
        assert not other._take_from_home({**known, "key": "../x"}, tmp_path / "out")
        assert not other._take_from_home(None, tmp_path / "out")
    finally:
        async with TestSessionLocal() as db:
            await db.execute(delete(models.HomeCopy))
            await db.execute(delete(models.StorageAgent))
            await db.commit()
