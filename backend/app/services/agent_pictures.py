"""Example pictures for the assistant. They belong to the chat and not to the library.

Each is written anew, smaller and without its metadata, so nothing but the picture is
kept. "New chat" removes them.
"""

from __future__ import annotations

import io
import shutil
from pathlib import Path
from uuid import UUID, uuid4

from PIL import Image, ImageCms, ImageOps

from ..storage import PosixStorage
from . import modern_photos  # noqa: F401  Lets Pillow open HEIC.

MAX_BYTES = 40 * 1024 * 1024
MAX_PIXELS = 120_000_000
#: Enough to see grain and to judge colors.
SIZE = 1600
#: For each user. A chat that has more should start anew.
MAX_PICTURES = 200


class Unusable(ValueError):
    """Says to the user why a picture cannot be used."""


def _folder(user_id: UUID) -> Path:
    return PosixStorage.from_env().root / "agent" / str(user_id)


def find(user_id: UUID, picture_id: UUID) -> Path | None:
    path = _folder(user_id) / f"{picture_id}.jpg"
    return path if path.is_file() else None


def save(user_id: UUID, data: bytes) -> UUID:
    folder = _folder(user_id)
    folder.mkdir(parents=True, exist_ok=True)
    if sum(1 for _ in folder.iterdir()) >= MAX_PICTURES:
        raise Unusable("There are too many pictures. Please start a new chat.")
    jpeg = _small_jpeg(data)
    picture_id = uuid4()
    (folder / f"{picture_id}.jpg").write_bytes(jpeg)
    return picture_id


def forget(user_id: UUID) -> None:
    shutil.rmtree(_folder(user_id), ignore_errors=True)


def _small_jpeg(data: bytes) -> bytes:
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.width * image.height > MAX_PIXELS:
                raise Unusable("This picture is too large.")
            image.draft("RGB", (SIZE * 2, SIZE * 2))
            profile = image.info.get("icc_profile")
            upright = ImageOps.exif_transpose(image)
            if upright.has_transparency_data:
                rgba = upright.convert("RGBA")
                upright = Image.new("RGB", rgba.size, "white")
                upright.paste(rgba, mask=rgba)
            elif profile and upright.mode == "RGB":
                upright = _to_srgb(upright, profile)
            upright = upright.convert("RGB")
            upright.thumbnail((SIZE, SIZE), Image.Resampling.LANCZOS)
    except Unusable:
        raise
    # Damaged files raise nearly anything.
    except Exception as exc:
        raise Unusable("This file is no picture that can be read.") from exc
    if min(upright.size) < 64:
        raise Unusable("This picture is too small to see a look in it.")
    upright.info.clear()
    target = io.BytesIO()
    upright.save(target, "JPEG", quality=92)
    return target.getvalue()


def _to_srgb(image: Image.Image, profile: bytes) -> Image.Image:
    """Colors of a picture in a large color space would look pale otherwise."""
    try:
        source = ImageCms.ImageCmsProfile(io.BytesIO(profile))
        target = ImageCms.createProfile("sRGB")
        changed = ImageCms.profileToProfile(image, source, target)
    except (ImageCms.PyCMSError, OSError):
        return image
    return changed or image
