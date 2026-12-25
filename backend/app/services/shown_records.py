"""Counts what is known about the photos of an account, for pages that ask often.

Looking up the photo of every record takes long in a large library. An index has the
records in groups already, and few photos are hidden, so those are subtracted.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models

_READY = models.AssetStatus.READY


async def count_records(
    db: AsyncSession,
    user_id: UUID,
    record: type[models.PhotoAnalysis] | type[models.PhotoScan],
    groups: Sequence[Any],
) -> Counter[tuple[Any, ...]]:
    """Records of photos that are shown, by the values of ``groups``."""
    asset = models.Asset
    counts: Counter[tuple[Any, ...]] = Counter()
    rows = await db.execute(
        select(*groups, func.count())
        .select_from(record)
        .where(record.user_id == user_id)
        .group_by(*groups)
    )
    for *group, count in rows:
        counts[tuple(group)] = count
    others = [status for status in models.AssetStatus if status != _READY]
    in_trash = (asset.status == _READY) & asset.trashed_at.is_not(None)
    # Two questions, so that each finds its photos in an index.
    for hidden in (in_trash, asset.status.in_(others)):
        rows = await db.execute(
            select(*groups, func.count())
            .select_from(asset)
            .join(record, record.asset_id == asset.id)
            .where(asset.user_id == user_id, hidden)
            .group_by(*groups),
            execution_options={"include_deleted": True},
        )
        for *group, count in rows:
            counts[tuple(group)] -= count
    return +counts


async def count_photos(
    db: AsyncSession, user_id: UUID, *conditions: ColumnElement[bool]
) -> int:
    asset = models.Asset
    query = select(func.count()).where(
        asset.user_id == user_id, asset.status == _READY, *conditions
    )
    return await db.scalar(query) or 0
