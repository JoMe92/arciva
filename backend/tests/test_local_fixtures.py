"""Integration tests against local real-world image fixtures.

Fixtures live under ``backend/tests/fixtures/local/`` (gitignored).
When the directory is absent or empty (e.g. in CI), tests skip cleanly.
"""

from __future__ import annotations

from pathlib import Path

import arciva_imaging
import pytest

from backend.app.imaging import read_exif, sha256_file

LOCAL_FIXTURES_DIR = Path(__file__).parent / "fixtures" / "local"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff"}


def _list_local_images() -> list[Path]:
    if not LOCAL_FIXTURES_DIR.exists():
        return []
    return sorted(
        p
        for p in LOCAL_FIXTURES_DIR.iterdir()
        if p.is_file() and p.suffix.lower() in IMAGE_EXTENSIONS
    )


LOCAL_IMAGES = _list_local_images()

pytestmark = pytest.mark.skipif(
    not LOCAL_IMAGES,
    reason="No local fixture images found in backend/tests/fixtures/local/",
)


def test_local_fixtures_read_exif_and_dimensions() -> None:
    for path in LOCAL_IMAGES:
        _, (width, height), _, warnings = read_exif(path)
        assert width is not None and width > 0, f"Invalid width for {path.name}"
        assert height is not None and height > 0, f"Invalid height for {path.name}"
        assert "EXIF_PIL_LOAD_FAILED" not in warnings, f"Failed to load {path.name}"


def test_local_fixtures_are_processed() -> None:
    fingerprints = set()
    for path in LOCAL_IMAGES:
        width, height, fingerprint, derivatives = arciva_imaging.process_photo(
            str(path), [256, 2048]
        )
        assert (width, height) == read_exif(path)[1]
        for (data, w, h), size in zip(derivatives, (256, 2048)):
            assert data.startswith(b"\xff\xd8"), f"Not a JPEG for {path.name}"
            assert max(w, h) <= size, f"Derivative too large for {path.name}"
        fingerprints.add(fingerprint)
    # Similar shots of one motif stay separate photos.
    assert len(fingerprints) == len({sha256_file(path) for path in LOCAL_IMAGES})
