"""Images that belong to the edits of a photo: masks of found objects, and parts of the
photo from which something was removed.

A file is named after its content, so edits refer to it by name and it never changes.
"""

from __future__ import annotations

import hashlib
import os
import time
from collections import defaultdict
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any
from uuid import UUID

from PIL import Image, ImageChops, ImageCms
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..storage import PosixStorage

MAX_BYTES = 48 * 1024 * 1024
MAX_SIDE = 6000
MAX_PIXELS = 24_000_000
#: Edits that are not saved yet, and steps that can be undone, need their images too.
KEEP_UNUSED_SECONDS = 7 * 24 * 60 * 60


def _compact(image: Image.Image) -> Image.Image:
    """Browsers only make RGBA. Masks need a quarter of that."""
    if image.mode in ("1", "L"):
        return image.convert("L")
    image = image.convert("RGBA")
    red, green, blue, alpha = image.split()
    if alpha.getextrema() != (255, 255):
        return image
    if ImageChops.difference(red, green).getbbox() is None:
        if ImageChops.difference(red, blue).getbbox() is None:
            return red
    return image.convert("RGB")


def store(storage: PosixStorage, asset_id: UUID, data: bytes) -> str:
    """Returns the name. Raises ValueError if this is no usable PNG."""
    try:
        with Image.open(BytesIO(data), formats=["PNG"]) as image:
            width, height = image.size
            if max(width, height) > MAX_SIDE or width * height > MAX_PIXELS:
                raise ValueError("The image is too large.")
            target = BytesIO()
            compact = _compact(image)
            # Nothing else from the file is kept.
            profile = None if compact.mode == "L" else image.info.get("icc_profile")
            compact.save(target, "PNG", compress_level=4, icc_profile=profile)
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ValueError("This is not a PNG image.") from exc
    png = target.getvalue()
    name = hashlib.sha256(png).hexdigest()
    folder = storage.edit_images(asset_id)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{name}.png"
    if path.exists():
        os.utime(path)
        return name
    with NamedTemporaryFile(dir=folder, suffix=".part", delete=False) as file:
        file.write(png)
    os.chmod(file.name, 0o640)
    os.replace(file.name, path)
    return name


def for_screen(path: Path) -> bytes:
    """The PNG as the editor needs it.

    Parts of a photo are kept with the color values of the photo, as exports need them.
    Browsers turn those of the preview into sRGB, and so must be done here.
    """
    data = path.read_bytes()
    with Image.open(BytesIO(data)) as file:
        profile = file.info.get("icc_profile")
        if not profile:
            return data
        image = file.convert("RGBA")
    try:
        colors = ImageCms.profileToProfile(
            image.convert("RGB"),
            ImageCms.ImageCmsProfile(BytesIO(profile)),
            ImageCms.createProfile("sRGB"),
            renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC,
        )
    except (ImageCms.PyCMSError, OSError):
        # Browsers ignore profiles that they cannot read.
        return data
    colors.putalpha(image.getchannel("A"))
    with BytesIO() as target:
        colors.save(target, "PNG", compress_level=1)
        return target.getvalue()


def missing(
    storage: PosixStorage, asset_id: UUID, adjustments: schemas.QuickFixAdjustments
) -> set[str]:
    """The images that the edits refer to and that do not exist, and their lookup table."""
    folder = storage.edit_images(asset_id)
    names = adjustments.image_names()
    gone = {name for name in names if not (folder / f"{name}.png").is_file()}
    if table := adjustments.lut and adjustments.lut.externalId:
        if not storage.lookup_table(table).is_file():
            gone.add(table)
    return gone


def _names(quick_fix: dict[str, Any]) -> set[str]:
    parts = [part for x in quick_fix.get("layers") or [] for part in x.get("mask", [])]
    steps = [*parts, *(quick_fix.get("retouch") or [])]
    return {step["image"] for step in steps if step.get("image")}


def _old_files(root: Path) -> dict[UUID, list[Path]]:
    before = time.time() - KEEP_UNUSED_SECONDS
    found: dict[UUID, list[Path]] = defaultdict(list)
    for path in root.glob("*/*"):
        try:
            asset_id = UUID(path.parent.name)
            if path.stat().st_mtime < before:
                found[asset_id].append(path)
        except (ValueError, OSError):
            continue
    return found


async def delete_unused(db: AsyncSession, storage: PosixStorage) -> int:
    """Delete images that no edit of their photo needs any more."""
    deleted = 0
    for asset_id, paths in _old_files(storage.root / "edits").items():
        used: set[str] = set()
        for table in (models.MetadataState, models.EditVersion):
            edits = await db.scalars(
                select(table.edits)
                .join(models.ProjectAsset, models.ProjectAsset.id == table.link_id)
                .where(models.ProjectAsset.asset_id == asset_id),
                # Photos can come back from the trash.
                execution_options={"include_deleted": True},
            )
            for edit in edits:
                used |= _names((edit or {}).get("quick_fix") or {})
        for path in paths:
            if path.stem not in used:
                path.unlink(missing_ok=True)
                deleted += 1
    return deleted
