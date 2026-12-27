"""Bring a backup back, on this computer or on another one that takes over."""

from __future__ import annotations

import asyncio
import gzip
import logging
import mimetypes
import os
import shutil
import sqlite3
import unicodedata
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import func, inspect, select, update
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from .. import models
from ..constants import PHOTO_EXTENSIONS
from ..imaging import sha256_file
from ..schemas import Needs, PhotoSource
from ..storage import ORIGINALS_KEY, PosixStorage, copy_checked
from ..utils.assets import detect_asset_format
from ..version import VERSION
from . import ai_consent, backup_copy, backups, lost_previews, photo_source
from .app_settings import set_app_setting
from .original_places import EXPORTS, INCOMING, REMOVED, TWICE
from .photo_source import UNKNOWN

logger = logging.getLogger("arciva.backups")

INCLUDE_DELETED = {"include_deleted": True}
#: What this server had before, in case somebody chose the wrong computer.
BEFORE = "before-restore"

Tell = Callable[[str], None]


class RestoreError(Exception):
    """Says what the user has to change."""


class Compared(NamedTuple):
    """How the drive with the originals fits to the database of the backup."""

    #: Newer than the backup. They are imported again.
    added: int
    #: Moved to another folder since the backup.
    found_again: int
    #: Files that belong to no account.
    unknown: int
    missing: list[str]
    #: New photos of which nobody can tell whether a phone sent them, for each account.
    in_doubt: dict[str, int]


def _numbers(version: str) -> tuple[int, ...]:
    return tuple(int(part) for part in version.split(".") if part.isdigit())


def _unpack(backup: backups.Backup, target: Path) -> None:
    packed = backup.folder / backups.DATABASE
    if _numbers(backup.version) > _numbers(VERSION):
        raise RestoreError(
            f"The backup is from version {backup.version}, but this is {VERSION}. "
            "Update this Arciva first."
        )
    if shutil.disk_usage(target.parent).free < 2 * backup.unpacked:
        raise RestoreError("There is too little free space for the database.")
    if backups.checksum(packed) != backup.sha256:
        raise RestoreError("This backup is damaged. Choose an earlier one.")
    with gzip.open(packed, "rb") as reader, target.open("xb") as writer:
        shutil.copyfileobj(reader, writer, 1024 * 1024)
    try:
        backup_copy.check(target, backup.rows)
    except backup_copy.DamagedCopy as exc:
        raise RestoreError("This backup is damaged. Choose an earlier one.") from exc


async def has_accounts(engine: AsyncEngine) -> bool:
    async with engine.connect() as conn:
        if not await conn.run_sync(lambda c: inspect(c).has_table("users")):
            return False
        return bool(await conn.scalar(select(func.count(models.User.id))))


def _close_file(database: Path) -> None:
    """Raises RestoreError if somebody else has it open.

    Nothing may be left in the files next to it, or it would be applied to the new one.
    """
    if not database.exists():
        return
    with closing(sqlite3.connect(database, timeout=1)) as old:
        try:
            mode = old.execute("PRAGMA journal_mode = DELETE").fetchone()[0]
        except sqlite3.OperationalError:
            mode = "in use"
    if mode != "delete":
        raise RestoreError("Arciva is running. Stop it first.")


def _music(raw: Path) -> list[str]:
    """The folder also has what was deleted before the backup. Nobody would count that."""
    with closing(sqlite3.connect(raw)) as db:
        rows = db.execute("SELECT user_id, id, suffix FROM sounds").fetchall()
    return [f"{UUID(user)}/{UUID(sound)}{suffix}" for user, sound, suffix in rows]


def _copy_files(source: Path, target: Path, wanted: Iterable[Path]) -> int:
    copied = 0
    for path in wanted:
        copy = target / path.relative_to(source)
        if path.is_file() and not path.name.startswith(".") and not copy.exists():
            copy.parent.mkdir(parents=True, exist_ok=True)
            copy_checked(path, copy)
            copied += 1
    return copied


def _photos_on_drive(folder: Path) -> dict[str, Path]:
    found = {}
    for path, folders, names in os.walk(folder):
        if Path(path) == folder:
            # Those of the storage at home may have been here before this server.
            others = (backups.FOLDER, REMOVED, INCOMING, TWICE, EXPORTS)
            folders[:] = [name for name in folders if name not in others]
        folders[:] = [name for name in folders if not name.startswith(".")]
        for name in names:
            file = Path(path) / name
            if name.startswith(".") or file.suffix.lower() not in PHOTO_EXTENSIONS:
                continue
            if file.stat().st_size:
                key = f"{ORIGINALS_KEY}/{file.relative_to(folder).as_posix()}"
                found[key] = file
    return found


def _same_name(key: str) -> str:
    # Some drives store letters with accents in another way, and ignore capitals.
    return unicodedata.normalize("NFC", key).casefold()


def _new_photo(
    user_id: UUID,
    key: str,
    file: Path,
    source: PhotoSource | None,
    needs: Needs | None,
) -> models.Asset:
    mime = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
    return models.Asset(
        user_id=user_id,
        original_filename=file.name,
        mime=mime,
        size_bytes=file.stat().st_size,
        format=detect_asset_format(file.name, mime),
        storage_uri=key,
        source=source,
        needs_consent=needs,
        # The worker reads it like a photo that is processed again.
        status=models.AssetStatus.QUEUED,
        queued_at=datetime.now(timezone.utc),
    )


async def compare(
    db: AsyncSession, storage: PosixStorage, before: ai_consent.Remembered | None
) -> Compared:
    """Photos that came or moved after the backup are on the drive, but not known.

    `before` is what the server knew that was replaced. Changes no file. Commits what it
    finds.
    """
    on_drive = await asyncio.to_thread(_photos_on_drive, storage.originals)
    names = {_same_name(key): key for key in on_drive}
    missing: defaultdict[tuple[UUID, str], list[models.Asset]] = defaultdict(list)
    asset = models.Asset
    rows = await db.execute(
        select(asset.id, asset.storage_uri).where(asset.storage_uri.is_not(None)),
        execution_options=INCLUDE_DELETED,
    )
    lost = []
    for asset_id, key in rows.all():
        if names.pop(_same_name(key), None) is None:
            lost.append(asset_id)
    for asset_id in lost:
        photo = await db.get(asset, asset_id, execution_options=INCLUDE_DELETED)
        missing[photo.user_id, photo.sha256 or ""].append(photo)
    folders = dict(
        (await db.execute(select(models.User.originals_folder, models.User.id))).all()
    )
    added = found_again = unknown = 0
    in_doubt: Counter[UUID] = Counter()
    needed = before.needs_of_files() if before else {}
    for key in sorted(names.values()):
        file = on_drive[key]
        user_id = folders.get(Path(key).parts[1])
        if user_id is None:
            unknown += 1
            continue
        sha256 = await asyncio.to_thread(sha256_file, file)
        if same := missing.get((user_id, sha256)):
            same.pop().storage_uri = key
            found_again += 1
            continue
        known = select(asset.id).where(asset.user_id == user_id, asset.sha256 == sha256)
        if await db.scalar(known.limit(1), execution_options=INCLUDE_DELETED):
            unknown += 1
            continue
        # Its row is lost, so nobody can tell any more whether a phone sent it. On a new
        # computer, the account could have got its first phone after the backup.
        was_here = before is not None and user_id in before.users
        doubt = not was_here or await ai_consent.has_phone(db, user_id)
        source = UNKNOWN if doubt else None
        needs = needed.get((user_id, key))
        db.add(_new_photo(user_id, key, file, source, needs))
        added += 1
        if doubt:
            in_doubt[user_id] += 1
    await db.commit()
    return Compared(
        added,
        found_again,
        unknown,
        sorted(photo.original_filename for left in missing.values() for photo in left),
        await _by_email(db, in_doubt),
    )


async def _by_email(db: AsyncSession, photos: Counter[UUID]) -> dict[str, int]:
    user = models.User
    rows = await db.execute(select(user.id, user.email).order_by(user.email))
    return {email: photos[id_] for id_, email in rows if photos[id_]}


async def restore(
    backup: backups.Backup,
    engine: AsyncEngine,
    *,
    replace: bool = False,
    tell: Tell = print,
) -> Compared | None:
    """None if the originals cannot be compared, as this server does not have them.

    Raises RestoreError or OSError. The database then is as it was.
    """
    storage = PosixStorage.from_env()
    is_file = engine.dialect.name == "sqlite"
    occupied = await has_accounts(engine)
    if occupied and not replace:
        raise RestoreError(
            "This Arciva already has accounts. To replace everything it has by the "
            "backup, add --replace."
        )
    if storage.originals_chosen and not storage.location.marker.exists():
        raise RestoreError(
            "The drive with the originals is not connected. If it is a new one, run "
            "backend.tools.move_originals first."
        )
    database = Path(engine.url.database) if is_file else None
    if database:
        await engine.dispose()
        _close_file(database)
    # The new file has to be on the disk of the old one.
    near = database.parent if database else storage.root
    working = near / "restore-in-work"
    shutil.rmtree(working, ignore_errors=True)
    working.mkdir()
    try:
        raw = working / "database.db"
        tell(f"Reading the backup of {backup.made_at:%Y-%m-%d %H:%M} UTC")
        await asyncio.to_thread(_unpack, backup, raw)
        await backup_copy.bring_up_to_date(raw)
        known = None
        if occupied:
            async with async_sessionmaker(engine)() as db:
                known = await ai_consent.before_restore(db)
            kept = storage.root / f"{BEFORE}-{datetime.now():%Y%m%d-%H%M%S}.db"
            await backup_copy.copy_database(engine, kept)
            tell(f"What was here before is in {kept}")
        edits, tables, music = (
            backup.folder.parent / name
            for name in (backups.EDITS, backups.TABLES, backups.MUSIC)
        )
        for source, files, what in (
            (edits, edits.glob("*/*"), "masks of edits"),
            (tables, tables.glob("*.lut"), "lookup tables"),
            (music, [music / name for name in _music(raw)], "files with music"),
        ):
            copied = await asyncio.to_thread(
                _copy_files, source, storage.root / source.name, files
            )
            tell(f"{copied} {what}")
        await engine.dispose()
        if database:
            _close_file(database)
            os.replace(raw, database)
        else:
            await backup_copy.fill_postgres(engine, raw)
        tell(f"{backup.rows.get('users', 0)} accounts")
    finally:
        shutil.rmtree(working, ignore_errors=True)

    # From here on, another server that still runs does not write any more.
    if storage.originals_chosen:
        await asyncio.to_thread(storage.location.take_over)
    async with async_sessionmaker(engine, expire_on_commit=False)() as db:
        await set_app_setting(db, lost_previews.WANTED, True)
        await set_app_setting(db, backups.WANTED, False)
        if known:
            await ai_consent.after_restore(db, known)
        # The backup can be from before photos had a source.
        await photo_source.doubt_from_before(db, known.had_phone if known else ())
        # It counts the queue of a worker that does not exist here.
        await db.execute(
            update(models.Asset)
            .where(models.Asset.status == models.AssetStatus.PROCESSING)
            .values(status=models.AssetStatus.QUEUED)
            .execution_options(**INCLUDE_DELETED)
        )
        await db.commit()
        if not await asyncio.to_thread(storage.originals.is_dir):
            # The next attempt replaces this database, which knows no more than the backup.
            await ai_consent.doubt_others(db, known)
            await db.commit()
            return None
        tell("Comparing the photos with the drive")
        return await compare(db, storage, known)
