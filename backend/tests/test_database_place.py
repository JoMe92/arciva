"""The database of the desktop application in another folder."""

import json
import sqlite3
from contextlib import closing
from pathlib import Path

import pytest

from backend.desktop import __main__ as program
from backend.desktop import database
from backend.desktop.database import DatabasePlace, PlaceError
from backend.desktop.environment import Preferences


@pytest.fixture
def data_dir(tmp_path) -> Path:
    """A used library, whose last changes are still in the log of SQLite."""
    folder = tmp_path / "Jürgen Ä"
    (folder / "db" / "ai").mkdir(parents=True)
    (folder / "media").mkdir()
    (folder / "preferences.json").write_text('{"network_scope": "home"}')
    with closing(sqlite3.connect(folder / "db" / "arciva.db")) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.execute("CREATE TABLE photos (id INTEGER PRIMARY KEY, data BLOB)")
        rows = ((bytes([n % 256]) * 9000,) for n in range(500))
        db.executemany("INSERT INTO photos (data) VALUES (?)", rows)
        db.commit()
    return folder


def _photos(folder: Path) -> int:
    with closing(sqlite3.connect(folder / "arciva.db")) as db:
        return db.execute("SELECT count(DISTINCT id) FROM photos").fetchone()[0]


def test_move_and_back(data_dir, tmp_path, capsys):
    fast = tmp_path / "SSD" / "Arciva"
    assert (
        program.main(["database", "--data-dir", str(data_dir), "--move-to", str(fast)])
        == 0
    )
    assert str(fast) in capsys.readouterr().out
    assert database.folder_to_start(data_dir) == fast
    assert _photos(fast) == 500
    # The old one is out of the way, but not deleted.
    assert not (data_dir / "db" / "arciva.db").exists()
    assert (data_dir / "db" / "arciva-before-move.db").is_file()
    choices = json.loads((data_dir / "preferences.json").read_text())
    assert choices["network_scope"] == "home"

    database.move(data_dir, data_dir / "db")
    assert database.folder_to_start(data_dir) == data_dir / "db"
    assert _photos(data_dir / "db") == 500


def test_changes_in_the_log_move_too(data_dir, tmp_path):
    place = data_dir / "db"
    code = (
        "import os, sqlite3, sys\n"
        "db = sqlite3.connect(sys.argv[1])\n"
        "db.execute('PRAGMA wal_autocheckpoint = 0')\n"
        "db.execute('INSERT INTO photos (data) VALUES (1)')\n"
        "db.commit()\n"
        "os._exit(0)"
    )
    import subprocess
    import sys

    # Like a program that was ended by force.
    subprocess.run([sys.executable, "-c", code, str(place / "arciva.db")], check=True)
    assert (place / "arciva.db-wal").stat().st_size
    database.move(data_dir, tmp_path / "fast")
    assert _photos(tmp_path / "fast") == 501


def test_not_while_arciva_runs(data_dir, tmp_path):
    with closing(sqlite3.connect(data_dir / "db" / "arciva.db")) as running:
        running.execute("SELECT * FROM photos LIMIT 1").fetchone()
        with pytest.raises(PlaceError, match="running"):
            database.move(data_dir, tmp_path / "fast")
    assert database.current_folder(data_dir) == data_dir / "db"
    assert not list((tmp_path / "fast").iterdir())
    assert _photos(data_dir / "db") == 500


@pytest.mark.parametrize("place", ["media/db", "db", "used"])
def test_refused_folders(data_dir, place):
    (data_dir / "used").mkdir()
    (data_dir / "used" / "arciva.db").write_bytes(b"of somebody else")
    with pytest.raises(PlaceError):
        database.move(data_dir, data_dir / place)
    assert (data_dir / "used" / "arciva.db").read_bytes() == b"of somebody else"
    assert _photos(data_dir / "db") == 500


def test_no_network_drives(data_dir, tmp_path, monkeypatch, capsys):
    share = tmp_path / "nas"
    monkeypatch.setattr(
        database, "is_on_network", lambda folder: folder.is_relative_to(share)
    )
    arguments = ["database", "--data-dir", str(data_dir), "--move-to", str(share)]
    assert program.main(arguments) == 1
    assert "network drive" in capsys.readouterr().err
    assert not share.exists()

    # Nobody starts there, but can choose another place first.
    with pytest.raises(PlaceError, match="--move-to"):
        database.folder_to_start(share / "arciva")
    assert program.main(["serve", "--data-dir", str(share / "arciva")]) == 1
    assert not (share / "arciva").exists()
    database.move(share / "arciva", tmp_path / "local")
    assert database.folder_to_start(share / "arciva") == tmp_path / "local"

    # A library that is there already goes on, with a warning.
    data_dir.rename(share / "old")
    capsys.readouterr()
    assert database.folder_to_start(share / "old") == share / "old" / "db"
    assert "Warning" in capsys.readouterr().err


def _place(data_dir: Path) -> DatabasePlace:
    return DatabasePlace(data_dir, Preferences(data_dir / "preferences.json"))


def test_chosen_in_the_window(data_dir, tmp_path):
    fast = tmp_path / "SSD" / "Arciva"
    _place(data_dir).choose(f" {fast} ")
    # Only noted: nothing moves while Arciva runs.
    assert not fast.exists()
    assert _place(data_dir).state() == {
        "folder": str(data_dir / "db"),
        "next_folder": str(fast),
        "problem": None,
    }
    with closing(sqlite3.connect(data_dir / "db" / "arciva.db")) as running:
        running.execute("SELECT * FROM photos LIMIT 1").fetchone()
        # A second window, which must not take the choice away.
        database.move_if_wanted(data_dir)
        assert _place(data_dir).state()["next_folder"] == str(fast)
        assert _place(data_dir).state()["problem"] is None

    database.move_if_wanted(data_dir)
    assert database.folder_to_start(data_dir) == fast
    assert _photos(fast) == 500
    assert (data_dir / "db" / "arciva-before-move.db").is_file()
    moved = {"folder": str(fast), "next_folder": None, "problem": None}
    assert _place(data_dir).state() == moved
    database.move_if_wanted(data_dir)
    assert _place(data_dir).state() == moved
    choices = json.loads((data_dir / "preferences.json").read_text())
    assert choices["network_scope"] == "home"


def test_a_choice_can_be_cancelled(data_dir, tmp_path):
    place = _place(data_dir)
    place.choose(str(tmp_path / "fast"))
    place.choose(None)
    database.move_if_wanted(data_dir)
    assert database.current_folder(data_dir) == data_dir / "db"


def test_a_failed_move_starts_with_the_old_place(data_dir, tmp_path):
    fast = tmp_path / "fast"
    _place(data_dir).choose(str(fast))
    # Taken since then.
    fast.mkdir()
    (fast / "arciva.db").write_bytes(b"of somebody else")
    database.move_if_wanted(data_dir)
    state = _place(data_dir).state()
    assert state["next_folder"] is None
    assert "has a database already" in state["problem"]
    assert database.folder_to_start(data_dir) == data_dir / "db"
    assert _photos(data_dir / "db") == 500
    assert (fast / "arciva.db").read_bytes() == b"of somebody else"


@pytest.mark.parametrize(
    "name",
    [
        "fast",
        "",
        "~nobody-has-this-name/db",
        "/a\0b",
        "{data_dir}/media/db",
        "{data_dir}/db",
    ],
)
def test_the_window_refuses_folders_at_once(data_dir, name):
    place = _place(data_dir)
    with pytest.raises(PlaceError):
        place.choose(name.format(data_dir=data_dir))
    assert place.state()["next_folder"] is None


def test_the_window_knows_the_own_home(data_dir, tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.setenv("USERPROFILE", str(tmp_path))
    place = _place(data_dir)
    place.choose("~/fast")
    assert place.state()["next_folder"] == str(tmp_path / "fast")


def test_the_window_refuses_network_drives(data_dir, tmp_path, monkeypatch):
    monkeypatch.setattr(database, "is_on_network", lambda _folder: True)
    with pytest.raises(PlaceError, match="network drive"):
        _place(data_dir).choose(str(tmp_path / "nas"))


def test_a_disk_that_is_gone_is_no_empty_library(data_dir, tmp_path, capsys):
    fast = tmp_path / "fast"
    database.move(data_dir, fast)
    fast.rename(tmp_path / "unplugged")
    assert program.main(["serve", "--data-dir", str(data_dir)]) == 1
    assert "connect it" in capsys.readouterr().err
    assert not fast.exists()

    assert program.main(["database", "--forget", "--data-dir", str(data_dir)]) == 0
    assert "arciva-before-move.db" in capsys.readouterr().out
    assert database.folder_to_start(data_dir) == data_dir / "db"


def test_file_systems():
    linux = (
        "22 1 179:2 / / rw,noatime shared:1 - ext4 /dev/root rw\n"
        "40 22 0:35 / /mnt/my\\040photos rw shared:9 - nfs4 nas:/photos rw\n"
        "41 40 8:1 / /mnt/my\\040photos/usb rw - ext4 /dev/sda1 rw\n"
        "42 22 0:36 / /mnt/Fotos\u00c4 rw - cifs //nas/x rw\n"
        "43 22 0:37 / /mnt/c rw - 9p C:\\134 rw\n"
    )
    for path, expected in {
        "/home/me": "ext4",
        "/mnt/my photos/a/b": "nfs4",
        "/mnt/my photos/usb/db": "ext4",
        "/mnt/FotosÄ": "cifs",
        "/mnt/c/Users": "9p",
        "/mnt/cc": "ext4",
    }.items():
        assert database._type_in_mountinfo(Path(path), linux) == expected, path
    mac = (
        "/dev/disk3s1s1 on / (apfs, sealed, local, read-only, journaled)\n"
        "//me@nas._smb._tcp.local/Photos on /Volumes/My (x) (smbfs, nodev, nosuid)\n"
    )
    assert database._type_in_mount(Path("/Users/me"), mac) == "apfs"
    assert database._type_in_mount(Path("/Volumes/My (x)/db"), mac) == "smbfs"


def test_this_computer_is_no_network(tmp_path):
    assert not database.is_on_network(tmp_path / "not" / "there")
