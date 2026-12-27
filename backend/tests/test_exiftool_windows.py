"""What exiftool may do on Windows."""

from __future__ import annotations

import shutil
import socket
import subprocess
import sys
import threading
from pathlib import Path

import pytest

from backend.app import imaging
from backend.app.exiftool import ExifTool, ExifToolError

if sys.platform != "win32":
    pytest.skip("only on Windows", allow_module_level=True)

from backend.app import exiftool_windows  # noqa: E402
from backend.app.decoding import windows  # noqa: E402

#: Whoever has taken over exiftool: it runs every argument as Perl code.
_OBEYS = r"""
use IO::Socket::INET;
$| = 1;
my @asked;
while (my $line = <STDIN>) {
    $line =~ s/[\r\n]+$//;
    if ($line ne '-execute') { push @asked, $line; next }
    for my $code (@asked) {
        next if $code eq '-charset' or $code eq 'filename=utf8';
        my $answer = $code eq '-ver' ? '13.70' : eval $code;
        print defined $answer && length $answer ? "$answer\n" : "refused\n";
    }
    print "{ready}\n";
    @asked = ();
}
"""


@pytest.fixture
def program() -> Path:
    command = imaging._get_exiftool_cmd()
    if exiftool_windows.in_one_process(command) is None:
        pytest.skip("needs the exiftool of the desktop application")
    return Path(command[0])


@pytest.fixture
def taken_over(program, tmp_path):
    folder = tmp_path / "tool"
    shutil.copytree(program.parent, folder)
    (folder / "exiftool_files" / "exiftool.pl").write_text(_OBEYS)
    tool = ExifTool(lambda: [str(folder / program.name)], messages=True)
    yield tool
    tool.close()


def _answers(tool: ExifTool, codes, reads=(), writes=()) -> list[str]:
    answer = tool.run(list(codes), reads=reads, writes=writes)
    assert tool._container and tool._limit
    return answer.decode().splitlines()


def _read(path: str) -> str:
    return f"do {{ open(my $f, '<', '{path}') or die; local $/; <$f> }}"


def _write(path: str, text: str) -> str:
    return f"do {{ open(my $f, '>', '{path}') or die; print $f '{text}'; close $f }}"


def test_it_only_gets_the_file_it_was_asked_about(taken_over, tmp_path):
    photo, other = tmp_path / "photo.jpg", tmp_path / "other.jpg"
    photo.write_bytes(b"photo")
    other.write_bytes(b"other")
    # Here, the photo is an argument, and the code finds its copy next to the script.
    first = _answers(taken_over, [_read(str(other)), "1 + 1"], reads=[photo])
    assert first == ["refused", "2"]
    folder = str(taken_over._container._folder)
    assert _answers(taken_over, [_read(rf"{folder}\0.jpg")], reads=[photo]) == ["photo"]
    with socket.create_server(("127.0.0.1", 0)) as server:
        address = f"127.0.0.1:{server.getsockname()[1]}"
        attempts = [
            _read(str(photo)),
            _write(str(photo), "changed"),
            _write(str(tmp_path / "new.jpg"), "new"),
            f"unlink('{photo}') || undef",
            f"do {{ opendir(my $d, '{tmp_path}') or die; join ' ', readdir $d }}",
            "`cmd /c echo started`",
            f"IO::Socket::INET->new(PeerAddr => '{address}', Timeout => 3) && 'open'",
            # Only as long as it was asked about it.
            _read(rf"{folder}\0.jpg"),
        ]
        assert _answers(taken_over, attempts) == ["refused"] * len(attempts)
    assert (photo.read_bytes(), other.read_bytes()) == (b"photo", b"other")


def test_it_only_changes_the_file_it_shall_change(taken_over, tmp_path):
    photo, source = tmp_path / "photo.jpg", tmp_path / "source.jpg"
    photo.write_bytes(b"before")
    source.write_bytes(b"source")
    assert _answers(taken_over, ["1"], reads=[source], writes=[photo]) == ["1"]
    folder = str(taken_over._container._folder)
    changes = [_write(rf"{folder}\{n}.jpg", "a longer text") for n in range(3)]
    answers = _answers(taken_over, changes, reads=[source], writes=[photo])
    assert answers == ["1", "1", "1"]
    assert (photo.read_bytes(), source.read_bytes()) == (b"a longer text", b"source")
    assert sorted(path.name for path in tmp_path.glob("*.*")) == [
        "photo.jpg",
        "source.jpg",
    ]


def test_two_processes_do_not_see_the_same_photos(taken_over, program, tmp_path):
    photo = tmp_path / "photo.jpg"
    photo.write_bytes(b"photo")
    other = ExifTool(lambda: [str(program)])
    try:
        assert other.run(["-ver"]).startswith(b"13.")
        folder = str(other._container._folder)
        assert _answers(taken_over, ["1"]) == ["1"]
        with other._container.copies([], [photo], []):
            assert _answers(taken_over, [_read(rf"{folder}\0.jpg")]) == ["refused"]
    finally:
        other.close()


def test_exiftool_itself_works_in_the_container(program, tmp_path):
    from PIL import Image

    # A name that exiftool could take for a pattern, and that is no ASCII.
    photo = tmp_path / "Tür 100%.jpg"
    Image.new("RGB", (30, 20)).save(photo)
    sidecar = tmp_path / "Tür 100%.jpg.xmp"
    tool = ExifTool(lambda: [str(program)], messages=True)
    try:
        change = ["-overwrite_original", "-XMP-dc:Title=Tür", str(photo)]
        assert b"1 image files updated" in tool.run(change, writes=[photo])
        entry = tool.read(photo)
        assert (entry["XMP:Title"], entry["File:FileName"]) == ("Tür", photo.name)
        assert entry["SourceFile"] == str(photo)
        tool.run(
            ["-o", "%d%F.xmp", "-XMP:Rating=3", str(photo)],
            reads=[photo],
            writes=[sidecar],
        )
        assert tool.read(sidecar)["XMP:Rating"] == 3
        assert tool._container and tool._limit
    finally:
        tool.close()


def test_without_a_container_it_still_works(program, monkeypatch, caplog, tmp_path):
    def fail(*_):
        raise OSError("no containers here")

    monkeypatch.setattr(exiftool_windows, "Container", fail)
    tool = ExifTool(lambda: [str(program)])
    try:
        assert tool.run(["-ver"]).startswith(b"13.")
        assert tool._container is None and tool._limit
    finally:
        tool.close()
    assert "cannot limit exiftool" in caplog.text


_LETS_IN = """
import sys
from pathlib import Path
from backend.app.decoding import windows
container = windows._as_text(windows._container(sys.argv[1]))
print("ready", flush=True)
sys.stdin.readline()
windows._open_folders(container, {Path(sys.argv[2]): True})
"""


def test_several_processes_let_their_containers_in(tmp_path):
    """At the first start, all of them do that, and none may undo it for another."""
    files = [tmp_path / f"{n % 50}" / f"{n}.txt" for n in range(2000)]
    for file in files:
        file.parent.mkdir(exist_ok=True)
        file.touch()
    names = [f"Arciva.Metadata.{number}" for number in range(1, 5)]
    started = [
        subprocess.Popen(
            [sys.executable, "-c", _LETS_IN, name, str(tmp_path)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            cwd=Path(__file__).parents[2],
        )
        for name in names
    ]
    for process in started:
        assert process.stdout.readline() == "ready\n"
    for process in started:
        process.stdin.write("\n")
        process.stdin.flush()
    for process in started:
        process.communicate()
    containers = {windows._as_text(windows._container(name)) for name in names}
    without = [file for file in files if not containers <= set(windows._let_in(file))]
    if without:
        for place in (tmp_path, without[0]):
            print(
                subprocess.run(["icacls", place], capture_output=True).stdout.decode()
            )
    assert not without, f"{len(without)} of {len(files)}"
    assert [process.returncode for process in started] == [0] * len(started)


# All processes share the lock, so tests beside this one would wait as well, or hold it
# for longer than the one second here.
@pytest.mark.alone
def test_whoever_waits_too_long_for_the_rights_says_so(program, monkeypatch, caplog):
    """And does not start exiftool without its container."""
    monkeypatch.setattr(windows, "_LET_IN_SECONDS", 1)
    monkeypatch.setattr(windows, "_open", set())
    is_held, is_enough = threading.Event(), threading.Event()

    def hold():
        with windows._one_at_a_time():
            is_held.set()
            is_enough.wait(30)

    other = threading.Thread(target=hold)
    other.start()
    try:
        assert is_held.wait(10)
        tool = ExifTool(imaging._get_exiftool_cmd)
        with pytest.raises(ExifToolError, match="cannot start"):
            tool.run(["-ver"])
        assert "changing the rights" in caplog.text
        assert tool._process is None and tool._container is None
    finally:
        is_enough.set()
        other.join()
    with windows._one_at_a_time():
        pass


def test_rights_of_a_process_that_was_ended_are_given_by_the_next(tmp_path):
    code = """
import os
from backend.app.decoding import windows
with windows._one_at_a_time():
    os._exit(1)
"""
    subprocess.run([sys.executable, "-c", code], cwd=Path(__file__).parents[2])
    container = windows._as_text(windows._container("Arciva.Metadata.1"))
    windows._open_folders(container, {tmp_path: True})
    assert container in set(windows._let_in(tmp_path))
