"""How full the disk with the photos is, and how many more photos fit on it."""

from __future__ import annotations

import asyncio
import os
import shutil
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..storage import PosixStorage

#: Stays free, so that the server goes on working.
RESERVED_BYTES = 1024**3
#: The next photos are probably like the latest ones, from the same camera.
_LATEST = 200


def _derivative_bytes(storage: PosixStorage, checksums: list[str]) -> int:
    size = 0
    for root in storage.derivative_roots:
        for checksum in checksums:
            try:
                with os.scandir(root / checksum) as files:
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
