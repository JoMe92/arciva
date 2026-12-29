"""Which photos the library lists, and in which order. `library` has what they show."""

from __future__ import annotations

import asyncio
import base64
from collections.abc import AsyncIterator, Collection, Sequence
from datetime import datetime, timedelta, timezone
from typing import Any, NamedTuple
from uuid import UUID

import numpy as np
from sqlalchemy import ColumnElement, Select, and_, func, or_, select, true, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..constants import VIDEO_FORMATS
from .assets import raw_columns
from .pairing import library_pairs, stacks_pairs
from .photo_index import PHOTO_DATE

_ASSET = models.Asset


class Page(NamedTuple):
    ids: list[UUID]
    #: Photos in the whole list.
    total: int


def in_period(start: datetime | None, end: datetime | None) -> ColumnElement[bool]:
    """Photos from `start` until before `end`, on the clock of the camera.

    The capture date alone finds them in an index. Only photos without one are looked
    at for their import date.
    """

    def between(date: ColumnElement[Any]) -> list[ColumnElement[bool]]:
        limits = [] if start is None else [date >= start]
        return limits if end is None else [*limits, date < end]

    return or_(
        and_(_ASSET.taken_at.is_not(None), *between(_ASSET.taken_at)),
        and_(_ASSET.taken_at.is_(None), *between(PHOTO_DATE)),
    )


def in_calendar(
    year: int | None, month: int | None, day: int | None
) -> list[ColumnElement[bool]]:
    """Photos of a year, a month of it or a day. A day that does not exist has none."""
    if year and (month or not day):
        try:
            start = datetime(year, month or 1, day or 1)
        except ValueError:
            return [_ASSET.id.is_(None)]
        if day:
            end = start + timedelta(days=1)
        else:
            end = datetime(year + (month or 12) // 12, (month or 12) % 12 + 1, 1)
        return [in_period(start, end)]
    parts = (("year", year), ("month", month), ("day", day))
    return [func.extract(name, PHOTO_DATE) == value for name, value in parts if value]


async def newest_page(
    db: AsyncSession, photos: Select, *, limit: int, offset: int
) -> Page:
    """Photos of a list that has no joins, the newest first.

    Photos with and without a capture date are both sorted in the index, but not
    together. So only the beginning of each has to be read, however large the library.
    """
    total = await db.scalar(photos.with_only_columns(func.count())) or 0
    if not limit:
        return Page([], total)
    return Page(await newest_ids(db, photos, limit, offset), total)


async def newest_ids(
    db: AsyncSession,
    photos: Select,
    limit: int,
    offset: int,
    anchor: tuple[datetime, UUID] | None = None,
) -> list[UUID]:
    """Start at a known date and ID, then skip the remaining rows of this block."""

    def from_anchor(date: Any) -> ColumnElement[bool]:
        if anchor is None:
            return true()
        time, photo = anchor
        # The explicit upper bound lets the index start there. Within a tie the
        # direction reverses, so a tuple comparison would skip the smaller IDs.
        return and_(date <= time, or_(date < time, _ASSET.id >= photo))

    parts = [
        select(
            photos.with_only_columns(_ASSET.id.label("id"), date.label("date"))
            .where(condition, from_anchor(date))
            .order_by(date.desc(), _ASSET.id)
            .limit(offset + limit)
            .subquery()
        )
        for condition, date in (
            (_ASSET.taken_at.is_not(None), _ASSET.taken_at),
            (_ASSET.taken_at.is_(None), PHOTO_DATE),
        )
    ]
    both = union_all(*parts).subquery()
    query = select(both.c.id).order_by(both.c.date.desc(), both.c.id)
    ids = await db.scalars(query.limit(limit).offset(offset))
    return list(ids)


async def sorted_page(
    db: AsyncSession, photos: Select, *, limit: int, offset: int
) -> Page:
    """A page of any list that is sorted already, with one search for page and total."""
    ids: list[UUID] = []
    if limit:
        counted = photos.add_columns(func.count().over()).limit(limit).offset(offset)
        rows = (await db.execute(counted)).all()
        if rows:
            return Page([row[0] for row in rows], rows[0][1])
        if not offset:
            return Page([], 0)
    everything = photos.order_by(None).subquery()
    return Page(ids, await db.scalar(select(func.count()).select_from(everything)) or 0)


_KINDS = {"RAW": 1, **dict.fromkeys(VIDEO_FORMATS, 2)}
#: Added to the kind if a photo has no capture date.
_IMPORT_DATE = 4


def _milliseconds(times: Sequence[Any]) -> np.ndarray:
    """Since 1970, of the text that SQLite has or of dates."""
    if times and not isinstance(times[0], str):
        times = [
            time.astimezone(timezone.utc).replace(tzinfo=None) if time.tzinfo else time
            for time in times
        ]
    return np.array(times, dtype="datetime64[us]").astype(np.int64) // 1000


_CHUNK = 4096


async def _batches(db: AsyncSession, query: Select) -> AsyncIterator[Sequence[Any]]:
    rows = await db.stream(query)
    try:
        async for part in rows.partitions(_CHUNK):
            yield part
    finally:
        await rows.close()


def _hex(id_: Any) -> str:
    return id_ if isinstance(id_, str) else id_.hex


def _positions(ids: Sequence[str], selected: Collection[str]) -> list[int]:
    # Skip a full scan when there are no pairs or project members to mark.
    if not selected:
        return []
    return [place for place, id_ in enumerate(ids) if id_ in selected]


class _Packed:
    """Keep the final bytes, never all rows and their Python objects at once."""

    def __init__(self) -> None:
        self.count = 0
        self.ids = bytearray()
        self.times = bytearray()
        self.kinds = bytearray()
        self.paired = bytearray()
        self.pairs = bytearray()
        self.members = bytearray()

    def append(
        self, rows: Sequence[Any], pairs: dict[str, str], members: set[str]
    ) -> None:
        ids = [_hex(row[0]) for row in rows]
        times = _milliseconds([row[1] or row[2] for row in rows])
        self.ids.extend(bytes.fromhex("".join(ids)))
        self.times.extend(times.astype("<f8").tobytes())
        self.kinds.extend(
            _KINDS.get((row[3] or "").upper(), 0) + (0 if row[1] else _IMPORT_DATE)
            for row in rows
        )
        paired = _positions(ids, pairs)
        self.paired.extend(self._places(paired))
        self.pairs.extend(bytes.fromhex("".join(pairs[ids[i]] for i in paired)))
        self.members.extend(self._places(_positions(ids, members)))
        self.count += len(ids)

    def _places(self, indices: list[int]) -> bytes:
        # Positions refer to the answer, even when a pair crosses chunks.
        return np.array([self.count + i for i in indices], dtype="<u4").tobytes()

    def finish(self, total: int) -> schemas.CompactPhotoList:
        def encode(values: bytearray) -> str:
            return base64.b64encode(values).decode()

        return schemas.CompactPhotoList(
            total=total,
            count=self.count,
            ids=encode(self.ids),
            times=encode(self.times),
            kinds=encode(self.kinds),
            paired=encode(self.paired),
            pairs=encode(self.pairs),
            members=encode(self.members),
        )


async def _all_pairs(
    db: AsyncSession, user_id: UUID, project_id: UUID | None
) -> dict[str, str]:
    """What `library_json` says about the pairs of all photos."""
    if not await stacks_pairs(db, user_id):
        return {}
    link = models.ProjectAsset
    linked = select(*raw_columns(link, "asset_id pair_id")).where(
        link.user_id == user_id, link.pair_id.is_not(None)
    )
    if project_id:
        linked = linked.where(link.project_id == project_id)
    pairs: dict[str, str] = {}
    async for rows in _batches(db, linked):
        for photo, pair in rows:
            photo, pair = _hex(photo), _hex(pair)
            # Both photos must agree if they are paired in two projects.
            pairs[photo] = min(pairs.get(photo, pair), pair)
    if not project_id:
        for photo, pair in (await library_pairs(db, user_id)).items():
            pairs.setdefault(photo.hex, pair.hex)
    return pairs


async def compact_list(
    db: AsyncSession,
    photos: Select,
    *,
    user_id: UUID,
    offset: int,
    project_id: UUID | None,
    member_of: UUID | None,
) -> schemas.CompactPhotoList:
    """All photos of a sorted list from `offset`, with only what a grid needs."""
    columns = raw_columns(_ASSET, "id taken_at created_at format")
    members: set[str] = set()
    if member_of:
        link = models.ProjectAsset
        linked = select(*raw_columns(link, "asset_id")).where(
            link.user_id == user_id, link.project_id == member_of
        )
        async for rows in _batches(db, linked):
            members.update(_hex(row[0]) for row in rows)
    pairs = await _all_pairs(db, user_id, project_id)
    packed = _Packed()
    total = 0
    async for part in _batches(db, photos.with_only_columns(*columns)):
        skip = max(0, offset - total)
        total += len(part)
        if skip < len(part):
            await asyncio.to_thread(
                packed.append, part[skip:] if skip else part, pairs, members
            )
    return await asyncio.to_thread(packed.finish, total)
