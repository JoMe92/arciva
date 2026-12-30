"""Starts the desktop application the way a user does, in a process of its own."""

from __future__ import annotations

import asyncio
import json
import os
import re
import signal
import socket
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, PropertyMock, create_autospec
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
import uvicorn
from PIL import Image

from backend.app.imaging import _command_from_raw
from backend.app.originals import OriginalsLocation
from backend.app.services import identity
from backend.desktop import autostart, helping, linux, networks
from backend.desktop.environment import Preferences
from backend.desktop.server import Answer, who_answers
from backend.desktop.window import before_show

from test_fast_import import _raw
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
        self.data_dir = data_dir
        self.log = data_dir.with_name(f"{data_dir.name}.log")
        log = self.log.open("ab")
        self.process = subprocess.Popen(
            [
                *self.command(),
                *arguments,
                "--data-dir",
                str(data_dir),
            ],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=log,
            env={**os.environ, "SETUP_CODE": "code-of-the-tests"},
            text=True,
            **options,
        )
        log.close()
        line = self.process.stdout.readline()
        match = re.search(r"http://\S+?:\d+", line)
        assert match, f"no address: {line!r}"
        self.url = match[0].replace("localhost", "127.0.0.1")

    source = [sys.executable, "-m", "backend.desktop"]

    @classmethod
    def command(cls) -> list[str]:
        return json.loads(os.environ.get("ARCIVA_PROGRAM", "null")) or cls.source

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
    def _start(*arguments: str, folder: str = "Jürgen Ä") -> Program:
        programs.append(Program(tmp_path / folder, *arguments))
        return programs[-1]

    yield _start
    for program in programs:
        if program.process.poll() is None:
            program.process.kill()
            program.process.wait()
        # Only shown if the test has failed.
        print(program.log.read_text(encoding="utf-8", errors="replace")[-20_000:])
        # The reason why a photo could not be imported is only there.
        log = program.data_dir / "logs" / "backend.log"
        if log.is_file():
            print(log.read_text(encoding="utf-8", errors="replace")[-20_000:])


def _import(client: httpx.Client, data: bytes, name: str = "p.jpg") -> dict:
    mime = "image/jpeg" if name.endswith("jpg") else "image/x-adobe-dng"
    body = {"filename": name, "size_bytes": len(data), "mime": mime}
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


ACCOUNT = {
    "email": "me@example.com",
    "password": "a long password",
    "setup_code": "code-of-the-tests",
}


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
        assert state["available"] is state["enabled"] is False
        change = client.put("/v1/network-access", json={"enabled": True})
        assert change.status_code == 409
        cookies = client.cookies
    if sys.platform != "win32":
        assert program.end() == 0

        again = start("serve", "--host", "127.0.0.1", "--port", port)
        # Neither the login nor the photo is lost.
        with httpx.Client(base_url=again.url, cookies=cookies, timeout=30) as client:
            assert client.get(f"/v1/assets/{photo['id']}").json()["status"] == "READY"


def test_database_on_another_disk(start, tmp_path):
    port = str(_free_port())
    program = start("serve", "--host", "127.0.0.1", "--port", port)
    with httpx.Client(base_url=program.url, timeout=30) as client:
        client.post("/auth/signup", json=ACCOUNT).raise_for_status()
        project = client.post("/v1/projects", json={"title": "Moved"})
        project.raise_for_status()
        fast = tmp_path / "fast disk"
        move = [*Program.command(), "database", "--move-to", str(fast)]
        move += ["--data-dir", str(program.data_dir)]
        refused = subprocess.run(move, cwd=ROOT, capture_output=True, text=True)
        assert (refused.returncode, "running" in refused.stderr) == (1, True)
    program.end()

    moved = subprocess.run(move, cwd=ROOT, capture_output=True, text=True)
    assert moved.returncode == 0, moved.stderr
    again = start("serve", "--host", "127.0.0.1", "--port", port)
    with httpx.Client(base_url=again.url, timeout=30) as client:
        client.post("/auth/login", json=ACCOUNT).raise_for_status()
        titles = [found["title"] for found in client.get("/v1/projects").json()]
        assert titles == ["Moved"]
    assert (fast / "arciva.db").is_file()
    assert not (program.data_dir / "db" / "arciva.db").exists()


def test_the_window_moves_the_database(start, tmp_path):
    port = str(_free_port())
    program = start("--browser", "--port", port)
    fast = tmp_path / "fast disk"
    with httpx.Client(base_url=program.url, timeout=30) as client:
        client.post(
            "/auth/signup", json={**ACCOUNT, "setup_code": ""}
        ).raise_for_status()
        client.post("/v1/projects", json={"title": "Moved"}).raise_for_status()
        url = "/v1/database-place"
        place = client.put(url, json={"folder": str(fast)}).raise_for_status().json()
        assert place["next_folder"] == str(fast)
        assert not fast.exists()
    program.end()

    again = start("--browser", "--port", port)
    with httpx.Client(base_url=again.url, timeout=30) as client:
        client.post("/auth/login", json=ACCOUNT).raise_for_status()
        titles = [found["title"] for found in client.get("/v1/projects").json()]
        assert titles == ["Moved"]
        place = client.get("/v1/database-place").json()
        assert (place["folder"], place["next_folder"]) == (str(fast), None)
    assert (fast / "arciva.db").is_file()


def test_network_access(start):
    port = _free_port()
    program = start("--browser", "--port", str(port))
    address = networks.home_address()
    if address is None:
        pytest.skip("no network")
    outside = f"http://{address}:{port}"
    at_home = {"enabled": True, "scope": "home"}
    with httpx.Client(base_url=program.url, timeout=30) as client:
        assert client.put("/v1/network-access", json=at_home).is_client_error
        # The window is on this computer, so it needs no code.
        assert client.get("/auth/signup").json() == {"open": True, "needs_code": False}
        proxy = {"X-Forwarded-For": "203.0.113.7"}
        assert client.get("/auth/signup", headers=proxy).json()["needs_code"]
        client.post(
            "/auth/signup", json={**ACCOUNT, "setup_code": ""}
        ).raise_for_status()
        with pytest.raises(httpx.TransportError):
            httpx.get(f"{outside}/health")
        state = client.put("/v1/network-access", json=at_home).json()
        assert state["scope"] == "home"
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
        client.put("/v1/network-access", json=at_home).raise_for_status()
        assert httpx.get(f"{outside}/health").json()["ok"]


def _wait_for(look, is_so, seconds: float = 60):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if is_so(found := look()):
            return found
        time.sleep(0.2)
    raise AssertionError(f"still {found}")


def test_one_computer_helps_another(start, tmp_path):
    """Both as programs of their own, connected the way people do it."""
    port = str(_free_port())
    server = start("serve", "--host", "127.0.0.1", "--port", port, folder="server")
    desk = start("--browser", "--port", str(_free_port()))
    connect = httpx.Client(base_url=server.url, timeout=60)
    window = httpx.Client(base_url=desk.url, timeout=60)
    with connect as there, window as here:
        for client in (there, here):
            client.post("/auth/signup", json=ACCOUNT).raise_for_status()
        # A server without a window does not help others that way.
        assert there.get("/v1/helping").json()["available"] is False
        state = here.get("/v1/helping").json()
        assert state["available"] and state["name"] and not state["connected"]

        password = {"own_password": ACCOUNT["password"]}
        code = there.post("/v1/helpers/code", json=password).json()["code"]
        body = {"server": server.url, "name": "Desk", "with_computer": False}
        wrong = here.post("/v1/helping", json={**body, "code": "AAAA-AAAA"})
        assert wrong.status_code == 400 and "code" in wrong.json()["detail"]
        answer = here.post("/v1/helping", json={**body, "code": code})
        assert answer.status_code == 201, answer.text
        try:
            _wait_for(
                lambda: here.get("/v1/helping").json(),
                lambda state: state["state"] == "ready",
            )
            if sys.platform == "win32" and os.environ.get("ARCIVA_PROGRAM"):
                # Only the package has the library for it.
                log = tmp_path / "Jürgen Ä" / "helper" / "helper.log"
                assert "the sign next to the clock is there" in log.read_text("utf-8")
            photo = _import(there, _raw(0.42), "raw.dng")
            assert photo["status"] == "READY", photo
            helpers = _wait_for(
                lambda: there.get("/v1/helpers").json(),
                lambda state: state["work"][0]["done_today"] == 1,
            )
            assert helpers["work"][0]["done_today_here"] == 0
            assert helpers["helpers"][0]["name"] == "Desk"
            detail = there.get(f"/v1/assets/{photo['id']}").json()
            assert (detail["width"], detail["height"]) == (1200, 800)

            # An export with a change, so that there is something to calculate.
            settings = {"long_edge": 600, "size_mode": "resize"}
            body = {"photo_ids": [photo["id"]], "settings": settings}
            begun = there.post("/v1/export-jobs", json=body)
            assert begun.status_code == 201, begun.text
            job = _wait_for(
                lambda: there.get(f"/v1/export-jobs/{begun.json()['id']}").json(),
                lambda job: job["status"] not in ("queued", "running"),
            )
            assert job["status"] == "completed", job
            picture = there.get(job["download_url"]).content
            assert max(Image.open(BytesIO(picture)).size) == 600
            [_, _, render, _] = there.get("/v1/helpers").json()["work"]
            assert (render["done_today"], render["done_today_here"]) == (1, 0)

            # The wish to use the graphics card starts it anew.
            wish = here.patch("/v1/helping", json={"graphics": True}).json()
            assert wish["graphics"] is True
            _wait_for(
                lambda: here.get("/v1/helping").json(),
                lambda state: state["state"] == "ready"
                and state["graphics_state"] == "untried",
            )

            # Between the times of a clock that never comes, and then again.
            bad = here.patch("/v1/helping", json={"hours": "7:00-7:00"})
            assert bad.status_code == 422
            now = datetime.now()
            period = [now + timedelta(hours=number) for number in (2, 3)]
            hours = "-".join(f"{one:%H:%M}" for one in period)
            here.patch("/v1/helping", json={"hours": hours}).raise_for_status()
            _wait_for(
                lambda: here.get("/v1/helping").json(),
                lambda state: state["state"] == "off_hours",
            )
            _wait_for(
                lambda: there.get("/v1/helpers").json()["helpers"][0],
                lambda helper: helper["state"] == "away",
            )
            again = here.patch("/v1/helping", json={"hours": None}).json()
            assert again["hours"] is None
            _wait_for(
                lambda: here.get("/v1/helping").json(),
                lambda state: state["state"] == "ready",
            )

            # Paused here, it ends. The server sees that.
            off = here.patch("/v1/helping", json={"active": False}).json()
            assert (off["active"], off["state"]) == (False, "stopped")
            assert there.get("/v1/helpers").json()["helpers"][0]["state"] == "away"
            here.patch("/v1/helping", json={"active": True}).raise_for_status()
        finally:
            ended = here.delete("/v1/helping").json()
        assert ended == {"server_knows": True}
        assert here.get("/v1/helping").json()["connected"] is False
        assert there.get("/v1/helpers").json()["helpers"] == []


def test_another_computer_takes_over(start, tmp_path, monkeypatch):
    """The first server breaks. The drive with the originals is all that is left."""
    drive = tmp_path / "nas"
    drive.mkdir()
    monkeypatch.setenv("ORIGINALS_DIR", str(drive))
    # What `move_originals` leaves behind.
    media = tmp_path / "pi" / "media"
    media.mkdir(parents=True)
    OriginalsLocation(drive, media, chosen=True).mark()

    pi = start("serve", "--port", str(_free_port()), folder="pi")
    with httpx.Client(base_url=pi.url, timeout=30) as client:
        client.post("/auth/signup", json=ACCOUNT).raise_for_status()
        photo = _import(client, _jpeg((800, 600)))
        assert photo["status"] == "READY", photo
        client.post("/v1/projects", json={"title": "Alps"}).raise_for_status()
        before = client.post("/v1/backup").raise_for_status().json()["made_at"]
        state = _wait_for(
            lambda: client.get("/v1/backup").json(),
            lambda state: not state["running"] and state["made_at"] != before,
        )
        assert state["problem"] is None

        # The same key as before, so that logins and helpers stay valid.
        (tmp_path / "pc").mkdir()
        key = tmp_path / "pi" / "secret.key"
        (tmp_path / "pc" / "secret.key").write_bytes(key.read_bytes())
        command = [*Program.command(), "restore", "--data-dir", str(tmp_path / "pc")]
        done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        assert done.returncode == 0, done.stdout + done.stderr
        assert "You can start Arciva" in done.stdout

        # The first one is still there, and notices it.
        _wait_for(
            lambda: client.get("/v1/processing").json()["originals"],
            lambda state: state == "taken_over",
        )
        late = client.post("/v1/projects", json={"title": "Too late"})
        assert late.status_code == 409
        cookies = client.cookies

    pc = start("serve", "--port", str(_free_port()), folder="pc")
    with httpx.Client(base_url=pc.url, cookies=cookies, timeout=30) as client:
        assert [p["title"] for p in client.get("/v1/projects").json()] == ["Alps"]
        found = _wait_for(
            lambda: client.get(f"/v1/assets/{photo['id']}").json(),
            lambda found: bool(found["preview_url"]),
        )
        assert client.get(found["preview_url"]).content[:2] == b"\xff\xd8"
        assert client.post("/v1/projects", json={"title": "Sea"}).is_success


def test_the_helper_in_a_terminal(tmp_path):
    command = json.loads(os.environ.get("ARCIVA_PROGRAM", "null")) or Program.source
    result = subprocess.run(
        [*command, "helper", "--data-dir", str(tmp_path / "x")],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert result.returncode == 1 and "--code" in result.stderr


def test_one_helper_for_each_folder(tmp_path):
    with helping.only_one(tmp_path) as first:
        with helping.only_one(tmp_path) as second:
            assert (first, second) == (True, False)
    with helping.only_one(tmp_path) as again:
        assert again


@pytest.mark.parametrize("system", ["linux", "darwin"])
def test_starts_with_the_computer(tmp_path, monkeypatch, system):
    monkeypatch.setattr(autostart.sys, "platform", system)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / ".config"))
    monkeypatch.setattr(autostart.Path, "home", lambda: tmp_path)
    assert not autostart.is_on()
    autostart.turn_on(tmp_path / "my photos")
    assert autostart.is_on()
    (entry,) = [path for path in tmp_path.rglob("*") if path.is_file()]
    text = entry.read_text(encoding="utf-8")
    assert "helper" in text and "my photos" in text
    autostart.turn_off()
    autostart.turn_off()
    assert not autostart.is_on()


@contextmanager
def _program_at_a_port(answer):
    """Another program, which says about itself whatever it wants."""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            nonce = parse_qs(urlsplit(self.path).query)["nonce"][0]
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps(answer(nonce)).encode())

        def log_message(self, *_):
            pass

    program = HTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=program.serve_forever)
    thread.start()
    try:
        yield program.server_port
    finally:
        program.shutdown()
        thread.join()
        program.server_close()


def test_the_window_recognises_its_own_server():
    def arciva(secret):
        return lambda nonce: {
            "app": "arciva-desktop",
            "identity": identity.public_key(secret),
            "proof": identity.prove(secret, nonce),
        }

    old_answer = arciva("mine")("x" * 43)
    for answer, expected in (
        (arciva("mine"), Answer.OURS),
        (arciva("of another user"), Answer.OTHER),
        # Heard before, and repeated.
        (lambda _: old_answer, Answer.OTHER),
        (lambda _: {"app": "arciva-desktop"}, Answer.OLD),
        (lambda _: {"ok": True}, Answer.OTHER),
        (lambda _: ["arciva-desktop"], Answer.OTHER),
    ):
        with _program_at_a_port(answer) as port:
            assert who_answers(port, "mine") is expected
    assert who_answers(_free_port(), "mine") is Answer.OTHER


@pytest.mark.asyncio
@pytest.mark.parametrize("succeeds", [True, False])
async def test_ready_when_the_local_socket_listens(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, succeeds: bool
) -> None:
    from backend.desktop import server

    app = SimpleNamespace(state=SimpleNamespace())
    monkeypatch.setitem(sys.modules, "backend.app.main", SimpleNamespace(app=app))
    with server.listen("127.0.0.1", 0) as sock:
        desktop = server.DesktopServer(sock, tmp_path, network_port=None)

        async def startup(
            instance: uvicorn.Server, sockets: list[socket.socket]
        ) -> None:
            assert sockets == [sock]
            assert not desktop._ready.is_set()
            if not succeeds:
                raise OSError("no listener")
            instance.started = True

        async def serve(instance: uvicorn.Server, sockets: list[socket.socket]) -> None:
            await instance.startup(sockets=sockets)
            # The launcher must not need a timer tick to notice the socket.
            await asyncio.sleep(0)
            assert desktop._ready.is_set()

        monkeypatch.setattr(uvicorn.Server, "startup", startup)
        monkeypatch.setattr(uvicorn.Server, "serve", serve)
        if succeeds:
            await desktop._serve()
        else:
            with pytest.raises(OSError, match="no listener"):
                await desktop._serve()
            assert not desktop._ready.is_set()


@pytest.mark.parametrize("outcome", ["ready", "failed", "closed"])
def test_windows_shows_startup_before_server_is_ready(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, outcome: str
) -> None:
    from backend.desktop import __main__ as program
    from backend.desktop import update

    view = MagicMock(settings={})
    window = view.create_window.return_value
    loaded = window.events.loaded
    loaded.__iadd__.return_value = loaded
    window.events.closed.is_set.return_value = outcome == "closed"
    monkeypatch.setitem(sys.modules, "webview", view)
    monkeypatch.setattr(program.sys, "platform", "win32")
    sock = MagicMock()
    sock.getsockname.return_value = ("127.0.0.1", 1234)
    monkeypatch.setattr(program, "listen", MagicMock(return_value=sock))
    server = MagicMock()
    monkeypatch.setattr(program, "DesktopServer", server)
    installer = MagicMock(install=False)
    monkeypatch.setattr(update, "for_window", lambda: installer)
    shown = threading.Event()

    def start() -> None:
        assert shown.wait(5)
        if outcome == "failed":
            raise RuntimeError("private details")

    def show(*args: object, **kwargs: object) -> None:
        assert view.create_window.call_args.args[1] is None
        html = view.create_window.call_args.kwargs["html"]
        assert "Lokales Archiv" in html and "#window=" not in html
        window.load_url.assert_not_called()
        shown.set()
        loaded.__iadd__.call_args.args[0]()

    server.return_value.start.side_effect = start
    view.start.side_effect = show
    code = program._window(tmp_path, 8000, browser=False, check=False)
    assert code == (1 if outcome == "failed" else 0)
    server.return_value.stop.assert_called_once()
    loaded.__isub__.assert_called_once_with(loaded.__iadd__.call_args.args[0])
    if outcome == "ready":
        folders = server.call_args.kwargs["folders"]
        window.load_url.assert_called_once_with(
            f"http://127.0.0.1:1234/#window={folders.key}"
        )
        assert callable(folders.ask)
        assert installer.close is window.destroy
    else:
        window.load_url.assert_not_called()
    if outcome == "failed":
        window.run_js.assert_called_once_with("failed()")
    else:
        window.run_js.assert_not_called()


@pytest.mark.parametrize("existing", [True, False])
@pytest.mark.parametrize("error", [True, False])
def test_failed_window_check_stops_only_its_own_server(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, existing: bool, error: bool
) -> None:
    from backend.desktop import __main__ as program

    monkeypatch.setenv("SECRET_KEY", "mine")
    monkeypatch.setattr(
        program, "listen", MagicMock(side_effect=OSError if existing else None)
    )
    monkeypatch.setattr(program, "who_answers", lambda *_: Answer.OURS)
    server = MagicMock()
    monkeypatch.setattr(program, "DesktopServer", server)
    show = MagicMock(return_value=False, side_effect=SystemExit if error else None)
    monkeypatch.setattr(program, "_show", show)
    if error:
        with pytest.raises(SystemExit):
            program._window(tmp_path, 8000, browser=False, check=True)
    else:
        assert program._window(tmp_path, 8000, browser=False, check=True) == 1
    if existing:
        server.assert_not_called()
    else:
        server.return_value.start.assert_called_once()
        server.return_value.stop.assert_called_once()


IPCONFIG = """
Windows-IP-Konfiguration

Unbekannter Adapter Tailscale:

   IPv4-Adresse  . . . . . . . . . . : 100.101.102.103

Drahtlos-LAN-Adapter WLAN:

   IPv4-Adresse  . . . . . . . . . . : 100.70.1.2
"""
IFCONFIG = """en0: flags=8863<UP> mtu 1500
\tinet 100.70.1.2 netmask 0xffff0000 broadcast 100.70.255.255
utun4: flags=8051<UP> mtu 1280
\tinet 100.101.102.103 --> 100.101.102.103 netmask 0xffffffff
"""


@pytest.mark.parametrize(
    ("system", "listing"), [("win32", IPCONFIG), ("darwin", IFCONFIG)]
)
def test_only_tailscale_has_its_addresses(monkeypatch, system, listing):
    monkeypatch.setattr(networks.sys, "platform", system)
    monkeypatch.setattr(networks, "_output", lambda *_: listing)
    for address, expected in (
        ("100.101.102.103", "100.101.102.103"),
        # Of a provider that uses the same range.
        ("100.70.1.2", None),
        ("192.168.1.5", None),
    ):
        monkeypatch.setattr(networks, "_address_towards", lambda _, a=address: a)
        assert networks.tailscale_address() == expected


@pytest.mark.asyncio
async def test_network_checks_sleep_until_access_is_enabled(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from backend.desktop import server

    access = server.NetworkAccess(
        None, Preferences(tmp_path / "preferences.json"), 8000
    )
    check = AsyncMock()
    monkeypatch.setattr(access, "adapt", check)
    monkeypatch.setattr(server, "LOOK_SECONDS", 0)
    await access.start()
    try:
        await asyncio.sleep(0)
        check.assert_not_awaited()
        for _ in range(2):
            await access.set_scope("tailscale")
            check.assert_awaited_once()
            await asyncio.sleep(0)
            await asyncio.sleep(0)
            assert check.await_count > 1
            await access.set_scope(None)
            check.reset_mock()
            await asyncio.sleep(0)
            check.assert_not_awaited()
    finally:
        await access.finish()


@pytest.mark.asyncio
async def test_closed_in_other_networks(tmp_path, monkeypatch):
    from backend.desktop import server

    async def app(_scope, _receive, _send):
        pass

    place = {"network": "home", "address": "127.0.0.1", "tailscale": None}
    monkeypatch.setattr(networks, "home_network", lambda: place["network"])
    monkeypatch.setattr(networks, "home_address", lambda: place["address"])
    monkeypatch.setattr(networks, "tailscale_address", lambda: place["tailscale"])
    preferences = Preferences(tmp_path / "preferences.json")
    access = server.NetworkAccess(app, preferences, _free_port())
    here = [f"http://127.0.0.1:{access.port}"]

    await access.set_scope("tailscale")
    assert (access.enabled, access.urls()) == (True, [])
    await access.set_scope("home")
    assert access.urls() == here
    # The router does not answer for a moment.
    place["network"] = None
    await access.adapt()
    assert access.urls() == here
    # A hotel, in which the computer happens to get the same address.
    place["network"] = "hotel"
    await access.adapt()
    assert (access.scope, access.urls()) == ("home", [])
    # Not known there, so not trusted.
    place["network"] = None
    await access.adapt()
    assert access.urls() == []
    place["network"] = "home"
    await access.adapt()
    assert access.urls() == here
    await access.finish()

    # Of an earlier version, which was open everywhere.
    old = Preferences(tmp_path / "old.json")
    old.set("network_access", True)
    access = server.NetworkAccess(app, old, _free_port())
    await access.start()
    assert access.scope == "home"
    assert Preferences(tmp_path / "old.json").get("home_networks") == ["home"]
    await access.finish()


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


@pytest.mark.parametrize("system", ["win32", "linux"])
def test_text_in_the_window_can_be_copied(tmp_path, monkeypatch, system):
    """pywebview forbids it on the whole page unless it is asked."""
    from backend.desktop import __main__ as program

    window, view = MagicMock(), MagicMock(settings={})
    showing = window.events.before_show
    view.create_window.return_value = window
    monkeypatch.setattr(program.sys, "platform", system)
    monkeypatch.setattr(program, "_can_isolate_pages", lambda: True)
    monkeypatch.setitem(sys.modules, "webview", view)
    monkeypatch.setattr(program, "let_downloads_work", lambda: None)
    assert program._show("http://127.0.0.1:1", tmp_path, check=False)
    assert view.create_window.call_args.kwargs["text_select"] is True
    showing.__iadd__.assert_called_once_with(before_show)
    options = view.start.call_args.kwargs
    assert options["private_mode"] is False
    assert options["storage_path"] == str(tmp_path / "window")
    assert options["gui"] == ("qt" if system == "linux" else None)


@pytest.mark.parametrize("listeners", [[], ["listener"]])
def test_qt_keeps_the_profile_and_skips_unused_interception(
    listeners: list[str],
) -> None:
    window = MagicMock()
    window.gui.renderer = "qtwebengine"
    window.events.request_sent = listeners
    profile = window.native.profile
    before_show(window)
    if listeners:
        profile.setUrlRequestInterceptor.assert_not_called()
    else:
        profile.setUrlRequestInterceptor.assert_called_once_with(None)
    profile.clearHttpCache.assert_not_called()
    profile.setHttpCacheType.assert_not_called()


@pytest.fixture
def webview2(monkeypatch: pytest.MonkeyPatch) -> MagicMock:
    assembly = SimpleNamespace(
        CoreWebView2MemoryUsageTargetLevel=SimpleNamespace(Normal="normal", Low="low"),
        CoreWebView2WebResourceContext=SimpleNamespace(All="all"),
    )
    states = SimpleNamespace(Minimized="minimized")
    monkeypatch.setitem(sys.modules, "Microsoft.Web.WebView2.Core", assembly)
    monkeypatch.setitem(
        sys.modules, "System.Windows.Forms", SimpleNamespace(FormWindowState=states)
    )
    window = MagicMock()
    window.gui.renderer = "edgechromium"
    form = window.native
    form.WindowState = "normal"
    form.Resize.__iadd__.return_value = form.Resize
    form.webview.CoreWebView2.MemoryUsageTargetLevel = "normal"
    return window


@pytest.mark.parametrize("initialized", [True, False])
@pytest.mark.parametrize("listeners", [[], ["listener"]])
def test_webview2_requests_and_memory(
    webview2: MagicMock, initialized: bool, listeners: list[str]
) -> None:
    # WinForms loads WebView2 asynchronously. Both event orders must work, also
    # if the user minimizes the window before the first page can load.
    webview2.events.request_sent = webview2.events.response_received = listeners
    form = webview2.native
    view = form.webview
    core = view.CoreWebView2
    if not initialized:
        view.CoreWebView2 = None
    ready = view.CoreWebView2InitializationCompleted
    response = core.WebResourceResponseReceived
    before_show(webview2)
    form.WindowState = "minimized"
    if not initialized:
        view.CoreWebView2 = core
        ready.__iadd__.call_args.args[0](view, None)
    else:
        ready.__iadd__.assert_not_called()
        assert core.MemoryUsageTargetLevel == "normal"
        form.Resize.__iadd__.call_args.args[0](form, None)
    assert core.MemoryUsageTargetLevel == "low"
    form.WindowState = "maximized" if initialized else "normal"
    form.Resize.__iadd__.call_args.args[0](form, None)
    assert core.MemoryUsageTargetLevel == "normal"
    core.TrySuspendAsync.assert_not_called()
    if listeners:
        core.RemoveWebResourceRequestedFilter.assert_not_called()
        response.__isub__.assert_not_called()
    else:
        core.RemoveWebResourceRequestedFilter.assert_called_once_with("*", "all")
        response.__isub__.assert_called_once_with(form.browser.on_web_resource_response)


def test_older_webview2_can_still_minimize(webview2: MagicMock) -> None:
    form = webview2.native
    core = form.webview.CoreWebView2
    type(core).MemoryUsageTargetLevel = PropertyMock(side_effect=NotImplementedError)
    before_show(webview2)
    resize = form.Resize
    handler = resize.__iadd__.call_args.args[0]
    form.WindowState = "minimized"
    handler(form, None)
    resize.__isub__.assert_called_once_with(handler)
    core.TrySuspendAsync.assert_not_called()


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
