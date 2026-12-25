"""What exiftool may do, as it reads files that anybody can prepare."""

from __future__ import annotations

import errno
import os
import subprocess
import sys
import uuid

import pytest

from backend.app import exiftool, photo_owner
from backend.app.exiftool import ExifTool, ExifToolError, ExifToolPool

COPY = ["-tagsFromFile", "/a.jpg", "-all:all", "/b.jpg"]

# Answers like exiftool, and prints everything it is asked.
_FAKE = """
import sys
asked = []
for line in sys.stdin:
    line = line.rstrip()
    if line != "-execute":
        asked.append(line)
        continue
    print("{version}" if asked[-1] == "-ver" else "|".join(asked))
    print("{{ready}}", flush=True)
    asked = []
"""


def _tool(version: str) -> ExifTool:
    code = _FAKE.format(version=version)
    return ExifTool(lambda: [sys.executable, "-c", code])


def _sent(answer: bytes) -> list[str]:
    """What the tool was asked, without what is added on Windows."""
    return answer.decode().strip().split("|")[len(exiftool.FILE_NAME_OPTIONS) :]


@pytest.mark.parametrize("version", ["13.20", "13.25", "13.67"])
def test_unsafe_versions_copy_no_tags(version):
    tool = _tool(version)
    try:
        for _ in range(2):
            with pytest.raises(ExifToolError, match="not safe"):
                tool.run(COPY)
        # Reading and writing still work.
        assert _sent(tool.run(["-json", "/a.jpg"])) == ["-json", "/a.jpg"]
    finally:
        tool.close()


@pytest.mark.parametrize("version", ["12.76", "13.10", "13.68", "13.70", "14.01"])
def test_safe_versions_copy_tags(version):
    tool = _tool(version)
    try:
        assert _sent(tool.run(COPY)) == COPY
    finally:
        tool.close()


#: Whoever has taken over exiftool: it runs every argument as Python code.
_OBEYS = """
import ctypes, os, socket, subprocess, sys, threading
if sys.platform != "win32":
    import resource
asked = []
for line in sys.stdin:
    line = line.rstrip()
    if line != "-execute":
        asked.append(line)
        continue
    for code in asked:
        if code in ("-charset", "filename=utf8"):
            continue
        try:
            print("13.70" if code == "-ver" else repr(eval(code)))
        except Exception as exc:
            print("refused:", type(exc).__name__)
    print("{ready}", flush=True)
    asked = []
"""
_only_linux = pytest.mark.skipif(sys.platform != "linux", reason="only on Linux")


@pytest.fixture
def taken_over():
    tool = ExifTool(lambda: [sys.executable, "-c", _OBEYS])
    yield tool
    tool.close()


def _answers(tool: ExifTool, codes, reads=(), writes=()) -> list[str]:
    answer = tool.run(list(codes), reads=reads, writes=writes)
    if tool._guard is None and "CI" not in os.environ:
        pytest.skip("this system cannot limit which files exiftool opens")
    assert tool._guard
    return answer.decode().splitlines()


@_only_linux
def test_it_only_gets_the_file_it_was_asked_about(taken_over, tmp_path):
    photo, other = tmp_path / "photo.jpg", tmp_path / "other.jpg"
    photo.write_bytes(b"photo")
    other.write_bytes(b"other")
    photo.chmod(0o640)
    attempts = [
        f"open({str(other)!r}).read()",
        f"open('/usr/lib/../..{other}').read()",
        f"open({os.path.relpath(other)!r}).read()",
        f"os.open({str(other)!r}, os.O_PATH)",
        f"os.stat({str(other)!r})",
        f"os.readlink('/proc/{os.getpid()}/exe')",
        f"open('/proc/{os.getpid()}/environ').read()",
        f"open('/proc/{os.getpid()}/mem')",
        "open('/proc/self/mem')",
        "open('/etc/passwd').read()",
        f"os.listdir({str(tmp_path)!r})",
        "os.listdir('/')",
        # The file that it may read stays as it is.
        f"open({str(photo)!r}, 'r+')",
        f"open({str(photo)!r}, 'w')",
        f"open({str(photo)!r}, 'a')",
        f"os.truncate({str(photo)!r}, 0)",
        f"os.chmod({str(photo)!r}, 0)",
        f"os.fchmod(os.open({str(photo)!r}, 0), 0)",
        f"os.utime({str(photo)!r}, (0, 0))",
        f"os.unlink({str(photo)!r})",
        f"os.rename({str(photo)!r}, {str(photo) + '_exiftool_tmp'!r})",
        f"os.rename({str(photo)!r}, {str(other)!r})",
        f"os.link({str(photo)!r}, {str(tmp_path / 'new')!r})",
        f"os.symlink({str(other)!r}, {str(tmp_path / 'new')!r})",
        # Nothing new appears next to it.
        f"open({str(photo) + '_exiftool_tmp'!r}, 'w')",
        f"open({str(tmp_path / 'new')!r}, 'w')",
        f"os.mkdir({str(tmp_path / 'new')!r})",
        "os.chdir('/')",
        # No programs, no connections, and nothing for other processes.
        "subprocess.run(['/bin/true'])",
        "os.posix_spawn('/bin/true', ['true'], {})",
        "os.execv('/bin/true', ['true'])",
        "os.fork()",
        "threading.Thread(target=print).start()",
        "socket.socket()",
        "socket.socket(socket.AF_UNIX)",
        "socket.socketpair()",
        "os.kill(os.getppid(), 0)",
        "resource.prlimit(os.getppid(), resource.RLIMIT_CORE)",
        "os.pidfd_open(os.getppid())",
    ]
    answers = _answers(taken_over, attempts, reads=[photo])
    allowed = [
        f"{code} -> {answer}"
        for code, answer in zip(attempts, answers, strict=True)
        if not answer.startswith("refused:")
    ]
    assert allowed == []
    assert sorted(tmp_path.iterdir()) == [other, photo]
    assert (photo.read_bytes(), photo.stat().st_mode & 0o777) == (b"photo", 0o640)

    reading = [f"open({str(photo)!r}).read()", f"os.stat({str(photo)!r}).st_size"]
    assert _answers(taken_over, reading, reads=[photo]) == ["'photo'", "5"]
    # And only as long as it was asked about it.
    refused = _answers(taken_over, reading, reads=[other])
    assert refused == ["refused: FileNotFoundError"] * 2


@_only_linux
def test_it_only_replaces_the_file_it_shall_change(taken_over, tmp_path):
    photo, other = tmp_path / "photo.jpg", tmp_path / "other.jpg"
    photo.write_bytes(b"before")
    other.write_bytes(b"other")
    photo.chmod(0o640)
    unfinished = str(photo) + "_exiftool_tmp"
    answers = _answers(
        taken_over,
        [
            # In two steps, so that the file is never incomplete.
            f"open({str(photo)!r}, 'w')",
            f"os.unlink({str(photo)!r})",
            f"open({unfinished!r}, 'w').write('after')",
            f"os.rename({unfinished!r}, {str(other)!r})",
            f"os.unlink({unfinished!r})",
            f"open({unfinished!r}, 'w').write('later')",
            f"os.rename({unfinished!r}, {str(photo)!r})",
            f"open({str(photo)!r}).read()",
        ],
        writes=[photo],
    )
    refused = "refused: PermissionError"
    assert answers == [
        "refused: FileExistsError",
        refused,
        *("5", refused, "None"),
        *("5", "None", "'later'"),
    ]
    assert (photo.read_bytes(), photo.stat().st_mode & 0o777) == (b"later", 0o640)
    assert other.read_bytes() == b"other"
    assert sorted(tmp_path.iterdir()) == [other, photo]

    sidecar = tmp_path / "photo.jpg.xmp"
    write = [f"open({str(sidecar)!r}, 'w').write('new')"]
    assert _answers(taken_over, write, writes=[sidecar]) == ["3"]
    assert _answers(taken_over, write, writes=[photo]) == [refused]
    # It belongs to an earlier answer.
    remove = [f"os.unlink({str(sidecar)!r})"]
    assert _answers(taken_over, remove, writes=[sidecar]) == [refused]
    assert sidecar.read_text() == "new"


@_only_linux
def test_links_do_not_lead_out_of_its_own_folders(tmp_path):
    secret = tmp_path / "secret"
    secret.write_text("secret")
    folder = tmp_path / "tool" / "bin"
    folder.mkdir(parents=True)
    library = tmp_path / "tool" / "lib"
    library.mkdir()
    (library / "part").write_text("part")
    (library / "link").symlink_to(secret)
    program = folder / "exiftool"
    program.write_text(f"#!{sys.executable}\n{_OBEYS}")
    program.chmod(0o755)
    tool = ExifTool(lambda: [str(program)])
    try:
        assert _answers(
            tool,
            [f"open({str(library / name)!r}).read()" for name in ("part", "link")],
        ) == ["'part'", "refused: FileNotFoundError"]
    finally:
        tool.close()


@_only_linux
def test_systems_that_cannot_limit_the_files(monkeypatch, tmp_path, caplog):
    from backend.app import exiftool_guard

    def refuse(*_, **__):
        raise exiftool_guard._Impossible("Function not implemented")

    monkeypatch.setattr(exiftool_guard, "_possible", True)
    monkeypatch.setattr(exiftool_guard, "_start_guarded", refuse)
    photo = tmp_path / "photo.jpg"
    photo.write_text("photo")
    connections = [
        "socket.socket()",
        "socket.socket(socket.AF_UNIX)",
        "socket.socketpair()",
        # Programs that it starts have no more rights.
        "subprocess.run([sys.executable, '-c', 'import socket; socket.socket()'], "
        "check=True)",
    ]
    for _ in range(2):
        tool = ExifTool(lambda: [sys.executable, "-c", _OBEYS])
        try:
            answer = tool.run([f"open({str(photo)!r}).read()", *connections])
        finally:
            tool.close()
        first, *others = answer.decode().splitlines()
        assert first == "'photo'"
        assert [answer.split(":")[0] for answer in others] == ["refused"] * 4
    # Said once, and not for every photo.
    assert caplog.text.count("cannot limit which files exiftool opens") == 1


#: A container whose own filter forbids the call that lets Arciva answer questions.
_FORBIDS_QUESTIONS = """
import ctypes, platform, struct, sys
from backend.app import exiftool_start
from backend.app.exiftool import ExifTool
number = exiftool_start._SECCOMP[platform.machine()]
lines = b"".join(struct.pack("<HBBI", *line) for line in (
    (0x20, 0, 0, 0), (0x15, 0, 1, number), (6, 0, 0, 0x50001), (6, 0, 0, 0x7FFF0000)
))
exiftool_start._alone(lines)
tool = ExifTool(lambda: [sys.executable, "-c", sys.argv[1]])
print(tool.run(["1 + 1", "socket.socket()"]).decode())
tool.close()
"""


@_only_linux
def test_a_container_that_forbids_questions():
    answer = subprocess.run(
        [sys.executable, "-c", _FORBIDS_QUESTIONS, _OBEYS],
        capture_output=True,
        text=True,
        env={**os.environ, "PYTHONPATH": os.pathsep.join(sys.path)},
    )
    assert "cannot limit which files exiftool opens" in answer.stderr
    assert answer.stdout.split("\n")[:2] == ["2", "refused: PermissionError"]


@_only_linux
@pytest.mark.parametrize("place", ["Popen", "_listener", "start"])
def test_a_short_problem_does_not_end_the_limit(
    taken_over, monkeypatch, tmp_path, place
):
    from backend.app import exiftool_guard

    if exiftool_guard.rules(guarded=True) is None or not exiftool_guard._possible:
        pytest.skip("this system cannot limit which files exiftool opens")
    started, real = [], subprocess.Popen

    def note(*arguments, **options):
        started.append(real(*arguments, **options))
        return started[-1]

    def fail(*_, **__):
        if place == "start":
            raise RuntimeError("can't start new thread")
        raise BlockingIOError(errno.EAGAIN, "Resource temporarily unavailable")

    before = set(os.listdir("/proc/self/fd"))
    with monkeypatch.context() as patch:
        patch.setattr(exiftool_guard.subprocess, "Popen", note)
        where = {
            "Popen": exiftool_guard.subprocess,
            "_listener": exiftool_guard,
            "start": exiftool_guard.Guard,
        }
        patch.setattr(where[place], place, fail)
        with pytest.raises(OSError):
            taken_over.run(["1 + 1"])
    # Nothing is left of the attempt, and only this photo has failed.
    assert all(process.returncode is not None for process in started)
    assert len(os.listdir("/proc/self/fd")) <= len(before)
    other = tmp_path / "other.jpg"
    other.write_text("other")
    answers = _answers(taken_over, [f"open({str(other)!r}).read()"])
    assert answers == ["refused: FileNotFoundError"]


@_only_linux
def test_names_cannot_pretend_to_be_an_entry_of_the_log(taken_over, caplog, tmp_path):
    (tmp_path / "a\nERROR | b").write_text("photo")
    _answers(taken_over, [f"open({str(tmp_path)!r} + '/a' + chr(10) + 'ERROR | b')"])
    assert "a\\nERROR | b" in caplog.text


def test_a_tool_that_lost_its_place_leaves_no_process():
    tool = ExifTool(lambda: [sys.executable, "-c", _OBEYS])
    tool.retire()
    # On Windows, it also refuses the options for names of files.
    assert tool.run(["1 + 1"]).split()[-1] == b"2"
    assert tool._process is None


def test_answers_have_a_longest_length(taken_over, monkeypatch):
    monkeypatch.setattr(exiftool, "_LONGEST_ANSWER", 10_000)
    assert len(taken_over.run(["'a' * 9000"])) > 9000
    for code in ("'a' * 11_000", "print('a\\n' * 6000)"):
        with pytest.raises(ExifToolError, match="too much"):
            taken_over.run([code])
    assert taken_over.run(["1 + 1"]).split()[-1] == b"2"


def test_each_account_has_its_own_process():
    pool = ExifToolPool(lambda: [sys.executable, "-c", _OBEYS])
    ours, theirs, others = (uuid.uuid4() for _ in range(3))

    def process_of(owner) -> bytes:
        with photo_owner.photos_of(owner):
            return pool.run(["os.getpid()"])

    try:
        first, second = process_of(ours), process_of(theirs)
        assert first != second
        assert (process_of(theirs), process_of(ours)) == (second, first)
        # Takes the place of the one that was not needed for the longest time.
        third = process_of(others)
        assert (process_of(ours), process_of(others)) == (first, third)
        assert process_of(theirs) not in (first, second, third)
        # Nobody knows whose photo comes next.
        assert process_of(None) != process_of(None)
    finally:
        pool.close()
    assert not pool._tools


def test_missing_program():
    with pytest.raises(FileNotFoundError):
        ExifTool(lambda: ["missing-exiftool"]).run(["-ver"])
