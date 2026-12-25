"""What exiftool may do on Windows."""

from __future__ import annotations

import shutil
import socket
import sys
from pathlib import Path

import pytest

from backend.app import imaging
from backend.app.exiftool import ExifTool

if sys.platform != "win32":
    pytest.skip("only on Windows", allow_module_level=True)

from backend.app import exiftool_windows  # noqa: E402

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
    if exiftool_windows.without_launcher(command) == command:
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
            ["-o", str(sidecar).replace("%", "%%"), "-XMP:Rating=3", str(photo)],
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
