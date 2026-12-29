"""Image files that are generated from a photo, and the URLs that serve them."""

from __future__ import annotations

import asyncio
import uuid
from io import BytesIO
from pathlib import Path
from typing import Iterable, NamedTuple

import arciva_imaging
from PIL import Image
from sqlalchemy import select
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..files import replace_patiently
from ..originals import OriginalAtHome
from ..storage import PosixStorage, has_content
from . import home_files, modern_photos, placeholders, render_slots, videos
from .raw_reader import RawReaderService

THUMB_VARIANT = "thumb_256"
MEDIUM_VARIANT = "thumb_512"
GRID_VARIANT = "thumb_1024"
RAW_PREVIEW_VARIANT = "preview_raw"
LARGE_PREVIEW_VARIANT = "preview_2048"

# Long edge per generated variant.
DERIVATIVE_SIZES = {
    THUMB_VARIANT: 256,
    MEDIUM_VARIANT: 512,
    GRID_VARIANT: 1024,
    LARGE_PREVIEW_VARIANT: 2048,
}
# Added after the first releases, so older photos may lack them.
BACKFILLED_VARIANTS = (MEDIUM_VARIANT, LARGE_PREVIEW_VARIANT)
# Best choice for the detail view first.
PREVIEW_VARIANTS = (LARGE_PREVIEW_VARIANT, RAW_PREVIEW_VARIANT, GRID_VARIANT)


#: Part of the names of images made from the picture of the camera. Those of the
#: developed photo get other names, so that browsers do not keep the first ones.
CAMERA_MARK = ".camera"


def file_variant(variant: str, turn: int | None, developed: bool | None = None) -> str:
    """Each orientation has its own files, so turning never changes one in use."""
    name = f"{variant}{CAMERA_MARK}" if developed is False else variant
    if not turn or variant == RAW_PREVIEW_VARIANT:
        return name
    return f"{name}.r{turn}"


def _versioned(url: str, sha256: str, variant: str) -> str:
    """Name the content in the URL, so browsers may cache it forever."""
    return f"{url}?v={sha256[:16]}-{variant}"


def _previews(turn: int | None) -> Iterable[str]:
    # The preview of a RAW file is kept as it is, so it only fits an unturned photo.
    return (v for v in PREVIEW_VARIANTS if not turn or v != RAW_PREVIEW_VARIANT)


class DerivativeUrls(NamedTuple):
    # Smallest first: for lists, for phones, and for large tiles or sharp screens.
    thumb_url: str | None = None
    medium_url: str | None = None
    grid_url: str | None = None
    # The best image for the detail view.
    preview_url: str | None = None


def derivative_urls(asset: models.Asset, storage: PosixStorage) -> DerivativeUrls:
    if not asset.sha256:
        return DerivativeUrls()
    names = storage.derivative_names(asset.sha256)
    base = f"/v1/assets/{asset.id}"

    def url(path: str, variant: str) -> str | None:
        name = file_variant(variant, asset.turn, asset.developed)
        if f"{name}.jpg" not in names:
            return None
        return _versioned(f"{base}/{path}", asset.sha256, name)

    return DerivativeUrls(
        url("thumbs/256", THUMB_VARIANT),
        url(f"derivatives/{MEDIUM_VARIANT}", MEDIUM_VARIANT),
        url(f"derivatives/{GRID_VARIANT}", GRID_VARIANT),
        next(filter(None, (url("preview", v) for v in _previews(asset.turn))), None),
    )


class ListedImages(NamedTuple):
    """What `Images` in native/src/list.rs needs for the URLs of `derivative_urls`."""

    roots: list[Path]
    thumb: str = THUMB_VARIANT
    medium: str = MEDIUM_VARIANT
    grid: str = GRID_VARIANT
    previews: tuple[str, ...] = PREVIEW_VARIANTS
    raw_preview: str = RAW_PREVIEW_VARIANT
    camera_mark: str = CAMERA_MARK


def listed_images(storage: PosixStorage) -> ListedImages:
    return ListedImages([storage.derivatives])


def find_file(
    asset: models.Asset, variant: str, storage: PosixStorage
) -> tuple[str, Path] | None:
    """The file for the orientation of a photo and its name in URLs."""
    name = file_variant(variant, asset.turn, asset.developed)
    path = storage.find_derivative(asset.sha256, name, "jpg")
    return (name, path) if path else None


def find_whole(asset: models.Asset, storage: PosixStorage) -> Path | None:
    """The picture with all pixels that was made for a RAW or HEIC photo."""
    # It is not turned, so there is one for all orientations.
    file = find_file(asset, RAW_PREVIEW_VARIANT, storage)
    return file[1] if file else None


def find_preview(asset: models.Asset, storage: PosixStorage) -> tuple[str, Path] | None:
    files = (find_file(asset, v, storage) for v in _previews(asset.turn))
    return next(filter(None, files), None)


def find_full_size(asset: models.Asset, storage: PosixStorage) -> Path | None:
    """All pixels, from a JPEG copy for formats that are slow to read."""
    preview = find_whole(asset, storage)
    name = Path(asset.original_filename)
    if preview or any(
        reader.supports(name) for reader in (RawReaderService(), modern_photos, videos)
    ):
        return preview
    path = storage.path_from_key(asset.storage_uri) if asset.storage_uri else None
    return path if path and has_content(path) else None


async def bring_full_size(asset: models.Asset, storage: PosixStorage) -> Path | None:
    """Like `find_full_size`, also if the original has to come from home.

    That takes a while, so the database must be closed.
    Raises OriginalsUnavailable and OriginalLost."""
    try:
        return find_full_size(asset, storage)
    except OriginalAtHome:
        return await home_files.bring(storage, asset.storage_uri)


def replace_file(path: Path, data: bytes) -> None:
    """Write a file so that readers never see it half-written."""
    partial = path.with_name(f"{path.stem}.{uuid.uuid4().hex}.tmp")
    try:
        partial.write_bytes(data)
        replace_patiently(partial, path)
    finally:
        partial.unlink(missing_ok=True)


async def store_derivative(
    db: AsyncSession,
    asset: models.Asset,
    storage: PosixStorage,
    *,
    sha256: str,
    variant: str,
    data: bytes,
    size: tuple[int, int],
) -> None:
    name = file_variant(variant, asset.turn, asset.developed)
    path = storage.derivative_path(sha256, name, "jpg")
    await asyncio.to_thread(replace_file, path, data)

    # Two jobs may create the same derivative at once, so the row is upserted.
    insert = (
        postgresql.insert if db.bind.dialect.name == "postgresql" else sqlite.insert
    )
    values = {
        "format": "jpg",
        "width": size[0],
        "height": size[1],
        "storage_key": storage.storage_key_for(path),
    }
    await db.execute(
        insert(models.Derivative)
        .values(asset_id=asset.id, variant=variant, **values)
        .on_conflict_do_update(index_elements=["asset_id", "variant"], set_=values)
    )
    if variant == THUMB_VARIANT:
        asset.placeholder = await asyncio.to_thread(placeholders.of_file, data)


async def create_missing_derivatives(
    db: AsyncSession,
    asset: models.Asset,
    storage: PosixStorage,
    variants: Iterable[str] = BACKFILLED_VARIANTS,
) -> bool:
    """Create the sizes that do not exist yet for the orientation of a photo."""
    if not asset.sha256:
        return False
    missing = [v for v in variants if not find_file(asset, v, storage)]
    if not missing:
        return False
    turn = asset.turn or 0
    # Much faster to read than the original.
    large = find_file(asset, LARGE_PREVIEW_VARIANT, storage)
    if large:
        source, turn = large[1], 0
    else:
        source = find_whole(asset, storage)
    if (
        source is None
        and turn
        and RawReaderService().supports(Path(asset.original_filename))
    ):
        # Read at home, so there is no large picture. That of before is good enough.
        source = storage.find_derivative(
            asset.sha256, file_variant(LARGE_PREVIEW_VARIANT, 0, asset.developed), "jpg"
        )
    if source is None and asset.storage_uri:
        source = await home_files.bring(storage, asset.storage_uri)
    if source is None or not source.exists() or videos.supports(source):
        return False
    if modern_photos.supports(source):
        # Imported by a version that could not read it.
        data = await asyncio.to_thread(modern_photos.to_jpeg, source)
        await store_derivative(
            db,
            asset,
            storage,
            sha256=asset.sha256,
            variant=RAW_PREVIEW_VARIANT,
            data=data,
            size=Image.open(BytesIO(data)).size,
        )
        source = storage.derivative_path(asset.sha256, RAW_PREVIEW_VARIANT, "jpg")
    sizes = [DERIVATIVE_SIZES[variant] for variant in missing]
    _, _, _, images = await render_slots.one_photo.run(
        lambda: arciva_imaging.process_photo(str(source), sizes, turn)
    )
    for variant, (data, width, height) in zip(missing, images):
        await store_derivative(
            db,
            asset,
            storage,
            sha256=asset.sha256,
            variant=variant,
            data=data,
            size=(width, height),
        )
    return True


async def use_existing_derivatives(
    db: AsyncSession, asset: models.Asset, storage: PosixStorage, quarters: int
) -> None:
    """Let the records name the files of the orientation a photo was turned to."""
    rows = await db.scalars(
        select(models.Derivative)
        .where(models.Derivative.asset_id == asset.id)
        .execution_options(populate_existing=True)
    )
    for row in rows:
        file = find_file(asset, row.variant, storage)
        key = storage.storage_key_for(file[1]) if file else row.storage_key
        if key == row.storage_key:
            continue
        row.storage_key = key
        if quarters % 2:
            row.width, row.height = row.height, row.width
        if row.variant == THUMB_VARIANT and file:
            asset.placeholder = await asyncio.to_thread(placeholders.of_file, file[1])


def remove_camera_images(sha256: str, storage: PosixStorage) -> None:
    """Delete what was shown until the photo was developed."""
    for path in (storage.derivatives / sha256).glob(f"*{CAMERA_MARK}*"):
        path.unlink(missing_ok=True)
