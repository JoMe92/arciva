"""Notices an `arciva_imaging` that was built from other sources than this checkout."""

from __future__ import annotations

import zlib
from pathlib import Path

NATIVE_FOLDER = Path(__file__).resolve().parents[2] / "native"


def source_stamp(folder: Path) -> str:
    """The checksum that `native/build.rs` puts into the module."""
    files = [*(folder / "src").iterdir(), folder / "Cargo.toml"]
    checksum = 0
    for path in sorted(files, key=lambda path: path.name):
        checksum = zlib.crc32(path.name.encode(), checksum)
        # Git writes other line ends on Windows, see `native/build.rs`.
        source = path.read_bytes()
        if path.suffix != ".bin":
            source = source.replace(b"\r", b"")
        checksum = zlib.crc32(source, checksum)
    return f"{checksum:08x}"


def ensure_matching_build(folder: Path = NATIVE_FOLDER) -> None:
    """Stop before a wrong module fails on every single photo.

    An installation has no sources, there both parts were built together.
    """
    if not (folder / "src").is_dir():
        return
    import arciva_imaging

    if getattr(arciva_imaging, "SOURCE", None) != source_stamp(folder):
        raise RuntimeError(
            "arciva_imaging was not built from the sources in native/. "
            "Build it again: pixi run build-native, or pip install ./native"
        )
