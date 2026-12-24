"""Photos in formats that only a library outside of the native module can read.

It does so in a process of its own, see `decoding`.
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

from ..decoding import pool

EXTENSIONS = {".heic", ".heif", ".hif", ".avif"}


def supports(name: str | Path) -> bool:
    return Path(name).suffix.lower() in EXTENSIONS


def to_jpeg(path: Path) -> bytes:
    """The upright photo in full size. Raises ValueError if it cannot be read."""
    return _convert(path, "JPEG")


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


def _convert(path: Path, output_format: str) -> bytes:
    request = {"operation": "convert", "format": output_format}
    try:
        return pool.ask("pictures", path, request)[1]
    except pool.DecodingError as exc:
        raise ValueError(f"cannot decode {path.suffix or 'photo'}: {exc}") from exc
