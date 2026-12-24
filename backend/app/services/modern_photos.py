"""Photos in formats that only a library outside of the native module can read."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path

import pi_heif
from PIL import Image, ImageOps

EXTENSIONS = {".heic", ".heif", ".hif", ".avif"}
#: Hardly any visible loss. The pixels of these formats are compressed much more.
JPEG_QUALITY = 93

# Lets Pillow open HEIC. It opens AVIF on its own.
pi_heif.register_heif_opener()


def supports(name: str | Path) -> bool:
    return Path(name).suffix.lower() in EXTENSIONS


def to_jpeg(path: Path) -> bytes:
    """The upright photo in full size. Raises ValueError if it cannot be read."""
    return _convert(path, "JPEG", quality=JPEG_QUALITY)


def to_tiff(path: Path) -> bytes:
    """The upright photo without any further loss."""
    return _convert(path, "TIFF")


def write_avif(source: Path, destination: Path, jpeg_quality: int) -> None:
    """`source` is an upright picture. It looks like a JPEG of this quality."""
    with Image.open(source) as image:
        image.save(
            destination,
            "AVIF",
            # As close to the photo as the JPEG, by measurement, and still smaller.
            quality=jpeg_quality - 5 if jpeg_quality < 100 else 100,
            subsampling="4:4:4",
            speed=8,
            # Two photos are exported at the same time.
            max_threads=2,
            icc_profile=image.info.get("icc_profile"),
        )


def _convert(path: Path, output_format: str, **options) -> bytes:
    try:
        with Image.open(path) as image:
            profile = image.info.get("icc_profile")
            upright = ImageOps.exif_transpose(image)
            if upright.has_transparency_data:
                # Like in the previews of other photos.
                rgba = upright.convert("RGBA")
                upright = Image.new("RGB", rgba.size, "white")
                upright.paste(rgba, mask=rgba)
            else:
                upright = upright.convert("RGB")
    # Damaged files raise nearly anything.
    except Exception as exc:
        raise ValueError(f"cannot decode {path.suffix or 'photo'}: {exc}") from exc
    buffer = BytesIO()
    upright.info.clear()
    upright.save(buffer, output_format, icc_profile=profile, **options)
    return buffer.getvalue()
