"""Photos that somebody has copied to the storage at home.

It reads them there, and sends previews and data. The server decides whether a photo is
new and where its file goes. Nothing is stored twice: after an interruption, the storage
asks again, and hears that the photo is known.
"""

from __future__ import annotations

import asyncio
import json
import logging
import shutil
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID

from fastapi import HTTPException
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..constants import PHOTO_EXTENSIONS, RAW_EXTENSIONS
from ..deps import get_settings
from ..storage import PosixStorage
from ..utils.assets import detect_asset_format
from . import (
    home_files,
    home_orders,
    identity,
    original_places,
    photo_analysis,
    photo_scan,
)
from .accounts import find_owner
from .dedup import content_keys, find_content_key
from .derivatives import DERIVATIVE_SIZES, store_derivative
from .folders import remember_folder
from .moving.arrival import bring_over
from .pairing import pair_photos
from .photo_index import index_photo
from .storage_space import room_for

logger = logging.getLogger("arciva.home")

#: A JPEG of 2048 pixels that is hard to pack.
MOST_PICTURE_BYTES = 12 * 1024 * 1024
MOST_READING_BYTES = 4 * 1024 * 1024
_FORGET_SECONDS = 24 * 3600
_INCLUDE_DELETED = {"include_deleted": True}


class NotTaken(Exception):
    """Says why, for whoever copied the photo there."""


def _folder(storage: PosixStorage, sha256: str) -> Path:
    # Checked by the schema, so it is no path.
    return home_files.arriving(storage) / f"in-{sha256}"


def forget_old(storage: PosixStorage) -> None:
    """What nobody has gone on with: pictures of imports, and files of orders whose
    end was not heard. The last ones grow or are asked for while they are used."""
    arriving = home_files.arriving(storage)
    if not arriving.is_dir():
        # Nobody has connected a storage yet.
        return
    for path in arriving.iterdir():
        if path.suffix in (".part", ".xmp"):
            if time.time() - path.stat().st_mtime > 4 * home_orders.LIFETIME:
                path.unlink(missing_ok=True)
    for folder in arriving.glob("in-*"):
        if time.time() - folder.stat().st_mtime > _FORGET_SECONDS:
            shutil.rmtree(folder, ignore_errors=True)


def picture_place(sha256: str, name: str) -> Path:
    if name not in DERIVATIVE_SIZES:
        raise NotTaken("There is no such picture.")
    folder = _folder(PosixStorage.from_env(), sha256)
    folder.mkdir(parents=True, exist_ok=True)
    return folder / name


async def _account(db: AsyncSession, folder: str) -> models.User:
    if not folder:
        user = await find_owner(db)
    else:
        user = await db.scalar(
            select(models.User).where(models.User.originals_folder == folder)
        )
    if user is None or user.locked_at:
        raise NotTaken("No account has this folder.")
    return user


async def _back_from_trash(db: AsyncSession, asset: models.Asset) -> None:
    # Somebody who imports a photo from the trash wants it back.
    if asset.trashed_at:
        asset.trashed_at = None
        await db.commit()
        await pair_photos(db, [asset.id])


def signed(
    agent_id: UUID, photo: schemas.IncomingPhoto, answer: schemas.IncomingAnswer
) -> schemas.SignedAnswer:
    """Like an order, as it moves a file at home."""
    text = json.dumps(
        {
            "agent": str(agent_id),
            "photo": photo.sha256,
            "until": int(time.time() + home_orders.LIFETIME),
            **answer.model_dump(),
        }
    )
    secret = get_settings().secret_key
    return schemas.SignedAnswer(
        answer=text, signature=identity.sign_text(secret, "incoming", text)
    )


def _is_placed_now(agent: models.StorageAgent, asset: models.Asset) -> None:
    """Until the storage says so, nobody asks whether the file is there."""
    home_orders.book.postpone(agent.id, asset.id, home_orders.PLACING_SECONDS)


async def _known(
    db: AsyncSession, agent: models.StorageAgent, asset: models.Asset
) -> schemas.IncomingAnswer:
    await _back_from_trash(db, asset)
    if not original_places.is_arranged(asset.storage_uri):
        return schemas.IncomingAnswer(state="known")
    copy = await db.get(models.HomeCopy, (agent.id, asset.id))
    if copy is None or copy.problem == "missing":
        _is_placed_now(agent, asset)
        return schemas.IncomingAnswer(state="take", key=asset.storage_uri)
    return schemas.IncomingAnswer(state="known", key=copy.key)


async def _same_pixels(db: AsyncSession, asset: models.Asset) -> models.Asset | None:
    if not asset.pixel_hash:
        return None
    other = models.Asset
    return await db.scalar(
        select(other)
        .where(
            other.user_id == asset.user_id,
            other.pixel_format == asset.pixel_format,
            other.pixel_hash == asset.pixel_hash,
        )
        .limit(1),
        execution_options=_INCLUDE_DELETED,
    )


def _read_pictures(folder: Path) -> list[tuple[str, bytes, tuple[int, int]]]:
    """Checked, although they come from the owner's own computer."""
    found = []
    for name, side in DERIVATIVE_SIZES.items():
        try:
            with Image.open(folder / name, formats=["JPEG"]) as image:
                size = image.size
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
            raise NotTaken("A picture is missing or damaged.") from exc
        if max(size) > side:
            raise NotTaken("A picture has the wrong size.")
        found.append((name, (folder / name).read_bytes(), size))
    return found


async def look_at(
    db: AsyncSession, agent: models.StorageAgent, photo: schemas.IncomingPhoto
) -> schemas.IncomingAnswer:
    """Whether it is new. Takes it if its reading is there. Raises `NotTaken`."""
    storage = PosixStorage.from_env()
    if not agent.is_main:
        raise NotTaken("Only the main storage takes new photos.")
    if Path(photo.name).suffix.lower() not in PHOTO_EXTENSIONS:
        raise NotTaken("This is no photo that Arciva knows.")
    user = await _account(db, photo.account)
    asset = models.Asset(
        user_id=user.id,
        original_filename=photo.name,
        mime="application/octet-stream",
        size_bytes=photo.size,
        format=detect_asset_format(photo.name, None) or "UNKNOWN",
        status=models.AssetStatus.PROCESSING,
    )
    key, same = await find_content_key(db, asset, photo.sha256)
    if same:
        return await _known(db, agent, same)
    try:
        (await room_for(db, user.id)).check(0)
    except HTTPException as exc:
        raise NotTaken(str(exc.detail)) from exc
    if photo.reading is None:
        return schemas.IncomingAnswer(state="new")
    return await _take(db, agent, storage, asset, key, photo, photo.reading)


async def _take(
    db: AsyncSession,
    agent: models.StorageAgent,
    storage: PosixStorage,
    asset: models.Asset,
    sha256: str,
    photo: schemas.IncomingPhoto,
    reading: schemas.PhotoReading,
) -> schemas.IncomingAnswer:
    if len(json.dumps(reading.metadata)) > MOST_READING_BYTES:
        raise NotTaken("The data of this photo is too large.")
    asset.pixel_format = asset.format
    # RAW files with the same picture of the camera can be different photos, and the second
    # one would not come into the library.
    if Path(photo.name).suffix.lower() not in RAW_EXTENSIONS or reading.developed:
        asset.pixel_hash = reading.pixel_hash
    if same := await _same_pixels(db, asset):
        # Another file with the same picture, so it has no place of its own.
        await _back_from_trash(db, same)
        return schemas.IncomingAnswer(state="known")
    folder = _folder(storage, photo.sha256)
    pictures = []
    if "DERIVATIVES_FAILED" not in reading.warnings:
        pictures = await asyncio.to_thread(_read_pictures, folder)
    asset.width, asset.height = reading.width, reading.height
    asset.taken_at = reading.taken_at
    asset.metadata_json = reading.metadata
    asset.metadata_warnings = "\n".join(reading.warnings) or None
    asset.reference_count = 1
    async with original_places.choosing():
        db.add(asset)
        await db.flush()
        if known := remember_folder(asset, photo.folder or None):
            db.add(known)
        # From here on, it is found again after an interruption.
        asset.sha256 = sha256
        for name, data, size in pictures:
            await store_derivative(
                db, asset, storage, sha256=sha256, variant=name, data=data, size=size
            )
        key = await original_places.choose_place(db, storage, asset, reading.taken_at)
    place = storage.place_of(key)
    await asyncio.to_thread(
        home_files.write_note, place, asset.id, photo.size, photo.sha256
    )
    # The note reserves the name from now on, and not the empty file.
    if await asyncio.to_thread(lambda: place.is_file() and not place.stat().st_size):
        await asyncio.to_thread(place.unlink)
    _is_placed_now(agent, asset)
    asset.status = models.AssetStatus.READY
    asset.completed_at = datetime.now(timezone.utc)
    index_photo(asset)
    await db.commit()
    await asyncio.to_thread(shutil.rmtree, folder, True)
    logger.info("home: asset=%s was read at home", asset.id)
    await bring_over(db, asset, storage, is_new=True)
    # In the projects that another app had the photo in.
    await pair_photos(db, [asset.id])
    try:
        await photo_analysis.queue_imported(db, asset)
        await photo_scan.queue_imported(db, asset)
    except Exception:
        # The photo itself is imported.
        logger.exception("home: asset=%s not queued", asset.id)
        await db.rollback()
    return schemas.IncomingAnswer(state="take", key=key)


async def stored(
    db: AsyncSession, agent: models.StorageAgent, body: schemas.IncomingStored
) -> None:
    """The file has its place at home. Raises `NotTaken` if it is another one."""
    asset = await db.scalar(
        select(models.Asset).where(models.Asset.storage_uri == body.key),
        execution_options=_INCLUDE_DELETED,
    )
    if asset is None or not original_places.is_arranged(body.key):
        raise NotTaken("No photo has this place.")
    if asset.sha256 not in content_keys(body.sha256, asset.user_id):
        raise NotTaken("This is another file.")
    await home_orders.note_stored(db, agent, asset.id, body.key, body.size, body.sha256)
    home_orders.book.later.pop((agent.id, asset.id), None)
    # It may have been there before, in the trash or waiting for its file.
    logger.info("home: asset=%s has its place", asset.id)
