"""Folders that the window of the desktop application opens."""

from __future__ import annotations

import asyncio
import hashlib
import os
import sys
import threading
import uuid
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from PIL import Image

HERE = "http://127.0.0.1:47800"


def _open(app, address: str = "127.0.0.1", base_url: str = HERE) -> AsyncClient:
    transport = ASGITransport(app=app, client=(address, 5000))
    return AsyncClient(transport=transport, base_url=base_url)


@pytest.fixture
def year(tmp_path) -> Path:
    root = tmp_path / "2026"
    (root / "05").mkdir(parents=True)
    Image.new("RGB", (40, 30), (9, 99, 9)).save(
        root / "05" / "1.jpg", comment=uuid.uuid4().bytes
    )
    (root / "notes.html").write_text("<script>alert(1)</script>")
    (tmp_path / "secret.txt").write_text("not chosen")
    return root


@pytest.fixture
def folders(app, year, monkeypatch):
    from backend.app.services.window_folders import WindowFolders

    chosen = WindowFolders()
    chosen.ask = lambda start: str(year)
    monkeypatch.setattr(app.state, "is_window", True, raising=False)
    monkeypatch.setattr(app.state, "window_folders", chosen, raising=False)
    return chosen


@pytest_asyncio.fixture
async def window(app, folders):
    async with _open(app) as client:
        yield client


async def _choose(client, folders) -> dict:
    headers = {"X-Arciva-Window": folders.key}
    response = await client.post("/v1/window-folders", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


async def _all_answers(client, folder: str, path: str) -> list[int]:
    body = {"folder": folder, "path": path}
    return [
        (await client.post("/v1/window-folders/content", json=body)).status_code,
        (await client.post("/v1/window-folders/checksum", json=body)).status_code,
        (await client.get("/v1/window-folders/download", params=body)).status_code,
    ]


@pytest.mark.asyncio
async def test_reads_the_chosen_folder(window, folders, year):
    chosen = await _choose(window, folders)
    assert chosen["name"] == "2026" and str(year.parent) not in str(chosen)

    async def content(path: str = "") -> dict:
        body = {"folder": chosen["id"], "path": path}
        return (await window.post("/v1/window-folders/content", json=body)).json()

    top = await content()
    assert top["folders"] == ["05"]
    assert [f["name"] for f in top["files"]] == ["notes.html"]
    photo = year / "05" / "1.jpg"
    [found] = (await content("05"))["files"]
    assert found["size"] == photo.stat().st_size
    assert found["modified"] == photo.stat().st_mtime_ns // 1_000_000

    where = {"folder": chosen["id"], "path": "05/1.jpg"}
    answer = await window.post("/v1/window-folders/checksum", json=where)
    assert answer.json()["sha256"] == hashlib.sha256(photo.read_bytes()).hexdigest()
    shown = await window.get("/v1/window-folders/download", params=where)
    assert shown.content == photo.read_bytes()
    assert shown.headers["content-type"] == "image/jpeg"
    # Such a page would have the rights of Arciva.
    page = {"folder": chosen["id"], "path": "notes.html"}
    saved = await window.get("/v1/window-folders/download", params=page)
    assert saved.headers["content-type"] == "application/octet-stream"
    assert saved.headers["content-disposition"].startswith("attachment")


@pytest.mark.asyncio
async def test_nothing_outside_the_chosen_folder(window, folders, year):
    chosen = await _choose(window, folders)
    outside = ["../secret.txt", "05/../../secret.txt", "..", "/etc", "05//1.jpg"]
    outside += [str(year.parent / "secret.txt"), "a\0b", "."]
    if sys.platform == "win32":
        outside += ["..\\secret.txt", "C:\\Windows", "C:", "05/1.jpg:stream"]
    else:
        os.symlink(year.parent, year / "up")
        os.symlink(year.parent / "secret.txt", year / "linked.jpg")
        outside += ["up", "up/secret.txt", "linked.jpg"]
        body = {"folder": chosen["id"]}
        top = (await window.post("/v1/window-folders/content", json=body)).json()
        assert top["folders"] == ["05"]
        assert [f["name"] for f in top["files"]] == ["notes.html"]
    for path in outside:
        assert set(await _all_answers(window, chosen["id"], path)) <= {404, 422}, path


@pytest.mark.asyncio
async def test_other_accounts_do_not_get_the_folder(
    app, window, folders, TestSessionLocal
):
    from backend.app import models, security

    chosen = await _choose(window, folders)
    other = models.User(id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com")
    app.dependency_overrides[security.get_current_user] = lambda: other
    try:
        answers = await _all_answers(window, chosen["id"], "05/1.jpg")
    finally:
        del app.dependency_overrides[security.get_current_user]
    assert answers == [404, 404, 404]


@pytest.mark.asyncio
async def test_only_the_window_may_ask(app, window, folders):
    asked: list[str] = []
    folders.ask = lambda start: asked.append(start)
    key = {"X-Arciva-Window": folders.key}
    # A browser on the same computer.
    assert (await window.post("/v1/window-folders")).status_code == 403
    wrong = {"X-Arciva-Window": "ü".encode()}
    assert (await window.post("/v1/window-folders", headers=wrong)).status_code == 403
    evil = {**key, "Origin": "https://evil.example"}
    assert (await window.post("/v1/window-folders", headers=evil)).status_code == 403
    async with _open(app, "192.0.2.1", "http://192.0.2.9:8000") as phone:
        answer = await phone.post("/v1/window-folders", headers=key)
        assert answer.status_code == 403
        assert set(await _all_answers(phone, "x", "")) == {403}
    assert asked == []


@pytest.mark.asyncio
async def test_a_server_opens_no_folders(app, client):
    assert getattr(app.state, "window_folders", None) is None
    assert (await client.post("/v1/window-folders")).status_code == 409
    assert set(await _all_answers(client, "x", "")) == {409}


@pytest.mark.asyncio
async def test_one_dialog_at_a_time_and_closing_it(window, folders, year):
    started, closed = threading.Event(), threading.Event()
    starts: list[str] = []

    def ask(start: str) -> str | None:
        starts.append(start)
        started.set()
        closed.wait(20)
        return None

    folders.ask = ask
    first = asyncio.create_task(_choose(window, folders))
    await asyncio.to_thread(started.wait, 20)
    headers = {"X-Arciva-Window": folders.key}
    second = await window.post("/v1/window-folders", headers=headers)
    assert second.status_code == 409
    closed.set()
    assert await first == {"id": None, "name": None}

    folders.ask = lambda start: starts.append(start) or str(year)
    await _choose(window, folders)
    await _choose(window, folders)
    assert starts == ["", "", str(year.parent.resolve())]


@pytest.mark.asyncio
async def test_imports_from_the_folder(window, folders, year, monkeypatch):
    from backend.app.services import jobs

    queued: list[tuple] = []

    async def enqueue(*args, **kwargs):
        queued.append(args)

    monkeypatch.setattr(jobs, "enqueue", enqueue, raising=False)
    chosen = await _choose(window, folders)
    photo = (year / "05" / "1.jpg").read_bytes()

    async def upload(length: int) -> dict:
        payload = {"filename": "1.jpg", "size_bytes": len(photo), "mime": "image/jpeg"}
        begun = (await window.post("/v1/uploads/init", json=payload)).json()
        url = f"/v1/uploads/{begun['asset_id']}/from-window"
        token = {"X-Upload-Token": begun["upload_token"]}
        where = {"folder": chosen["id"], "path": "05/1.jpg"}
        denied = await window.post(url, json=where, headers={"X-Upload-Token": "no"})
        assert denied.status_code == 403
        gone = {**where, "path": "05/2.jpg"}
        assert (await window.post(url, json=gone, headers=token)).status_code == 404
        for offset in range(0, len(photo), length):
            part = {**where, "offset": offset, "length": length, "finish": True}
            answer = await window.post(url, json=part, headers=token)
            assert answer.status_code == 200, answer.text
            assert answer.json()["bytes"] == min(offset + length, len(photo))
        return answer.json()

    whole = await upload(100)
    assert whole["complete"] and not whole["duplicate"]
    # The same photo again is recognised.
    assert (await upload(len(photo)))["duplicate"]
