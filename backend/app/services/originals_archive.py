"""A ZIP archive of all originals, written while it is sent."""

from __future__ import annotations

import logging
import re
import struct
import zipfile
from bisect import bisect_right
from collections import OrderedDict
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from uuid import UUID
from zlib import crc32

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..storage import PosixStorage
from . import home_files

logger = logging.getLogger("arciva.exports")

CHUNK_BYTES = 1024 * 1024
MISSING_FILES = "MISSING FILES.txt"
#: Originals that come from home while others are written.
_FETCHED_AHEAD = 4
#: ZIP cannot store earlier or later times.
_YEARS = range(1980, 2108)
#: Says that the number is too large for its place and in an extra field.
_IN_EXTRA = 0xFFFFFFFF


@dataclass(frozen=True, slots=True)
class Member:
    name: str
    time: datetime
    size: int
    #: The file, or the content itself.
    source: Path | bytes
    #: Time of the last change of the file.
    changed: int = 0
    #: The name of an original in the storage, as it may have to come from home.
    original: str | None = None

    @property
    def key(self) -> tuple[str, int, int]:
        """Stays the same as long as the content does."""
        if isinstance(self.source, bytes):
            return sha256(self.source).hexdigest(), self.size, 0
        return str(self.source), self.size, self.changed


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
        path = storage.place_of(key)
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
            found = home_files.measure(storage, key)
        except OSError:
            logger.warning("Original is missing: %s", path)
            missing.append(name)
            continue
        members.append(Member(name, time, found.size, path, found.changed, key))
    if missing:
        text = "\n".join(missing).encode() + b"\n"
        # Always the same, or an interrupted download could not continue.
        members.append(Member(MISSING_FILES, datetime(2000, 1, 1), len(text), text))
    return members


def _is_large(size: int) -> bool:
    # The same margin as in zipfile.
    return size * 1.05 > zipfile.ZIP64_LIMIT


#: Checksums of files, so that a download can continue without reading them again.
_checksums: OrderedDict[tuple[str, int, int], int] = OrderedDict()
_MAX_CHECKSUMS = 200_000


def _remember(member: Member, checksum: int) -> int:
    _checksums[member.key] = checksum
    while len(_checksums) > _MAX_CHECKSUMS:
        _checksums.popitem(last=False)
    return checksum


def _read(member: Member, start: int = 0) -> Iterator[bytes]:
    if isinstance(member.source, bytes):
        yield member.source[start:]
        return
    left = member.size - start
    if member.original:
        # Archives are written in threads.
        home_files.bring_blocking(PosixStorage.from_env(), member.original)
    with member.source.open("rb") as file:
        file.seek(start)
        while left > 0 and (chunk := file.read(min(CHUNK_BYTES, left))):
            left -= len(chunk)
            yield chunk
    if left > 0:
        # The announced size cannot be kept, so the download has to fail.
        raise OSError(f"{member.source} became shorter")


def _checksum(member: Member) -> int:
    known = _checksums.get(member.key)
    if known is not None:
        return known
    checksum = 0
    for chunk in _read(member):
        checksum = crc32(chunk, checksum)
    return _remember(member, checksum)


class Archive:
    """A ZIP archive of which every part can be written on its own.

    The standard library can only write archives from the start.
    """

    def __init__(self, members: list[Member]) -> None:
        self._members = members
        # Each file follows its header and precedes its checksum.
        self._offsets: list[int] = []
        offset = 0
        for member in members:
            self._offsets.append(offset)
            offset += len(self._header(member)) + member.size
            offset += 24 if _is_large(member.size) else 16
        self._directory = offset
        self.size = offset + len(self._end([0] * len(members)))

    @property
    def etag(self) -> str:
        """Another one if any byte of the archive could differ."""
        digest = sha256()
        for member in self._members:
            digest.update(repr((member.name, member.time, member.key)).encode())
        return f'"{digest.hexdigest()[:32]}"'

    @staticmethod
    def _common(member: Member) -> tuple[bytes, int, int, int]:
        """Name, flags, time and date as they are in both headers."""
        name = member.name.encode()
        # The checksum follows the content. Other names than ASCII are in UTF-8.
        flags = 0x08 | (0 if name.isascii() else 0x800)
        time = member.time
        if time.year not in _YEARS:
            time = datetime(_YEARS.start, 1, 1)
        return (
            name,
            flags,
            time.hour << 11 | time.minute << 5 | time.second // 2,
            (time.year - 1980) << 9 | time.month << 5 | time.day,
        )

    def _header(self, member: Member) -> bytes:
        name, flags, time, date = self._common(member)
        large = _is_large(member.size)
        extra = struct.pack("<HHQQ", 1, 16, 0, 0) if large else b""
        size = _IN_EXTRA if large else 0
        return (
            struct.pack(
                "<4s5H3L2H",
                b"PK\x03\x04",
                45 if large else 20,
                flags,
                zipfile.ZIP_STORED,
                time,
                date,
                0,
                size,
                size,
                len(name),
                len(extra),
            )
            + name
            + extra
        )

    def _end(self, checksums: list[int]) -> bytes:
        """The directory of all files."""
        limit = zipfile.ZIP64_LIMIT
        parts: list[bytes] = []
        for member, offset, checksum in zip(self._members, self._offsets, checksums):
            name, flags, time, date = self._common(member)
            size, start, wide = member.size, offset, []
            if size > limit:
                wide += [size, size]
                size = _IN_EXTRA
            if start > limit:
                wide.append(start)
                start = _IN_EXTRA
            extra = (
                struct.pack(f"<HH{len(wide)}Q", 1, 8 * len(wide), *wide)
                if wide
                else b""
            )
            version = 45 if wide or _is_large(member.size) else 20
            parts.append(
                struct.pack(
                    "<4s4B4H3L5H2L",
                    b"PK\x01\x02",
                    version,
                    3,  # Unix, for the permissions
                    version,
                    0,
                    flags,
                    zipfile.ZIP_STORED,
                    time,
                    date,
                    checksum,
                    size,
                    size,
                    len(name),
                    len(extra),
                    0,
                    0,
                    0,
                    0o644 << 16,
                    start,
                )
                + name
                + extra
            )
        directory = b"".join(parts)
        count, size, start = len(self._members), len(directory), self._directory
        end = b""
        if count > zipfile.ZIP_FILECOUNT_LIMIT or start > limit or size > limit:
            end = struct.pack(
                "<4sQ2H2L4Q",
                b"PK\x06\x06",
                44,
                45,
                45,
                0,
                0,
                count,
                count,
                size,
                start,
            ) + struct.pack("<4sLQL", b"PK\x06\x07", 0, start + size, 1)
            count, size = min(count, 0xFFFF), min(size, _IN_EXTRA)
            start = min(start, _IN_EXTRA)
        end += struct.pack(
            "<4s4H2LH", b"PK\x05\x06", 0, 0, count, count, size, start, 0
        )
        return directory + end

    def write(self, start: int = 0, stop: int | None = None) -> Iterator[bytes]:
        """The bytes from `start` to `stop`, without reading files before them."""
        left = (self.size if stop is None else stop) - start
        for part in self._write_from(start):
            if len(part) >= left:
                yield part[:left]
                return
            left -= len(part)
            if part:
                yield part

    def _write_from(self, start: int) -> Iterator[bytes]:
        first = max(0, bisect_right(self._offsets, start) - 1)
        if start >= self._directory:
            first = len(self._members)
        for index in range(first, len(self._members)):
            member = self._members[index]
            following = self._members[index : index + _FETCHED_AHEAD]
            home_files.ask_for(PosixStorage.from_env(), (m.original for m in following))
            skip = max(0, start - self._offsets[index])
            header = self._header(member)
            yield header[skip:]
            skip = max(0, skip - len(header))
            if skip < member.size:
                checksum = 0
                for chunk in _read(member, skip):
                    if not skip:
                        checksum = crc32(chunk, checksum)
                    yield chunk
                if not skip:
                    _remember(member, checksum)
            size = "Q" if _is_large(member.size) else "L"
            yield struct.pack(
                f"<4sL2{size}",
                b"PK\x07\x08",
                _checksum(member),
                member.size,
                member.size,
            )[max(0, skip - member.size) :]
        end = self._end([_checksum(member) for member in self._members])
        yield end[max(0, start - self._directory) :]
