"""The processes that read photos of others, see `backend/app/decoding`."""

import os
import signal
import sys
import threading
import wave
from io import BytesIO
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from backend.app.adapters.raw_py import RawPyAdapter, RawPyAdapterError
from backend.app.child_environment import without_secrets
from backend.app.decoding import pool, protocol
from backend.app.decoding.raw import RawDecoder
from backend.app.deps import get_settings
from backend.app.services import agent_pictures, modern_photos

from raw_files import dng

HEIC = Path(__file__).parent / "fixtures" / "heic"

#: Runs in the process that reads photos, after it has locked itself in.
PROBE = """
import ctypes, fcntl, json, os, socket, subprocess, sys, threading
from backend.app.decoding import sandbox

import resource
active = sandbox.enter()
found = {"active": active}

def attempt(name, work):
    try:
        work()
        found[name] = "allowed"
    except (OSError, RuntimeError) as exc:
        found[name] = type(exc).__name__

attempt("read a file", lambda: open("/etc/passwd").read())
attempt("write a file", lambda: open("/tmp/arciva-probe", "w"))
attempt("connect", lambda: socket.socket().connect(("127.0.0.1", 9)))
attempt("local socket", lambda: socket.socket(socket.AF_UNIX))
attempt("start a program", lambda: os.posix_spawn("/bin/true", ["true"], {}))
attempt("fork", os.fork)
attempt("end others", lambda: os.kill(os.getppid(), 0))
attempt("list files", lambda: os.listdir("/"))
# A signal to whoever is behind the number, as soon as there is something to read.
attempt("signals", lambda: fcntl.fcntl(1, fcntl.F_SETOWN, os.getppid()))
fcntl.fcntl(1, fcntl.F_GETFD)

thread = threading.Thread(target=lambda: found.update(thread="works"))
thread.start()
thread.join()
print(json.dumps(found), flush=True)
os._exit(0)
"""


@pytest.fixture(autouse=True)
def end_processes():
    yield
    pool.end_all()


@pytest.fixture
def raw_photo(tmp_path) -> Path:
    scene = np.empty((200, 300, 3))
    scene[:] = np.linspace(0.02, 0.6, 300)[None, :, None]
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(scene))
    return path


@pytest.mark.skipif(sys.platform != "linux", reason="other systems lock differently")
def test_process_can_only_calculate():
    import json
    import subprocess

    answer = subprocess.run(
        [sys.executable, "-c", PROBE],
        capture_output=True,
        env=pool._environment(),
        check=True,
    )
    found = json.loads(answer.stdout)
    if "seccomp" not in found.pop("active"):
        pytest.skip("this kernel has no seccomp")
    assert found.pop("thread") == "works"
    assert set(found.values()) == {"PermissionError"}, found


#: The same for Windows. The arguments are a file of the user and the port of a server.
WINDOWS_PROBE = """
import json, os, socket, subprocess, sys
from backend.app.decoding import sandbox

file, port = sys.argv[1], int(sys.argv[2])
found = {}

def attempt(name, work):
    try:
        work()
        found[name] = "allowed"
    except OSError:
        found[name] = "refused"

active = sandbox.enter()
attempt("read a file", lambda: open(file).read())
attempt("write a file", lambda: open(file + ".new", "w"))
attempt("write the program", lambda: open(sys.argv[3], "a"))
attempt("list files", lambda: os.listdir(os.path.dirname(file)))
attempt("this computer", lambda: socket.create_connection(("127.0.0.1", port), 3))
attempt("internet", lambda: socket.create_connection(("1.1.1.1", 443), 3))
attempt("start a program", lambda: subprocess.Popen(["cmd", "/c", "exit"]))
attempt("read the program", lambda: open(sys.argv[3]).read())
print(json.dumps([active, found]), flush=True)
os._exit(0)
"""


@pytest.mark.skipif(sys.platform != "win32", reason="other systems lock differently")
def test_process_can_only_calculate_on_windows(tmp_path):
    import json
    import socket

    from backend.app.decoding import windows

    file = tmp_path / "private.txt"
    file.write_text("private")
    with socket.create_server(("127.0.0.1", 0)) as server:
        port = str(server.getsockname()[1])
        process = windows.Process(
            [sys.executable, "-c", WINDOWS_PROBE, str(file), port, protocol.__file__],
            pool._environment(),
        )
        answer = process.stdout.read()
        process.wait()
    active, found = json.loads(answer)
    assert "container" in active
    assert [name for name in found if found[name] == "allowed"] == ["read the program"]


def test_passwords_stay_here(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "secret")
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:password@db/arciva")
    for environment in (pool._environment(), without_secrets()):
        assert not {"SECRET_KEY", "DATABASE_URL"} & set(environment)
        assert "PATH" in environment


def test_raw_photo_is_the_same_as_without_the_process(raw_photo):
    here, there = RawPyAdapter(), RawDecoder()
    assert there.read(raw_photo) == here.read(raw_photo)
    assert there.develop(raw_photo) == here.develop(raw_photo)
    deep = there.develop(raw_photo, deep=True, profile="none")
    assert deep == here.develop(raw_photo, deep=True, profile="none")
    assert there.white_balance(raw_photo) == here.white_balance(raw_photo)
    small, expected = there.small(raw_photo, 100), here.small(raw_photo, 100)
    assert small.linear.size == expected.linear.size
    assert small.linear.pixels() == expected.linear.pixels()
    assert small[1:] == expected[1:]


def test_damaged_files_are_errors_and_the_process_goes_on(raw_photo, tmp_path):
    damaged = tmp_path / "damaged.dng"
    damaged.write_bytes(raw_photo.read_bytes()[:400])
    with pytest.raises(RawPyAdapterError):
        RawDecoder().develop(damaged)
    (process,) = pool._pool._idle[("raw", False)]
    assert RawDecoder().develop(raw_photo)
    assert pool._pool._idle[("raw", False)] == [process]
    with pytest.raises(OSError):
        RawDecoder().develop(tmp_path / "missing.dng")


@pytest.mark.skipif(sys.platform == "win32", reason="no such signal")
def test_a_process_that_dies_is_replaced(raw_photo):
    assert RawDecoder().develop(raw_photo)
    (process,) = pool._pool._idle[("raw", False)]
    number = process._process.pid
    # While it waits, nobody notices.
    os.kill(number, signal.SIGSEGV)
    process._process.wait()
    assert RawDecoder().develop(raw_photo)

    # While it works, the photo counts as damaged.
    (process,) = pool._pool._idle[("raw", False)]
    os.kill(process._process.pid, signal.SIGSTOP)
    timer = threading.Timer(0.5, process._process.kill)
    timer.start()
    with pytest.raises(RawPyAdapterError):
        RawDecoder().develop(raw_photo)
    assert pool._pool._idle[("raw", False)] == []
    assert RawDecoder().develop(raw_photo)


def test_endless_work_is_ended(raw_photo, monkeypatch):
    assert RawDecoder().develop(raw_photo)
    monkeypatch.setattr(pool, "_ANSWER_SECONDS", 0)
    with pytest.raises(RawPyAdapterError):
        RawDecoder().develop(raw_photo)


def test_an_answer_in_parts_has_an_end(tmp_path, monkeypatch):
    path = tmp_path / "song.wav"
    with wave.open(str(path), "wb") as file:
        file.setparams((2, 2, 48_000, 0, "NONE", ""))
        file.writeframes(bytes(4 * 48_000 * 60))
    request = {"operation": "sound", "start": 0, "seconds": 60}
    assert len(list(pool.stream("sounds", path, request))) > 10
    monkeypatch.setattr(pool, "_PARTS_SECONDS", 0)
    with pytest.raises(pool.DecodingError):
        list(pool.stream("sounds", path, request))


def test_two_photos_at_once(raw_photo):
    results = []

    def work():
        results.append(RawDecoder().develop(raw_photo))

    threads = [threading.Thread(target=work) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert len(results) == 4 and len(set(results)) == 1


def test_photos_with_too_many_pixels(raw_photo, monkeypatch):
    # Less than the photos have, which are small to keep the tests fast.
    monkeypatch.setattr(get_settings(), "max_megapixels", 0)
    with pytest.raises(RawPyAdapterError, match="megapixels"):
        RawDecoder().develop(raw_photo)
    with pytest.raises(ValueError, match="exceeds limit"):
        modern_photos.to_jpeg(HEIC / "plain.heic")
    with pytest.raises(agent_pictures.Unusable, match="too large"):
        agent_pictures._small_jpeg((HEIC / "plain.heic").read_bytes())


def test_picture_for_the_assistant():
    data = (HEIC / "plain.heic").read_bytes()
    with Image.open(BytesIO(agent_pictures._small_jpeg(data))) as image:
        assert image.format == "JPEG"
    with pytest.raises(agent_pictures.Unusable, match="no picture"):
        agent_pictures._small_jpeg(b"no picture")


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"\0" * 5,
        (2**32 - 1).to_bytes(4, "big") + bytes(8),
        (2).to_bytes(4, "big") + (2**63).to_bytes(8, "big") + b"{}",
        (2).to_bytes(4, "big") + bytes(8) + b"[]",
        (2).to_bytes(4, "big") + bytes(8) + b"{x",
    ],
)
def test_answers_that_break_the_rules(data):
    with pytest.raises(protocol.BrokenMessage):
        protocol.receive(BytesIO(data))


def test_container_for_windows_is_prepared_once(monkeypatch):
    import time

    from backend.app.decoding import windows

    busy = threading.Lock()
    calls = []

    class Library:
        def CreateAppContainerProfile(self, *_):
            # Like Windows: another program was faster, or two threads ask at once.
            calls.append("create")
            if not busy.acquire(blocking=False):
                return 0x8000FFFF
            time.sleep(0.05)
            busy.release()
            return 0x8000FFFF if len(calls) == 1 else 0

    monkeypatch.setattr(windows, "_library", lambda *_: Library())
    monkeypatch.setattr(windows, "_known", {})
    monkeypatch.setattr(windows, "_PAUSE_SECONDS", 0)
    results = []
    threads = [
        threading.Thread(target=lambda: results.append(windows._container()))
        for _ in range(4)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert len(results) == 4 and len(set(map(id, results))) == 1
    assert calls == ["create", "create"]
