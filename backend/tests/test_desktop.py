"""Starts the desktop application the way a user does, in a process of its own."""

from __future__ import annotations

import json
import os
import re
import signal
import socket
import subprocess
import sys
import time
from pathlib import Path
from unittest.mock import create_autospec

import httpx
import pytest

from backend.app.imaging import _command_from_raw
from backend.desktop import linux
from backend.desktop.environment import Preferences

from test_image_pipeline import _jpeg

ROOT = Path(__file__).resolve().parents[2]


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


class Program:
    def __init__(self, data_dir: Path, *arguments: str) -> None:
        options = {}
        if sys.platform == "win32":
            options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
        self.process = subprocess.Popen(
            [
                *(json.loads(os.environ.get("ARCIVA_PROGRAM", "null")) or self.source),
                *arguments,
                "--data-dir",
                str(data_dir),
            ],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            **options,
        )
        line = self.process.stdout.readline()
        match = re.search(r"http://\S+?:\d+", line)
        assert match, f"no address: {line!r}"
        self.url = match[0].replace("localhost", "127.0.0.1")

    source = [sys.executable, "-m", "backend.desktop"]

    def end(self) -> int:
        if sys.platform == "win32":
            self.process.send_signal(signal.CTRL_BREAK_EVENT)
        else:
            self.process.send_signal(signal.SIGTERM)
        return self.process.wait(30)


@pytest.fixture
def start(tmp_path):
    programs = []

    # The name of a user may have letters that are not ASCII.
    def _start(*arguments: str) -> Program:
        programs.append(Program(tmp_path / "Jürgen Ä", *arguments))
        return programs[-1]

    yield _start
    for program in programs:
        if program.process.poll() is None:
            program.process.kill()
            program.process.wait()


def _import(client: httpx.Client, data: bytes) -> dict:
    body = {"filename": "p.jpg", "size_bytes": len(data), "mime": "image/jpeg"}
    begun = client.post("/v1/uploads/init", json=body).raise_for_status().json()
    url = f"/v1/uploads/{begun['asset_id']}"
    headers = {"X-Upload-Token": begun["upload_token"]}
    client.put(url, content=data, headers=headers).raise_for_status()
    client.post("/v1/uploads/complete", json=begun).raise_for_status()
    for _ in range(200):
        detail = client.get(f"/v1/assets/{begun['asset_id']}").json()
        if detail["status"] not in ("QUEUED", "PROCESSING"):
            return detail
        time.sleep(0.1)
    raise AssertionError("the photo was not processed")


ACCOUNT = {"email": "me@example.com", "password": "a long password"}


def test_serve_imports_and_remembers(start):
    port = str(_free_port())
    program = start("serve", "--host", "127.0.0.1", "--port", port)
    with httpx.Client(base_url=program.url, timeout=30) as client:
        client.post("/auth/signup", json=ACCOUNT).raise_for_status()
        photo = _import(client, _jpeg((800, 600)))
        assert photo["status"] == "READY", photo
        # Written by exiftool, which has to find a file below a folder with umlauts.
        warnings = " ".join(photo["metadata_warnings"])
        assert "EXIFTOOL" not in warnings, warnings
        assert client.get(photo["preview_url"]).content[:2] == b"\xff\xd8"
        state = client.get("/v1/network-access").json()
        assert state == {"available": False, "enabled": False, "urls": []}
        change = client.put("/v1/network-access", json={"enabled": True})
        assert change.status_code == 409
        cookies = client.cookies
    if sys.platform != "win32":
        assert program.end() == 0

        again = start("serve", "--host", "127.0.0.1", "--port", port)
        # Neither the login nor the photo is lost.
        with httpx.Client(base_url=again.url, cookies=cookies, timeout=30) as client:
            assert client.get(f"/v1/assets/{photo['id']}").json()["status"] == "READY"


def test_network_access(start):
    port = _free_port()
    program = start("--browser", "--port", str(port))
    from backend.app.deps import _detect_local_ipv4_addresses

    addresses = _detect_local_ipv4_addresses() or ["127.0.0.1"]
    outside = f"http://{addresses[0]}:{port}"
    with httpx.Client(base_url=program.url, timeout=30) as client:
        assert client.put("/v1/network-access", json={"enabled": True}).is_client_error
        client.post("/auth/signup", json=ACCOUNT).raise_for_status()
        with pytest.raises(httpx.TransportError):
            httpx.get(f"{outside}/health")
        state = client.put("/v1/network-access", json={"enabled": True}).json()
        assert state["enabled"] is True
        if addresses != ["127.0.0.1"]:
            assert outside in state["urls"]
        with httpx.Client(base_url=outside, timeout=30) as phone:
            assert phone.get("/v1/projects").status_code == 401
            phone.post("/auth/login", json=ACCOUNT).raise_for_status()
            assert phone.get("/v1/projects").json() == []
            # Even the phone can close the door behind itself.
            off = phone.put("/v1/network-access", json={"enabled": False})
            assert off.json()["enabled"] is False
        for _ in range(50):
            try:
                httpx.get(f"{outside}/health")
            except httpx.TransportError:
                break
            time.sleep(0.1)
        else:
            raise AssertionError("still reachable")
        assert client.get("/v1/projects").json() == []
        # Can be opened again at once.
        client.put("/v1/network-access", json={"enabled": True}).raise_for_status()
        assert httpx.get(f"{outside}/health").json()["ok"]


def test_preferences(tmp_path):
    path = tmp_path / "preferences.json"
    path.write_text("broken")
    preferences = Preferences(path)
    assert preferences.get("network_access") is None
    preferences.set("network_access", True)
    assert Preferences(path).get("network_access") is True


def test_path_of_exiftool_with_spaces(tmp_path):
    tool = tmp_path / "Program Files" / "exiftool.exe"
    tool.parent.mkdir()
    tool.write_bytes(b"")
    assert _command_from_raw(str(tool)) == [str(tool)]


@pytest.mark.skipif(sys.platform != "linux", reason="Linux")
def test_menu_entry(tmp_path, monkeypatch):
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path))
    monkeypatch.setattr(linux, "icon_path", lambda: Path("/opt/my apps/icon.png"))
    monkeypatch.setattr(sys, "executable", "/opt/my $apps/100%/arciva")

    entry = linux.add_to_menu().read_text(encoding="utf-8")

    assert 'Exec="/opt/my \\\\$apps/100%%/arciva"\n' in entry
    assert "Icon=/opt/my apps/icon.png\n" in entry


@pytest.mark.skipif(sys.platform != "linux", reason="Linux")
def test_window_saves_downloads(tmp_path, monkeypatch):
    qt = pytest.importorskip("webview.platforms.qt", exc_type=ImportError)
    from PySide6.QtWebEngineCore import QWebEngineDownloadRequest
    from PySide6.QtWidgets import QFileDialog

    offered = []

    def choose(_window, _title, path):
        offered.append(Path(path).name)
        return answers.pop(0), ""

    answers = [str(tmp_path / "mine.jpg"), ""]
    monkeypatch.setattr(QFileDialog, "getSaveFileName", choose)
    monkeypatch.setattr(qt.BrowserView, "on_download_requested", None)
    linux.let_downloads_work()

    # Has only the functions that this version of Qt has.
    download = create_autospec(QWebEngineDownloadRequest, instance=True)
    download.suggestedFileName.return_value = "photo.jpg"
    qt.BrowserView.on_download_requested(None, download)
    download.setDownloadDirectory.assert_called_once_with(str(tmp_path))
    download.setDownloadFileName.assert_called_once_with("mine.jpg")
    download.accept.assert_called_once_with()

    download.reset_mock()
    qt.BrowserView.on_download_requested(None, download)
    download.cancel.assert_called_once_with()
    download.accept.assert_not_called()
    assert offered == ["photo.jpg", "photo.jpg"]


def test_mac_does_not_look_up_its_name(monkeypatch):
    from backend.app import deps

    def lookup(*_args, **_options):
        raise AssertionError("takes long")

    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        try:
            sock.connect(("8.8.8.8", 80))
        except OSError:
            pytest.skip("no network")
        address = sock.getsockname()[0]
    monkeypatch.setattr(deps.sys, "platform", "darwin")
    monkeypatch.setattr(deps.socket, "getaddrinfo", lookup)

    assert deps._detect_local_ipv4_addresses() == [address]
