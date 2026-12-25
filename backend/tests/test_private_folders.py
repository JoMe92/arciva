"""Folders of the desktop application that other accounts of the computer can open."""

from __future__ import annotations

import subprocess
import sys

import pytest

from backend.app.services import private_folders
from backend.desktop.environment import create_private

ONLY_THE_USER = "D:PAI(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)(A;OICI;FA;;;OW)"


@pytest.mark.parametrize(
    ("rules", "is_open"),
    [
        (ONLY_THE_USER, False),
        (f"{ONLY_THE_USER}(A;OICI;FA;;;S-1-5-21-1-2-3-1001)", False),
        # What a folder on another drive gets from Windows.
        ("D:AI(A;OICIID;FA;;;BA)(A;OICIID;0x1301bf;;;AU)", True),
        ("D:AI(A;OICIID;0x1200a9;;;BU)", True),
        ("D:(A;OICI;FR;;;WD)", True),
        ("D:(A;OICI;GA;;;S-1-1-0)", True),
        # They may write something there, but not read.
        ("D:(A;OICI;0x100002;;;BU)", False),
        ("D:(D;OICI;FA;;;BU)(A;OICI;FA;;;SY)", False),
        ('D:(XA;OICI;FA;;;SY;(@User.Title=="PM" && (Exists x)))', False),
        ('D:(XA;OICI;FA;;;WD;(@User.Title=="PM"))', True),
        ("D:NO_ACCESS_CONTROL", True),
        ("", True),
    ],
)
def test_who_can_read_a_folder(rules, is_open):
    assert private_folders._lets_others_read(rules) is is_open


def test_new_folders_are_closed(tmp_path):
    folder = tmp_path / "below" / "photos"
    create_private(folder)
    create_private(folder)
    if sys.platform == "win32":
        rules = private_folders._rules_of(folder)
        assert not private_folders._lets_others_read(rules)
        # The user has a rule as well. The owner may be the group of administrators.
        assert rules.count(";FA;") == 4
    else:
        assert folder.stat().st_mode & 0o007 == 0


def test_folders_that_are_there_keep_their_rights(tmp_path):
    folder = tmp_path / "shared"
    folder.mkdir()
    if sys.platform == "win32":
        subprocess.run(["icacls", folder, "/grant", "*S-1-1-0:(OI)(CI)R"], check=True)
    else:
        folder.chmod(0o755)
    create_private(folder)
    if sys.platform == "win32":
        assert private_folders._lets_others_read(private_folders._rules_of(folder))
    else:
        assert folder.stat().st_mode & 0o777 == 0o755


@pytest.mark.skipif(sys.platform != "win32", reason="only Windows has such rules")
def test_tells_which_folders_are_open(test_settings, monkeypatch, tmp_path):
    media, database = tmp_path / "media", tmp_path / "db"
    create_private(media)
    create_private(database)
    values = {
        "fs_root": str(media),
        "fs_originals_dir": str(media / "originals"),
        "database_url": "sqlite+aiosqlite:///x",
        "app_db_path": str(database / "arciva.db"),
    }
    for name, value in values.items():
        monkeypatch.setattr(test_settings, name, value)
    monkeypatch.setattr(private_folders, "get_settings", lambda: test_settings)
    assert private_folders.open_folders() == []
    subprocess.run(["icacls", media, "/grant", "*S-1-5-32-545:(OI)(CI)R"], check=True)
    assert private_folders.open_folders() == [str(media)]
