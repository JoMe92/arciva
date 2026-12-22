"""Integration tests against local real-world image fixtures.

Fixtures live under ``backend/tests/fixtures/local/`` (gitignored).
When the directory is absent or empty (e.g. in CI), tests skip cleanly.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from backend.app.imaging import compute_pixel_hash, make_thumb, read_exif, sha256_file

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


def test_local_fixtures_generate_thumbnails() -> None:
    for path in LOCAL_IMAGES:
        thumb_bytes, (tw, th) = make_thumb(path, 256)
        assert thumb_bytes.startswith(b"\xff\xd8"), f"Not a JPEG for {path.name}"
        assert max(tw, th) <= 256, f"Thumbnail too large for {path.name}"


def test_local_fixtures_hashes_are_deterministic() -> None:
    for path in LOCAL_IMAGES:
        digest = sha256_file(path)
        assert len(digest) == 64
        phash1 = compute_pixel_hash(path)
        phash2 = compute_pixel_hash(path)
        assert phash1 == phash2
        assert len(phash1) == 16
