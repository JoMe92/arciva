"""The storage at home: connecting it, its orders, and what a bad server can do."""

from __future__ import annotations

import asyncio
import gzip
import hashlib
import json
import os
import shutil
import threading
import time
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path

import httpx
import numpy as np
import pytest
import pytest_asyncio
from httpx import ASGITransport
from sqlalchemy import delete, select, update

from backend.app import files, models
from backend.app.originals import OriginalAtHome
from backend.app.routers import storage_work
from backend.app.services import (
    annotations,
    backups,
    derivatives,
    home_files,
    home_imports,
    home_orders,
    home_storage,
    home_words,
    identity,
    original_places,
    photo_readings,
    signed_requests,
    sounds,
    trash,
)
from backend.app.storage import PosixStorage, placeholder
from backend.helper.login import ConnectError
from backend.storage_agent import incoming, limits, login, orders, server_backups
from backend.storage_agent import program as program_module
from backend.storage_agent.program import StorageProgram
from backend.storage_agent.server_backups import ServerBackups
from backend.storage_agent.vault import (
    Missing,
    NotThere,
    Other,
    Refused,
    Taken,
    Vault,
)

from backend.worker import worker

from test_accounts import (  # noqa: F401
    OWNER_PASSWORD,
    _login,
    account,
    browser,
    owner,
)
from raw_files import dng
from test_image_pipeline import _export, _jpeg, add_photo  # noqa: F401
from test_originals_location import drive  # noqa: F401

SERVER = "http://localhost"
SINCE = datetime.now(timezone.utc).isoformat()
OLD = datetime.now(timezone.utc) - timedelta(days=3)


@pytest.fixture(autouse=True)
def fresh_book(monkeypatch):
    # Each test has its own event loop, and other clocks do not matter here.
    monkeypatch.setattr(home_orders, "book", home_orders.Book())
    monkeypatch.setattr(home_orders, "QUIET_SECONDS", 0)
    monkeypatch.setattr(home_orders, "ON_ITS_WAY_SECONDS", 1)
    monkeypatch.setattr(storage_work, "checker", signed_requests.Checker())
    monkeypatch.setattr(storage_work, "WAIT_SECONDS", 0.2)
    monkeypatch.setattr(storage_work, "LOOK_SECONDS", 0.05)


@pytest_asyncio.fixture
async def library(
    app, drive, monkeypatch, test_settings, TestSessionLocal  # noqa: F811
):
    """A server that has no photos of other tests."""
    # Imported above, so before the app fixture has replaced it.
    for module in (home_orders, home_storage, home_imports, storage_work, backups):
        monkeypatch.setattr(module, "get_settings", lambda: test_settings)
    monkeypatch.setattr(home_orders, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(original_places, "SessionLocal", TestSessionLocal)
    async with TestSessionLocal() as db:
        for table in (models.HomeCopy, models.StorageAgent):
            await db.execute(delete(table))
        ids = (
            await db.scalars(
                select(models.Asset.id), execution_options={"include_deleted": True}
            )
        ).all()
        for asset_id in ids:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == asset_id)
                .values(storage_uri=None, status=models.AssetStatus.ERROR)
                .execution_options(include_deleted=True, synchronize_session=False)
            )
        await db.commit()
    yield drive
    async with TestSessionLocal() as db:
        for table in (models.HomeCopy, models.StorageAgent):
            await db.execute(delete(table))
        await home_storage.set_only_at_home(db, False)


@pytest.fixture
def photo(library, TestSessionLocal):
    async def _photo(name="a.jpg", content=None, user=None) -> models.Asset:
        content = content or uuid.uuid4().bytes * 100
        key = f"originals/test/2024/07/{name}"
        path = library.storage.place_of(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        async with TestSessionLocal() as db:
            asset = models.Asset(
                user_id=user or uuid.UUID("12345678-1234-5678-1234-567812345678"),
                original_filename=name,
                mime="image/jpeg",
                size_bytes=len(content),
                status=models.AssetStatus.READY,
                sha256=hashlib.sha256(content).hexdigest(),
                storage_uri=key,
            )
            db.add(asset)
            await db.commit()
        asset.content = content
        return asset

    return _photo


class Home:
    """The other side: a folder, and the program that looks after it."""

    def __init__(self, app, owner, tmp_path):  # noqa: F811
        self.app, self.owner = app, owner
        self.folder = tmp_path / "home"
        self.data = tmp_path / "agent"
        self.folder.mkdir()
        self.data.mkdir()
        self.transport = ASGITransport(app=app)
        self.known = None

    async def code(self, **more) -> str:
        body = {"own_password": OWNER_PASSWORD, **more}
        answer = await self.owner.post("/v1/home-storage/code", json=body)
        assert answer.status_code == 201, answer.text
        return answer.json()["code"]

    async def connect(self, *, confirm=True, code=None, folder=None, **more):
        folder = folder or self.folder
        mark = Vault.prepare(folder, take_over=False)
        self.known = await login.connect(
            SERVER,
            code or await self.code(**more),
            "NAS",
            folder,
            mark,
            SINCE,
            transport=self.transport,
        )
        self.known = replace(self.known, confirmed=True)
        login.save(self.data, self.known)
        if confirm:
            url = f"/v1/home-storage/{self.known.id}/confirm"
            assert (await self.owner.post(url)).status_code == 204
        return self

    @property
    def vault(self) -> Vault:
        return Vault(Path(self.known.folder), self.known.folder_mark)

    def path(self, asset) -> Path:
        return self.vault.folder / asset.storage_uri.removeprefix("originals/")

    def program(self, transport=None) -> StorageProgram:
        limits.change_limits(self.data, reserve_gb=0)
        return StorageProgram(
            self.known, self.data, transport=transport or self.transport
        )

    async def work_until(self, is_so, program=None, seconds=90):
        """Runs the program until something is as it should be."""
        program = program or self.program()
        threads, loop = ThreadPoolExecutor(), asyncio.get_running_loop()
        loop.set_default_executor(threads)
        task = asyncio.create_task(program.run())
        end = time.monotonic() + seconds
        try:
            while True:
                found = is_so()
                if asyncio.iscoroutine(found):
                    found = await found
                if found:
                    return program
                if task.done():
                    task.result()
                assert time.monotonic() < end, program.status
                await asyncio.sleep(0.05)
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            # A thread goes on without its task, and Windows does not let the test change
            # a file that it still reads.
            loop.set_default_executor(ThreadPoolExecutor())
            await asyncio.to_thread(threads.shutdown)

    async def seen(self) -> dict:
        answer = await self.owner.get("/v1/home-storage")
        assert answer.status_code == 200, answer.text
        return answer.json()


@pytest_asyncio.fixture
async def home(app, owner, library, tmp_path):  # noqa: F811
    return Home(app, owner, tmp_path)


@pytest.fixture
def copy_of(TestSessionLocal):
    async def _copy_of(asset):
        async with TestSessionLocal() as db:
            return await db.scalar(
                select(models.HomeCopy).where(models.HomeCopy.asset_id == asset.id)
            )

    return _copy_of


@pytest.fixture
def change(TestSessionLocal):
    async def _change(asset, **values):
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == asset.id)
                .values(**values)
                .execution_options(include_deleted=True)
            )
            await db.commit()

    return _change


def _in_work(assets) -> bool:
    """The server keeps a photo until its order has ended, which is later than its file
    or its row in the database say. On a busy computer, a test can be faster."""
    ids = {asset.id for asset in assets}
    waiting = set(home_files.wishes(PosixStorage.from_env()))
    return bool(ids & (waiting | {o.subject for o in home_orders.book.alive()}))


async def _free(TestSessionLocal, home, *assets) -> int:
    """As if a day had passed."""
    async with TestSessionLocal() as db:
        await db.execute(update(models.HomeCopy).values(stored_at=OLD))
        # The program that has just ended.
        seen = datetime.now(timezone.utc)
        await db.execute(update(models.StorageAgent).values(last_seen_at=seen))
        await home_storage.set_only_at_home(db, True)
    # An order that the program did not finish keeps its photo here, but not for a day.
    home_orders.book.orders.clear()
    for asset in assets:
        path = PosixStorage.from_env().place_of(asset.storage_uri)
        if path.exists():
            os.utime(path, (OLD.timestamp(), path.stat().st_mtime))
    async with TestSessionLocal() as db:
        return await home_orders.free_some(db)


# --- signatures ---


def test_words_are_enough_and_different():
    assert len(home_words.WORDS) == len(set(home_words.WORDS)) == 256
    first = home_words.words("a", "b", "c", "d")
    assert len(first.split()) == 6
    for other in ("xbcd", "axcd", "abxd", "abcx"):
        assert home_words.words(*other) != first


def test_a_signature_covers_everything_that_matters(monkeypatch):
    from cryptography.hazmat.primitives.asymmetric import ec

    key, other = (ec.generate_private_key(ec.SECP256R1()) for _ in range(2))
    public = signed_requests.public_text(key.public_key())
    given = signed_requests.sign(key, "0", "POST", "/a", "x=1", b"text")
    headers = {name.lower(): value for name, value in given.items()}
    checker = signed_requests.Checker()

    def check(method="POST", path="/a", query="x=1", by=public, checker=checker):
        checker.check(signed_requests.read(headers, method, path, query), by)

    for changed in (
        {"method": "PUT"},
        {"path": "/b"},
        {"query": "x=2"},
        {"by": signed_requests.public_text(other.public_key())},
        {"by": ""},
    ):
        with pytest.raises(signed_requests.BadSignature):
            check(**changed)
    check()
    with pytest.raises(signed_requests.BadSignature, match="before"):
        check()
    now = time.time()
    monkeypatch.setattr(signed_requests.time, "time", lambda: now + 600)
    with pytest.raises(signed_requests.WrongClock):
        check(checker=signed_requests.Checker())
    headers["signature-input"] += "x"
    with pytest.raises(signed_requests.BadSignature):
        check()


# --- connecting ---


@pytest.mark.asyncio
async def test_a_code_connects_once_and_waits_for_the_owner(home, photo):
    await photo()
    code = await home.code()
    await home.connect(code=code, confirm=False)
    seen = (await home.seen())["agents"][0]
    assert seen["state"] == "unconfirmed" and seen["words"] == home.known.words
    program = home.program()
    await home.work_until(lambda: program.status.state == "unconfirmed", program)
    assert not list(home.vault.photos())
    async with program._client() as client:
        with pytest.raises(Exception, match="compared the words"):
            await program._post(
                client, "/next", {"accepts": [], "status": program._for_server()}
            )
    with pytest.raises(ConnectError, match="wrong or too old"):
        await home.connect(code=code)


@pytest.mark.asyncio
async def test_the_words_follow_from_numbers_that_were_fixed_before(
    home, library, TestSessionLocal
):
    class Curious(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            if request.url.path.endswith("/number"):
                return httpx.Response(500, json={"detail": "cut"})
            return await good.handle_async_request(request)

    good, home.transport = home.transport, Curious()
    with pytest.raises(ConnectError, match="cut"):
        await home.connect(confirm=False)
    home.transport = good
    (agent,) = (await home.seen())["agents"]
    assert agent["words"] is None
    url = f"/v1/home-storage/{agent['id']}"
    assert (await home.owner.post(f"{url}/confirm")).status_code == 409
    async with TestSessionLocal() as db:
        known = await db.get(models.StorageAgent, uuid.UUID(agent["id"]))
        with pytest.raises(home_storage.Refused):
            home_storage.show_number(known, home_words.new_number())
        assert known.words is None
    assert (await home.owner.delete(url)).status_code == 204


@pytest.mark.asyncio
async def test_without_a_storage_all_is_as_before(home, library):
    # Edits of all accounts are only written for a storage that somebody has confirmed.
    await home.connect(confirm=False)
    assert not library.storage.home.exists()
    url = f"/v1/home-storage/{home.known.id}"
    assert (await home.owner.post(f"{url}/confirm")).status_code == 204
    assert library.storage.home.is_dir()
    assert (await home.owner.delete(url)).status_code == 204
    assert not library.storage.home.exists()


@pytest.mark.asyncio
async def test_only_the_owner_sees_the_storage(
    home, photo, account, browser, TestSessionLocal  # noqa: F811
):
    asset = await photo()
    await home.connect()
    client = browser()
    assert (await _login(client, account)).status_code == 200
    body = {"own_password": OWNER_PASSWORD}
    url = f"/v1/home-storage/{home.known.id}"
    for answer in (
        await client.get("/v1/home-storage"),
        await client.post("/v1/home-storage/code", json=body),
        await client.put("/v1/home-storage/settings", json={"only_at_home": True}),
        await client.post(f"{url}/confirm"),
        await client.post(f"{url}/check"),
        await client.patch(url, json={"name": "Mine"}),
        await client.delete(url),
    ):
        assert answer.status_code == 403
    # Everybody only hears of their own photos.
    async with TestSessionLocal() as db:
        theirs = await home_storage.waiting_of(db, uuid.UUID(account["id"]))
        own = await home_storage.waiting_of(db, asset.user_id)
    assert theirs.connected and not theirs.asset_ids
    assert own.asset_ids == [asset.id]


@pytest.mark.asyncio
async def test_reaches_a_server_that_does_not_know_its_name(
    home, app, monkeypatch, tmp_path
):
    """After a restart, a server without ALLOWED_HOSTS has seen no public name yet."""
    from types import SimpleNamespace

    from backend.app import security
    from backend.app.middleware import KnownHostMiddleware

    monkeypatch.setattr(
        security, "has_signed_session", lambda request: bool(request.cookies)
    )

    def guarded():
        settings = SimpleNamespace(allowed_hosts="", allowed_origins=[])
        return ASGITransport(KnownHostMiddleware(app, settings))

    address = "https://photos.example.com"
    async with httpx.AsyncClient(transport=guarded(), base_url=address) as stranger:
        assert (await stranger.get("/health")).status_code == 421
    monkeypatch.setitem(globals(), "SERVER", address)
    home.transport = guarded()
    await home.connect()
    program = home.program(transport=guarded())
    async with program._client() as client:
        assert await program._hello(client, "connected")


@pytest.mark.asyncio
@pytest.mark.parametrize("request_of", ["/hello", "/next"])
async def test_ends_even_if_the_line_breaks_at_that_moment(home, request_of):
    asks = asyncio.Event()

    class Breaks(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            if request.url.path.endswith(request_of):
                asks.set()
                try:
                    await asyncio.sleep(60)
                except asyncio.CancelledError:
                    raise httpx.ReadError("cut") from None
            return await home.transport.handle_async_request(request)

    await home.connect()
    program = asyncio.create_task(home.program(Breaks()).run())
    async with asyncio.timeout(30):
        await asks.wait()
    program.cancel()
    await asyncio.wait({program}, timeout=10)
    ended = program.cancelled()
    program.cancel()
    assert ended


@pytest.mark.asyncio
async def test_a_request_counts_once_and_only_as_it_was_sent(home, app):
    await home.connect()
    body = {**login.program(), "folder_mark": home.known.folder_mark}
    body["status"] = {"state": "connected"}
    content, path = json.dumps(body).encode(), "/v1/storage/hello"
    signed = signed_requests.sign(
        home.known.key, home.known.id, "POST", path, "", content
    )
    headers = {**signed, "Content-Type": "application/json"}
    async with httpx.AsyncClient(transport=home.transport, base_url=SERVER) as client:
        changed = content.replace(b"connected", b"drive_gone")
        refused = await client.post(path, content=changed, headers=headers)
        assert refused.status_code == 401
        headers.update(
            signed_requests.sign(
                home.known.key, home.known.id, "POST", path, "", content
            )
        )
        good = await client.post(path, content=content, headers=headers)
        assert good.status_code == 200, good.text
        again = await client.post(path, content=content, headers=headers)
        assert again.status_code == 401
        assert (await client.post(path, content=content)).status_code == 401


@pytest.mark.asyncio
async def test_a_removed_storage_is_refused_at_once(home, photo):
    asset = await photo()
    await home.connect()
    program = await home.work_until(lambda: home.path(asset).exists())
    async with program._client() as client:
        url = f"/v1/home-storage/{home.known.id}"
        assert (await home.owner.delete(url)).status_code == 204
        with pytest.raises(Exception, match="not connected"):
            await program._hello(client, "connected")
    assert home.path(asset).read_bytes() == asset.content
    assert not (await home.seen())["agents"]


def test_addresses_without_https_are_refused():
    assert login.safe_address("photos.example.org") == "https://photos.example.org"
    assert login.safe_address("https://a.example/x") == "https://a.example"
    with pytest.raises(ConnectError):
        login.safe_address("http://photos.example.org")


# --- storing and bringing back ---


@pytest.mark.asyncio
async def test_photos_go_home_and_come_back(
    home, photo, copy_of, library, TestSessionLocal
):
    # More than one piece.
    large = os.urandom(3 * 1024 * 1024)
    assets = [await photo("a.jpg"), await photo("b.nef", large)]
    await home.connect()
    program = await home.work_until(lambda: _all_copied(copy_of, assets))
    assert (program.status.stored, program.status.photos) == (2, 2)
    for asset in assets:
        assert home.path(asset).read_bytes() == asset.content
        assert (await copy_of(asset)).here
    # Nothing leaves the server before the owner wants it.
    async with TestSessionLocal() as db:
        assert await home_orders.free_some(db) == 0
    assert await _free(TestSessionLocal, home, assets[1]) == 1
    storage = library.storage
    key = assets[1].storage_uri
    assert not storage.place_of(key).exists()
    with pytest.raises(OriginalAtHome):
        storage.path_from_key(key)
    assert storage.has_original(key)
    assert home_files.measure(storage, key).size == len(large)
    asked = asyncio.create_task(home_files.bring(storage, key))

    async def is_noted():
        return asked.done() and (await home.seen())["agents"][0]["only_there"] == 0

    await home.work_until(is_noted)
    assert (await asked).read_bytes() == large


async def _all_copied(copy_of, assets) -> bool:
    copied = all([await copy_of(asset) for asset in assets])
    return copied and not _in_work(assets)


@pytest.mark.asyncio
async def test_everything_comes_back_if_the_owner_wants(
    home, photo, copy_of, TestSessionLocal
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    assert await _free(TestSessionLocal, home, asset) == 1
    # Until then, it cannot be removed.
    url = f"/v1/home-storage/{home.known.id}"
    assert (await home.owner.delete(url)).status_code == 409
    body = {"only_at_home": False}
    answer = await home.owner.put("/v1/home-storage/settings", json=body)
    assert answer.status_code == 200, answer.text
    place = PosixStorage.from_env().place_of(asset.storage_uri)

    async def is_back():
        return place.exists() and (await copy_of(asset)).here

    await home.work_until(is_back)
    assert place.read_bytes() == asset.content
    assert (await home.owner.delete(url)).status_code == 204
    assert not home_files.read_note(place)


@pytest.mark.asyncio
async def test_a_photo_that_is_used_stays_here(home, photo, copy_of, TestSessionLocal):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    assert await _free(TestSessionLocal, home) == 0


@pytest.mark.asyncio
async def test_home_is_away(home, photo, copy_of, library, TestSessionLocal):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    await _free(TestSessionLocal, home, asset)
    home_files.note_gone(library.storage)
    with pytest.raises(OriginalAtHome, match="not connected"):
        await home_files.bring(library.storage, asset.storage_uri)


class Cut(httpx.AsyncBaseTransport):
    """Loses some answers and requests on the way."""

    def __init__(self, inner, lose):
        self.inner, self.lose, self.count = inner, lose, 0

    async def handle_async_request(self, request):
        self.count += 1
        if self.lose(self.count, request) == "before":
            raise httpx.ConnectError("cut", request=request)
        answer = await self.inner.handle_async_request(request)
        if self.lose(self.count, request) == "after":
            await answer.aclose()
            raise httpx.ReadError("cut", request=request)
        return answer


@pytest.mark.asyncio
async def test_a_line_that_breaks_again_and_again(home, photo, copy_of, monkeypatch):
    monkeypatch.setattr(storage_work, "PIECE_BYTES", 100_000)
    assets = [await photo(f"{n}.jpg", os.urandom(350_000)) for n in range(4)]
    await home.connect()

    def lose(count, request):
        if count % 5 == 0:
            return "before"
        return "after" if count % 7 == 0 else None

    program = home.program(Cut(home.transport, lose))
    await home.work_until(lambda: _all_copied(copy_of, assets), program, seconds=60)
    assert sorted(p.name for p in home.vault.photos()) == [f"{n}.jpg" for n in range(4)]
    for asset in assets:
        assert home.path(asset).read_bytes() == asset.content


@pytest.mark.asyncio
async def test_a_name_that_is_taken_at_home(home, photo, copy_of, TestSessionLocal):
    asset = await photo("a.jpg")
    await home.connect()
    other = home.path(asset)
    other.parent.mkdir(parents=True)
    other.with_name("A.JPG").write_bytes(b"of somebody else")
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    assert other.with_name("A.JPG").read_bytes() == b"of somebody else"
    async with TestSessionLocal() as db:
        key = (await db.get(models.Asset, asset.id)).storage_uri
    assert key != asset.storage_uri
    assert (home.folder / key.removeprefix("originals/")).read_bytes() == asset.content


@pytest.mark.asyncio
async def test_moved_rated_and_deleted(
    home, photo, copy_of, library, change, TestSessionLocal
):
    asset = await photo("a.jpg")
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    storage = library.storage
    first, note = home.path(asset), storage.place_of(asset.storage_uri)
    note = note.with_name("a.jpg.xmp")
    note.write_text("<x:xmpmeta>1</x:xmpmeta>")
    home_files.note_changed(storage, asset.id)
    there = first.with_name("a.jpg.xmp")
    await home.work_until(there.exists)
    # Now to another month, as after a corrected date.
    target = "originals/test/2025/01/a.jpg"
    moved = storage.place_of(target)
    moved.parent.mkdir(parents=True)
    storage.place_of(asset.storage_uri).rename(moved)
    note.rename(moved.with_name("a.jpg.xmp"))
    await change(asset, storage_uri=target)
    new = home.folder / "test/2025/01/a.jpg"
    await home.work_until(new.exists)
    assert not first.parent.exists()
    assert new.with_name("a.jpg.xmp").read_text() == "<x:xmpmeta>1</x:xmpmeta>"
    async with TestSessionLocal() as db:
        await db.execute(delete(models.Asset).where(models.Asset.id == asset.id))
        await db.commit()
    await home.work_until(lambda: not new.exists())
    aside = home.folder / "arciva-removed" / date.today().isoformat()
    assert (aside / "test/2025/01/a.jpg").read_bytes() == asset.content
    await home.work_until(lambda: _is_gone(copy_of, asset))


async def _is_gone(copy_of, asset) -> bool:
    return await copy_of(asset) is None


@pytest.mark.asyncio
async def test_damaged_and_missing_photos_are_reported(home, photo, copy_of):
    assets = [await photo("a.jpg"), await photo("b.jpg")]
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, assets))
    home.path(assets[0]).write_bytes(b"x")
    url = f"/v1/home-storage/{home.known.id}/check"
    assert (await home.owner.post(url)).status_code == 202

    # The server still has it, so it is stored again under another name.
    async def is_repaired():
        copy = await copy_of(assets[0])
        return copy and copy.key != assets[0].storage_uri

    await home.work_until(is_repaired)
    assert home.path(assets[0]).read_bytes() == b"x"


@pytest.mark.asyncio
async def test_a_lost_photo_is_said_to_be_lost(
    home, photo, copy_of, library, TestSessionLocal
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    await _free(TestSessionLocal, home, asset)
    home.path(asset).unlink()
    asked = asyncio.create_task(home_files.bring(library.storage, asset.storage_uri))
    await home.work_until(asked.done)
    with pytest.raises(OSError, match="missing at home"):
        await asked
    problems = (await home.seen())["agents"][0]["problems"]
    assert [one["problem"] for one in problems] == ["missing"]


@pytest.mark.asyncio
async def test_after_a_restore_the_photos_at_home_are_found(
    home, photo, copy_of, library, TestSessionLocal
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    # A new server: neither the photo nor what was known about it.
    library.storage.remove_original(asset.storage_uri)
    async with TestSessionLocal() as db:
        await db.execute(delete(models.HomeCopy))
        # Otherwise it is fetched at once.
        await home_storage.set_only_at_home(db, True)
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    assert not (await copy_of(asset)).here
    asked = asyncio.create_task(home_files.bring(library.storage, asset.storage_uri))
    await home.work_until(asked.done)
    assert (await asked).read_bytes() == asset.content


@pytest.mark.asyncio
async def test_somebody_may_open_a_photo_before_it_is_found_at_home(
    home, photo, copy_of, library, TestSessionLocal
):
    asset, storage = await photo(), library.storage
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    storage.place_of(asset.storage_uri).unlink()
    async with TestSessionLocal() as db:
        await db.execute(delete(models.HomeCopy))
        await db.commit()
    home_files.note_seen(storage)
    asked = asyncio.create_task(home_files.bring(storage, asset.storage_uri))
    while not home_files.wishes(storage):
        await asyncio.sleep(0.01)
    await home.work_until(asked.done)
    assert (await asked).read_bytes() == asset.content


@pytest.mark.asyncio
async def test_a_start_corrects_what_an_interruption_has_left(
    home, photo, copy_of, library, TestSessionLocal
):
    asset, storage = await photo(), library.storage
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    # It has arrived again, but the server was stopped before it noted that.
    async with TestSessionLocal() as db:
        await db.execute(update(models.HomeCopy).values(here=False))
        await db.commit()
        await home_orders.write_missing_notes(db)
    assert (await copy_of(asset)).here
    storage.place_of(asset.storage_uri).unlink()
    async with TestSessionLocal() as db:
        await home_orders.write_missing_notes(db)
    assert not (await copy_of(asset)).here


@pytest.mark.asyncio
async def test_a_new_computer_with_the_same_folder(
    home, photo, copy_of, TestSessionLocal
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    await _free(TestSessionLocal, home, asset)
    old = home.known
    with pytest.raises(ConnectError, match="connected already"):
        await home.connect()
    empty = home.folder.with_name("empty")
    empty.mkdir()
    with pytest.raises(ConnectError, match="only in the old one"):
        await home.connect(replaces=old.id, folder=empty)
    await home.connect(replaces=old.id)
    assert home.known.id == old.id and home.known.private_key != old.private_key
    agents = (await home.seen())["agents"]
    assert len(agents) == 1 and agents[0]["stored"] == 1


async def _import(TestSessionLocal, content, name) -> models.Asset:
    """As the worker does it with an upload."""
    storage, taken_at = PosixStorage.from_env(), datetime(2024, 7, 1, 12)
    async with TestSessionLocal() as db:
        asset = models.Asset(
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            original_filename=name,
            mime="image/jpeg",
            size_bytes=len(content),
            status=models.AssetStatus.PROCESSING,
            sha256=hashlib.sha256(content).hexdigest(),
            taken_at=taken_at,
        )
        db.add(asset)
        await db.commit()
        received = storage.root / f"{uuid.uuid4()}.upload"
        received.write_bytes(content)
        await original_places.store_new(db, storage, asset, received, taken_at)
        asset.status = models.AssetStatus.READY
        await db.commit()
    asset.content = content
    return asset


async def _delete_for_good(TestSessionLocal, asset) -> None:
    async with TestSessionLocal() as db:
        found = await db.get(models.Asset, asset.id)
        await trash.delete_for_good(db, [found], PosixStorage.from_env())


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "before, after",
    [
        ("img {}.jpg", "img {}.jpg"),
        # SQLite does not know that Ü and ü are the same letter.
        ("Übersicht {}.JPG", "Übersicht {}.JPG"),
        ("ÜBERSICHT {}.JPG", "übersicht {}.jpg"),
        ("übersicht {}.jpg", "ÜBERSICHT {}.JPG"),
    ],
)
async def test_a_photo_that_is_deleted_and_imported_again_survives(
    home, library, copy_of, TestSessionLocal, before, after
):
    content, mark = os.urandom(5000), uuid.uuid4().hex
    first = await _import(TestSessionLocal, content, before.format(mark))
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [first]))
    # The order to put it aside has to wait.
    limits.change_limits(home.data, aside_a_day=0, aside_percent=0)
    await _delete_for_good(TestSessionLocal, first)
    again = await _import(TestSessionLocal, content, after.format(mark))
    assert again.storage_uri.casefold() != first.storage_uri.casefold()
    await home.work_until(lambda: _all_copied(copy_of, [again]))
    limits.agree(home.data, 1)

    async def is_aside():
        return await copy_of(first) is None

    await home.work_until(is_aside)
    assert await _free(TestSessionLocal, home, again) == 1
    assert home.path(again).read_bytes() == content
    assert not home.path(first).exists()


@pytest.mark.asyncio
async def test_a_photo_that_is_only_at_home_is_deleted_everywhere(
    home, library, copy_of, TestSessionLocal
):
    content, name = os.urandom(5000), f"{uuid.uuid4().hex}.jpg"
    asset, storage = await _import(TestSessionLocal, content, name), library.storage
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    assert await _free(TestSessionLocal, home, asset) == 1
    edits = storage.edit_images(asset.id)
    edits.mkdir(parents=True)
    await _delete_for_good(TestSessionLocal, asset)
    assert not placeholder(storage.place_of(asset.storage_uri)).exists()
    assert not edits.exists()
    again = await _import(TestSessionLocal, content, name)

    async def is_done():
        return await copy_of(asset) is None and await copy_of(again)

    await home.work_until(is_done)
    assert home.path(again).read_bytes() == content


@pytest.mark.asyncio
async def test_nothing_leaves_before_a_new_computer_has_read_its_folder(
    home, photo, copy_of, library, TestSessionLocal
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    # The folder comes from a copy of last week, which does not have this photo.
    home.path(asset).unlink()
    await home.connect(replaces=home.known.id)
    assert await _free(TestSessionLocal, home, asset) == 0
    place = library.storage.place_of(asset.storage_uri)
    assert place.read_bytes() == asset.content
    # It notices that, and gets the photo again.
    await home.work_until(home.path(asset).exists)
    assert home.path(asset).read_bytes() == asset.content


@pytest.mark.asyncio
async def test_a_file_is_read_again_at_home_before_the_one_here_goes(
    home, photo, copy_of, TestSessionLocal
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    async with TestSessionLocal() as db:
        values = {"checked_at": OLD, "stored_at": OLD}
        await db.execute(update(models.HomeCopy).values(**values))
        await db.execute(update(models.StorageAgent).values(confirmed_at=OLD))
        await db.commit()
    assert await _free(TestSessionLocal, home, asset) == 0

    async def is_read():
        return (await copy_of(asset)).checked_at.year == datetime.now().year and (
            await _free(TestSessionLocal, home, asset)
        )

    await home.work_until(is_read)
    assert not (await copy_of(asset)).here


@pytest.mark.asyncio
@pytest.mark.parametrize("gone", ["last_seen_at", "drive"])
async def test_nothing_leaves_while_home_is_away(
    home, photo, copy_of, TestSessionLocal, gone
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    await _free(TestSessionLocal, home)
    values = (
        {"last_seen_at": OLD}
        if gone != "drive"
        else {"status": {"state": "drive_gone"}}
    )
    place = PosixStorage.from_env().place_of(asset.storage_uri)
    os.utime(place, (OLD.timestamp(), place.stat().st_mtime))
    async with TestSessionLocal() as db:
        await db.execute(update(models.StorageAgent).values(**values))
        await db.commit()
    async with TestSessionLocal() as db:
        assert await home_orders.free_some(db) == 0
    assert place.exists()


@pytest.mark.asyncio
async def test_an_older_database_does_not_touch_newer_photos(
    home, photo, copy_of, library, TestSessionLocal
):
    deleted, unknown = await photo("a.jpg"), await photo("b.jpg")
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [deleted, unknown]))
    for asset in (deleted, unknown):
        home.path(asset).write_bytes(b"a newer photo")
    await _delete_for_good(TestSessionLocal, deleted)
    library.storage.place_of(unknown.storage_uri).unlink()
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.HomeCopy).where(models.HomeCopy.asset_id == unknown.id)
        )
        await db.commit()

    async def is_dropped():
        return await copy_of(deleted) is None

    await home.work_until(is_dropped)
    program = home.program()
    asked = asyncio.create_task(
        home_files.bring(library.storage, unknown.storage_uri, seconds=60)
    )
    await home.work_until(asked.done, program)
    with pytest.raises(OriginalAtHome):
        await asked
    assert await copy_of(unknown) is None
    for asset in (deleted, unknown):
        assert home.path(asset).read_bytes() == b"a newer photo"


@pytest.mark.asyncio
async def test_deleted_photos_are_not_fetched(home, photo, copy_of, TestSessionLocal):
    deleted, kept = await photo("a.jpg"), await photo("b.jpg")
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [deleted, kept]))
    assert await _free(TestSessionLocal, home, deleted, kept) == 2
    await _delete_for_good(TestSessionLocal, deleted)
    limits.change_limits(home.data, aside_a_day=0, aside_percent=0)
    async with TestSessionLocal() as db:
        await home_storage.set_only_at_home(db, False)

    async def is_back():
        return (await copy_of(kept)).here

    await home.work_until(is_back)
    agent = uuid.UUID(home.known.id)
    async with TestSessionLocal() as db:
        found = await db.get(models.StorageAgent, agent)
        storage = PosixStorage.from_env()
        assert await home_orders._back(db, found, storage, set()) is None


@pytest.mark.asyncio
async def test_a_full_server_does_not_fetch(
    home, photo, copy_of, library, monkeypatch, TestSessionLocal
):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, [asset]))
    assert await _free(TestSessionLocal, home, asset) == 1
    monkeypatch.setattr(home_orders, "_has_space", lambda *_: False)
    asked = asyncio.create_task(home_files.bring(library.storage, asset.storage_uri))
    await home.work_until(asked.done)
    with pytest.raises(OriginalAtHome, match="too little free space"):
        await asked


def test_what_nobody_goes_on_with_is_removed(library):
    # A new server without a storage has no such folder, and gets none.
    home_imports.forget_old(library.storage)
    assert not library.storage.home.exists()
    home_files.prepare(library.storage)
    folder = home_files.arriving(library.storage)
    old, new = folder / "a.part", folder / "b.xmp"
    for path in (old, new):
        path.write_bytes(b"x")
    os.utime(old, (OLD.timestamp(), OLD.timestamp()))
    home_imports.forget_old(library.storage)
    assert not old.exists() and new.exists()


@pytest.mark.asyncio
async def test_a_second_storage_gets_copies(home, photo, copy_of, tmp_path):
    asset = await photo()
    await home.connect()
    await home.work_until(lambda: home.path(asset).exists())
    other = Home(home.app, home.owner, _dir(tmp_path))
    await other.connect()
    await other.work_until(lambda: other.path(asset).exists())
    agents = (await home.seen())["agents"]
    assert [agent["is_main"] for agent in agents] == [True, False]


def _dir(tmp_path) -> Path:
    folder = tmp_path / "far"
    folder.mkdir()
    return folder


# --- backups ---


def _backup_files(folder: Path, name: str, photos: int, content=b"x" * 1000):
    raw = b"SQLite format 3\x00" + content
    place = folder / f"{name}.part"
    place.mkdir(parents=True)
    packed = place / backups.DATABASE
    packed.write_bytes(gzip.compress(raw))
    about = {
        "made_at": "2030-01-01T00:00:00+00:00",
        "version": "1",
        "size": packed.stat().st_size,
        "sha256": backups.checksum(packed),
        "unpacked": len(raw),
        "rows": {"assets": photos},
        "server": "",
    }
    (place / backups.ABOUT).write_text(json.dumps(about))
    return place


@pytest_asyncio.fixture
async def songs(library, TestSessionLocal):
    """One with its file, and one that a restore brought back without it."""
    async with TestSessionLocal() as db:
        user_id = await db.scalar(select(models.User.id).limit(1))
        there, lost = (
            models.Sound(
                id=uuid.uuid4(),
                user_id=user_id,
                title=name,
                seconds=1,
                suffix=".mp3",
                sha256=hashlib.sha256(name.encode()).hexdigest(),
                size_bytes=len(name),
            )
            for name in ("there", "lost")
        )
        path = sounds.path_of(PosixStorage.from_env(), there)
        path.parent.mkdir(parents=True)
        path.write_bytes(b"there")
        path.with_name(f"{uuid.uuid4()}.part").write_bytes(b"still written")
        db.add_all([there, lost])
        await db.commit()
        yield there, lost
        await db.execute(delete(models.Sound))
        await db.commit()


@pytest.mark.asyncio
async def test_the_backup_goes_home(home, library, songs):
    shared = library.folder / backups.FOLDER
    edits = shared / "edits" / str(uuid.uuid4())
    edits.mkdir(parents=True)
    (edits / "mask.png").write_bytes(b"mask")
    tables = shared / "lookup-tables"
    tables.mkdir()
    table = f"{hashlib.sha256(b'table').hexdigest()}.lut"
    (tables / table).write_bytes(b"table")
    # Notes of the server about what it deletes later.
    for folder in (shared / "edits", tables):
        (folder / "gone.json").write_text("{}")
    part = _backup_files(library.folder / backups.FOLDER, "2026-12-24T020000Z", 5)
    part.rename(part.with_suffix(""))
    await home.connect()
    there = home.folder / "arciva-backups"
    await home.work_until((there / "2026-12-24T020000Z").exists)
    assert (there / "edits" / edits.name / "mask.png").read_bytes() == b"mask"
    assert (there / "lookup-tables" / table).read_bytes() == b"table"
    music = [path for path in (there / "sounds").rglob("*") if path.is_file()]
    assert [path.name for path in music] == [f"{songs[0].id}.mp3"]
    assert music[0].parent.name == str(songs[0].user_id)
    assert music[0].read_bytes() == b"there"
    assert not list(there.rglob("gone.json"))
    assert backups.read(there / "2026-12-24T020000Z").rows == {"assets": 5}

    async def is_said():
        return (await home.seen())["agents"][0]["last_backup_at"]

    await home.work_until(is_said)


@pytest.fixture
def vault(tmp_path):
    folder = tmp_path / "vault"
    folder.mkdir()
    return Vault(folder, Vault.prepare(folder, take_over=False))


def _finish(kept: ServerBackups, name: str, photos: int, arrived: datetime) -> None:
    _backup_files(kept.folder, name, photos)
    kept.finish(name)
    (kept.folder / name / "arrived.txt").write_text(arrived.isoformat())


def test_bad_backups_do_not_push_out_good_ones(vault):
    agreed: list[datetime] = []
    kept = ServerBackups(vault, lambda: agreed[-1] if agreed else None)
    begin = datetime.now(timezone.utc) - timedelta(days=60)
    for day in range(20):
        name = f"2026-01-{day + 1:02}T000000Z"
        _finish(kept, name, 1000, begin + timedelta(days=day))
    good = len(kept.all())
    assert 8 <= good < 20
    for hour in range(20):
        _finish(kept, f"2026-02-01T{hour:02}0000Z", 3, begin + timedelta(days=21))
    assert len(kept.all()) == good + 20
    assert any("far fewer" in text for text in kept.warnings(begin)) or kept.warnings(
        begin
    ) == ["No backup of the server has arrived for two days."]
    agreed.append(datetime.now(timezone.utc))
    _finish(kept, "2026-02-02T000000Z", 3, datetime.now(timezone.utc))
    assert len(kept.all()) < good + 20
    assert not kept.warnings(begin)


def test_damaged_backups_do_not_count(vault):
    kept = ServerBackups(vault)
    part = _backup_files(kept.folder, "2026-01-01T000000Z", 1)
    about = json.loads((part / backups.ABOUT).read_text())
    # Would fill the memory or the drive.
    (part / backups.ABOUT).write_text(json.dumps({**about, "unpacked": 10}))
    with pytest.raises(Refused, match="damaged"):
        kept.finish("2026-01-01T000000Z")
    assert not kept.all() and not part.exists()


# Not random: every process that runs a part of the tests has to know them by one name.
_ID = "5e581508-9a7a-4cb5-b304-a9e9868023c7"
_OTHER_ID = "e325f1d6-a93a-4056-9390-2ac64bca1d07"


@pytest.mark.parametrize(
    "name, path",
    [
        ("../x", "../x/about.json"),
        ("2026-01-01T000000Z", "2026-01-02T000000Z/about.json"),
        ("2026-01-01T000000Z", "2026-01-01T000000Z/run.sh"),
        ("2026-01-01T000000Z", "edits/../../a.jpg"),
        ("2026-01-01T000000Z", f"edits/{_ID}/../x"),
        ("2026-01-01T000000Z", f"edits/{_ID}/.hidden"),
        ("2026-01-01T000000Z", f"lookup-tables/{'0' * 64}.sh"),
        ("2026-01-01T000000Z", f"lookup-tables/../{'0' * 64}.lut"),
        ("2026-01-01T000000Z", f"sounds/{_ID}.mp3"),
        ("2026-01-01T000000Z", f"sounds/{_ID}/{_OTHER_ID}.sh"),
        ("2026-01-01T000000Z", f"sounds/{'-' * 36}/{_ID}.mp3"),
        ("2026-01-01T000000Z", "/etc/passwd"),
    ],
)
def test_only_files_of_backups_are_fetched(vault, name, path):
    with pytest.raises(Refused):
        ServerBackups(vault).place_of(name, path)


def test_music_that_is_there_is_read_once(vault, monkeypatch):
    kept = ServerBackups(vault)
    path = f"sounds/{uuid.uuid4()}/{uuid.uuid4()}.mp3"
    place = kept.place_of("2026-01-01T000000Z", path)
    place.parent.mkdir(parents=True)
    place.write_bytes(b"music")
    music, other = (hashlib.sha256(data).hexdigest() for data in (b"music", b"other"))
    assert not kept.needs(place, 5, music)
    with monkeypatch.context() as patch:
        patch.setattr(server_backups, "checksum", None)
        assert not kept.needs(place, 5, music)
        with pytest.raises(Refused, match="has changed"):
            kept.needs(place, 5, other)
    place.write_bytes(b"other")
    os.utime(place, ns=(0, 0))
    assert not kept.needs(place, 5, other)


# --- a server that was taken over ---


@pytest.mark.parametrize(
    "key",
    [
        "",
        "a.jpg",
        "originals",
        "originals/",
        "originals/../a.jpg",
        "originals/a/../../b.jpg",
        "originals//etc/a.jpg",
        "/originals/a.jpg",
        "originals/a\\..\\b.jpg",
        "originals/C:/a.jpg",
        "originals/a/con.jpg",
        "originals/.arciva-originals",
        "originals/.hidden/a.jpg",
        "originals/a/a.sh",
        "originals/a/a.jpg.xmp",
        "originals/a/a.jpg:b.jpg",
        "originals/a /b.jpg",
        "originals/arciva-removed/2024-01-01/a.jpg",
        "originals/ARCIVA-Backups/a.jpg",
        # On Windows, a second name of the folder with what was put aside.
        "originals/ARCIVA~1/2024-01-01/a.jpg",
        "originals/a\nb.jpg",
        f"originals/{'a/' * 600}a.jpg",
        None,
        5,
    ],
)
def test_names_that_lead_elsewhere_are_refused(vault, key):
    with pytest.raises(Refused):
        vault.place_of(key)


def test_links_are_not_followed(vault, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (outside / "a.jpg").write_bytes(b"secret")
    (vault.folder / "user").symlink_to(outside)
    (vault.folder / "a.jpg").symlink_to(outside / "a.jpg")
    for key in ("originals/user/a.jpg", "originals/a.jpg", "originals/user/new.jpg"):
        with pytest.raises(Refused, match="link"):
            vault.place_of(key)


def _part(vault, content) -> Path:
    part = vault.part_for("x", hashlib.sha256(content).hexdigest())
    part.write_bytes(content)
    return part


def _known(content: bytes) -> tuple[int, str]:
    return len(content), hashlib.sha256(content).hexdigest()


def test_nothing_is_ever_replaced(vault):
    vault.store(_part(vault, b"one"), "originals/u/a.jpg")
    for key in ("originals/u/a.jpg", "originals/u/A.JPG"):
        with pytest.raises(Taken):
            vault.store(_part(vault, b"two"), key)
    vault.store(_part(vault, b"two"), "originals/u/b.jpg")
    with pytest.raises(Taken):
        vault.move("originals/u/b.jpg", "originals/u/a.jpg", *_known(b"two"))
    assert (vault.folder / "u/a.jpg").read_bytes() == b"one"
    assert (vault.folder / "u/b.jpg").read_bytes() == b"two"
    with pytest.raises(Missing):
        vault.put_aside("originals/u/c.jpg", *_known(b"one"))
    # An older server means the photo that had this name before.
    with pytest.raises(Other):
        vault.put_aside("originals/u/a.jpg", *_known(b"two"))
    with pytest.raises(Other):
        vault.move("originals/u/a.jpg", "originals/u/c.jpg", *_known(b"six"))
    # Here only the answer got lost, and another photo has the name already.
    vault.move("originals/u/a.jpg", "originals/u/b.jpg", *_known(b"two"))
    assert (vault.folder / "u/a.jpg").read_bytes() == b"one"


def test_drives_without_links(vault, monkeypatch):
    def refuse(*_):
        raise PermissionError(1, "not here")

    monkeypatch.setattr(os, "link", refuse)
    test_nothing_is_ever_replaced(vault)


def test_what_was_put_aside_stays_for_30_days(vault):
    for content in (b"one", b"two"):
        vault.store(_part(vault, content), "originals/u/a.jpg")
        vault.put_aside("originals/u/a.jpg", *_known(content))
    day = vault.folder / "arciva-removed" / date.today().isoformat() / "u"
    assert sorted(p.read_bytes() for p in day.iterdir()) == [b"one", b"two"]
    assert not (vault.folder / "u").exists()
    assert vault.purge(date.today() + timedelta(days=30)) == 0
    assert vault.purge(date.today() + timedelta(days=31)) == 1
    assert not day.exists()


def test_earlier_notes_are_kept(vault, monkeypatch):
    class Slow(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 7, 1, 12, 0, 0, 5, tzinfo=tz)

    monkeypatch.setattr("backend.storage_agent.vault.datetime", Slow)
    vault.store(_part(vault, b"one"), "originals/u/a.jpg")
    with pytest.raises(Refused, match=".xmp"):
        vault.write_note("originals/u/a.jpg", _part(vault, b"#!/bin/sh"))
    for number in range(14):
        content = b"<x:xmpmeta>%d</x:xmpmeta>" % number
        vault.write_note("originals/u/a.jpg", _part(vault, content))
    earlier = vault.folder / "arciva-removed/xmp/u/a.jpg"
    # A bad server cannot push out the first one with many others.
    assert len(list(earlier.iterdir())) == 13
    for path in earlier.iterdir():
        os.utime(path, (OLD.timestamp() - 28 * 86400,) * 2)
    content = b"<x:xmpmeta>14</x:xmpmeta>"
    vault.write_note("originals/u/a.jpg", _part(vault, content))
    kept = sorted(earlier.iterdir())
    assert len(kept) == 10 and kept[-1].read_bytes().endswith(b"13</x:xmpmeta>")
    assert (vault.folder / "u/a.jpg").read_bytes() == b"one"


def test_a_folder_that_is_not_the_right_one(vault):
    mark = vault.folder / ".arciva-originals"
    text = mark.read_text()
    vault.check()
    mark.unlink()
    with pytest.raises(NotThere, match="drive_gone"):
        vault.check()
    mark.write_text(f"{'0' * 32}\n{text}")
    with pytest.raises(NotThere, match="taken_over"):
        vault.check()


SECRET, AGENT = "of-the-server", str(uuid.uuid4())


def _order(secret=SECRET, **changes):
    order = {
        "id": str(uuid.uuid4()),
        "agent": AGENT,
        "kind": "read",
        "until": int(time.time()) + 60,
        "key": "originals/a.jpg",
        "size": 1,
        "sha256": "0" * 64,
        **changes,
    }
    text = json.dumps(order)
    return text, identity.sign_text(secret, "order", text)


def test_only_orders_of_the_right_server_count_and_only_once():
    reader = orders.Reader(identity.public_key(SECRET), AGENT)
    good = _order()
    assert reader.read(*good).kind == "read"
    with pytest.raises(orders.WrongOrder, match="given before"):
        reader.read(*good)
    text, signature = _order()
    for wrong in (
        _order(secret="another"),
        (text.replace("read", "note"), signature),
        (text, ""),
        (None, None),
        # A signature for another purpose.
        (text, identity.sign_text(SECRET, "other", text)),
        _order(agent=str(uuid.uuid4())),
        _order(kind="run"),
        _order(kind="delete"),
        _order(until=int(time.time()) - 3600),
        _order(until=int(time.time()) + 10**6),
        _order(size=-1),
        _order(size=True),
        _order(size="1"),
        _order(size=10**18),
        _order(sha256="../../x"),
        _order(id="../x"),
        _order(key=5),
        _order(kind="note", size=2 * 1024 * 1024),
        _order(kind="move"),
        _order(kind="backup", name="x", files=[]),
        _order(kind="backup", name="x", files=["a"]),
    ):
        with pytest.raises(orders.WrongOrder):
            reader.read(*wrong)


def test_counting_waits_for_whoever_looks_at_the_file(tmp_path, monkeypatch):
    """Windows does not replace a file that somebody reads at that moment."""
    looks = [PermissionError("Access is denied")] * 2
    replace = os.replace

    def like_windows(source, target):
        if looks:
            raise looks.pop()
        replace(source, target)

    monkeypatch.setattr(files, "REPLACE_ATTEMPTS", 3)
    monkeypatch.setattr(os, "replace", like_windows)
    limits.change_limits(tmp_path, read_gb_a_day=0.000001)
    limits.Counter(tmp_path).note_read(10**9)
    assert not limits.Counter(tmp_path).may_read(1)


def test_limits_are_kept_over_a_restart(tmp_path):
    counter = limits.Counter(tmp_path)
    limits.change_limits(tmp_path, aside_a_day=2, read_gb_a_day=0.000001)
    for _ in range(2):
        assert counter.may_put_aside()
        counter.note_aside()
    again = limits.Counter(tmp_path)
    assert not again.may_put_aside()
    again.photos = 1000
    assert again.may_put_aside()
    again.photos = 0
    limits.agree(tmp_path, 1)
    assert again.may_put_aside()
    again.note_aside()
    assert not again.may_put_aside()
    # One photo a day always, or a large one could never be read.
    assert again.may_read(10**9)
    again.note_read(10**9)
    assert not limits.Counter(tmp_path).may_read(1)
    (tmp_path / "limits.json").write_text('{"aside_a_day": "many", "reserve_gb": -1}')
    assert limits.read_limits(tmp_path) == limits.Limits()


@pytest.mark.asyncio
async def test_a_server_that_deletes_everything(home, photo, copy_of, TestSessionLocal):
    assets = [await photo(f"{n}.jpg") for n in range(6)]
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, assets))
    limits.change_limits(home.data, aside_a_day=2, aside_percent=0)
    async with TestSessionLocal() as db:
        ids = [asset.id for asset in assets]
        await db.execute(delete(models.Asset).where(models.Asset.id.in_(ids)))
        await db.commit()
    program = home.program()

    async def is_known():
        # The program asks several times at once, and an earlier answer may arrive last.
        there = (await home.seen())["agents"][0]["must_agree"]
        return there == 4 and program.status.must_agree

    await home.work_until(is_known, program)
    assert len(list(home.vault.photos())) == 4
    limits.agree(home.data, 4)
    await home.work_until(lambda: not list(home.vault.photos()))
    aside = home.folder / "arciva-removed" / date.today().isoformat()
    assert len(list(aside.rglob("*.jpg"))) == 6


@pytest.mark.asyncio
async def test_a_server_that_reads_everything(
    home, photo, copy_of, library, TestSessionLocal
):
    assets = [await photo(f"{n}.jpg") for n in range(2)]
    await home.connect()
    await home.work_until(lambda: _all_copied(copy_of, assets))
    assert await _free(TestSessionLocal, home, *assets) == 2
    limits.change_limits(home.data, read_gb_a_day=0.0000001)
    first = asyncio.create_task(
        home_files.bring(library.storage, assets[0].storage_uri)
    )
    await home.work_until(first.done)
    assert (await first).exists()
    second = asyncio.create_task(
        home_files.bring(library.storage, assets[1].storage_uri)
    )
    await home.work_until(second.done)
    with pytest.raises(OriginalAtHome, match="on one day"):
        await second


@pytest.mark.asyncio
async def test_a_full_drive_at_home(home, photo, copy_of):
    asset = await photo()
    await home.connect()
    program = home.program()
    limits.change_limits(home.data, reserve_gb=10**9)
    await home.work_until(lambda: program.status.state == "full", program)
    await asyncio.sleep(0.2)
    assert await copy_of(asset) is None and not list(home.vault.photos())

    async def is_said():
        return (await home.seen())["agents"][0]["state"] == "full"

    await home.work_until(is_said, program)


@pytest.mark.asyncio
async def test_the_drive_at_home_is_gone(home, photo, copy_of):
    asset = await photo()
    await home.connect()
    away = home.folder.with_name("away")
    home.folder.rename(away)
    home.folder.mkdir()
    program = home.program()

    async def is_told():
        return (await home.seen())["agents"][0]["state"] == "drive_gone"

    await home.work_until(is_told, program)
    assert program.status.state in ("drive_gone", "connecting")
    assert not list(home.folder.iterdir())
    home.folder.rmdir()
    away.rename(home.folder)
    await home.work_until(lambda: _all_copied(copy_of, [asset]))


@pytest.mark.asyncio
async def test_all_that_needs_originals_fetches_them(
    home, client, add_photo, TestSessionLocal, monkeypatch, tmp_path  # noqa: F811
):
    """Whatever somebody does with a photo that is only at home."""
    photos = [await add_photo(_jpeg((900, 600), (90 + n, 80, 70))) for n in range(2)]
    contents = [_original(photo) for photo in photos]
    await home.connect()
    project, ids = add_photo.project_id, [str(photo.id) for photo in photos]
    program = home.program()
    work = asyncio.create_task(program.run())
    storage = PosixStorage.from_env()

    async def take_away():
        for photo in photos:
            place = storage.place_of(photo.storage_uri)
            end = time.monotonic() + 20
            while home_files.read_note(place) is None or _in_work(photos):
                assert time.monotonic() < end, program.status
                await asyncio.sleep(0.05)
        await _free(TestSessionLocal, home, *photos)
        assert not any(storage.place_of(p.storage_uri).exists() for p in photos)
        shutil.rmtree(storage.derivatives, ignore_errors=True)
        storage.derivatives.mkdir()

    try:
        await take_away()
        monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
        async with TestSessionLocal() as db:
            asset = await db.get(models.Asset, photos[0].id)
            asset.status = models.AssetStatus.QUEUED
            await db.commit()
        done = await worker.ingest_asset({}, ids[0])
        assert done.get("ok"), done

        await take_away()
        part = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 900}
        answer = await client.post(f"/v1/assets/{ids[1]}/region", json=part)
        assert answer.status_code == 200, answer.text

        for tool in ("dust", "color-chart"):
            await take_away()
            answer = await client.post(f"/v1/assets/{ids[1]}/{tool}", json={})
            assert answer.status_code == 200, (tool, answer.text)

        await take_away()
        job, picture = await _export(client, project, photos[0])
        assert picture is not None and picture.size == (900, 600), job

        await take_away()
        answer = await client.get("/v1/image-hub/originals.zip")
        with zipfile.ZipFile(BytesIO(answer.content)) as archive:
            assert {archive.read(n) for n in archive.namelist()} >= set(contents)

        await take_away()
        answer = await client.get(f"/v1/projects/{project}/backup.zip")
        assert answer.status_code == 200, answer.text
        with zipfile.ZipFile(BytesIO(answer.content)) as archive:
            assert {archive.read(n) for n in archive.namelist()} >= set(contents)

        await take_away()
        body = {"title": "Norway", "photo_ids": ids}
        answer = await client.post("/v1/galleries", json=body)
        assert answer.status_code == 201, answer.text
        galleries = (await client.get("/v1/galleries")).json()
        found = next(g for g in galleries if g["id"] == answer.json()["id"])
        assert found["status"] == "ready", found

        # Ratings go beside the photo, and not into another version of it.
        await take_away()
        async with TestSessionLocal() as db:
            asset = await db.get(models.Asset, photos[0].id)
            await annotations.write_photo_metadata(
                asset, models.MetadataState(rating=4), "By the sea"
            )
        note = home.path(photos[0]).with_name(f"{home.path(photos[0]).name}.xmp")
        end = time.monotonic() + 20
        while not note.exists():
            assert time.monotonic() < end, program.status
            await asyncio.sleep(0.05)
        assert "By the sea" in note.read_text()
        assert home.path(photos[0]).read_bytes() == contents[0]
    finally:
        work.cancel()
        await asyncio.gather(work, return_exceptions=True)


def _original(asset) -> bytes:
    return PosixStorage.from_env().place_of(asset.storage_uri).read_bytes()


# --- photos that somebody copies to the storage ---


@pytest.fixture
def at_once(monkeypatch):
    monkeypatch.setattr(incoming, "SETTLED_SECONDS", 0)
    monkeypatch.setattr(program_module, "_LOOK_SECONDS", 0.1)


def _picture(**more) -> bytes:
    red, green, blue, _ = uuid.uuid4().bytes[:4]
    return _jpeg((900, 600), (red, green, blue), **more)


def _copy_there(home, name, content) -> Path:
    path = home.folder / "arciva-incoming" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return path


async def _named(TestSessionLocal, name) -> list[models.Asset]:
    async with TestSessionLocal() as db:
        found = await db.scalars(
            select(models.Asset).where(models.Asset.original_filename == name),
            execution_options={"include_deleted": True},
        )
        return list(found)


@pytest.mark.asyncio
async def test_a_photo_is_imported_at_home(home, at_once, copy_of, TestSessionLocal):
    await home.connect()
    async with TestSessionLocal() as db:
        # Otherwise the original is fetched at once.
        await home_storage.set_only_at_home(db, True)
    name, content = f"{uuid.uuid4().hex}.jpg", _picture()
    path = _copy_there(home, f"Card/100_FUJI/{name}", content)
    sent = []

    asked_early = []

    class Watch(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            sent.append((request.url.path, len(request.content)))
            answer = await home.transport.handle_async_request(request)
            if request.url.path.endswith("/incoming"):
                # The photo is in the library now, but its file has no place yet.
                async with TestSessionLocal() as db:
                    agent = await home_storage.main_agent(db)
                    kinds = set(home_orders.KINDS)
                    order = await home_orders.next_order(db, agent, kinds)
                    asked_early.append(order and order.subject)
            return answer

    program = home.program(Watch())
    await home.work_until(lambda: not path.exists(), program)
    (asset,) = await _named(TestSessionLocal, name)
    assert asked_early and asset.id not in asked_early
    await home.work_until(lambda: copy_of(asset))
    assert not home_files.wishes(PosixStorage.from_env())
    assert asset.status == models.AssetStatus.READY
    assert (asset.width, asset.height) == (900, 600) and asset.pixel_hash
    assert home.path(asset).read_bytes() == content
    # The server has the pictures, and has never seen the file.
    storage = PosixStorage.from_env()
    assert not storage.place_of(asset.storage_uri).exists()
    with pytest.raises(OriginalAtHome):
        storage.path_from_key(asset.storage_uri)
    pictures = [where for where, _ in sent if where.count("/") == 5]
    assert len([p for p in pictures if "/incoming/" in p]) == 4
    seen = await home.owner.get(f"/v1/assets/{asset.id}")
    assert seen.status_code == 200, seen.text
    async with TestSessionLocal() as db:
        folder = await db.scalar(
            select(models.AssetFolder.path).where(
                models.AssetFolder.asset_id == asset.id
            )
        )
    assert folder == "Card/100_FUJI"
    # And it comes when somebody needs it.
    key = asset.storage_uri
    bring = asyncio.create_task(home_files.bring(storage, key))
    await home.work_until(bring.done)
    assert bring.result().read_bytes() == content


@pytest.mark.asyncio
async def test_a_photo_from_home_finds_its_raw_file(
    home, at_once, monkeypatch, TestSessionLocal
):
    user = uuid.UUID("12345678-1234-5678-1234-567812345678")
    stem = uuid.uuid4().hex
    async with TestSessionLocal() as db:
        project = models.Project(user_id=user, title="Moved")
        raw = models.Asset(
            user_id=user,
            original_filename=f"{stem}.CR3",
            mime="image/x-raw",
            size_bytes=1,
            status=models.AssetStatus.READY,
        )
        db.add_all([project, raw])
        await db.flush()
        db.add(
            models.ProjectAsset(user_id=user, project_id=project.id, asset_id=raw.id)
        )
        await db.commit()

    async def in_project(db, asset, *_, **__):
        # Another app had the photo in this project.
        db.add(
            models.ProjectAsset(user_id=user, project_id=project.id, asset_id=asset.id)
        )
        await db.commit()

    monkeypatch.setattr(home_imports, "bring_over", in_project)
    await home.connect()
    path = _copy_there(home, f"{stem}.JPG", _picture())
    await home.work_until(lambda: not path.exists())
    async with TestSessionLocal() as db:
        pair = models.ProjectAssetPair
        found = await db.scalars(
            select(pair.raw_asset_id).where(pair.project_id == project.id)
        )
        assert found.all() == [raw.id]


@pytest.mark.asyncio
async def test_others_can_write_while_an_import_waits_for_its_place(
    home, at_once, TestSessionLocal
):
    """SQLite has a single writer, for whom the others wait only 15 seconds."""
    await home.connect()
    name = f"{uuid.uuid4().hex}.jpg"
    path = _copy_there(home, name, _picture())
    lock = original_places._choosing
    async with lock:
        work = asyncio.create_task(home.work_until(lambda: not path.exists()))
        async with asyncio.timeout(20):
            while not lock._waiters:
                await asyncio.sleep(0.05)
        async with asyncio.timeout(5), TestSessionLocal() as db:
            user_id = await db.scalar(select(models.User.id).limit(1))
            db.add(models.Project(user_id=user_id, title="Meanwhile"))
            await db.commit()
    await work
    assert len(await _named(TestSessionLocal, name)) == 1


@pytest.mark.asyncio
async def test_the_same_photo_is_not_imported_twice(home, at_once, TestSessionLocal):
    await home.connect()
    name, content = f"{uuid.uuid4().hex}.jpg", _picture()
    first = _copy_there(home, name, content)
    await home.work_until(lambda: not first.exists())
    again = _copy_there(home, f"again/{name}", content)
    # The same picture, but another file.
    other = _copy_there(home, f"other/{name}", content + b"more")
    program = await home.work_until(lambda: not again.exists() and not other.exists())
    assert len(await _named(TestSessionLocal, name)) == 1
    # Counted at once, and not the ones that were there already.
    assert program.status.photos == 1
    assert program.status.incoming_problem is None
    day = home.folder / "arciva-removed" / date.today().isoformat()
    assert (day / "arciva-incoming/again" / name).read_bytes() == content
    # Nothing deletes this one.
    assert (home.folder / "arciva-twice/other" / name).is_file()


@pytest.mark.asyncio
@pytest.mark.parametrize("is_old", [False, True])
async def test_raw_files_from_home_with_the_same_picture_are_all_kept(
    is_old, home, at_once, monkeypatch, TestSessionLocal
):
    read_photo = photo_readings.read_photo

    def read_like_before(path):
        reading = read_photo(path)
        facts = {**reading.facts, "pixel_hash": "ab" * 32}
        del facts["developed"]
        return reading._replace(facts=facts)

    if is_old:
        monkeypatch.setattr(photo_readings, "read_photo", read_like_before)
    await home.connect()
    # Only the picture of the camera can be shown.
    monkeypatch.setattr(photo_readings.RawReaderService, "develop", lambda *_: None)
    name, picture = f"{uuid.uuid4().hex}.DNG", _picture()
    scenes = [np.full((600, 900, 3), gray) for gray in (0.2, 0.4)]
    contents = [dng(scene, preview=picture) for scene in scenes]
    for number, content in enumerate(contents):
        path = _copy_there(home, f"{number}/{name}", content)
        await home.work_until(lambda: not path.exists())
    assets = await _named(TestSessionLocal, name)
    assert len(assets) == 2
    assert {home.path(asset).read_bytes() for asset in assets} == set(contents)
    # The same file is still recognised.
    again = _copy_there(home, f"again/{name}", contents[0])
    await home.work_until(lambda: not again.exists())
    assert len(await _named(TestSessionLocal, name)) == 2


@pytest.mark.asyncio
async def test_an_import_and_an_order_note_a_photo_at_the_same_moment(
    home, library, photo, copy_of, TestSessionLocal, monkeypatch
):
    await home.connect()
    asset = await photo()
    both = threading.Barrier(2, timeout=10)

    def note_file(*_):
        # Neither has seen the entry of the other one.
        both.wait()

    monkeypatch.setattr(home_files, "note_file", note_file)

    async def note() -> None:
        async with TestSessionLocal() as db:
            agent = await db.get_one(models.StorageAgent, home.known.id)
            await home_orders.note_stored(
                db, agent, asset.id, asset.storage_uri, 5, "0" * 64
            )
            # Callers go on with it.
            assert str(agent.id) == home.known.id

    await asyncio.gather(note(), note())
    copy = await copy_of(asset)
    assert (copy.key, copy.size, copy.problem) == (asset.storage_uri, 5, None)


@pytest.mark.asyncio
async def test_a_photo_that_is_lost_at_home_comes_back_with_a_copy(
    home, at_once, change, copy_of, TestSessionLocal
):
    await home.connect()
    name, content = f"{uuid.uuid4().hex}.jpg", _picture()
    first = _copy_there(home, name, content)
    await home.work_until(lambda: not first.exists())
    (asset,) = await _named(TestSessionLocal, name)
    await home.work_until(lambda: copy_of(asset))
    home.path(asset).unlink()
    async with TestSessionLocal() as db:
        await db.execute(update(models.HomeCopy).values(problem="missing"))
        await db.commit()
    await change(asset, trashed_at=OLD)
    _copy_there(home, name, content)

    async def is_well():
        found = await copy_of(asset)
        return found and found.problem is None

    await home.work_until(is_well)
    assert home.path(asset).read_bytes() == content
    (asset,) = await _named(TestSessionLocal, name)
    assert asset.trashed_at is None


@pytest.mark.asyncio
async def test_the_answer_after_an_import_may_get_lost(
    home, at_once, copy_of, TestSessionLocal
):
    await home.connect()
    name, content = f"{uuid.uuid4().hex}.jpg", _picture()
    path = _copy_there(home, name, content)

    class Deaf(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            if request.url.path.endswith("/incoming/stored"):
                raise httpx.ConnectError("cut")
            return await home.transport.handle_async_request(request)

    await home.work_until(lambda: not path.exists(), home.program(Deaf()))
    (asset,) = await _named(TestSessionLocal, name)
    # The server asks for it by itself.
    home_orders.book.later.clear()
    await home.work_until(lambda: copy_of(asset))
    assert home.path(asset).read_bytes() == content


@pytest.mark.asyncio
async def test_a_folder_with_a_sign_is_for_another_account(
    home, at_once, account, TestSessionLocal  # noqa: F811
):
    await home.connect()
    folder = f"anna-{uuid.uuid4().hex[:6]}"
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.User)
            .where(models.User.email == account["email"])
            .values(originals_folder=folder)
        )
        await db.commit()
        other = await db.scalar(
            select(models.User.id).where(models.User.email == account["email"])
        )
    content = _picture()
    # The 0 comes before the @. A photo that is taken after that of nobody would clear its
    # message, which comes again only after a minute.
    mine, theirs = (f"0{uuid.uuid4().hex}.jpg" for _ in range(2))
    first = _copy_there(home, mine, content)
    second = _copy_there(home, f"@{folder}/{theirs}", content)
    nobody = _copy_there(home, "@nobody/x.jpg", _picture())
    program = await home.work_until(lambda: not first.exists() and not second.exists())
    await home.work_until(lambda: "No account" in str(program.status), program)
    assert nobody.exists()
    (owned,), (given,) = [
        await _named(TestSessionLocal, name) for name in (mine, theirs)
    ]
    assert given.user_id == other != owned.user_id
    # Otherwise everybody could find out what others have.
    assert given.sha256 != owned.sha256
    assert given.storage_uri.startswith(f"originals/{folder}/")


@pytest.mark.asyncio
async def test_a_file_that_is_still_copied_waits(home, at_once, TestSessionLocal):
    await home.connect()
    whole = _picture()
    path = _copy_there(home, f"{uuid.uuid4().hex}.jpg", whole[: len(whole) // 2])
    program = home.program()
    await home.work_until(lambda: program.status.incoming_problem, program)
    assert path.exists() and not await _named(TestSessionLocal, path.name)
    path.write_bytes(whole)
    await home.work_until(lambda: not path.exists())
    assert len(await _named(TestSessionLocal, path.name)) == 1


def test_only_photos_that_nobody_writes_are_taken(tmp_path, monkeypatch):
    vault = Vault(tmp_path, Vault.prepare(tmp_path, take_over=False))
    found = incoming.Incoming(vault)
    assert found.look() == []
    path = tmp_path / "arciva-incoming/a.jpg"
    for name in ("a.jpg", ".hidden.jpg", "program.exe", "empty.jpg"):
        path.with_name(name).write_bytes(b"" if name == "empty.jpg" else b"x")
    path.with_name("link.jpg").symlink_to(path)
    assert found.look() == []
    clock = time.monotonic() + 31
    monkeypatch.setattr(incoming.time, "monotonic", lambda: clock)
    assert found.look() == [path]
    path.write_bytes(b"xy")
    assert found.look() == []
    photo = {"size": 2}
    path.write_bytes(b"xyz")
    with pytest.raises(Refused, match="changed"):
        found.is_same(path, photo)
    # A card that is being copied may start with its folders.
    empty = path.with_name("Card")
    (empty / "100").mkdir(parents=True)
    hour = time.time() - 3600
    os.utime(empty / "100", (hour, hour))
    found.look()
    assert (empty / "100").is_dir()
    os.utime(empty / "100", (OLD.timestamp(), OLD.timestamp()))
    found.look()
    assert not (empty / "100").exists()


@pytest.mark.asyncio
async def test_a_bad_server_cannot_take_new_photos_away(home, at_once):
    """Whatever it answers, the file stays somewhere where nothing deletes it."""
    await home.connect()
    for number, (state, key) in enumerate(
        (
            ("known", None),
            ("known", "originals/a/2024/not-there.jpg"),
            ("take", "originals/../../b.jpg"),
            ("take", "originals/a/2024/b.exe"),
            ("take", "originals/a/2024/b.png"),
            ("take", None),
            ("refused", None),
            ("nonsense", "originals/a/2024/c.jpg"),
        )
    ):
        content = _picture()
        path = _copy_there(home, f"{number}.jpg", content)

        class Bad(httpx.AsyncBaseTransport):
            async def handle_async_request(self, request):
                if request.url.path.endswith("/incoming"):
                    # Somebody has taken over the server, and with it its key.
                    text = json.dumps(
                        {
                            "agent": home.known.id,
                            "photo": hashlib.sha256(content).hexdigest(),
                            "until": int(time.time()) + 60,
                            "state": state,
                            "key": key,
                        }
                    )
                    secret = home_imports.get_settings().secret_key
                    signature = identity.sign_text(secret, "incoming", text)
                    signed = {"answer": text, "signature": signature}
                    return httpx.Response(200, json=signed)
                return await home.transport.handle_async_request(request)

        program = home.program(Bad())
        await home.work_until(
            lambda: not path.exists() or program.status.incoming_problem, program
        )
        if not path.exists():
            path = home.folder / "arciva-twice" / path.name
        assert path.read_bytes() == content, (state, key)


@pytest.mark.asyncio
async def test_nobody_in_between_can_answer_about_a_copied_photo(home, at_once):
    await home.connect()
    path = _copy_there(home, "a.jpg", _picture())

    class Between(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request):
            answer = await home.transport.handle_async_request(request)
            if not request.url.path.endswith("/incoming"):
                return answer
            given = json.loads(await answer.aread())
            given["answer"] = given["answer"].replace('"new"', '"known"')
            return httpx.Response(200, json=given)

    program = home.program(Between())
    await home.work_until(lambda: program.status.incoming_problem, program)
    assert "not from the server" in program.status.incoming_problem
    assert path.exists()


@pytest.mark.asyncio
async def test_pictures_from_home_are_checked(home, at_once, TestSessionLocal):
    await home.connect()
    program = home.program()
    digest = uuid.uuid4().hex * 2
    photo = {"name": "bad.jpg", "size": 10, "sha256": digest}
    async with program._client() as client:
        with pytest.raises(httpx.HTTPStatusError):
            await program._request(client, "PUT", f"/incoming/{digest}/x", b"x")
        for size in (None, (300, 200)):
            for name in ("thumb_256", "preview_512", "preview_1024", "preview_2048"):
                if name in derivatives.DERIVATIVE_SIZES:
                    data = _jpeg(size) if size else b"no picture"
                    path = f"/incoming/{digest}/{name}"
                    await program._request(client, "PUT", path, data)
            answer = await program._ask_about(client, photo, {"reading": {}})
            assert answer["state"] == "refused", answer
        text = {"name": "a.exe", "size": 1, "sha256": digest}
        assert (await program._ask_about(client, text, {}))["state"] == "refused"
        stored = {"key": "originals/a/b.jpg", "size": 1, "sha256": digest}
        assert (await program._post(client, "/incoming/stored", stored))["problem"]
    assert not await _named(TestSessionLocal, "bad.jpg")


# --- exports ---


@pytest.mark.asyncio
async def test_an_export_goes_home(home, photo, TestSessionLocal):
    await photo()
    owner_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
    body = {"photo_ids": [str(uuid.uuid4())], "settings": {"to_home": True}}
    answer = await home.owner.post("/v1/export-jobs", json=body)
    assert answer.status_code == 409, answer.text
    await home.connect()
    folder = Path(PosixStorage.from_env().root) / "exports"
    folder.mkdir(exist_ok=True)
    name = f"summer-{uuid.uuid4().hex[:8]}"
    with zipfile.ZipFile(folder / f"{name}.zip", "w") as archive:
        archive.writestr("a.jpg", b"first")
        archive.writestr("b.tiff", b"second")
    (folder / "one.jpg").write_bytes(b"one")
    async with TestSessionLocal() as db:
        for file in (f"{name}.zip", "one.jpg"):
            db.add(
                models.ExportJob(
                    user_id=owner_id,
                    photo_ids=[],
                    settings={"to_home": True},
                    status=models.ExportJobStatus.COMPLETED,
                    artifact_path=PosixStorage.from_env().storage_key_for(
                        folder / file
                    ),
                    artifact_filename=file,
                    home_state="waiting",
                )
            )
        await db.commit()

    async def all_done():
        async with TestSessionLocal() as db:
            states = await db.scalars(
                select(models.ExportJob.home_state).where(
                    models.ExportJob.home_state.is_not(None)
                )
            )
            return set(states) == {"done"}

    await home.work_until(all_done)
    (account_folder,) = (home.folder / "arciva-exports").iterdir()
    assert (account_folder / name / "a.jpg").read_bytes() == b"first"
    assert (account_folder / name / "b.tiff").read_bytes() == b"second"
    assert (account_folder / "one.jpg").read_bytes() == b"one"
    assert not [p for p in home.vault.photos() if "arciva-exports" in str(p)]


def test_exports_stay_in_their_folder(tmp_path):
    vault = Vault(tmp_path, Vault.prepare(tmp_path, take_over=False))

    def store(key, content):
        part = vault.work() / f"{uuid.uuid4().hex}.part"
        part.write_bytes(content)
        vault.store_export(part, key)

    for key in (
        "exports/a.jpg",
        "exports/../a.jpg",
        "exports/a/../b.jpg",
        "exports/a/b/c.jpg",
        "originals/a/b.jpg",
        "exports/a/run.sh",
        "exports/a/.zip",
        "",
    ):
        with pytest.raises(Refused):
            store(key, b"x")
    # The program looks at the name before it fetches anything.
    for part in vault.work().iterdir():
        part.unlink()
    for _ in range(2):
        store("exports/a/b.jpg", b"one")
    store("exports/a/b.jpg", b"two")
    folder = tmp_path / "arciva-exports/a"
    assert {p.name: p.read_bytes() for p in folder.iterdir()} == {
        "b.jpg": b"one",
        "b-2.jpg": b"two",
    }

    def archive(name, content=b"x", kind=zipfile.ZIP_STORED):
        with BytesIO() as buffer:
            with zipfile.ZipFile(buffer, "w", kind) as file:
                file.writestr(name, content)
            return buffer.getvalue()

    for number, bad in enumerate(
        (
            archive("../a.jpg"),
            archive("/a.jpg"),
            archive("folder/a.jpg"),
            archive("a.exe"),
            archive("a.jpg", b"0" * 10**6, zipfile.ZIP_DEFLATED),
            b"no archive",
        )
    ):
        with pytest.raises(Refused):
            store(f"exports/a/bad-{number}.zip", bad)
    assert not list(folder.glob("bad*")) and not list(vault.work().iterdir())
    for _ in range(2):
        store("exports/a/good.zip", archive("a.jpg"))
    assert (folder / "good/a.jpg").read_bytes() == b"x"
