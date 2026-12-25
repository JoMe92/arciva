"""Photos that maintenance jobs could do nothing for, so that they do not try all day.

Files that are missing or damaged rarely come back. Without this note, each start of the
worker looks for all of them again, which slows down imports.
"""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import ColumnElement, or_, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models

TRY_AGAIN_AFTER = timedelta(days=7)


def may_be_tried(now: datetime) -> ColumnElement[bool]:
    given_up_at = models.Asset.given_up_at
    return or_(given_up_at.is_(None), given_up_at < now - TRY_AGAIN_AFTER)


async def note_given_up(db: AsyncSession, asset_ids: Sequence[UUID]) -> None:
    asset = models.Asset
    await db.execute(
        update(asset)
        .where(asset.id.in_(asset_ids))
        # Nothing that open pages show has changed.
        .values(given_up_at=datetime.now(timezone.utc), changed_at=asset.changed_at)
        .execution_options(synchronize_session=False, include_deleted=True)
    )
    await db.commit()
