"""Develops RAW photos that were shown with the picture of the camera so far.

Developing takes seconds and all processor cores. After an event with a thousand RAW
photos, nobody should have to wait for that before looking at them. Another computer
can do it as well, see `helpers.py`.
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
from sqlalchemy import Select, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner
from ..db import SessionLocal
from ..decoding import pool
from ..originals import LocationState, OriginalsUnavailable
from ..resources import DEVELOPED_AT_ONCE
from ..storage import PosixStorage
from . import fresh_originals, helpers, home_files, leases
from .dedup import adopt_duplicate_asset
from .derivatives import (
    DERIVATIVE_SIZES,
    RAW_PREVIEW_VARIANT,
    find_whole,
    remove_camera_images,
    store_derivative,
)
from .leases import Held
from .metadata_states import changed_states
from .raw_reader import RawReaderService

logger = logging.getLogger("arciva.development")

POLL_SECONDS = 2
# Seen when a photo is magnified, and the source for the smaller sizes.
DEVELOPED_QUALITY = 92

# They give way to imports and requests.
_threads = ThreadPoolExecutor(
    DEVELOPED_AT_ONCE, "develop", initializer=pool.work_in_background
)


class Developed(NamedTuple):
    width: int
    height: int
    #: None if the pixels are only those of the picture of the camera.
    pixel_hash: str | None
    whole: tuple[bytes, int, int]
    smaller: list[tuple[bytes, int, int]]


def develop_file(
    source: Path,
    picture: Path | None,
    turn: int,
    check: Callable[[], None] = lambda: None,
) -> Developed:
    """Only calculates, so it does not matter on which computer.

    `check` raises if the file cannot be read because its drive is gone.
    """
    sizes = list(DERIVATIVE_SIZES.values())
    if developed := RawReaderService().develop(source):
        *photo, (whole, *smaller) = arciva_imaging.process_photo(
            developed, sizes, turn, DEVELOPED_QUALITY
        )
        return Developed(*photo, whole, smaller)
    # A drive that is gone looks like a file that cannot be read.
    check()
    if picture is None:
        raise ValueError("cannot be developed and has no picture")
    # Nothing better will come than what the camera made. Another photo can have the same
    # picture, so its fingerprint does not count.
    data = picture.read_bytes()
    width, height, _, smaller = arciva_imaging.process_photo(data, sizes, turn, None)
    size = (height, width) if turn % 2 else (width, height)
    return Developed(width, height, None, (data, *size), smaller)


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


async def store(held: Held, turn: int, photo: Developed) -> bool:
    """False if somebody else has this work by now. The result is then lost."""
    storage = PosixStorage.from_env()
    asset_id = held.subject_id
    async with SessionLocal() as db:
        if not await leases.finish(db, held):
            await db.rollback()
            return False
        asset = await db.get(
            models.Asset, asset_id, execution_options={"include_deleted": True}
        )
        if asset is None:
            await db.commit()
            return True
        # A merge deletes an original, so the word of a helper does not count for it, now
        # or for later photos.
        pixel_hash = None if held.helper_id else photo.pixel_hash
        if pixel_hash and await _merge_into_same(db, asset, pixel_hash, storage):
            return True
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
                pixel_hash=pixel_hash,
            )
            .execution_options(synchronize_session=False)
        )
        if not result.rowcount:
            await db.commit()
            return True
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
    return True


def waiting() -> Select[tuple[UUID]]:
    """Those in the trash too, so that a restored photo is ready."""
    return (
        select(models.Asset.id)
        .where(
            models.Asset.developed.is_(False),
            models.Asset.status == models.AssetStatus.READY,
        )
        .order_by(models.Asset.completed_at)
    )


class Source(NamedTuple):
    original: Path
    #: What the camera made, for photos that cannot be developed.
    picture: Path | None
    turn: int
    user_id: UUID


async def source_of(
    db: AsyncSession, asset_id: UUID, seconds: float = home_files.WAIT_SECONDS
) -> Source | None:
    """Raises OriginalsUnavailable."""
    storage = PosixStorage.from_env()
    asset = await db.get(
        models.Asset, asset_id, execution_options={"include_deleted": True}
    )
    if asset is None:
        return None
    original = await home_files.bring(
        storage, asset.storage_uri, seconds=seconds, also_empty=True
    )
    return Source(
        await asyncio.to_thread(fresh_originals.find, storage, asset, original),
        find_whole(asset, storage),
        asset.turn or 0,
        asset.user_id,
    )


async def originals_are_there() -> bool:
    location = PosixStorage.from_env().location
    return await asyncio.to_thread(location.state) == LocationState.CONNECTED


async def develop_next() -> bool:
    """Develop the photo that waits longest. Returns whether there was one."""
    if not await originals_are_there():
        return False
    async with SessionLocal() as db:
        held = await leases.take(
            db,
            helpers.DEVELOP,
            waiting,
            models.Asset.id,
            only_troubled=await helpers.leaves_to_helpers(db, helpers.DEVELOP),
        )
        source = await source_of(db, held.subject_id) if held else None
    if held is None:
        return False
    storage = PosixStorage.from_env()
    try:
        if source is None:
            raise ValueError("the photo is gone")
        async with leases.kept(held):
            with photo_owner.photos_of(source.user_id):
                photo = await asyncio.get_running_loop().run_in_executor(
                    _threads,
                    photo_owner.for_thread(develop_file),
                    *source[:3],
                    storage.location.check_now,
                )
            await store(held, source.turn, photo)
    except OriginalsUnavailable:
        logger.info("develop_next: asset=%s waits for the originals", held.subject_id)
        async with SessionLocal() as db:
            await leases.give_back(db, held)
        return False
    except Exception as exc:
        # It stays the way it is, until the next start or until somebody asks for it.
        logger.exception("develop_next: asset=%s failed", held.subject_id)
        async with SessionLocal() as db:
            await leases.fail(db, held, type(exc).__name__)
    return True


async def develop_forever(is_quiet: Callable[[], bool]) -> None:
    """Runs beside the jobs of the worker, whenever no photo is imported."""
    async with asyncio.TaskGroup() as group:
        for _ in range(DEVELOPED_AT_ONCE):
            group.create_task(_develop_one_by_one(is_quiet))


async def _develop_one_by_one(is_quiet: Callable[[], bool]) -> None:
    while True:
        busy = False
        try:
            busy = is_quiet() and await develop_next()
        except Exception:
            logger.exception("develop_forever: next attempt follows")
        if not busy:
            await asyncio.sleep(POLL_SECONDS)
