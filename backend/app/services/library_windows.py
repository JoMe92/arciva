"""Direct jumps in the unfiltered library when every photo occupies one tile."""

from __future__ import annotations

import asyncio
from collections import OrderedDict
from datetime import datetime
from typing import NamedTuple
from uuid import UUID, uuid5
from weakref import WeakValueDictionary

from fastapi import HTTPException
from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import server_zone
from . import library
from .library_lists import newest_ids
from .pairing import stacks_pairs
from .photo_index import PHOTO_DATE

MIN_PHOTOS = 5101
STRIDE = 512
_MAX_ACCOUNTS = 16
_ASSET = models.Asset


class Directory(NamedTuple):
    total: int
    anchors: list[tuple[datetime, UUID]]
    dates: list[str]


# A directory is disposable. Another API process can rebuild it from the same
# revision. Only the server sees the exact keys.
_directories: OrderedDict[tuple[UUID, str], Directory] = OrderedDict()
_building: WeakValueDictionary[UUID, asyncio.Lock] = WeakValueDictionary()


async def revision(db: AsyncSession, user_id: UUID) -> str:
    table = models.LibraryRevision
    value = await db.scalar(select(table.revision).where(table.user_id == user_id))
    # Existing libraries have no revision row until their first change.
    return uuid5(user_id, f"{value}:{server_zone()}").hex


async def check(db: AsyncSession, user_id: UUID, expected: str) -> None:
    if await revision(db, user_id) != expected or await stacks_pairs(db, user_id):
        raise HTTPException(409, "The library has changed. Load it again.")


async def _directory(
    db: AsyncSession, photos: Select, user_id: UUID, expected: str
) -> Directory:
    key = user_id, expected
    async with _building.setdefault(user_id, asyncio.Lock()):
        if known := _directories.get(key):
            _directories.move_to_end(key)
            return known

        total = await db.scalar(photos.with_only_columns(func.count())) or 0
        # Rank in SQL. Only one key per block and the last date cross into Python.
        rank = func.row_number().over(order_by=(PHOTO_DATE.desc(), _ASSET.id))
        rows = photos.with_only_columns(
            _ASSET.id, PHOTO_DATE.label("date"), (rank - 1).label("place")
        ).subquery()
        place = rows.c.place
        found = await db.execute(
            select(rows)
            .where(or_(place % STRIDE == 0, place == total - 1))
            .order_by(place)
        )
        anchors, dates = [], []
        for photo, date, index in found:
            if index % STRIDE == 0:
                anchors.append((date, photo))
            dates.append(date.replace(tzinfo=None).isoformat())
        await check(db, user_id, expected)
        directory = Directory(total, anchors, dates)
        if len(_directories) >= _MAX_ACCOUNTS:
            _directories.popitem(last=False)
        _directories[key] = directory
        return directory


async def _position(
    db: AsyncSession, photos: Select, photo: UUID, directory: Directory
) -> int:
    """Recover a photo by ID after an import or a change of its date."""
    date = await db.scalar(
        photos.with_only_columns(PHOTO_DATE).where(_ASSET.id == photo)
    )
    if date is None:
        raise HTTPException(404, "Photo not found.")
    # Find the last anchor at or before this photo, including equal timestamps.
    left, right = 0, len(directory.anchors)
    while left < right:
        middle = (left + right) // 2
        stamp, first = directory.anchors[middle]
        if stamp > date or (stamp == date and first <= photo):
            left = middle + 1
        else:
            right = middle
    if left:
        block = left - 1
        ids = await newest_ids(db, photos, STRIDE, 0, directory.anchors[block])
        for offset, candidate in enumerate(ids):
            if candidate == photo:
                return block * STRIDE + offset
    # A concurrent import may have moved the photo between the two reads.
    raise HTTPException(409, "The library has changed. Load it again.")


async def window(
    db: AsyncSession,
    photos: Select,
    *,
    user_id: UUID,
    expected: str,
    at: int,
    limit: int,
    overview: bool,
    around: UUID | None,
) -> bytes:
    await check(db, user_id, expected)
    directory = await _directory(db, photos, user_id, expected)
    position = None
    if around is not None:
        position = await _position(db, photos, around, directory)
        at = max(0, position - limit // 2)
    start = min(at, directory.total)
    ids: list[UUID] = []
    if start < directory.total:
        block, skip = divmod(start, STRIDE)
        ids = await newest_ids(db, photos, limit, skip, directory.anchors[block])
    listed = await library.library_json(db, ids, user_id=user_id, first=None)
    await check(db, user_id, expected)
    header = schemas.LibraryWindow(
        assets=[],
        start=start,
        total=directory.total,
        revision=expected,
        stride=STRIDE,
        dates=directory.dates if overview else None,
        position=position,
    )
    return header.model_dump_json().encode().replace(b"[]", listed, 1)
