"""What the storage at home is asked for.

Like the work of helpers, nothing of it is noted in a queue: what has to be done follows
from the photos and from what is known about the files at home. An order that is lost is
made again, and doing one twice changes nothing.

There are eight kinds, and the other side knows no other: `store`, `read`, `move`,
`note`, `put_aside`, `check`, `backup` and `export`.
"""

from __future__ import annotations

import asyncio
import json
import logging
import shutil
import time
from collections.abc import Collection
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import and_, delete, exists, false, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal
from ..deps import get_settings
from ..imaging import sha256_file
from ..originals import OriginalLost, OriginalsUnavailable
from ..storage import ORIGINALS_KEY, PosixStorage, placeholder
from . import (
    backups,
    home_files,
    home_storage,
    identity,
    original_places,
    sounds,
)
from .known_files import content_keys
from .leases import now
from .storage_space import RESERVED_BYTES

logger = logging.getLogger("arciva.home")

STORE, READ, MOVE, NOTE = "store", "read", "move", "note"
PUT_ASIDE, CHECK, BACKUP = "put_aside", "check", "backup"
EXPORT = "export"
KINDS = (STORE, READ, MOVE, NOTE, PUT_ASIDE, CHECK, BACKUP, EXPORT)

#: A piece of a file, so that an interrupted one goes on.
PIECE_BYTES = 8 * 1024 * 1024
#: The largest film and a slow connection. Each piece extends it.
LIFETIME = 15 * 60.0
#: The answer with an order may still be on its way.
ON_ITS_WAY_SECONDS = 30.0
#: Without anything to do, the photos are only looked through this often.
QUIET_SECONDS = 15.0
#: Everything is read again after this time.
CHECK_AFTER = timedelta(days=90)
#: How long a file stays here after it was used or stored.
KEEP_HERE = timedelta(hours=24)
#: Before that, the file at home was read again within this time. So a drive that has
#: lost what was just written does not take the only copy with it.
FRESH = timedelta(hours=24)
#: The same while the disk is nearly full.
KEEP_HERE_AT_LEAST = timedelta(minutes=10)
FREE_EVERY_SECONDS = 60
#: How long a photo that was imported at home may need to its place there.
PLACING_SECONDS = 600.0
_PAGE = 20
_SHORTEST_PAUSE, _LONGEST_PAUSE = 30.0, 3600.0

Row = tuple[Any, ...]


@dataclass
class Order:
    id: UUID
    agent_id: UUID
    kind: str
    #: Of the photo, or the id of the storage for a backup.
    subject: UUID
    details: dict[str, Any]
    #: What the other side may load.
    files: list[Path] = field(default_factory=list)
    until: float = 0.0
    made: float = field(default_factory=time.monotonic)

    def text(self) -> str:
        """What is signed. The other side reads nothing else."""
        return json.dumps(
            {
                "id": str(self.id),
                "agent": str(self.agent_id),
                "kind": self.kind,
                "until": int(self.until),
                **self.details,
            }
        )


class WrongAnswer(ValueError):
    pass


class Book:
    """The orders that are out. Kept in memory: after a restart, they are made again."""

    def __init__(self) -> None:
        self.orders: dict[UUID, Order] = {}
        #: Until when nothing is looked for, as there was nothing.
        self.quiet: dict[tuple[UUID, str], float] = {}
        #: Photos that did not work: until when, and how long the pause was.
        self.later: dict[tuple[UUID, UUID], tuple[float, float]] = {}
        self.lock = asyncio.Lock()
        #: Whether the files beside the originals say what is at home.
        self.has_notes = False

    def alive(self) -> list[Order]:
        moment = time.time()
        for order in list(self.orders.values()):
            if order.until < moment:
                del self.orders[order.id]
        return list(self.orders.values())

    def busy(self, agent_id: UUID) -> set[UUID]:
        moment = time.monotonic()
        waiting = {
            subject
            for (agent, subject), (until, _) in self.later.items()
            if agent == agent_id and until > moment
        }
        out = {o.subject for o in self.alive() if o.agent_id == agent_id}
        return waiting | out

    def drop_lost(self, agent_id: UUID, works_on: Collection[UUID]) -> None:
        """Orders that never arrived, or whose end was not heard."""
        for order in self.alive():
            is_new = time.monotonic() - order.made < ON_ITS_WAY_SECONDS
            if order.agent_id == agent_id and order.id not in works_on and not is_new:
                del self.orders[order.id]

    def postpone(self, agent_id: UUID, subject: UUID, seconds: float = 0) -> None:
        _, pause = self.later.get((agent_id, subject), (0, _SHORTEST_PAUSE / 2))
        pause = seconds or min(_LONGEST_PAUSE, 2 * pause)
        self.later[agent_id, subject] = (time.monotonic() + pause, pause)

    def forget(self, agent_id: UUID) -> None:
        for order in self.alive():
            if order.agent_id == agent_id:
                del self.orders[order.id]
        self.quiet = {k: v for k, v in self.quiet.items() if k[0] != agent_id}
        self.later = {k: v for k, v in self.later.items() if k[0] != agent_id}


book = Book()


def _new(
    agent: models.StorageAgent,
    kind: str,
    subject: UUID,
    details: dict[str, Any],
    files: list[Path] | None = None,
) -> Order:
    until = time.time() + LIFETIME
    return Order(uuid4(), agent.id, kind, subject, details, files or [], until)


def signed(order: Order) -> dict[str, str]:
    text = order.text()
    secret = get_settings().secret_key
    return {"order": text, "signature": identity.sign_text(secret, "order", text)}


# --- finding what has to be done ---


async def _wished(
    db: AsyncSession, agent: models.StorageAgent, storage: PosixStorage, busy: set[UUID]
) -> Order | None:
    if not agent.is_main:
        return None
    for asset_id in await asyncio.to_thread(home_files.wishes, storage):
        if asset_id in busy:
            continue
        copy = await db.get(models.HomeCopy, (agent.id, asset_id))
        if copy is not None:
            if await asyncio.to_thread(_has_space, storage, RESERVED_BYTES + copy.size):
                return _read(agent, copy)
            home_files.cannot_fulfil(
                storage, asset_id, "This server has too little free space for it."
            )
            continue
        asset = await db.get(
            models.Asset, asset_id, execution_options=home_storage.INCLUDE_DELETED
        )
        # Otherwise nobody has looked yet whether it is there. `_missing` does.
        if asset is None:
            home_files.cannot_fulfil(storage, asset_id, "This photo is gone.")
    return None


def _has_space(storage: PosixStorage, size: int) -> bool:
    return shutil.disk_usage(storage.root).free >= size


def _place(copy: models.HomeCopy) -> dict[str, Any]:
    """Where the file is there, also if the answer about its move got lost."""
    details = {"key": copy.key, "size": copy.size, "sha256": copy.sha256}
    return {**details, "target": copy.target} if copy.target else details


def _read(agent: models.StorageAgent, copy: models.HomeCopy) -> Order:
    return _new(agent, READ, copy.asset_id, _place(copy))


async def _music(db: AsyncSession, storage: PosixStorage) -> list[models.Sound]:
    """What is really there. After a restore, only the entry may be."""
    there = (await db.scalars(select(models.Sound).order_by(models.Sound.id))).all()

    def is_whole(sound: models.Sound) -> bool:
        try:
            return sounds.path_of(storage, sound).stat().st_size == sound.size_bytes
        except OSError:
            return False

    return await asyncio.to_thread(lambda: [s for s in there if is_whole(s)])


async def _backup(
    db: AsyncSession, agent: models.StorageAgent, storage: PosixStorage, busy: set[UUID]
) -> Order | None:
    if agent.id in busy:
        return None

    def find() -> tuple[str, list[dict[str, Any]], list[Path], int] | None:
        try:
            folder = backups.place().folder
        except (backups.BackupProblem, OSError):
            return None
        newest = next(iter(backups.found_in(folder)), None)
        if newest is None or newest.folder.name == agent.last_backup:
            return None
        listed, files = [], []
        for path in [
            newest.folder / backups.ABOUT,
            newest.folder / backups.DATABASE,
            *sorted((folder / backups.EDITS).glob("*/*")),
            *sorted((folder / backups.TABLES).glob("*.lut")),
        ]:
            if path.is_file() and not path.name.startswith("."):
                name = path.relative_to(folder).as_posix()
                size, sha256 = path.stat().st_size, backups.checksum(path)
                listed.append({"path": name, "size": size, "sha256": sha256})
                files.append(path)
        return newest.folder.name, listed, files, newest.rows.get("assets", 0)

    found = await asyncio.to_thread(find)
    if found is None:
        return None
    name, listed, files, photos = found
    # Not from the backup, as one on the disk of the server has no music. To read all of
    # it for the checksums would hold up the other orders.
    for sound in await _music(db, storage):
        path = sounds.path_of(storage, sound)
        place = f"{backups.MUSIC}/{sound.user_id}/{path.name}"
        listed.append({"path": place, "size": sound.size_bytes, "sha256": sound.sha256})
        files.append(path)
    details = {"name": name, "files": listed, "photos": photos}
    return _new(agent, BACKUP, agent.id, details, files)


def _rows(query, busy: set[UUID], subject):
    if busy:
        query = query.where(subject.not_in(busy))
    return query.limit(_PAGE)


def _is_deleted(agent: models.StorageAgent):
    copy, asset = models.HomeCopy, models.Asset
    return and_(
        copy.agent_id == agent.id,
        ~exists(select(asset.id).where(asset.id == copy.asset_id)),
    )


async def count_deleted(db: AsyncSession, agent: models.StorageAgent) -> int:
    """Photos that are gone here, but not at home."""
    query = select(func.count()).select_from(models.HomeCopy)
    return await db.scalar(
        query.where(_is_deleted(agent)),
        execution_options=home_storage.INCLUDE_DELETED,
    )


async def _deleted(
    db: AsyncSession, agent: models.StorageAgent, _: PosixStorage, busy: set[UUID]
) -> Order | None:
    copy = models.HomeCopy
    query = select(copy).where(_is_deleted(agent))
    found = await db.scalar(
        _rows(query, busy, copy.asset_id).limit(1),
        execution_options=home_storage.INCLUDE_DELETED,
    )
    if found is None:
        return None
    details = {**_place(found), "waiting": await count_deleted(db, agent)}
    return _new(agent, PUT_ASIDE, found.asset_id, details)


async def _moved(
    db: AsyncSession, agent: models.StorageAgent, _: PosixStorage, busy: set[UUID]
) -> Order | None:
    copy, asset = models.HomeCopy, models.Asset
    query = (
        select(copy, asset.storage_uri)
        .join(asset, asset.id == copy.asset_id)
        .where(
            copy.agent_id == agent.id,
            copy.key != asset.storage_uri,
            copy.problem.is_(None),
        )
    )
    row = (
        await db.execute(
            _rows(query, busy, copy.asset_id).limit(1),
            execution_options=home_storage.INCLUDE_DELETED,
        )
    ).first()
    if row is None:
        return None
    found, target = row
    if found.target and found.target != target:
        # Moved again, before the first one was confirmed. One after the other.
        target = found.target
    found.target = target
    await db.commit()
    return _new(agent, MOVE, found.asset_id, _place(found))


async def _noted(
    db: AsyncSession, agent: models.StorageAgent, storage: PosixStorage, busy: set[UUID]
) -> Order | None:
    copy = models.HomeCopy
    query = select(copy).where(
        copy.agent_id == agent.id,
        copy.noted.is_(False),
        copy.problem.is_(None),
        copy.target.is_(None),
    )
    for found in (await db.scalars(_rows(query, busy, copy.asset_id))).all():
        path = await asyncio.to_thread(home_files.note_file, storage, found.key)
        if path is None:
            # Moved here already, but not there. Then it follows the photo.
            asset = await db.get(
                models.Asset,
                found.asset_id,
                execution_options=home_storage.INCLUDE_DELETED,
            )
            if asset is None or asset.storage_uri == found.key:
                found.noted = True
                await db.commit()
            continue
        # A copy, as the next rating may come while it is sent.
        kept = home_files.arriving(storage) / f"{uuid4()}.xmp"
        await asyncio.to_thread(shutil.copyfile, path, kept)
        details = {
            "key": found.key,
            "size": kept.stat().st_size,
            "sha256": await asyncio.to_thread(sha256_file, kept),
        }
        return _new(agent, NOTE, found.asset_id, details, [kept])
    return None


async def _missing(
    db: AsyncSession, agent: models.StorageAgent, storage: PosixStorage, busy: set[UUID]
) -> Order | None:
    """Photos that are not at home yet, or of which nobody knows whether they are."""
    copy, asset = models.HomeCopy, models.Asset
    open_ = (models.AssetStatus.UPLOADING, models.AssetStatus.PROCESSING)
    query = (
        select(asset.id, asset.storage_uri)
        .where(
            asset.storage_uri.like(f"{ORIGINALS_KEY}/%"),
            asset.status.not_in(open_),
            ~exists(
                select(copy.asset_id).where(
                    copy.agent_id == agent.id, copy.asset_id == asset.id
                )
            ),
        )
        .order_by(asset.created_at.desc())
    )
    if agent.is_main:
        # What somebody waits for comes first.
        wished = await asyncio.to_thread(home_files.wishes, storage)
        if wished := wished[:_PAGE]:
            first = asset.id.in_(wished)
            query = query.order_by(None).order_by(first.desc(), asset.created_at.desc())
    rows = await db.execute(
        _rows(query, busy, asset.id), execution_options=home_storage.INCLUDE_DELETED
    )
    for asset_id, key in rows.all():
        try:
            if agent.is_main:
                path = await asyncio.to_thread(storage.path_from_key, key)
            else:
                # This also asks the main storage for it.
                path = await asyncio.to_thread(home_files._look, storage, key)
        except (OriginalLost, OriginalsUnavailable):
            path = None
        except ValueError:
            continue
        if path is not None and path.is_file() and path.stat().st_size:
            sha256 = await asyncio.to_thread(sha256_file, path)
            details = {"key": key, "size": path.stat().st_size, "sha256": sha256}
            return _new(agent, STORE, asset_id, details, [path])
        if agent.is_main:
            # After a restore, the photo is probably there already.
            return _new(agent, CHECK, asset_id, {"key": key})
        # The main storage sends it first.
        book.postpone(agent.id, asset_id, 10)
    return None


async def _back(
    db: AsyncSession, agent: models.StorageAgent, storage: PosixStorage, busy: set[UUID]
) -> Order | None:
    """The owner wants the originals on the server again."""
    if not agent.is_main or await home_storage.only_at_home(db):
        return None
    copy, asset = models.HomeCopy, models.Asset
    query = (
        select(copy)
        # Not those that were deleted for good. They wait to be put aside.
        .join(asset, asset.id == copy.asset_id).where(
            copy.agent_id == agent.id, copy.here.is_(False), copy.problem.is_(None)
        )
    )
    found = await db.scalar(
        _rows(query, busy, copy.asset_id).limit(1),
        execution_options=home_storage.INCLUDE_DELETED,
    )
    if found is None:
        return None
    size = 5 * RESERVED_BYTES + found.size
    if not await asyncio.to_thread(_has_space, storage, size):
        return None
    return _read(agent, found)


async def _old(
    db: AsyncSession, agent: models.StorageAgent, _: PosixStorage, busy: set[UUID]
) -> Order | None:
    copy = models.HomeCopy
    day = timedelta(days=1)
    # Those that could leave this server are read once more before.
    could_go = false()
    if agent.is_main and await home_storage.only_at_home(db):
        could_go = copy.here.is_(True) & (copy.checked_at < now() - FRESH)
    query = (
        select(copy)
        .where(
            copy.agent_id == agent.id,
            copy.target.is_(None),
            or_(
                could_go,
                copy.checked_at < now() - CHECK_AFTER,
                copy.problem.is_not(None) & (copy.checked_at < now() - day),
            ),
        )
        .order_by(copy.checked_at)
    )
    found = await db.scalar(_rows(query, busy, copy.asset_id).limit(1))
    if found is None:
        return None
    details = {"key": found.key, "size": found.size, "sha256": found.sha256}
    return _new(agent, CHECK, found.asset_id, details)


async def _exported(
    db: AsyncSession, agent: models.StorageAgent, storage: PosixStorage, busy: set[UUID]
) -> Order | None:
    """Finished exports that somebody wants to have at home and not in the browser."""
    if not agent.is_main:
        return None
    job = models.ExportJob
    query = (
        select(job)
        .where(
            job.home_state == "waiting",
            job.status == models.ExportJobStatus.COMPLETED,
            job.artifact_path.is_not(None),
        )
        .order_by(job.finished_at)
    )
    for found in (await db.scalars(_rows(query, busy, job.id))).all():
        try:
            path = storage.path_from_key(found.artifact_path)
        except ValueError:
            continue
        if not await asyncio.to_thread(path.is_file):
            continue
        folder = await original_places.account_folder(db, found.user_id)
        await db.commit()
        details = {
            "key": f"exports/{folder}/{found.artifact_filename}",
            "size": path.stat().st_size,
            "sha256": await asyncio.to_thread(sha256_file, path),
        }
        return _new(agent, EXPORT, found.id, details, [path])
    return None


#: What matters most comes first. Several names for one kind, as they differ in cost.
_SEARCHES = (
    ("deleted", PUT_ASIDE, _deleted),
    ("moved", MOVE, _moved),
    ("noted", NOTE, _noted),
    ("exported", EXPORT, _exported),
    ("missing", STORE, _missing),
    ("back", READ, _back),
    ("old", CHECK, _old),
)


async def _take_notes(db: AsyncSession, storage: PosixStorage) -> None:
    changed = await asyncio.to_thread(home_files.take_changed_notes, storage)
    for start in range(0, len(changed), 500):
        await db.execute(
            update(models.HomeCopy)
            .where(models.HomeCopy.asset_id.in_(changed[start : start + 500]))
            .values(noted=False)
            .execution_options(synchronize_session=False)
        )
    if changed:
        await db.commit()
        for key in list(book.quiet):
            if key[1] == "noted":
                del book.quiet[key]


def _no_more_reading(storage: PosixStorage) -> None:
    for asset_id in home_files.wishes(storage):
        home_files.cannot_fulfil(
            storage,
            asset_id,
            "The storage at home has sent as much as it may on one day. This limit can "
            "only be changed there.",
        )


async def next_order(
    db: AsyncSession, agent: models.StorageAgent, accepts: set[str]
) -> Order | None:
    """What this storage should do now. ``accepts`` leaves out what it cannot."""
    # One of its requests asks for nothing but reading, and now not even for that.
    only_reads = not accepts
    storage = PosixStorage.from_env()
    async with book.lock:
        busy = book.busy(agent.id)
        found = None
        if READ in accepts:
            found = await _wished(db, agent, storage, busy)
        elif agent.is_main and only_reads:
            await asyncio.to_thread(_no_more_reading, storage)
        if found is None:
            await _take_notes(db, storage)
        for name, kind, search in (("backup", BACKUP, None), *_SEARCHES):
            if found is not None:
                break
            if kind not in accepts:
                continue
            quiet = agent.id, name
            if book.quiet.get(quiet, 0) > time.monotonic():
                continue
            if search is None:
                found = await _backup(db, agent, storage, busy)
            else:
                found = await search(db, agent, storage, busy)
            if found is None:
                book.quiet[quiet] = time.monotonic() + QUIET_SECONDS
        if found is None or found.kind not in accepts:
            return None
        book.orders[found.id] = found
        return found


def held(order_id: UUID, agent_id: UUID) -> Order | None:
    order = next((o for o in book.alive() if o.id == order_id), None)
    return order if order and order.agent_id == agent_id else None


def extend(order: Order) -> None:
    order.until = time.time() + LIFETIME


def part_of(order: Order) -> Path:
    """Where a file that is read at home arrives."""
    return home_files.arriving(PosixStorage.from_env()) / f"{order.id}.part"


# --- what became of it ---


async def _copy_of(db: AsyncSession, order: Order) -> models.HomeCopy | None:
    return await db.get(
        models.HomeCopy, (order.agent_id, order.subject), populate_existing=True
    )


async def _stored(
    db: AsyncSession, agent: models.StorageAgent, order: Order, answer: dict[str, Any]
) -> None:
    """It is there: just written, or found."""
    size, sha256 = answer.get("size"), answer.get("sha256")
    if not isinstance(size, int) or not isinstance(sha256, str) or len(sha256) != 64:
        raise WrongAnswer("It does not say what it has.")
    if order.kind == STORE and (size, sha256) != (
        order.details["size"],
        order.details["sha256"],
    ):
        raise WrongAnswer("The file there differs from the original.")
    if order.kind == CHECK and not await _is_photo(db, order.subject, sha256):
        home_files.cannot_fulfil(
            PosixStorage.from_env(),
            order.subject,
            "At home, another file has the name of this photo.",
        )
        raise WrongAnswer("Another file has the name of this photo.")
    await note_stored(db, agent, order.subject, order.details["key"], size, sha256)


async def _is_photo(db: AsyncSession, asset_id: UUID, sha256: str) -> bool:
    """Nobody knows of this file yet, for example after a restore."""
    asset = await db.get(
        models.Asset, asset_id, execution_options=home_storage.INCLUDE_DELETED
    )
    if asset is None:
        return False
    return asset.sha256 in (None, *content_keys(sha256, asset.user_id))


async def note_stored(
    db: AsyncSession,
    agent: models.StorageAgent,
    asset_id: UUID,
    key: str,
    size: int,
    sha256: str,
) -> None:
    storage = PosixStorage.from_env()
    place = storage.place_of(key)
    copy_id = agent.id, asset_id
    copy = await db.get(models.HomeCopy, copy_id, populate_existing=True)
    is_here = await asyncio.to_thread(lambda: place.is_file() and place.stat().st_size)
    note = await asyncio.to_thread(home_files.note_file, storage, key)
    found = {
        "key": key,
        "size": size,
        "sha256": sha256,
        "checked_at": now(),
        "problem": None,
        "here": bool(is_here),
        "noted": note is None,
    }
    if copy is None:
        copy = models.HomeCopy(
            agent_id=agent.id, asset_id=asset_id, stored_at=now(), **found
        )
        try:
            async with db.begin_nested():
                db.add(copy)
        except IntegrityError:
            # An import and an order can say the same at the same moment.
            copy = await db.get_one(models.HomeCopy, copy_id, populate_existing=True)
    for name, value in found.items():
        setattr(copy, name, value)
    if agent.is_main:
        await asyncio.to_thread(home_files.write_note, place, asset_id, size, sha256)
    await db.commit()


async def _checked(
    db: AsyncSession, agent: models.StorageAgent, order: Order, answer: dict[str, Any]
) -> None:
    copy = await _copy_of(db, order)
    if copy is None:
        await _stored(db, agent, order, answer)
        return
    copy.checked_at = now()
    is_same = (answer.get("size"), answer.get("sha256")) == (copy.size, copy.sha256)
    copy.problem = None if is_same else "damaged"
    if not is_same:
        logger.error("home: asset=%s is damaged at %s", order.subject, agent.name)
        await _repair(db, copy)
    await db.commit()


async def _repair(db: AsyncSession, copy: models.HomeCopy) -> None:
    """If this server still has the file, it is sent again, as after an import."""
    if copy.here:
        await db.delete(copy)


async def _read_done(
    db: AsyncSession, agent: models.StorageAgent, order: Order, _: dict[str, Any]
) -> None:
    storage, part = PosixStorage.from_env(), part_of(order)
    if not await asyncio.to_thread(part.is_file):
        raise WrongAnswer("The file did not arrive.")
    asset = await db.get(
        models.Asset, order.subject, execution_options=home_storage.INCLUDE_DELETED
    )
    if asset is None:
        return
    try:
        await asyncio.to_thread(home_files.arrive, storage, asset.storage_uri, part)
    except (OriginalLost, OriginalsUnavailable) as exc:
        home_files.cannot_fulfil(storage, order.subject, str(exc), lost=True)
        raise WrongAnswer(str(exc)) from exc
    copy = await _copy_of(db, order)
    if copy:
        copy.here = True
        await db.commit()


async def _move_done(
    db: AsyncSession, agent: models.StorageAgent, order: Order, _: dict[str, Any]
) -> None:
    copy = await _copy_of(db, order)
    if copy:
        copy.key, copy.target = order.details["target"], None
        await db.commit()


async def _note_done(
    db: AsyncSession, agent: models.StorageAgent, order: Order, _: dict[str, Any]
) -> None:
    copy = await _copy_of(db, order)
    if copy:
        # A newer one is noted again by the next look.
        copy.noted = True
        await db.commit()


async def _aside_done(
    db: AsyncSession, agent: models.StorageAgent, order: Order, _: dict[str, Any]
) -> None:
    await db.execute(
        delete(models.HomeCopy).where(
            models.HomeCopy.agent_id == agent.id,
            models.HomeCopy.asset_id == order.subject,
        )
    )
    await db.commit()


async def _backup_done(
    db: AsyncSession, agent: models.StorageAgent, order: Order, _: dict[str, Any]
) -> None:
    agent.last_backup, agent.last_backup_at = order.details["name"], now()
    await db.commit()


async def _export_done(
    db: AsyncSession, agent: models.StorageAgent, order: Order, _: dict[str, Any]
) -> None:
    if job := await db.get(models.ExportJob, order.subject):
        job.home_state = "done"
        await db.commit()


_DONE = {
    EXPORT: _export_done,
    STORE: _stored,
    CHECK: _checked,
    READ: _read_done,
    MOVE: _move_done,
    NOTE: _note_done,
    PUT_ASIDE: _aside_done,
    BACKUP: _backup_done,
}


async def _is_missing(
    db: AsyncSession, agent: models.StorageAgent, order: Order
) -> None:
    """The file is not where it should be."""
    storage, copy = PosixStorage.from_env(), await _copy_of(db, order)
    if order.kind == PUT_ASIDE:
        # Somebody was faster.
        await _aside_done(db, agent, order, {})
        return
    if copy is None or (order.kind == CHECK and "size" not in order.details):
        # In the second case, it has arrived after somebody had looked.
        book.postpone(agent.id, order.subject, _LONGEST_PAUSE)
        if copy is None and order.subject in home_files.wishes(storage):
            home_files.cannot_fulfil(
                storage, order.subject, "The original is neither here nor at home."
            )
        return
    copy.problem, copy.checked_at = "missing", now()
    logger.error("home: asset=%s is missing at %s", order.subject, agent.name)
    if order.kind == READ:
        home_files.cannot_fulfil(
            storage, order.subject, "The original is missing at home.", lost=True
        )
    await _repair(db, copy)
    await db.commit()


async def _is_other(db: AsyncSession, agent: models.StorageAgent, order: Order) -> None:
    """There is a file, but not the one this server means. It was not touched."""
    logger.error("home: %s %s: another file is there", order.kind, order.subject)
    if order.kind == PUT_ASIDE:
        # Probably the database is older than the folder. The file stays there.
        await _aside_done(db, agent, order, {})
    elif copy := await _copy_of(db, order):
        copy.problem, copy.checked_at, copy.target = "damaged", now(), None
        await db.commit()


async def finish(
    db: AsyncSession, agent: models.StorageAgent, order: Order, answer: dict[str, Any]
) -> str | None:
    """Returns what was wrong with the answer, for the log at home."""
    state = answer.get("state")
    try:
        if state == "done":
            await _DONE[order.kind](db, agent, order, answer)
            book.later.pop((agent.id, order.subject), None)
            return None
        if state == "missing":
            await _is_missing(db, agent, order)
            return None
        if state == "other" and order.kind in (PUT_ASIDE, MOVE):
            await _is_other(db, agent, order)
            return None
        if state == "taken" and order.kind in (STORE, MOVE):
            # Another file has the name there, which this server does not know.
            if copy := await _copy_of(db, order):
                copy.target = None
                await db.commit()
            await original_places.rename(PosixStorage.from_env(), order.subject)
            return None
        reason = str(answer.get("reason") or "no reason")[:300]
        logger.warning("home: %s %s refused: %s", order.kind, order.subject, reason)
        book.postpone(agent.id, order.subject)
        if order.kind == READ:
            home_files.cannot_fulfil(
                PosixStorage.from_env(),
                order.subject,
                "The storage at home did not send this photo. It says why there.",
            )
        return None
    except WrongAnswer as exc:
        logger.warning("home: %s %s: %s", order.kind, order.subject, exc)
        book.postpone(agent.id, order.subject)
        return str(exc)
    finally:
        # Not before, or another request would get the same order meanwhile.
        book.orders.pop(order.id, None)
        await asyncio.to_thread(_tidy, order)


def _tidy(order: Order) -> None:
    part_of(order).unlink(missing_ok=True)
    if order.kind == NOTE:
        for path in order.files:
            path.unlink(missing_ok=True)


# --- giving space back ---


async def _may_go(
    db: AsyncSession, agent: models.StorageAgent, before: datetime
) -> list[tuple[UUID, str]]:
    rows = await db.execute(
        _leaving(agent, before).order_by(models.HomeCopy.stored_at).limit(2000),
        execution_options=home_storage.INCLUDE_DELETED,
    )
    return [(row.asset_id, row.storage_uri) for row in rows]


def _leaving(agent: models.StorageAgent, before: datetime):
    """Originals that are certainly at home, so that this server may delete its file."""
    copy, asset = models.HomeCopy, models.Asset
    return (
        select(copy.asset_id, asset.storage_uri)
        .join(asset, asset.id == copy.asset_id)
        .where(
            copy.agent_id == agent.id,
            copy.here.is_(True),
            copy.problem.is_(None),
            copy.target.is_(None),
            copy.stored_at < before,
            copy.checked_at > now() - FRESH,
            # What another computer has said does not count for this one.
            copy.checked_at > agent.confirmed_at,
            copy.key == asset.storage_uri,
            asset.status == models.AssetStatus.READY,
            # A RAW photo that still waits for its development needs its file.
            or_(asset.developed.is_(None), asset.developed.is_(True)),
        )
    )


async def free_some(db: AsyncSession) -> int:
    """Originals that are at home leave this server, if the owner wants that."""
    if not await home_storage.only_at_home(db):
        return 0
    agent = await home_storage.main_agent(db)
    if agent is None or home_storage.state_of(agent) not in ("connected", "full"):
        return 0
    storage = PosixStorage.from_env()
    disk = await asyncio.to_thread(shutil.disk_usage, storage.root)
    is_tight = disk.free < 0.2 * disk.total
    before = now() - (KEEP_HERE_AT_LEAST if is_tight else KEEP_HERE)
    copy = models.HomeCopy
    freed = 0
    for asset_id, key in await _may_go(db, agent, before):
        # The storage may have said something else since the list was made.
        still = _leaving(agent, before).where(copy.asset_id == asset_id)
        row = (
            await db.execute(still, execution_options=home_storage.INCLUDE_DELETED)
        ).one_or_none()
        works = any(order.subject == asset_id for order in book.alive())
        if row is None or row.storage_uri != key or works:
            continue
        if await asyncio.to_thread(
            home_files.free, storage, key, unused_since=before.timestamp()
        ):
            await db.execute(
                update(copy)
                .where(copy.agent_id == agent.id, copy.asset_id == asset_id)
                .values(here=False)
                .execution_options(synchronize_session=False)
            )
            freed += 1
        # Also ends what this has read, so that the next look sees the newest.
        await db.commit()
    if freed:
        logger.info("home: originals=%s are only at home now", freed)
    return freed


async def main_has_changed(db: AsyncSession) -> None:
    """After a storage was removed. Without any, all is as before the first one."""
    agent = await home_storage.main_agent(db)
    if agent is None:
        storage = PosixStorage.from_env()
        await asyncio.to_thread(shutil.rmtree, storage.home, True)
    elif agent.confirmed_at:
        # The files that say what is at home now speak of another one.
        book.has_notes = False


async def write_missing_notes(db: AsyncSession) -> int:
    """After a restore, the database knows what is at home, but the folder does not.

    Also corrects what an interruption has left: a file that is here, but not noted.
    """
    agent = await home_storage.main_agent(db)
    if agent is None or agent.confirmed_at is None:
        return 0
    storage = PosixStorage.from_env()
    await asyncio.to_thread(home_files.prepare, storage)
    copy, asset = models.HomeCopy, models.Asset
    rows = await db.execute(
        select(copy, asset.storage_uri)
        .join(asset, asset.id == copy.asset_id)
        .where(copy.agent_id == agent.id),
        execution_options=home_storage.INCLUDE_DELETED,
    )
    found = rows.all()

    def write() -> list[tuple[models.HomeCopy, bool]]:
        changed = []
        for one, key in found:
            try:
                path = storage.place_of(key)
            except (ValueError, OriginalsUnavailable):
                continue
            is_here = path.is_file() and path.stat().st_size > 0
            has_note = placeholder(path).is_file()
            if not has_note:
                home_files.write_note(path, one.asset_id, one.size, one.sha256)
            if not has_note or is_here != one.here:
                changed.append((one, is_here))
        return changed

    changed = await asyncio.to_thread(write)
    for one, is_here in changed:
        one.here = is_here
    await db.commit()
    return len(changed)


async def look_after_forever() -> None:
    """Runs in the process that answers requests."""
    from . import home_imports  # which needs this module

    while True:
        try:
            if home_files.is_used(PosixStorage.from_env()) or not book.has_notes:
                async with SessionLocal() as db:
                    if not book.has_notes:
                        written = await write_missing_notes(db)
                        logger.info("home: files that say so=%s", written)
                        book.has_notes = True
                    await free_some(db)
                    await asyncio.to_thread(
                        home_imports.forget_old, PosixStorage.from_env()
                    )
        except Exception:
            logger.exception("look_after_forever: next attempt follows")
        await asyncio.sleep(FREE_EVERY_SECONDS)
