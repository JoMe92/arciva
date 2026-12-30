"""Use tiny packages and a private copy of the program. No real installer runs."""

from __future__ import annotations

import hashlib
import io
import sys
import tarfile
from pathlib import Path
from unittest.mock import AsyncMock, Mock

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.services import updates
from backend.desktop import update

SETUP = "arciva-windows-x64-setup.exe"
VERSION = "9.0.0"


def _github(
    monkeypatch: pytest.MonkeyPatch,
    name: str,
    content: bytes,
    *,
    received: bytes | None = None,
    digest: str | None = None,
) -> list[str]:
    requests: list[str] = []
    asset = {
        "name": name,
        "state": "uploaded",
        "size": len(content),
        "digest": (
            digest
            if digest is not None
            else "sha256:" + hashlib.sha256(content).hexdigest()
        ),
        "browser_download_url": "https://example.com/ignored",
    }

    def answer(request: httpx.Request) -> httpx.Response:
        requests.append(str(request.url))
        if str(request.url) == updates._LATEST:
            return httpx.Response(
                200, json={"tag_name": f"v{VERSION}", "assets": [asset]}
            )
        assert str(request.url) == f"{updates.RELEASES}/download/v{VERSION}/{name}"
        return httpx.Response(
            200, content=received if received is not None else content
        )

    client = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: client(transport=httpx.MockTransport(answer), **kw),
    )
    return requests


@pytest.mark.asyncio
async def test_daily_check_survives_restarts(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    requests = _github(monkeypatch, SETUP, b"setup")
    now = updates.time.time()
    monkeypatch.setattr(updates, "time", Mock(time=lambda: now))
    assert await updates.latest(db_session) is None
    assert not requests
    await updates.enable(db_session, True)
    release = await updates.latest(db_session)
    assert release == updates.Release(VERSION, {SETUP: 5})
    assert release.newer_than("8.100.0")
    assert not release.newer_than("10.0.0")
    assert not release.newer_than(VERSION)
    now += 86399
    assert await updates.latest(db_session) == release
    assert requests == [updates._LATEST]
    now += 1
    assert await updates.latest(db_session) == release
    assert len(requests) == 2
    await updates.enable(db_session, False)
    assert await updates.latest(db_session) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("received", [b"other", b"part", b"too long"])
async def test_damaged_download_cannot_close_the_window(
    received: bytes,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _github(monkeypatch, SETUP, b"setup", received=received)
    updater = update.DesktopUpdate(SETUP)
    updater.close = Mock()
    with pytest.raises(updates.DownloadError):
        await updater.download(VERSION, AsyncMock(return_value=False))
    with pytest.raises(ValueError):
        updater.confirm(VERSION)
    assert updater._folder is None
    updater.close.assert_not_called()


@pytest.mark.asyncio
async def test_no_download_without_the_right_release_and_checksum(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    requests = _github(monkeypatch, SETUP, b"setup", digest="missing")
    updater = update.DesktopUpdate(SETUP)
    for version in (VERSION, "8.0.0"):
        with pytest.raises(updates.DownloadError):
            await updater.download(version, AsyncMock(return_value=False))
    assert requests == [updates._LATEST, updates._LATEST]


@pytest.mark.asyncio
async def test_setup_only_after_confirmation_and_shutdown(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    requests = _github(monkeypatch, SETUP, b"setup")
    launch = Mock()
    # Exercise the handoff, including the mark of the web, without starting Setup.
    monkeypatch.setattr(update.ctypes, "windll", Mock(), raising=False)
    monkeypatch.setattr(update.os, "startfile", launch, raising=False)
    updater = update.DesktopUpdate(SETUP)
    updater.close = Mock()
    with pytest.raises(updates.DownloadError):
        await updater.download(VERSION, AsyncMock(return_value=True))
    assert updater._folder is None
    try:
        await updater.download(VERSION, AsyncMock(return_value=False))
        assert len(requests) == 4
        updater.close.assert_not_called()
        with pytest.raises(ValueError):
            updater.confirm("8.0.0")
        updater.confirm(VERSION)()
        updater.close.assert_called_once()
        launch.assert_not_called()
        updater.finish(Path.home(), 8000)
        launch.assert_called_once()
        path = launch.call_args.args[0]
        assert path.name == SETUP and path.read_bytes() == b"setup"
        assert b"ZoneId=3" in Path(f"{path}:Zone.Identifier").read_bytes()
        assert launch.call_args.kwargs["cwd"] == path.parent
    finally:
        updater.discard()


def _archive(binary: str) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as archive:
        for name in (binary, "arciva/_internal/library"):
            member = tarfile.TarInfo(name)
            member.mode = 0o755
            member.size = 3
            archive.addfile(member, io.BytesIO(b"new"))
    return buf.getvalue()


def test_no_extraction_outside_the_folder(tmp_path: Path) -> None:
    path = tmp_path / "arciva.tar.gz"
    path.write_bytes(_archive("../escape"))
    with pytest.raises(tarfile.FilterError):
        update._unpack(path)
    assert not (tmp_path.parent / "escape").exists()


@pytest.mark.skipif(sys.platform != "linux", reason="Linux exchanges the folders")
@pytest.mark.asyncio
@pytest.mark.parametrize("fails", [True, False])
async def test_linux_update_keeps_the_previous_copy_and_the_arguments(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    fails: bool,
) -> None:
    program = tmp_path / "old"
    (program / "_internal").mkdir(parents=True)
    binary = program / "arciva"
    binary.write_bytes(b"old")
    monkeypatch.setattr(sys, "executable", str(binary))
    monkeypatch.setattr(sys, "argv", ["arciva", "--data-dir", "photos"])
    monkeypatch.setattr(sys, "frozen", True, raising=False)
    monkeypatch.setattr(update.platform, "machine", lambda: "aarch64")
    updater = update.for_window()
    assert updater and updater.name == "arciva-linux-arm64.tar.gz"
    updater.close = Mock()
    _github(monkeypatch, updater.name, _archive("arciva/arciva"))
    start = Mock(side_effect=OSError if fails else None)
    monkeypatch.setattr(update.subprocess, "Popen", start)
    await updater.download(VERSION, AsyncMock(return_value=False))
    updater.confirm(VERSION)()
    assert binary.read_bytes() == b"old"
    if fails:
        with pytest.raises(OSError):
            updater.finish(tmp_path / "photos", 8912)
        assert binary.read_bytes() == b"old"
    else:
        updater.finish(tmp_path / "photos", 8912)
        assert binary.read_bytes() == b"new"
        assert (updater._folder / "arciva" / "arciva").read_bytes() == b"old"
    assert start.call_args.args[0] == [
        str(binary),
        "--data-dir",
        str(tmp_path / "photos"),
        "--port",
        "8912",
    ]


@pytest.mark.asyncio
async def test_offline_retries_in_an_hour(
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(updates, "_CACHE", "offline_test")
    now = updates.time.time()
    monkeypatch.setattr(updates, "time", Mock(time=lambda: now))
    ask = AsyncMock(side_effect=httpx.ConnectError("offline"))
    monkeypatch.setattr(httpx.AsyncClient, "get", ask)
    await updates.enable(db_session, True)
    assert await updates.latest(db_session) is None
    now += 3599
    assert await updates.latest(db_session) is None
    ask.assert_awaited_once()
    now += 1
    assert await updates.latest(db_session) is None
    assert ask.await_count == 2
    await updates.enable(db_session, False)
