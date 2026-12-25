"""Previews after a restore. A backup does not have them, as the originals have all."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable
from pathlib import Path
from uuid import UUID

import arciva_imaging
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner
from ..db import SessionLocal
from ..originals import OriginalAtHome
from ..storage import PosixStorage
from . import home_files, modern_photos, videos
from .app_settings import get_app_setting, set_app_setting
from .derivatives import (
    DERIVATIVE_SIZES,
    RAW_PREVIEW_VARIANT,
    find_preview,
    store_derivative,
)
from .raw_reader import RawReaderService

logger = logging.getLogger("arciva.previews")

#: Setting that a restore leaves for the worker.
WANTED = "previews_lost"
_PAUSE_SECONDS = 5


async def _pictures(asset: models.Asset, source: Path) -> tuple[bytes | Path, bool]:
    """What the sizes are made from, and whether it is kept as well."""
    if videos.supports(source):
        return await asyncio.to_thread(videos.picture, source), True
    if modern_photos.supports(source):
        return await asyncio.to_thread(modern_photos.to_jpeg, source), True
    reader = RawReaderService()
    if not reader.supports(source):
        return source, False
    # Shown until the photo is developed again, by this server or a helper.
    asset.developed = False
    result = await asyncio.to_thread(reader.read, source)
    if not result.preview_bytes:
        raise ValueError("no picture of the camera")
    return result.preview_bytes, True


async def make_again(
    db: AsyncSession, asset: models.Asset, storage: PosixStorage
) -> bool:
    """False if they are there. Raises OSError or ValueError."""
    if await asyncio.to_thread(find_preview, asset, storage):
        return False
    source = await home_files.bring(storage, asset.storage_uri)
    if source is None or not source.is_file():
        return False
    pictures, whole = await _pictures(asset, source)
    turn = asset.turn or 0
    width, height, _, images = await asyncio.to_thread(
        arciva_imaging.process_photo,
        str(pictures) if isinstance(pictures, Path) else pictures,
        list(DERIVATIVE_SIZES.values()),
        turn,
    )
    files = dict(zip(DERIVATIVE_SIZES, images))
    if whole:
        files[RAW_PREVIEW_VARIANT] = (pictures, width, height)
    for variant, (data, *size) in files.items():
        await store_derivative(
            db,
            asset,
            storage,
            sha256=asset.sha256,
            variant=variant,
            data=data,
            size=tuple(size),
        )
    return True


async def _photos() -> list[UUID]:
    """The newest first, as somebody looks at those."""
    asset = models.Asset
    query = (
        select(asset.id)
        .where(asset.status == models.AssetStatus.READY, asset.sha256.is_not(None))
        .order_by(asset.taken_at.desc().nulls_last(), asset.id)
    )
    async with SessionLocal() as db:
        rows = await db.scalars(query, execution_options={"include_deleted": True})
        return list(rows)


async def _one(asset_id: UUID) -> bool:
    storage = PosixStorage.from_env()
    async with SessionLocal() as db:
        asset = await db.get(
            models.Asset, asset_id, execution_options={"include_deleted": True}
        )
        if asset is None:
            return False
        try:
            with photo_owner.photos_of(asset.user_id):
                made = await make_again(db, asset, storage)
        except ValueError as exc:
            # A RAW photo without a picture of the camera is still developed later.
            logger.warning("lost_previews: asset=%s failed: %s", asset_id, exc)
            made = False
        await db.commit()
        return made


async def make_all_again(is_quiet: Callable[[], bool]) -> None:
    """Runs once beside the jobs of the worker, if a restore asks for it."""
    async with SessionLocal() as db:
        if not await get_app_setting(db, WANTED):
            return
    made = 0
    for asset_id in await _photos():
        while True:
            while not is_quiet():
                await asyncio.sleep(_PAUSE_SECONDS)
            try:
                made += await _one(asset_id)
                break
            except OSError as exc:
                storage = PosixStorage.from_env()
                try:
                    await asyncio.to_thread(storage.location.check_now)
                    if isinstance(exc, OriginalAtHome):
                        raise exc
                except OSError:
                    # The drive is gone, so this photo comes again.
                    await asyncio.sleep(_PAUSE_SECONDS)
                    continue
                logger.warning("lost_previews: asset=%s failed: %s", asset_id, exc)
                break
            except Exception:
                logger.exception("lost_previews: asset=%s failed", asset_id)
                break
    async with SessionLocal() as db:
        await set_app_setting(db, WANTED, False)
        await db.commit()
    logger.info("lost_previews: made=%s", made)
