"""Image files that are generated from a photo, and the URLs that serve them."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path

import arciva_imaging
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..storage import PosixStorage

THUMB_VARIANT = "thumb_256"
GRID_VARIANT = "thumb_1024"
RAW_PREVIEW_VARIANT = "preview_raw"
LARGE_PREVIEW_VARIANT = "preview_2048"

# Long edge per generated variant.
DERIVATIVE_SIZES = {
    THUMB_VARIANT: 256,
    GRID_VARIANT: 1024,
    LARGE_PREVIEW_VARIANT: 2048,
}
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


def grid_url(asset: models.Asset, storage: PosixStorage) -> str | None:
    """Sharp grid image for large tiles and high-density screens."""
    if asset.sha256 and storage.find_derivative(asset.sha256, GRID_VARIANT, "jpg"):
        return _versioned(
            f"/v1/assets/{asset.id}/derivatives/{GRID_VARIANT}",
            asset.sha256,
            GRID_VARIANT,
        )
    return None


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
    # Readers never see a half-written file.
    partial = path.with_suffix(".tmp")
    await asyncio.to_thread(partial.write_bytes, data)
    os.replace(partial, path)

    row = (
        await db.execute(
            select(models.Derivative).where(
                models.Derivative.asset_id == asset.id,
                models.Derivative.variant == variant,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        row = models.Derivative(asset_id=asset.id, variant=variant)
        db.add(row)
    row.format = "jpg"
    row.width, row.height = size
    row.storage_key = storage.storage_key_for(path)


async def create_missing_preview(
    db: AsyncSession, asset: models.Asset, storage: PosixStorage
) -> bool:
    """Create the large preview for a photo imported before it existed."""
    if not asset.sha256 or storage.find_derivative(
        asset.sha256, LARGE_PREVIEW_VARIANT, "jpg"
    ):
        return False
    source = storage.find_derivative(asset.sha256, RAW_PREVIEW_VARIANT, "jpg")
    if source is None:
        source = storage.path_from_key(asset.storage_uri)
    if source is None or not source.exists():
        return False
    _, _, _, [(data, width, height)] = await asyncio.to_thread(
        arciva_imaging.process_photo,
        str(source),
        [DERIVATIVE_SIZES[LARGE_PREVIEW_VARIANT]],
    )
    await store_derivative(
        db,
        asset,
        storage,
        sha256=asset.sha256,
        variant=LARGE_PREVIEW_VARIANT,
        data=data,
        size=(width, height),
    )
    return True
