"""Reads photos with Pillow and libheif. Only for the processes of `child.py`."""

from __future__ import annotations

import io
from typing import BinaryIO

import pillow_heif
from PIL import Image, ImageCms, ImageOps

#: Hardly any visible loss. The pixels of HEIC and AVIF are compressed much more.
_JPEG_QUALITY = 93
_FORMATS = ["HEIF", "AVIF"]
_AGENT_FORMATS = [*_FORMATS, "JPEG", "PNG", "WEBP", "TIFF", "GIF", "BMP"]
_TOO_LARGE = "This picture is too large."


class Unusable(ValueError):
    """Says to the user why a picture cannot be used."""


def prepare(most_pixels: int) -> None:
    # Lets Pillow open HEIC. It opens AVIF on its own.
    pillow_heif.register_heif_opener()
    # `_check_size` is stricter, but this also counts for pictures inside of pictures.
    Image.MAX_IMAGE_PIXELS = most_pixels
    Image.init()


def _check_size(image: Image.Image, most_pixels: int) -> None:
    if image.width * image.height > most_pixels:
        raise ValueError(f"the photo has more than {most_pixels // 10**6} megapixels")


def convert(file: BinaryIO, output_format: str, most_pixels: int) -> bytes:
    """The upright photo in full size, as JPEG or, without any further loss, TIFF."""
    with Image.open(file, formats=_FORMATS) as image:
        _check_size(image, most_pixels)
        profile = image.info.get("icc_profile")
        upright = _without_transparency(ImageOps.exif_transpose(image))
    upright.info.clear()
    options = {"quality": _JPEG_QUALITY} if output_format == "JPEG" else {}
    buffer = io.BytesIO()
    upright.save(buffer, output_format, icc_profile=profile, **options)
    return buffer.getvalue()


def example(file: BinaryIO, size: int, most_pixels: int) -> bytes:
    """A small JPEG in sRGB of a picture for the assistant."""
    try:
        return _example(file, size, most_pixels)
    except Image.DecompressionBombError as exc:
        raise Unusable(_TOO_LARGE) from exc


def _example(file: BinaryIO, size: int, most_pixels: int) -> bytes:
    with Image.open(file, formats=_AGENT_FORMATS) as image:
        if image.width * image.height > most_pixels:
            raise Unusable(_TOO_LARGE)
        image.draft("RGB", (size * 2, size * 2))
        profile = image.info.get("icc_profile")
        upright = ImageOps.exif_transpose(image)
        if profile and upright.mode == "RGB":
            upright = _to_srgb(upright, profile)
        upright = _without_transparency(upright)
        upright.thumbnail((size, size), Image.Resampling.LANCZOS)
    if min(upright.size) < 64:
        raise Unusable("This picture is too small to see a look in it.")
    upright.info.clear()
    buffer = io.BytesIO()
    upright.save(buffer, "JPEG", quality=92)
    return buffer.getvalue()


def _without_transparency(image: Image.Image) -> Image.Image:
    if not image.has_transparency_data:
        return image.convert("RGB")
    # Like in the previews of other photos.
    rgba = image.convert("RGBA")
    result = Image.new("RGB", rgba.size, "white")
    result.paste(rgba, mask=rgba)
    return result


def _to_srgb(image: Image.Image, profile: bytes) -> Image.Image:
    """Colors of a picture in a large color space would look pale otherwise."""
    try:
        source = ImageCms.ImageCmsProfile(io.BytesIO(profile))
        target = ImageCms.createProfile("sRGB")
        changed = ImageCms.profileToProfile(image, source, target)
    except (ImageCms.PyCMSError, OSError):
        return image
    return changed or image
