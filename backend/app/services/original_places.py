"""Where an original is stored: <account>/<year>/<month>/<name of the file>.

People should find their photos without Arciva too. The database knows the place of
each one, so names never have to be understood again.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import string
import unicodedata
from collections.abc import Callable, Iterable
from datetime import datetime, timedelta, timezone
from pathlib import Path, PurePosixPath
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import JPEG_EXTENSIONS, RAW_EXTENSIONS, VIDEO_EXTENSIONS
from ..db import SessionLocal
from ..originals import LocationState
from ..storage import ORIGINALS_KEY, PosixStorage, placeholder
from . import fresh_originals
from .annotations import sidecar_path
from .given_up import may_be_tried, note_given_up

logger = logging.getLogger("arciva.places")

UNDATED = "undated"
#: Next to those of the accounts, see `backups`.
BACKUPS = "arciva-backups"
#: Of the storage at home, see `backend/storage_agent/vault.py`.
REMOVED, INCOMING = "arciva-removed", "arciva-incoming"
TWICE, EXPORTS = "arciva-twice", "arciva-exports"
INCLUDE_DELETED = {"include_deleted": True}
WATCH_SECONDS = 15
# A change can become visible a little after the time it carries.
_OVERLAP = timedelta(minutes=1)
_PAGE = 1000
#: Leaves room for a number, ".xmp" and what a copy adds until it is complete.
_NAME_BYTES = 180
_NUMBERS = 25

# What Windows, and with it most network drives, does not accept.
_FORBIDDEN = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]')
_RESERVED = re.compile(r"(con|prn|aux|nul|com\d|lpt\d)(\.|$)", re.IGNORECASE)
_PICTURES = {".avif", ".gif", ".heic", ".heif", ".png", ".tif", ".tiff", ".webp"}
#: Files of one shot differ in these.
_EXTENSIONS = sorted(JPEG_EXTENSIONS | RAW_EXTENSIONS | VIDEO_EXTENSIONS | _PICTURES)
_SAME_SHOT = timedelta(seconds=2)

_ASCII_LOWER = str.maketrans(string.ascii_uppercase, string.ascii_lowercase)

# Two photos must not choose the same name at once.
_choosing = asyncio.Lock()


def _shortened(text: str, size: int) -> str:
    return text.encode()[:size].decode(errors="ignore")


def safe_name(name: str) -> str:
    """The name of a file as it was, as far as every file system accepts it."""
    name = unicodedata.normalize("NFC", re.split(r"[/\\]", name)[-1])
    name = _FORBIDDEN.sub("_", name).strip(" .") or "photo"
    if _RESERVED.match(name):
        name = f"_{name}"
    path = PurePosixPath(name)
    extension = _shortened(path.suffix, 20)
    stem = _shortened(path.stem, _NAME_BYTES - len(extension.encode()))
    return stem.rstrip(" .") + extension


def _month(taken_at: datetime | None) -> str:
    # The time on the clock of the camera, which is stored as if it were UTC.
    return f"{taken_at:%Y}/{taken_at:%m}" if taken_at else UNDATED


def is_arranged(key: str | None) -> bool:
    """Whether a key is of this kind. Earlier ones are originals/<checksum>.<ext>."""
    parts = PurePosixPath(key or "").parts
    return len(parts) > 2 and parts[0] == ORIGINALS_KEY


async def account_folder(db: AsyncSession, user_id: UUID) -> str:
    """The folder of an account, which stays the same once it has one."""
    user = await db.get(models.User, user_id)
    if user is None:
        return str(user_id)
    if user.originals_folder is None:
        base = safe_name(user.email.partition("@")[0].lower())
        # Windows has a second name like ARCIVA~1 for some folders.
        base = base.replace("~", "_")
        taken = set(await db.scalars(select(models.User.originals_folder)))
        taken |= {BACKUPS, REMOVED, INCOMING, TWICE, EXPORTS}
        number, folder = 1, base
        while folder in taken:
            number += 1
            folder = f"{base}-{number}"
        user.originals_folder = folder
        await db.commit()
    return user.originals_folder


def remove_empty_folders(storage: PosixStorage, folder: str) -> None:
    """Take away what is left of an account. Files that are not ours stay."""
    place = storage.path_from_key(f"{ORIGINALS_KEY}/{folder}")
    if place is None or not place.is_dir():
        return
    for path, _, _ in os.walk(place, topdown=False):
        try:
            os.rmdir(path)
        except OSError:
            logger.info("remove_empty_folders: %s has other files", path)


def _same_shot(
    stem: str, taken_at: datetime | None, name: str, other: datetime | None
) -> bool:
    if PurePosixPath(safe_name(name)).stem.lower() != stem.lower():
        return False
    if taken_at is None or other is None:
        return taken_at is other
    difference = taken_at.replace(tzinfo=None) - other.replace(tzinfo=None)
    return abs(difference) <= _SAME_SHOT


def _lowered(key: str) -> set[str]:
    """What `lower()` of the database can make of this key, in either case.

    SQLite, and PostgreSQL with some locales, know only the letters from A to Z. They
    leave Ü as it is, but a drive can take it for the same letter as ü."""
    folder, _, name = key.rpartition("/")
    return {
        key.lower(),
        key.translate(_ASCII_LOWER),
        f"{folder}/{name.upper()}".translate(_ASCII_LOWER),
    }


async def _choose(
    db: AsyncSession,
    storage: PosixStorage,
    asset_id: UUID,
    folder: str,
    name: str,
    taken_at: datetime | None,
) -> str:
    """Reserve a name on the drive, and return its key.

    A number is added until neither another photo nor a file has the name. Files of one
    shot, like RAW and JPEG, get the same number. A photo of another shot with the same
    name does not share it, even if its extension differs.
    """
    name = safe_name(name)
    stem, extension = PurePosixPath(name).stem, PurePosixPath(name).suffix
    extensions = sorted({*_EXTENSIONS, extension.lower()})
    key = func.lower(models.Asset.storage_uri)
    number = 0
    while True:
        stems = [f"{stem}-{n}" if n else stem for n in range(number, number + _NUMBERS)]
        candidates = {
            lowered: s
            for s in stems
            for e in extensions
            for lowered in _lowered(f"{folder}/{s}{e}")
        }
        blocked = set()
        for used, other_name, other_date in await db.execute(
            select(key, models.Asset.original_filename, models.Asset.taken_at).where(
                key.in_(candidates), models.Asset.id != asset_id
            ),
            execution_options=INCLUDE_DELETED,
        ):
            if PurePosixPath(used).suffix == extension.lower() or not _same_shot(
                stem, taken_at, other_name, other_date
            ):
                blocked.add(candidates.get(used))
        at_home = await _used_at_home(db, asset_id, candidates)
        for candidate in stems:
            chosen = f"{folder}/{candidate}{extension}"
            if candidate in blocked or _lowered(chosen) & at_home:
                continue
            if await asyncio.to_thread(_reserve, storage, chosen):
                return chosen
        number += _NUMBERS


async def _used_at_home(
    db: AsyncSession, asset_id: UUID, keys: Iterable[str]
) -> set[str]:
    """Names that files of other photos still have there. An order for a photo that was
    deleted or moved here would otherwise meet the new one."""
    copy, found = models.HomeCopy, set()
    for column in (copy.key, copy.target):
        name = func.lower(column)
        found |= set(
            await db.scalars(
                select(name).where(name.in_(keys), copy.asset_id != asset_id)
            )
        )
    return found


def _reserve(storage: PosixStorage, key: str) -> bool:
    path = storage.place_of(key)
    path.parent.mkdir(parents=True, exist_ok=True)
    if sidecar_path(path).exists() or placeholder(path).exists():
        # Left over from another photo, or its file is at home. Must not count for this.
        return False
    try:
        path.open("xb").close()
    except FileExistsError:
        return False
    return True


def _release(storage: PosixStorage, key: str) -> None:
    """Give a reserved name back, unless there is a photo."""
    path = storage.place_of(key)
    if path.is_file() and path.stat().st_size == 0:
        path.unlink()


async def _folder_for(
    db: AsyncSession, user_id: UUID, taken_at: datetime | None
) -> str:
    account = await account_folder(db, user_id)
    return f"{ORIGINALS_KEY}/{account}/{_month(taken_at)}"


async def store_new(
    db: AsyncSession,
    storage: PosixStorage,
    asset: models.Asset,
    received: Path,
    taken_at: datetime | None,
) -> None:
    """Bring an uploaded file to its place. Commits what is known about the photo.

    The place is noted before the file moves, so that it is found after a crash.
    Raises OriginalsUnavailable, or OSError if the copy fails.
    """
    # SQLite lets only one connection write. Who waits for a name must not be that one:
    # the photo that chooses its name now could not note it, and both would wait.
    await db.commit()
    async with choosing():
        key = await choose_place(db, storage, asset, taken_at)
    if key is None:
        received.unlink(missing_ok=True)
        return
    target = storage.path_from_key(key)
    await asyncio.to_thread(fresh_originals.keep, storage, asset.id, received, target)
    await asyncio.to_thread(storage.move_to_originals, received, target)


def choosing() -> asyncio.Lock:
    """For those that write more than the place: they take it before they write.

    SQLite has one writer at a time. If it waited here for somebody who wants to write
    too, both would stand still.
    """
    return _choosing


async def choose_place(
    db: AsyncSession,
    storage: PosixStorage,
    asset: models.Asset,
    taken_at: datetime | None,
) -> str | None:
    """Reserves and notes a place, and commits. None if the photo has its file.

    Needs `choosing()`.
    """
    await asyncio.to_thread(storage.location.check_now)
    if asset.storage_uri:
        if storage.has_original(asset.storage_uri):
            return None
        await asyncio.to_thread(_release, storage, asset.storage_uri)
    folder = await _folder_for(db, asset.user_id, taken_at)
    key = await _choose(
        db, storage, asset.id, folder, asset.original_filename, taken_at
    )
    try:
        asset.storage_uri = key
        await db.commit()
    except BaseException:
        await asyncio.to_thread(_release, storage, key)
        raise
    return key


def _notes(storage: PosixStorage) -> Path:
    return storage.root / "moving"


def _write_note(storage: PosixStorage, asset_id: UUID, old: str, new: str) -> Path:
    note = _notes(storage) / f"{asset_id}.json"
    note.parent.mkdir(exist_ok=True)
    partial = note.with_suffix(".part")
    partial.write_text(json.dumps({"old": old, "new": new}), encoding="utf-8")
    partial.replace(note)
    return note


def _move_files(storage: PosixStorage, old: str, new: str) -> bool:
    """Whether the photo is at its new place. Can be repeated after an interruption."""
    storage.location.check_now()
    source, target = storage.place_of(old), storage.place_of(new)
    is_at_home = placeholder(source).is_file()
    if is_at_home:
        # The storage there is asked to do the same, see `home_orders`.
        target.parent.mkdir(parents=True, exist_ok=True)
        placeholder(source).replace(placeholder(target))
    if source.is_file():
        if target.is_file() and target.stat().st_size:
            raise OSError(f"{old} and {new} both exist")
        target.parent.mkdir(parents=True, exist_ok=True)
        source.replace(target)
    elif is_at_home:
        # Only the name was reserved here.
        _release(storage, new)
    elif not storage.has_original(new):
        _release(storage, new)
        return False
    if sidecar_path(source).is_file():
        sidecar_path(source).replace(sidecar_path(target))
    return True


async def _finish(
    db: AsyncSession, storage: PosixStorage, note: Path, *, resumed: bool = False
) -> bool:
    plan = json.loads(note.read_text(encoding="utf-8"))
    asset_id, old, new = UUID(note.stem), plan["old"], plan["new"]
    moved = await asyncio.to_thread(_move_files, storage, old, new)
    if moved:
        asset = models.Asset
        result = await db.execute(
            update(asset)
            .where(asset.id == asset_id, asset.storage_uri == old)
            # Nothing that open pages show has changed.
            .values(storage_uri=new, changed_at=asset.changed_at)
            .execution_options(synchronize_session=False)
        )
        await db.commit()
        if not result.rowcount and not resumed:
            exists = await db.scalar(
                select(asset.id).where(asset.id == asset_id),
                execution_options=INCLUDE_DELETED,
            )
            if exists is None:
                # Deleted for good just now, when the file was here already.
                sidecar_path(storage.place_of(new)).unlink(missing_ok=True)
                storage.remove_original(new)
    else:
        logger.warning("arrange: asset=%s has no file at %s", asset_id, old)
    note.unlink(missing_ok=True)
    return moved


async def _finish_started(db: AsyncSession, storage: PosixStorage) -> None:
    """Moves that a crash or a missing drive interrupted."""
    folder = _notes(storage)
    if not folder.is_dir():
        return
    for note in sorted(folder.glob("*.json")):
        try:
            await _finish(db, storage, note, resumed=True)
        except (OSError, ValueError, KeyError) as exc:
            logger.warning("arrange: %s stays unfinished: %s", note.name, exc)


async def _move(db: AsyncSession, storage: PosixStorage, asset_id: UUID) -> bool:
    async with _choosing:
        # As it is now. It may have been deleted, or be processed again.
        row = (
            await db.execute(
                select(
                    models.Asset.user_id,
                    models.Asset.storage_uri,
                    models.Asset.original_filename,
                    models.Asset.taken_at,
                ).where(
                    models.Asset.id == asset_id,
                    models.Asset.status == models.AssetStatus.READY,
                ),
                execution_options=INCLUDE_DELETED,
            )
        ).one_or_none()
        if row is None or (_notes(storage) / f"{asset_id}.json").exists():
            return False
        folder = await _folder_for(db, row.user_id, row.taken_at)
        if str(PurePosixPath(row.storage_uri).parent) == folder:
            return False
        await asyncio.to_thread(storage.location.check_now)
        if not storage.has_original(row.storage_uri):
            await note_given_up(db, [asset_id])
            return False
        new = await _choose(
            db, storage, asset_id, folder, row.original_filename, row.taken_at
        )
        note = _write_note(storage, asset_id, row.storage_uri, new)
        return await _finish(db, storage, note)


async def rename(storage: PosixStorage, asset_id: UUID) -> bool:
    """Another name in the same folder, as this one is taken by a file at home."""
    async with SessionLocal() as db, _choosing:
        asset = await db.get(models.Asset, asset_id, execution_options=INCLUDE_DELETED)
        if asset is None or (_notes(storage) / f"{asset_id}.json").exists():
            return False
        old = asset.storage_uri
        folder = str(PurePosixPath(old).parent)
        new = await _choose(
            db, storage, asset_id, folder, asset.original_filename, asset.taken_at
        )
        note = _write_note(storage, asset_id, old, new)
        return await _finish(db, storage, note)


async def _misplaced(
    db: AsyncSession, *, since: datetime | None, earlier_too: bool
) -> list[UUID]:
    asset, found = models.Asset, []
    folders = {
        user_id: await account_folder(db, user_id)
        for user_id in (await db.scalars(select(models.User.id))).all()
    }
    for user_id, folder in folders.items():
        last: UUID | None = None
        while True:
            query = (
                select(asset.id, asset.storage_uri, asset.taken_at)
                .where(
                    asset.user_id == user_id,
                    asset.status == models.AssetStatus.READY,
                    asset.storage_uri.like(f"{ORIGINALS_KEY}/%"),
                )
                .order_by(asset.id)
                .limit(_PAGE)
            )
            if since:
                query = query.where(asset.changed_at > since)
            elif not earlier_too:
                # Those that a user changes are always looked at.
                query = query.where(may_be_tried(datetime.now(timezone.utc)))
            if last:
                query = query.where(asset.id > last)
            rows = (await db.execute(query, execution_options=INCLUDE_DELETED)).all()
            if not rows:
                break
            last = rows[-1].id
            for row in rows:
                wanted = f"{ORIGINALS_KEY}/{folder}/{_month(row.taken_at)}"
                if str(PurePosixPath(row.storage_uri).parent) != wanted and (
                    earlier_too or is_arranged(row.storage_uri)
                ):
                    found.append(row.id)
    return found


async def arrange(
    storage: PosixStorage,
    *,
    since: datetime | None = None,
    earlier_too: bool = False,
    tell: Callable[[int, int], None] | None = None,
) -> int:
    """Move photos whose date has changed, and return how many.

    ``earlier_too`` renames those that earlier versions named after their checksum.
    Raises OriginalsUnavailable.
    """
    moved = 0
    async with SessionLocal() as db:
        await _finish_started(db, storage)
        photos: Iterable[UUID] = await _misplaced(
            db, since=since, earlier_too=earlier_too
        )
        for number, asset_id in enumerate(photos, start=1):
            moved += await _move(db, storage, asset_id)
            if tell:
                tell(number, len(photos))
    if moved:
        logger.info("arrange: photos=%s", moved)
    return moved


async def arrange_forever(is_quiet: Callable[[], bool]) -> None:
    """Runs beside the jobs of the worker. Dates change in many ways."""
    since: datetime | None = None
    while True:
        await asyncio.sleep(WATCH_SECONDS)
        if since is None and not is_quiet():
            # The first look goes through all photos, and an import would wait for it.
            continue
        try:
            storage = PosixStorage.from_env()
            if await asyncio.to_thread(storage.location.state) == (
                LocationState.CONNECTED
            ):
                started = datetime.now(timezone.utc)
                await arrange(storage, since=since)
                since = started - _OVERLAP
        except Exception:
            logger.exception("arrange_forever: next attempt follows")
