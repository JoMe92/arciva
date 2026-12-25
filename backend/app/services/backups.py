"""Backups of what is not on the drive with the originals: database and files of edits.

They go to that drive, or to a folder that somebody chose. A backup counts only after it
was read again. `backup_restore` brings one back.
"""

from __future__ import annotations

import asyncio
import gzip
import hashlib
import json
import logging
import shutil
import uuid
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from sqlalchemy.ext.asyncio import AsyncEngine

from .. import schemas
from ..db import SessionLocal, engine as own_engine
from ..deps import get_settings
from ..originals import LocationState, OriginalsUnavailable
from ..storage import PosixStorage, copy_checked
from ..version import VERSION
from . import backup_copy, identity
from .app_settings import get_app_setting, set_app_setting
from .original_places import BACKUPS as FOLDER
from .storage_space import RESERVED_BYTES

logger = logging.getLogger("arciva.backups")

ABOUT = "about.json"
DATABASE = "database.db.gz"
#: Folders with files that edits need: masks and repairs, and lookup tables.
EDITS, TABLES = "edits", "lookup-tables"
#: Of films, for each account.
MUSIC = "sounds"
_GONE = "gone.json"
#: In a folder that somebody chose, so that an empty mount point does not count.
_MARK = ".arciva-backups"
_NOTE = "backup-location"
_PART = ".part"
_NAME = "%Y-%m-%dT%H%M%SZ"

DAYS, WEEKS, MONTHS = 7, 4, 6
#: On the disk of the server itself they only help against mistakes.
KEPT_ON_SAME_DISK = 3
#: Longer than the oldest backup is kept, which may need them.
KEEP_GONE = timedelta(days=31 * MONTHS + 7)

WANTED = "backup_wanted"
STATE = "backup_state"
LOOK_SECONDS = 5
NIGHT = range(2, 6)
TRY_AGAIN = timedelta(hours=1)
#: From here on the owner is warned.
LATE = timedelta(days=2)


class BackupProblem(Exception):
    """Says what the owner has to do."""


@dataclass(frozen=True)
class Place:
    folder: Path
    #: Whether the disk of the server and its backups would be lost together.
    same_disk: bool


@dataclass(frozen=True)
class Backup:
    folder: Path
    made_at: datetime
    version: str
    #: Of the packed file.
    size: int
    sha256: str
    unpacked: int
    rows: dict[str, int]
    server: str


def now() -> datetime:
    return datetime.now(timezone.utc)


def _is_same_disk(first: Path, second: Path) -> bool:
    return first.stat().st_dev == second.stat().st_dev


def _chosen_place(folder: Path, media_root: Path) -> Place:
    """Raises BackupProblem if it is not the one that was used before."""
    if not folder.is_absolute():
        raise BackupProblem("BACKUP_DIR must be an absolute path.")
    if not folder.is_dir():
        raise BackupProblem("The folder in BACKUP_DIR does not exist.")
    mark, note = folder / _MARK, media_root / _NOTE
    known = json.loads(note.read_text("utf-8")) if note.exists() else {}
    if known.get("folder") == str(folder):
        found = mark.read_text("utf-8").strip() if mark.exists() else None
        if found != known.get("mark"):
            raise BackupProblem(
                "The drive for the backups is not connected, or another one is."
            )
    else:
        if not mark.exists():
            mark.write_text(uuid.uuid4().hex + "\n", "utf-8")
        known = {"folder": str(folder), "mark": mark.read_text("utf-8").strip()}
        note.write_text(json.dumps(known), "utf-8")
    return Place(folder, _is_same_disk(folder, media_root))


def place() -> Place:
    """Where backups go. Asks the drive, which may take long.

    Raises BackupProblem or OSError.
    """
    storage = PosixStorage.from_env()
    if storage.location.look() == LocationState.TAKEN_OVER:
        raise BackupProblem("Another computer has taken over this library.")
    if chosen := get_settings().backup_dir.strip():
        return _chosen_place(Path(chosen).expanduser(), storage.root)
    if storage.originals_chosen:
        try:
            storage.location.check_now()
        except OriginalsUnavailable as exc:
            raise BackupProblem(str(exc)) from exc
        folder = storage.originals / FOLDER
    else:
        folder = storage.root / "backups"
    folder.mkdir(exist_ok=True)
    return Place(folder, _is_same_disk(folder, storage.root))


def read(folder: Path) -> Backup | None:
    """None if this is no complete backup."""
    try:
        about = json.loads((folder / ABOUT).read_text("utf-8"))
        return Backup(
            folder=folder,
            made_at=datetime.fromisoformat(about["made_at"]),
            version=about["version"],
            size=about["size"],
            sha256=about["sha256"],
            unpacked=about["unpacked"],
            rows=about["rows"],
            server=about["server"],
        )
    except (OSError, ValueError, KeyError, TypeError):
        return None


def found_in(folder: Path) -> list[Backup]:
    """The complete ones, the newest first."""
    if not folder.is_dir():
        return []
    entries = (p for p in folder.iterdir() if p.is_dir() and p.suffix != _PART)
    backups = [backup for entry in entries if (backup := read(entry))]
    return sorted(backups, key=lambda backup: backup.made_at, reverse=True)


def to_keep(dates: Iterable[datetime], *, same_disk: bool) -> set[datetime]:
    """The newest ones, and the last one of each day, week and month before."""
    newest = sorted(dates, reverse=True)
    if same_disk:
        return set(newest[:KEPT_ON_SAME_DISK])
    kept = set(newest[:KEPT_ON_SAME_DISK])
    for pattern, count in (("%Y-%m-%d", DAYS), ("%G-%V", WEEKS), ("%Y-%m", MONTHS)):
        last: dict[str, datetime] = {}
        for date in newest:
            last.setdefault(date.strftime(pattern), date)
        kept |= set(list(last.values())[:count])
    return kept


def _remove_old(target: Place) -> None:
    backups = found_in(target.folder)
    kept = to_keep((b.made_at for b in backups), same_disk=target.same_disk)
    for backup in backups:
        if backup.made_at not in kept:
            shutil.rmtree(backup.folder)
            logger.info("backups: removed %s", backup.folder.name)
    for left in target.folder.glob(f"*{_PART}"):
        shutil.rmtree(left, ignore_errors=True)


def _pack(source: Path, target: Path) -> None:
    # Little is gained by packing harder, and it takes several times as long.
    with source.open("rb") as reader, gzip.open(target, "wb", compresslevel=1) as out:
        shutil.copyfileobj(reader, out, 1024 * 1024)


def checksum(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def _need(folder: Path, size: int, what: str) -> None:
    if shutil.disk_usage(folder).free < size + RESERVED_BYTES:
        raise BackupProblem(f"There is too little free space {what} for a backup.")


def _files(folder: Path) -> dict[str, Path]:
    if not folder.is_dir():
        return {}
    return {
        path.relative_to(folder).as_posix(): path
        for path in folder.rglob("*")
        # Not while it is still written.
        if path.is_file() and not path.name.startswith(".") and path.suffix != _PART
    }


def _size(path: Path) -> int:
    try:
        return path.stat().st_size
    except FileNotFoundError:
        # Nobody needs it since a moment ago.
        return 0


def copy_files(source: Path, target: Path, today: datetime) -> int:
    """All files are in one folder for all backups, as they never change.

    What the server has deleted goes only when no backup needs it any more.
    """
    here, there = _files(source), _files(target)
    note = target / _GONE
    there.pop(_GONE, None)
    sizes = {name: _size(path) for name, path in here.items()}
    new = [n for n in here if n not in there or _size(there[n]) != sizes[n]]
    if new:
        _need(target, sum(sizes[name] for name in new), "on the drive")
    copied = 0
    for name in new:
        path = here[name]
        try:
            copy = target / name
            copy.parent.mkdir(parents=True, exist_ok=True)
            copy_checked(path, copy)
            copied += 1
        except FileNotFoundError:
            if path.exists():
                raise
    try:
        gone: dict[str, str] = json.loads(note.read_text("utf-8"))
    except (OSError, ValueError):
        gone = {}
    gone = {name: gone.get(name, today.isoformat()) for name in there.keys() - here}
    for name, since in list(gone.items()):
        if today - datetime.fromisoformat(since) > KEEP_GONE:
            there[name].unlink(missing_ok=True)
            del gone[name]
    if gone or note.exists():
        note.write_text(json.dumps(gone), "utf-8")
    return copied


def _finish(raw: Path, rows: dict[str, int], target: Place, made_at: datetime) -> str:
    """What reads and writes files, after the database was copied."""
    backup_copy.check(raw, rows)
    unpacked = raw.stat().st_size
    packed = raw.with_name(DATABASE)
    _pack(raw, packed)
    raw.unlink()
    size = packed.stat().st_size
    _remove_old(target)
    _need(target.folder, size, "on the drive")
    part = target.folder / f"{made_at.strftime(_NAME)}{_PART}"
    part.mkdir()
    copy_checked(packed, part / DATABASE)
    copied = 0
    # Music can be large, and a second copy on the same disk would protect nothing.
    for name in (EDITS, TABLES) if target.same_disk else (EDITS, TABLES, MUSIC):
        (target.folder / name).mkdir(exist_ok=True)
        source = PosixStorage.from_env().root / name
        copied += copy_files(source, target.folder / name, made_at)
    about = {
        "made_at": made_at.isoformat(),
        "version": VERSION,
        "size": size,
        "sha256": checksum(packed),
        "unpacked": unpacked,
        "rows": rows,
        # Whether the same SECRET_KEY is used after a restore. Says nothing about it.
        "server": identity.public_key(get_settings().secret_key),
    }
    (part / ABOUT).write_text(json.dumps(about, indent=2), "utf-8")
    # Until it has this name, it does not count.
    part.rename(part.with_suffix(""))
    _remove_old(target)
    logger.info("backups: made %s bytes=%s files=%s", part.stem, size, copied)
    return part.stem


async def make(engine: AsyncEngine | None = None) -> tuple[Backup, Place]:
    """Raises BackupProblem, DamagedCopy or OSError. Earlier backups then stay."""
    target = await asyncio.to_thread(place)
    storage = PosixStorage.from_env()
    # Not on the drive: a database on a network drive is slow and can be damaged.
    working = storage.root / "backup-in-work"
    await asyncio.to_thread(shutil.rmtree, working, True)
    working.mkdir()
    try:
        last = await asyncio.to_thread(found_in, target.folder)
        expected = last[0].unpacked if last else 0
        await asyncio.to_thread(_need, working, 2 * expected, "on the server")
        raw = working / "database.db"
        made_at = now()
        # Their names are only exact to the second.
        while (target.folder / made_at.strftime(_NAME)).exists():
            made_at += timedelta(seconds=1)
        rows = await backup_copy.copy_database(engine or own_engine, raw)
        name = await asyncio.to_thread(_finish, raw, rows, target, made_at)
    finally:
        await asyncio.to_thread(shutil.rmtree, working, True)
    made = read(target.folder / name)
    if made is None:
        raise BackupProblem("The backup cannot be read again.")
    return made, target


def _words_for(exc: Exception) -> str:
    if isinstance(exc, (BackupProblem, backup_copy.DamagedCopy)):
        return str(exc)
    if isinstance(exc, OSError):
        return f"The drive did not work: {exc.strerror or 'unknown reason'}."
    return "Something unexpected happened. The log of the server has more."


async def _note(**changes: Any) -> None:
    async with SessionLocal() as db:
        state = await get_app_setting(db, STATE) or {}
        await set_app_setting(db, STATE, {**state, **changes})
        await db.commit()


async def back_up() -> bool:
    """Make a backup, and note for the owner how it went."""
    await _note(running_since=now().isoformat())
    try:
        made, target = await make()
    except Exception as exc:
        logger.exception("backups: no backup was made")
        await _note(
            running_since=None, tried_at=now().isoformat(), problem=_words_for(exc)
        )
        return False
    await _note(
        running_since=None,
        tried_at=now().isoformat(),
        problem=None,
        made_at=made.made_at.isoformat(),
        size=made.size,
        photos=made.rows.get("assets", 0),
        folder=str(target.folder),
        same_disk=target.same_disk,
    )
    return True


def _date(text: str | None) -> datetime | None:
    return datetime.fromisoformat(text) if text else None


def is_due(state: dict[str, Any], at: datetime, interval: timedelta) -> bool:
    """`at` has the time zone of the server, as nights depend on it."""
    made, tried = _date(state.get("made_at")), _date(state.get("tried_at"))
    if state.get("problem") and tried and at - tried < min(TRY_AGAIN, interval):
        return False
    if made is None:
        return True
    age = at - made
    if interval < timedelta(days=1):
        return age >= interval
    # Not exactly a day, or it would be a little later each night.
    if at.hour in NIGHT and age >= interval - timedelta(hours=6):
        return True
    return age >= interval * 1.5


async def _look(is_quiet: Callable[[], bool]) -> None:
    async with SessionLocal() as db:
        wanted = await get_app_setting(db, WANTED)
        state = await get_app_setting(db, STATE) or {}
        interval = timedelta(hours=get_settings().backup_interval_hours)
        if not wanted:
            at = now().astimezone()
            if not interval or not is_due(state, at, interval):
                return
            # An import can take days, and nothing would be safe until its end. The first
            # backup waits, as there is hardly anything to save yet.
            is_late = state.get("made_at") and is_due(state, at, 2 * interval)
            if not is_late and not is_quiet():
                return
        else:
            await set_app_setting(db, WANTED, False)
            await db.commit()
    await back_up()


async def back_up_forever(is_quiet: Callable[[], bool]) -> None:
    """Runs beside the jobs of the worker."""
    first = True
    while True:
        try:
            if first:
                # Whatever ran when the server ended.
                await _note(running_since=None)
                first = False
            await _look(is_quiet)
        except Exception:
            logger.exception("back_up_forever: next attempt follows")
        await asyncio.sleep(LOOK_SECONDS)


async def ask_for_one() -> None:
    async with SessionLocal() as db:
        await set_app_setting(db, WANTED, True)
        await db.commit()


async def overview() -> schemas.BackupOut:
    """What the owner sees. Does not ask the drive."""
    async with SessionLocal() as db:
        state = await get_app_setting(db, STATE) or {}
        wanted = bool(await get_app_setting(db, WANTED))
    hours = get_settings().backup_interval_hours
    made = _date(state.get("made_at"))
    late = made is None or now() - made > max(LATE, timedelta(hours=2 * hours))
    return schemas.BackupOut(
        made_at=made,
        size=state.get("size"),
        photos=state.get("photos"),
        folder=state.get("folder"),
        same_disk=state.get("same_disk"),
        running=wanted or bool(state.get("running_since")),
        problem=state.get("problem"),
        interval_hours=hours,
        late=bool(hours) and late and bool(state.get("tried_at")),
    )
