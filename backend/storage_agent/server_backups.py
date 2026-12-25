"""Copies of the database of the server. They lie as `arciva restore` expects them.

The server says what is in them, but this side decides which older ones it keeps. So a
server that somebody took over cannot push the good ones out with bad ones.
"""

from __future__ import annotations

import gzip
import json
import re
import shutil
from collections.abc import Callable
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from backend.app.services import backups
from backend.app.services.sounds import MEDIA_TYPES

from .vault import BACKUPS, Refused, Vault, checksum, write_through

_NAME = re.compile(r"\d{4}-\d{2}-\d{2}T\d{6}Z")
_ID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
_MUSIC_TYPES = "|".join(suffix[1:] for suffix in MEDIA_TYPES)
#: What all backups share. Exact, as a server that was taken over names the files.
_SHARED = (
    # <photo>/<name of the mask>
    re.compile(rf"{backups.EDITS}/{_ID}/[A-Za-z0-9_][A-Za-z0-9_.-]{{0,150}}"),
    # <checksum>
    re.compile(rf"{backups.TABLES}/[0-9a-f]{{64}}\.lut"),
    # <account>/<music>
    re.compile(rf"{backups.MUSIC}/{_ID}/{_ID}\.(?:{_MUSIC_TYPES})"),
)
_ARRIVED = "arrived.txt"
#: Of one backup, so that nobody fills the drive with small files.
MOST_FILES = 200_000
LATE = timedelta(days=2)
_CHUNK = 1024 * 1024


class ServerBackups:
    def __init__(
        self, vault: Vault, agreed_at: Callable[[], datetime | None] = lambda: None
    ) -> None:
        self._vault = vault
        #: When somebody said that fewer photos are right.
        self._agreed_at = agreed_at
        self.folder = vault.folder / BACKUPS
        #: Size, time of the change and checksum of what all backups share.
        self._read: dict[Path, tuple[int, int, str]] = {}

    def place_of(self, name: str, path: str) -> Path:
        """Where a file of a backup goes. Raises `Refused` for any other name."""
        if not _NAME.fullmatch(name):
            raise Refused("This is not the name of a backup.")
        part = f"{name}.part"
        if path in (f"{name}/{backups.ABOUT}", f"{name}/{backups.DATABASE}"):
            place = [BACKUPS, part, path.partition("/")[2]]
        elif any(p.fullmatch(path) for p in _SHARED) and ".." not in path:
            place = [BACKUPS, *path.split("/")]
        else:
            raise Refused("This file does not belong to a backup.")
        return self._vault.inside(place)

    def needs(self, place: Path, size: int, sha256: str) -> bool:
        """Raises `Refused` instead of replacing anything."""
        if not place.exists():
            return True
        if place.parent.suffix == ".part":
            if place.stat().st_size == size and checksum(place) == sha256:
                return False
            place.unlink()
            return True
        if place.stat().st_size == size and self._checksum(place) == sha256:
            return False
        raise Refused("A file that is there already has changed.")

    def _checksum(self, place: Path) -> str:
        """Reads a file only again if it has changed.

        A lot of music on a slow drive takes longer than the server waits. The next
        attempt goes on where this one ended.
        """
        about = place.stat()
        size, changed, sha256 = self._read.get(place, (0, 0, ""))
        if not sha256 or (size, changed) != (about.st_size, about.st_mtime_ns):
            sha256 = checksum(place)
            self._read[place] = about.st_size, about.st_mtime_ns, sha256
        return sha256

    def finish(self, name: str) -> None:
        """Reads it again, and makes it count."""
        self._vault.check()
        folder = self._vault.inside([BACKUPS, name])
        if folder.exists():
            return
        part = folder.with_name(f"{name}.part")
        try:
            self._check(part)
        except (OSError, ValueError, KeyError, TypeError, EOFError) as exc:
            shutil.rmtree(part, ignore_errors=True)
            raise Refused("The backup is damaged.") from exc
        arrived = datetime.now(timezone.utc)
        (part / _ARRIVED).write_text(arrived.isoformat(), "utf-8")
        write_through(part / _ARRIVED)
        part.rename(folder)
        self._tidy()

    @staticmethod
    def _check(part: Path) -> None:
        about = json.loads((part / backups.ABOUT).read_text("utf-8"))
        packed = part / backups.DATABASE
        if checksum(packed) != about["sha256"]:
            raise ValueError("another file")
        unpacked = 0
        with gzip.open(packed) as file:
            while chunk := file.read(_CHUNK):
                if not unpacked and not chunk.startswith(b"SQLite format 3\x00"):
                    raise ValueError("no database")
                unpacked += len(chunk)
                if unpacked > about["unpacked"]:
                    break
        if unpacked != about["unpacked"]:
            raise ValueError("another size")

    @staticmethod
    def _arrived(folder: Path) -> datetime | None:
        """What the clock here said, as the server could write any date."""
        try:
            return datetime.fromisoformat((folder / _ARRIVED).read_text("utf-8"))
        except (OSError, ValueError):
            return None

    def all(self) -> list[tuple[datetime, backups.Backup]]:
        """Those that were fetched, the newest first. Others are never touched."""
        found = [
            (arrived, backup)
            for backup in backups.found_in(self.folder)
            if (arrived := self._arrived(backup.folder))
        ]
        return sorted(found, key=lambda one: one[0], reverse=True)

    def _has_shrunk(self, there: list[tuple[datetime, backups.Backup]]) -> bool:
        """Then the earlier ones may be all that is left."""
        agreed = self._agreed_at()
        return any(
            _is_much_less(there[0][1], backup)
            for arrived, backup in there[1:]
            if agreed is None or arrived > agreed
        )

    def _tidy(self) -> None:
        there = self.all()
        if self._has_shrunk(there):
            return
        kept = backups.to_keep((arrived for arrived, _ in there), same_disk=False)
        for arrived, backup in there:
            if arrived not in kept:
                shutil.rmtree(backup.folder)

    def warnings(self, connected_since: datetime) -> list[str]:
        there = self.all()
        last = there[0][0] if there else connected_since
        if datetime.now(timezone.utc) - last > LATE:
            return ["No backup of the server has arrived for two days."]
        if self._has_shrunk(there):
            return [
                "The last backup of the server has far fewer photos than an earlier "
                "one, so no backup is deleted. If this is right, run "
                "`arciva storage agree --backups`."
            ]
        return []


def _photos(backup: backups.Backup) -> int:
    count: Any = backup.rows.get("assets", 0)
    return count if isinstance(count, int) else 0


def _is_much_less(new: backups.Backup, old: backups.Backup) -> bool:
    return _photos(new) < _photos(old) / 2 or new.unpacked < old.unpacked / 4
