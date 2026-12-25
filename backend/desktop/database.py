"""Where the database of the desktop application is, and how it gets to another folder.

SQLite reads thousands of small pieces from all over its file. On a hard disk with the
photos, a large library is slow, so the database can be on a faster disk alone.
"""

from __future__ import annotations

import os
import re
import shutil
import sqlite3
import subprocess
import sys
from contextlib import closing
from pathlib import Path

from backend.desktop.environment import Preferences

DATABASE = "arciva.db"
_MOVED = "arciva-before-move.db"
_CHOICE = "database_dir"
#: File systems of other computers. 9p is a disk of Windows inside WSL.
_REMOTE_TYPES = {
    "9p",
    "afpfs",
    "afs",
    "ceph",
    "cifs",
    "davfs",
    "glusterfs",
    "lustre",
    "ncpfs",
    "nfs",
    "nfs4",
    "smb2",
    "smb3",
    "smbfs",
    "webdav",
    "fuse.ceph",
    "fuse.curlftpfs",
    "fuse.davfs2",
    "fuse.glusterfs",
    "fuse.rclone",
    "fuse.smbnetfs",
    "fuse.sshfs",
}
_WINDOWS_REMOTE = 4


class PlaceError(Exception):
    """The database cannot be there, for a reason that helps the user."""


def _existing(folder: Path) -> Path:
    """The folder or, while it does not exist yet, the one it will be in."""
    folder = folder.resolve()
    while not folder.exists() and folder != folder.parent:
        folder = folder.parent
    return folder


def _type_in_mountinfo(folder: Path, mounts: str) -> str:
    """The file system of a folder, from `/proc/self/mountinfo`."""
    found, name = -1, ""
    for line in mounts.splitlines():
        before, _, after = line.partition(" - ")
        fields = before.split()
        if len(fields) < 5 or not after:
            continue
        # Spaces and the like are written as octal numbers.
        point = Path(re.sub(r"\\(\d{3})", lambda code: chr(int(code[1], 8)), fields[4]))
        # Of several file systems at one place, the last one is seen.
        if folder.is_relative_to(point) and len(point.parts) >= found:
            found, name = len(point.parts), after.split()[0]
    return name


def _type_in_mount(folder: Path, mounts: str) -> str:
    """The same from the output of `mount` on macOS."""
    found, name = -1, ""
    for line in mounts.splitlines():
        start, _, options = line.rpartition(" (")
        _, _, point = start.partition(" on ")
        if point and folder.is_relative_to(point) and len(point) > found:
            found, name = len(point), options.split(",")[0].strip(" )")
    return name


def is_on_network(folder: Path) -> bool:
    """Whether the folder belongs to another computer."""
    if sys.platform == "win32":
        import ctypes

        # A letter can stand for a share, which `resolve` follows to its address.
        for path in (folder.absolute(), folder.resolve()):
            if path.drive.startswith("\\\\"):
                return True
            if ctypes.windll.kernel32.GetDriveTypeW(path.anchor) == _WINDOWS_REMOTE:
                return True
        return False
    folder = _existing(folder)
    if sys.platform == "darwin":
        listing = subprocess.run(["/sbin/mount"], capture_output=True, text=True)
        return _type_in_mount(folder, listing.stdout) in _REMOTE_TYPES
    try:
        mounts = Path("/proc/self/mountinfo").read_text(encoding="utf-8")
    except OSError:
        return False
    return _type_in_mountinfo(folder, mounts) in _REMOTE_TYPES


def _refuse_network(folder: Path) -> None:
    if is_on_network(folder):
        raise PlaceError(
            f"{folder} is on a network drive. SQLite can lose data there, and is slow. "
            "Choose a folder on a disk of this computer, best on an SSD."
        )


def _preferences(data_dir: Path) -> Preferences:
    return Preferences(data_dir / "preferences.json")


def current_folder(data_dir: Path) -> Path:
    chosen = _preferences(data_dir).get(_CHOICE)
    return Path(chosen) if chosen else data_dir / "db"


def folder_to_start(data_dir: Path) -> Path:
    """The folder of the database, after a look whether it can be used."""
    folder = current_folder(data_dir)
    exists = (folder / DATABASE).is_file()
    if not exists and folder != data_dir / "db":
        # An empty database would look as if all photos were gone.
        raise PlaceError(
            f"The database is not in {folder}. If it is on another disk, connect it. "
            "If it is lost, run `arciva database --forget`, and then `arciva restore`."
        )
    if not exists:
        try:
            _refuse_network(folder)
        except PlaceError as exc:
            raise PlaceError(f"{exc} Use `arciva database --move-to FOLDER`.") from exc
    elif is_on_network(folder):
        # It worked until now, and nobody should lose access with an update.
        print(
            f"Warning: the database in {folder} is on a network drive, where it is "
            "slow and can be damaged. Use `arciva database --move-to FOLDER`.",
            file=sys.stderr,
        )
    return folder


def _copy(source: Path, target: Path) -> None:
    """A checked copy, while nobody else can open the source."""
    with closing(sqlite3.connect(source, timeout=1)) as old:
        try:
            # Only the last connection can end the log, which then has nothing left.
            mode = old.execute("PRAGMA journal_mode = DELETE").fetchone()[0]
            old.execute("PRAGMA locking_mode = EXCLUSIVE")
            old.execute("BEGIN EXCLUSIVE")
            old.execute("COMMIT")
        except sqlite3.OperationalError:
            mode = "in use"
        if mode != "delete":
            raise PlaceError("Arciva is running. Close it first.")
        size = source.stat().st_size
        if shutil.disk_usage(target.parent).free < size * 1.1:
            raise PlaceError(
                f"{target.parent} needs {size / 1e6:.0f} MB of free space."
            )
        with closing(sqlite3.connect(target)) as new:
            old.backup(new)
            if new.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise PlaceError(
                    "The copy of the database is damaged. Nothing changed."
                )
    if os.name == "posix":
        # Others must not read it, wherever it is.
        target.chmod(0o600)
    with target.open("rb+") as file:
        os.fsync(file.fileno())


def move(data_dir: Path, folder: Path) -> Path | None:
    """Brings the database to a folder and remembers it. Returns the old file."""
    folder = folder.expanduser().absolute()
    media = (data_dir / "media").resolve()
    if folder.resolve().is_relative_to(media):
        raise PlaceError("The folder must not be in that of the photos.")
    _refuse_network(folder)
    old_folder = current_folder(data_dir)
    source, target = old_folder / DATABASE, folder / DATABASE
    if folder.resolve() == old_folder.resolve():
        raise PlaceError(f"The database is in {folder} already.")
    if target.exists():
        raise PlaceError(f"{folder} has a database already. Choose another folder.")
    if not source.is_file() and old_folder != data_dir / "db":
        raise PlaceError(f"The database is not in {old_folder}. Connect its disk.")
    folder.mkdir(parents=True, exist_ok=True)
    data_dir.mkdir(parents=True, exist_ok=True)
    partial = target.with_suffix(".partial")
    partial.unlink(missing_ok=True)
    try:
        if source.is_file():
            _copy(source, partial)
        else:
            # Before the first start. SQLite fills the empty file.
            partial.touch(0o600)
        partial.rename(target)
    finally:
        partial.unlink(missing_ok=True)
    _preferences(data_dir).set(_CHOICE, str(folder))
    if not source.is_file():
        return None
    # A start of an earlier version would go on with the old one.
    return source.replace(source.with_name(_MOVED))


def forget(data_dir: Path) -> None:
    """The next start uses the usual folder, with an empty database if there is none."""
    _preferences(data_dir).set(_CHOICE, None)


def run(data_dir: Path, target: Path | None, forgets: bool) -> int:
    """``arciva database``."""
    try:
        if forgets:
            forget(data_dir)
            before = data_dir / "db" / _MOVED
            if before.is_file():
                print(f"The database as it was before the move: {before}")
        elif target:
            left = move(data_dir, target)
            if left:
                print(f"The old database is still there. Delete it later: {left}")
    except (PlaceError, OSError, sqlite3.Error) as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"Database: {current_folder(data_dir)}")
    return 0
