"""Keeps new RAW photos on the disk of the server until they are developed.

Only if the originals are on another drive, such as a NAS. The file is here already, so
nobody has to load it from there again. All of this can be deleted at any time.
"""

from __future__ import annotations

import asyncio
import logging
import os
import shutil
import time
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import RAW_EXTENSIONS
from ..db import SessionLocal
from ..storage import PosixStorage
from . import helpers
from .storage_space import RESERVED_BYTES

logger = logging.getLogger("arciva.places")

#: Much more than an upload needs, which must never fail because of these files.
ROOM_BYTES = 10 * RESERVED_BYTES
#: Developing has failed, for example.
_LONGEST_SECONDS = 7 * 24 * 3600
TIDY_SECONDS = 60
_AT_ONCE = 500


def _folder(storage: PosixStorage) -> Path:
    return storage.root / "fresh"


def _has_room(storage: PosixStorage) -> bool:
    return shutil.disk_usage(storage.root).free > ROOM_BYTES


def keep(storage: PosixStorage, asset_id: UUID, received: Path, original: Path) -> None:
    """Before the received file moves to its place. A second name takes no room."""
    if original.suffix.lower() not in RAW_EXTENSIONS:
        return
    try:
        if original.parent.stat().st_dev == storage.root.stat().st_dev:
            return
        if not _has_room(storage):
            return
        path = _folder(storage) / f"{asset_id}{original.suffix}"
        path.parent.mkdir(exist_ok=True)
        path.unlink(missing_ok=True)
        os.link(received, path)
        os.utime(path)
    except OSError as exc:
        # Some file systems know no second names. Then it is loaded from the drive.
        logger.info("fresh: asset=%s is not kept: %s", asset_id, exc)


def find(storage: PosixStorage, asset: models.Asset, original: Path) -> Path:
    """The copy on this disk, or else the original."""
    path = _folder(storage) / f"{asset.id}{original.suffix}"
    try:
        # Otherwise the original was changed after that.
        if path.stat().st_size == asset.size_bytes:
            return path
    except OSError:
        pass
    return original


async def _needed(db: AsyncSession, ids: list[UUID]) -> set[UUID]:
    asset, status = models.Asset, models.AssetStatus
    rows = await db.scalars(
        select(asset.id).where(
            asset.id.in_(ids),
            asset.developed.is_(False)
            | asset.status.in_([status.QUEUED, status.PROCESSING]),
        ),
        execution_options={"include_deleted": True},
    )
    return set(rows)


def _by_age(folder: Path) -> list[tuple[float, Path]]:
    files = []
    try:
        for entry in os.scandir(folder):
            files.append((entry.stat().st_mtime, Path(entry.path)))
    except FileNotFoundError:
        pass
    return sorted(files)


def _id_of(path: Path) -> UUID | None:
    try:
        return UUID(path.stem)
    except ValueError:
        return None


async def tidy() -> None:
    """Remove what is developed, too old, or in the way of other files."""
    storage = PosixStorage.from_env()
    files = await asyncio.to_thread(_by_age, _folder(storage))
    if not files:
        return
    ids = [found for _, path in files if (found := _id_of(path))]
    needed: set[UUID] = set()
    async with SessionLocal() as db:
        for start in range(0, len(ids), _AT_ONCE):
            needed |= await _needed(db, ids[start : start + _AT_ONCE])
        lease = models.Lease
        # Somebody may be about to open it.
        in_work = set(
            await db.scalars(
                select(lease.subject_id).where(lease.kind == helpers.DEVELOP)
            )
        )

    def remove() -> None:
        oldest = time.time() - _LONGEST_SECONDS
        for changed, path in files:
            asset_id = _id_of(path)
            if asset_id in in_work:
                continue
            if asset_id not in needed or changed < oldest or not _has_room(storage):
                path.unlink(missing_ok=True)

    await asyncio.to_thread(remove)


async def tidy_forever() -> None:
    while True:
        try:
            await tidy()
        except Exception:
            logger.exception("fresh: next attempt follows")
        await asyncio.sleep(TIDY_SECONDS)
