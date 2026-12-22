"""Image files that are generated from a photo, and the URLs that serve them."""

from __future__ import annotations

import asyncio
import os
import uuid
from pathlib import Path

import arciva_imaging
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..storage import PosixStorage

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


def _versioned(url: str, sha256: str, variant: str) -> str:
    """Name the content in the URL, so browsers may cache it forever."""
    return f"{url}?v={sha256[:16]}-{variant}"


def thumb_url(asset: models.Asset, storage: PosixStorage) -> str | None:
    if asset.sha256 and storage.find_derivative(asset.sha256, THUMB_VARIANT, "jpg"):
        return _versioned(
            f"/v1/assets/{asset.id}/thumbs/256", asset.sha256, THUMB_VARIANT
        )
    return None


def _derivative_url(
    asset: models.Asset, storage: PosixStorage, variant: str
) -> str | None:
    if asset.sha256 and storage.find_derivative(asset.sha256, variant, "jpg"):
        url = f"/v1/assets/{asset.id}/derivatives/{variant}"
        return _versioned(url, asset.sha256, variant)
    return None


def medium_url(asset: models.Asset, storage: PosixStorage) -> str | None:
    """Grid image for tiles on phones, which have two or three pixels per point."""
    return _derivative_url(asset, storage, MEDIUM_VARIANT)


def grid_url(asset: models.Asset, storage: PosixStorage) -> str | None:
    """Sharp grid image for large tiles and high-density screens."""
    return _derivative_url(asset, storage, GRID_VARIANT)


def find_preview(sha256: str, storage: PosixStorage) -> tuple[str, Path] | None:
    for variant in PREVIEW_VARIANTS:
        path = storage.find_derivative(sha256, variant, "jpg")
        if path:
            return variant, path
    return None


def preview_url(asset: models.Asset, storage: PosixStorage) -> str | None:
    preview = find_preview(asset.sha256, storage) if asset.sha256 else None
    if not preview:
        return None
    return _versioned(f"/v1/assets/{asset.id}/preview", asset.sha256, preview[0])


def _replace_file(path: Path, data: bytes) -> None:
    """Write a file so that readers never see it half-written."""
    partial = path.with_name(f"{path.stem}.{uuid.uuid4().hex}.tmp")
    try:
        partial.write_bytes(data)
        os.replace(partial, path)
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
    path = storage.derivative_path(sha256, variant, "jpg")
    await asyncio.to_thread(_replace_file, path, data)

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


async def create_missing_derivatives(
    db: AsyncSession, asset: models.Asset, storage: PosixStorage
) -> bool:
    """Create the sizes that did not exist when a photo was imported."""
    if not asset.sha256:
        return False
    missing = [
        variant
        for variant in BACKFILLED_VARIANTS
        if not storage.find_derivative(asset.sha256, variant, "jpg")
    ]
    if not missing:
        return False
    source = None
    if LARGE_PREVIEW_VARIANT not in missing:
        # Much faster to read than the original.
        source = storage.find_derivative(asset.sha256, LARGE_PREVIEW_VARIANT, "jpg")
    if source is None:
        source = storage.find_derivative(asset.sha256, RAW_PREVIEW_VARIANT, "jpg")
    if source is None:
        source = storage.path_from_key(asset.storage_uri)
    if source is None or not source.exists():
        return False
    _, _, _, images = await asyncio.to_thread(
        arciva_imaging.process_photo,
        str(source),
        [DERIVATIVE_SIZES[variant] for variant in missing],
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
