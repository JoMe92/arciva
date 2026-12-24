"""Develops RAW photos that were shown with the picture of the camera so far.

Developing takes seconds and all processor cores. After an event with a thousand RAW
photos, nobody should have to wait for that before looking at them.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import NamedTuple
from uuid import UUID

import arciva_imaging
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal
from ..decoding import pool
from ..originals import LocationState, OriginalsUnavailable
from ..storage import PosixStorage
from .dedup import adopt_duplicate_asset
from .derivatives import (
    DERIVATIVE_SIZES,
    RAW_PREVIEW_VARIANT,
    find_whole,
    remove_camera_images,
    store_derivative,
)
from .metadata_states import changed_states
from .raw_reader import RawReaderService

logger = logging.getLogger("arciva.development")

POLL_SECONDS = 2
# Seen when a photo is magnified, and the source for the smaller sizes.
DEVELOPED_QUALITY = 92

# One thread, which gives way to imports and requests.
_thread = ThreadPoolExecutor(1, "develop", initializer=pool.work_in_background)


class _Developed(NamedTuple):
    width: int
    height: int
    pixel_hash: str
    whole: tuple[bytes, int, int]
    smaller: list[tuple[bytes, int, int]]


def _develop(
    source: Path, picture: Path | None, turn: int, storage: PosixStorage
) -> _Developed:
    sizes = list(DERIVATIVE_SIZES.values())
    if developed := RawReaderService().develop(source):
        *photo, (whole, *smaller) = arciva_imaging.process_photo(
            developed, sizes, turn, DEVELOPED_QUALITY
        )
        return _Developed(*photo, whole, smaller)
    # A drive that is gone looks like a file that cannot be read.
    storage.location.check_now()
    if picture is None:
        raise ValueError("cannot be developed and has no picture")
    # Nothing better will come than what the camera made.
    data = picture.read_bytes()
    width, height, pixel_hash, smaller = arciva_imaging.process_photo(
        data, sizes, turn, None
    )
    size = (height, width) if turn % 2 else (width, height)
    return _Developed(width, height, pixel_hash, (data, *size), smaller)


async def _is_touched(db: AsyncSession, asset: models.Asset) -> bool:
    """What the user has already done to a photo must not disappear with it."""
    if asset.trashed_at or asset.texts or await changed_states(db, [asset.id]):
        return True
    version = await db.scalar(
        select(models.EditVersion.id)
        .join(models.ProjectAsset, models.ProjectAsset.id == models.EditVersion.link_id)
        .where(models.ProjectAsset.asset_id == asset.id)
        .limit(1),
        execution_options={"include_deleted": True},
    )
    return version is not None


async def _merge_into_same(
    db: AsyncSession, asset: models.Asset, pixel_hash: str, storage: PosixStorage
) -> bool:
    """Whether the account had this photo before, in a file with other metadata."""
    same = await db.scalar(
        select(models.Asset)
        .where(
            models.Asset.user_id == asset.user_id,
            models.Asset.pixel_format == asset.pixel_format,
            models.Asset.pixel_hash == pixel_hash,
            models.Asset.id != asset.id,
        )
        .limit(1),
        execution_options={"include_deleted": True},
    )
    if same is None or await _is_touched(db, asset):
        return False
    await adopt_duplicate_asset(
        db, duplicate_asset=asset, existing_asset=same, storage=storage
    )
    return True


async def _store(asset_id: UUID, turn: int, photo: _Developed) -> None:
    storage = PosixStorage.from_env()
    async with SessionLocal() as db:
        asset = await db.get(
            models.Asset, asset_id, execution_options={"include_deleted": True}
        )
        if asset is None:
            return
        if await _merge_into_same(db, asset, photo.pixel_hash, storage):
            return
        # First, so that nobody turns the photo while its files are written. If that
        # has happened already, its turn comes again.
        result = await db.execute(
            update(models.Asset)
            .where(
                models.Asset.id == asset_id,
                models.Asset.developed.is_(False),
                func.coalesce(models.Asset.turn, 0) == turn,
            )
            .values(
                developed=None,
                width=photo.width,
                height=photo.height,
                pixel_hash=photo.pixel_hash,
            )
            .execution_options(synchronize_session=False)
        )
        if not result.rowcount:
            await db.rollback()
            return
        await db.refresh(asset)
        files = {RAW_PREVIEW_VARIANT: photo.whole}
        files.update(zip(DERIVATIVE_SIZES, photo.smaller))
        for variant, (data, width, height) in files.items():
            await store_derivative(
                db,
                asset,
                storage,
                sha256=asset.sha256,
                variant=variant,
                data=data,
                size=(width, height),
            )
        await db.commit()
        await asyncio.to_thread(remove_camera_images, asset.sha256, storage)
    logger.info("developed asset=%s", asset_id)


async def develop_next(failed: set[UUID]) -> bool:
    """Develop the photo that waits longest. Returns whether there was one."""
    storage = PosixStorage.from_env()
    if await asyncio.to_thread(storage.location.state) != LocationState.CONNECTED:
        return False
    async with SessionLocal() as db:
        asset = await db.scalar(
            select(models.Asset)
            .where(
                models.Asset.developed.is_(False),
                models.Asset.status == models.AssetStatus.READY,
                models.Asset.id.not_in(failed),
            )
            .order_by(models.Asset.completed_at)
            .limit(1),
            # Those in the trash too, so that a restored photo is ready.
            execution_options={"include_deleted": True},
        )
    if asset is None:
        return False
    turn = asset.turn or 0
    try:
        photo = await asyncio.get_running_loop().run_in_executor(
            _thread,
            _develop,
            storage.path_from_key(asset.storage_uri or ""),
            find_whole(asset, storage),
            turn,
            storage,
        )
        await _store(asset.id, turn, photo)
    except OriginalsUnavailable:
        logger.info("develop_next: asset=%s waits for the originals", asset.id)
        return False
    except Exception:
        # It stays the way it is, until the next start.
        logger.exception("develop_next: asset=%s failed", asset.id)
        failed.add(asset.id)
    return True


async def develop_forever(is_quiet: Callable[[], bool]) -> None:
    """Runs beside the jobs of the worker, whenever no photo is imported."""
    failed: set[UUID] = set()
    while True:
        busy = False
        try:
            busy = is_quiet() and await develop_next(failed)
        except Exception:
            logger.exception("develop_forever: next attempt follows")
        if not busy:
            await asyncio.sleep(POLL_SECONDS)
