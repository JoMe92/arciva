"""What an import has to know about a photo, read where its file is.

The storage at home uses it for photos that somebody copies there. Only this goes to the
server, and not the file, which would take a hundred times as long.
"""

from __future__ import annotations

from collections.abc import Sequence
from pathlib import Path
from typing import Any, NamedTuple

import arciva_imaging

from ..constants import RAW_EXTENSIONS
from ..imaging import read_exif
from . import broken_photos, modern_photos, videos
from .derivatives import DERIVATIVE_SIZES
from .raw_reader import RawReaderService


class Reading(NamedTuple):
    #: As `schemas.PhotoReading`.
    facts: dict[str, Any]
    #: JPEG files by the names in `DERIVATIVE_SIZES`. None if it cannot be read.
    pictures: dict[str, bytes]


def merge_metadata(
    existing: dict[str, Any] | None, addition: dict[str, Any]
) -> dict[str, Any]:
    """Adds what another reader knows. Values with parts keep all of them."""

    merged: dict[str, Any] = {}
    if isinstance(existing, dict):
        merged.update(existing)
    elif existing is not None:
        merged["legacy_metadata"] = existing

    for key, value in addition.items():
        if key in merged and isinstance(merged[key], dict) and isinstance(value, dict):
            nested = dict(merged[key])
            nested.update(value)
            merged[key] = nested
        else:
            merged[key] = value
    return merged


class _Source(NamedTuple):
    #: What the pictures are made from.
    pixels: Path | bytes
    metadata: dict[str, Any] | None = None
    warnings: Sequence[str] = ()
    #: Whether these are the pixels of the sensor of a RAW file.
    developed: bool = False


def _source(path: Path) -> _Source:
    if path.suffix.lower() in RAW_EXTENSIONS:
        reader = RawReaderService()
        found = reader.read(path)
        # At once and not later as on the server: nobody waits, and it is one way less.
        developed = reader.develop(path)
        data = developed or found.preview_bytes
        if not data:
            raise ValueError("cannot be developed and has no picture")
        return _Source(
            data, found.metadata or None, found.warnings, developed is not None
        )
    if modern_photos.supports(path):
        return _Source(modern_photos.to_jpeg(path))
    if videos.supports(path):
        return _Source(videos.picture(path))
    return _Source(path)


def read_photo(path: Path) -> Reading:
    """Takes seconds for a RAW photo. Raises OSError if the drive is gone."""
    warnings: list[str] = []
    pictures: dict[str, bytes] = {}
    extra = pixels = pixel_hash = None
    developed = False
    try:
        source, extra, found, developed = _source(path)
        warnings = [*found]
        width, height, pixel_hash, made = arciva_imaging.process_photo(
            source if isinstance(source, bytes) else str(source),
            list(DERIVATIVE_SIZES.values()),
            0,
            None,
        )
        pixels = width, height
        pictures = {name: data for name, (data, *_) in zip(DERIVATIVE_SIZES, made)}
    except ValueError:
        # Damaged. It is kept all the same, as on the server.
        warnings = [*warnings, "DERIVATIVES_FAILED"]
    taken_at, noted, metadata, more = read_exif(path)
    warnings += more
    if taken_at is None:
        warnings.append("EXIF_UNAVAILABLE")
    if extra:
        metadata = merge_metadata(metadata, extra)
    size = noted
    if pixels:
        # What other programs find in RAW files is often the size of a thumbnail.
        if None in noted or path.suffix.lower() in RAW_EXTENSIONS:
            size = pixels
        elif (noted[0] > noted[1]) != (pixels[0] > pixels[1]):
            size = noted[1], noted[0]
        if broken_photos.ends_too_early(path):
            warnings.append(broken_photos.INCOMPLETE)
    is_raw = path.suffix.lower() in RAW_EXTENSIONS
    if videos.supports(path) or (is_raw and not developed):
        # Different videos can begin with the same picture, and different RAW files can
        # have the same one of the camera.
        pixel_hash = None
    facts = {
        "width": size[0],
        "height": size[1],
        "taken_at": taken_at.isoformat() if taken_at else None,
        "pixel_hash": pixel_hash,
        "developed": developed,
        "metadata": metadata,
        "warnings": [warning for warning in warnings if warning],
    }
    return Reading(facts, pictures)
