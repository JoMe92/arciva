"""A ZIP archive of all originals, written while it is sent."""

from __future__ import annotations

import logging
import re
import zipfile
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..storage import PosixStorage

logger = logging.getLogger("arciva.exports")

CHUNK_BYTES = 1024 * 1024
MISSING_FILES = "MISSING FILES.txt"
#: ZIP cannot store earlier or later times.
_YEARS = range(1980, 2108)


@dataclass(frozen=True, slots=True)
class Member:
    name: str
    time: datetime
    size: int
    #: The file, or the content itself.
    source: Path | bytes


def _conditions(user_id: UUID):
    return (
        models.Asset.user_id == user_id,
        models.Asset.status == models.AssetStatus.READY,
        models.Asset.storage_uri.is_not(None),
    )


async def measure_originals(db: AsyncSession, user_id: UUID) -> tuple[int, int]:
    """Number and total size of the originals."""
    count, size = (
        await db.execute(
            select(
                func.count(models.Asset.id),
                func.coalesce(func.sum(models.Asset.size_bytes), 0),
            ).where(*_conditions(user_id))
        )
    ).one()
    return int(count), int(size)


async def list_originals(
    db: AsyncSession, user_id: UUID
) -> list[tuple[str | None, str, datetime]]:
    """File name, storage key and date of each original."""
    date = func.coalesce(models.Asset.taken_at, models.Asset.created_at)
    rows = await db.execute(
        select(
            models.Asset.original_filename,
            models.Asset.storage_uri,
            func.coalesce(
                models.Asset.taken_at,
                models.Asset.created_at,
                type_=models.Asset.created_at.type,
            ),
        )
        .where(*_conditions(user_id))
        .order_by(date, models.Asset.id)
    )
    return [(name, key, time) for name, key, time in rows]


def find_members(
    originals: list[tuple[str | None, str, datetime]], storage: PosixStorage
) -> list[Member]:
    """The files of the archive. Originals that are gone are listed in a text file."""
    members: list[Member] = []
    missing: list[str] = []
    used: set[str] = set()
    for filename, key, time in originals:
        path = storage.path_from_key(key)
        base = (
            re.sub(r"[\\/:*?\"<>|\x00-\x1f]+", "-", filename or "").strip(" .")
            or path.name
        )
        folder = time.strftime("%Y/%m/%d")
        stem, suffix = Path(base).stem, Path(base).suffix
        name, counter = f"{folder}/{base}", 1
        # Some systems do not tell upper and lower case apart.
        while name.lower() in used:
            name = f"{folder}/{stem}-{counter}{suffix}"
            counter += 1
        used.add(name.lower())
        try:
            size = path.stat().st_size
        except OSError:
            logger.warning("Original is missing: %s", path)
            missing.append(name)
            continue
        members.append(Member(name, time, size, path))
    if missing:
        text = "\n".join(missing).encode() + b"\n"
        members.append(Member(MISSING_FILES, datetime.now(), len(text), text))
    return members


def _is_large(size: int) -> bool:
    # The same margin as in zipfile.
    return size * 1.05 > zipfile.ZIP64_LIMIT


def archive_size(members: list[Member]) -> int:
    """The exact size of the archive that `write_archive` creates."""
    offset = central = 0
    for member in members:
        name = len(member.name.encode())
        large = _is_large(member.size)
        extra = 16 if member.size > zipfile.ZIP64_LIMIT else 0
        extra += 8 if offset > zipfile.ZIP64_LIMIT else 0
        central += 46 + name + (extra + 4 if extra else 0)
        # Header, name, content, and the checksum that follows the content.
        offset += 30 + name + (20 if large else 0) + member.size + (24 if large else 16)
    end = 22
    if (
        len(members) > zipfile.ZIP_FILECOUNT_LIMIT
        or offset > zipfile.ZIP64_LIMIT
        or central > zipfile.ZIP64_LIMIT
    ):
        end += 56 + 20
    return offset + central + end


class _Buffer:
    """Collects what zipfile writes until it is sent."""

    def __init__(self) -> None:
        self._parts: list[bytes] = []

    def write(self, data) -> int:
        self._parts.append(bytes(data))
        return len(data)

    def flush(self) -> None:
        pass

    def take(self) -> bytes:
        data = b"".join(self._parts)
        self._parts.clear()
        return data


def _read(member: Member) -> Iterator[bytes]:
    if isinstance(member.source, bytes):
        yield member.source
        return
    left = member.size
    with member.source.open("rb") as file:
        while left and (chunk := file.read(min(CHUNK_BYTES, left))):
            left -= len(chunk)
            yield chunk
    if left:
        # The announced size cannot be kept, so the download has to fail.
        raise OSError(f"{member.source} became shorter")


def write_archive(members: list[Member]) -> Iterator[bytes]:
    buffer = _Buffer()
    # Photos are compressed already.
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_STORED) as archive:  # type: ignore
        for member in members:
            time = member.time
            info = zipfile.ZipInfo(
                member.name,
                (
                    time.timetuple()[:6]
                    if time.year in _YEARS
                    else (_YEARS.start, 1, 1, 0, 0, 0)
                ),
            )
            info.external_attr = 0o644 << 16
            with archive.open(info, "w", force_zip64=_is_large(member.size)) as target:
                for chunk in _read(member):
                    target.write(chunk)
                    yield buffer.take()
    yield buffer.take()
