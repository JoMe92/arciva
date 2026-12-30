"""Photos that were announced, and whose file nobody sends any more.

Somebody closed the page during an import, or the browser was ended. The photo keeps its
place, says that it was not uploaded, and is filled when the same file comes again.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import ColumnElement, Select, and_, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models

#: Stands in the list among the warnings of the photo.
NOT_UPLOADED = "NOT_UPLOADED"
#: A few photos are announced ahead, and wait for those before them.
STILL_ARRIVING = timedelta(minutes=10)

INCLUDE_DELETED = {"include_deleted": True}

#: The request that writes a file. After a break, the old one may not have noticed yet
#: that its connection is gone, and must not write between the parts of the new one.
writers: dict[UUID, object] = {}


def _given_up(
    now: datetime, since: datetime | None = None
) -> tuple[ColumnElement[bool], ...]:
    """Conditions for `Upload` and `Asset`: the time is over, or ended after `since`."""
    until, begun = models.Upload.arriving_until, models.Asset.created_at
    over = [until < now]
    over_by_age = [until.is_(None), begun < now - STILL_ARRIVING]
    if since:
        over.append(until >= since)
        over_by_age.append(begun >= since - STILL_ARRIVING)
    return (
        models.Asset.status == models.AssetStatus.UPLOADING,
        or_(and_(*over), and_(*over_by_age)),
    )


def _uploads_of(user_id: UUID) -> Select:
    return (
        select(models.Asset.id)
        .outerjoin(models.Upload, models.Upload.asset_id == models.Asset.id)
        .where(models.Asset.user_id == user_id)
    )


def expired_uploads(user_id: UUID) -> Select:
    """The time is up, but a writer may still be sending the file."""
    return _uploads_of(user_id).where(*_given_up(datetime.now(timezone.utc)))


async def not_uploaded(db: AsyncSession, user_id: UUID) -> set[UUID]:
    """The photos of the account that wait for a file that nobody sends."""
    found = await db.scalars(
        expired_uploads(user_id), execution_options=INCLUDE_DELETED
    )
    return set(found) - writers.keys()


def given_up_since(user_id: UUID, since: datetime) -> Select:
    """For open pages. Nothing changes the photo itself when the time is over."""
    return _uploads_of(user_id).where(*_given_up(datetime.now(timezone.utc), since))


def is_expected(upload: models.Upload, asset: models.Asset, at: datetime) -> bool:
    until = upload.arriving_until or asset.created_at + STILL_ARRIVING
    if until.tzinfo is None:
        # SQLite keeps no time zone.
        until = until.replace(tzinfo=timezone.utc)
    return until >= at


async def give_up(db: AsyncSession, user_id: UUID, asset_ids: Iterable[UUID]) -> None:
    """The page that sends these photos is being closed."""
    own = select(models.Asset.id).where(
        models.Asset.id.in_(list(asset_ids)),
        models.Asset.user_id == user_id,
        models.Asset.status == models.AssetStatus.UPLOADING,
    )
    await db.execute(
        update(models.Upload)
        .where(models.Upload.asset_id.in_(own))
        .values(arriving_until=datetime.now(timezone.utc)),
        execution_options={"synchronize_session": False},
    )
    await db.commit()
