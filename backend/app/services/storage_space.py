"""How full the disk with the photos is, and how many more photos fit on it."""

from __future__ import annotations

import asyncio
import os
import shutil
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..deps import get_settings
from ..storage import PosixStorage

#: Stays free, so that the server goes on working.
RESERVED_BYTES = 1024**3
#: The next photos are probably like the latest ones, from the same camera.
_LATEST = 200


#: How much arrives until the free space is looked up again.
_LOOK_AFTER = 32 * 1024 * 1024


class Room:
    """What an account may still store. Raises an error when it is used up.

    The disk is asked again and again, because other uploads run at the same time.
    """

    def __init__(self, folder: Path, account_bytes: int | None) -> None:
        self._folder = folder
        self._account_bytes = account_bytes
        self._taken = 0
        self._looked_at = 0
        self.check(0)

    def check(self, size: int) -> None:
        """Whether this many bytes fit in addition to those that were taken."""
        if self._account_bytes is not None:
            if self._taken + size > self._account_bytes:
                raise HTTPException(
                    507, "The space for this account is used up. Empty the trash first."
                )
        if shutil.disk_usage(self._folder).free < RESERVED_BYTES + size:
            raise HTTPException(507, "The server has too little free space.")

    def take(self, size: int) -> None:
        self._taken += size
        over = self._account_bytes is not None and self._taken > self._account_bytes
        if over or self._taken - self._looked_at >= _LOOK_AFTER:
            self._looked_at = self._taken
            self.check(0)


async def room_for(
    db: AsyncSession, user_id: UUID, *, without: UUID | None = None
) -> Room:
    """``without`` is a photo whose size does not count, as it is about to arrive."""
    limit = get_settings().max_storage_gb_per_account
    left = None
    if limit > 0:
        query = select(func.coalesce(func.sum(models.Asset.size_bytes), 0)).where(
            models.Asset.user_id == user_id
        )
        if without:
            query = query.where(models.Asset.id != without)
        # Photos in the trash need space, too.
        used = await db.scalar(query, execution_options={"include_deleted": True})
        music = await db.scalar(
            select(func.sum(models.Sound.size_bytes)).where(
                models.Sound.user_id == user_id
            )
        )
        left = int(limit * 1024**3) - int(used or 0) - int(music or 0)
    return Room(PosixStorage.from_env().uploads, left)


def _derivative_bytes(storage: PosixStorage, checksums: list[str]) -> int:
    size = 0
    for checksum in checksums:
        try:
            with os.scandir(storage.derivatives / checksum) as files:
                size += sum(file.stat().st_size for file in files)
        except OSError:
            # None yet, or replaced at this moment.
            continue
    return size


def _rounded_down(number: int) -> int:
    """Two digits. More would promise an accuracy that an estimate does not have."""
    step = 10 ** max(len(str(number)) - 2, 0)
    return number // step * step


async def measure_space(db: AsyncSession, user_id: UUID) -> schemas.StorageSpace:
    """Raises OSError if the disk cannot be read."""
    storage = PosixStorage.from_env()
    latest = (
        await db.execute(
            select(models.Asset.sha256, models.Asset.size_bytes)
            .where(
                models.Asset.user_id == user_id,
                models.Asset.status == models.AssetStatus.READY,
                models.Asset.sha256.is_not(None),
            )
            .order_by(models.Asset.created_at.desc())
            .limit(_LATEST)
        )
    ).all()
    # Without its drive, the folder would show the disk of the server.
    storage.location.check()
    disk = await asyncio.to_thread(shutil.disk_usage, storage.originals)
    photo_bytes = photos_left = None
    if latest:
        checksums = [checksum for checksum, _ in latest]
        derivatives = await asyncio.to_thread(_derivative_bytes, storage, checksums)
        originals = sum(size for _, size in latest)
        photo_bytes = max((originals + derivatives) // len(latest), 1)
        room = max(disk.free - RESERVED_BYTES, 0)
        if storage.originals_chosen:
            # The previews are on another disk, which can be full first.
            local = await asyncio.to_thread(shutil.disk_usage, storage.derivatives)
            left = min(
                room * len(latest) // max(originals, 1),
                max(local.free - RESERVED_BYTES, 0)
                * len(latest)
                // max(derivatives, 1),
            )
        else:
            left = room // photo_bytes
        photos_left = _rounded_down(left)
    return schemas.StorageSpace(
        total_bytes=disk.total,
        # Some systems keep a part for themselves, which nobody else can use either.
        used_bytes=disk.total - disk.free,
        free_bytes=disk.free,
        photo_bytes=photo_bytes,
        photos_left=photos_left,
    )
