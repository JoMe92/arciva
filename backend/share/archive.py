"""All photos of a gallery as one ZIP file, written while it is sent."""

from __future__ import annotations

import io
import zipfile
from collections.abc import Iterator
from pathlib import Path

_CHUNK_BYTES = 256 * 1024


class _Outbox(io.RawIOBase):
    """Takes what `zipfile` writes, until it is sent."""

    def __init__(self) -> None:
        self._parts: list[bytes] = []

    def writable(self) -> bool:
        return True

    def write(self, data) -> int:  # type: ignore[override]
        self._parts.append(bytes(data))
        return len(data)

    def take(self) -> bytes:
        data = b"".join(self._parts)
        self._parts.clear()
        return data


def stream(files: list[tuple[str, Path]]) -> Iterator[bytes]:
    """JPEG files do not get smaller, so they are only stored."""
    outbox = _Outbox()
    with zipfile.ZipFile(outbox, "w", zipfile.ZIP_STORED) as archive:
        for name, path in files:
            with (
                path.open("rb") as source,
                archive.open(zipfile.ZipInfo(name), "w", force_zip64=True) as member,
            ):
                while chunk := source.read(_CHUNK_BYTES):
                    member.write(chunk)
                    yield outbox.take()
    yield outbox.take()
