"""The photos of the library as JSON, and what has changed since the last look."""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
from typing import NamedTuple
from uuid import UUID

import arciva_imaging
from sqlalchemy import case, func, select, union
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import belongs_to
from ..storage import PosixStorage
from .assets import raw_columns
from .broken_photos import without_picture
from .derivatives import listed_images
from .folders import is_exported
from .pairing import library_pairs, stacks_pairs
from .photo_suggestions import pick_limit, stars_of

#: More than this is loaded faster from the start.
MAX_CHANGES = 2000
#: A change has its time before others can see it.
_OVERLAP = timedelta(seconds=10)

_BUSY = (models.AssetStatus.QUEUED, models.AssetStatus.PROCESSING)

# The fields of `LibraryRow` in native/src/list.rs, in the same order. Four more follow.
_HUB_COLUMNS = raw_columns(
    models.Asset,
    "id sha256 original_filename format width height created_at taken_at turn"
    " developed",
)
# The fields of `LinkRow` there.
_LINK_COLUMNS = (
    *raw_columns(models.ProjectAsset, "asset_id id project_id"),
    *raw_columns(models.Project, "title"),
    *raw_columns(models.ProjectAsset, "added_at pair_id"),
    *raw_columns(
        models.MetadataState,
        "id rating color_label picked rejected edits source_project_id created_at"
        " updated_at",
    ),
)


async def library_json(
    db: AsyncSession, asset_ids: Sequence[UUID], *, user_id: UUID, first: UUID | None
) -> bytes:
    """What `hub_asset` returns for each photo, fast enough for thousands. SQLite only.

    The project the user is looking at comes first and decides about the pair.
    """
    if not asset_ids:
        return b"[]"
    analysis = models.PhotoAnalysis
    limit = await pick_limit(db, user_id)
    photos = await db.execute(
        select(
            *_HUB_COLUMNS,
            stars_of(analysis.score).label("ai_rating"),
            case((analysis.score >= limit, 1), else_=0).label("ai_pick"),
            is_exported().label("exported"),
            case((without_picture(), 1), else_=0).label("broken"),
        )
        .outerjoin(analysis, analysis.asset_id == models.Asset.id)
        .where(
            models.Asset.id.in_(asset_ids), belongs_to(models.Asset.user_id, user_id)
        )
    )
    links = await db.execute(
        select(*_LINK_COLUMNS)
        .select_from(models.ProjectAsset)
        .join(models.Project, models.Project.id == models.ProjectAsset.project_id)
        .outerjoin(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        .where(
            models.ProjectAsset.asset_id.in_(asset_ids),
            belongs_to(models.ProjectAsset.user_id, user_id),
        )
        .order_by(
            models.ProjectAsset.project_id != first, models.ProjectAsset.added_at.desc()
        )
    )
    stacked = await stacks_pairs(db, user_id)
    # Files that no project pairs can still belong together.
    pairs = await library_pairs(db, user_id, asset_ids) if stacked and not first else {}
    by_id = {row[0]: row for row in photos}
    # A photo may have been deleted in the meantime.
    rows = [row for id_ in asset_ids if (row := by_id.get(id_.hex))]
    return await asyncio.to_thread(
        arciva_imaging.library_list,
        rows,
        links.all(),
        listed_images(PosixStorage.from_env()),
        first.hex if first else None,
        {photo.hex: pair.hex for photo, pair in pairs.items()} if stacked else None,
    )


def as_utc(time: datetime | None) -> datetime | None:
    """SQLite compares the text of times, which has no zone."""
    if time is None or time.tzinfo is None:
        return time
    return time.astimezone(timezone.utc)


class Changes(NamedTuple):
    #: The next question starts here.
    until: datetime
    #: Also of photos that are deleted by now.
    ids: list[UUID]
    #: False if there are too many to name them.
    complete: bool
    #: Photos that are being imported.
    processing: int
    #: RAW photos that are still shown with the picture of the camera.
    developing: int


async def find_changes(
    db: AsyncSession,
    *,
    user_id: UUID,
    since: datetime | None,
    project_id: UUID | None = None,
) -> Changes:
    """Photos of the library, or of a project, that are new or look different."""
    until = datetime.now(timezone.utc) - _OVERLAP
    ids: list[UUID] = []
    if since:
        photos = select(models.Asset.id).where(
            models.Asset.user_id == user_id, models.Asset.changed_at >= since
        )
        links = select(models.ProjectAsset.asset_id).where(
            models.ProjectAsset.user_id == user_id
        )
        if project_id:
            links = links.where(models.ProjectAsset.project_id == project_id)
            photos = photos.where(models.Asset.id.in_(links))
        states = links.join(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        # Three questions, so that each finds an index. The rows of photos are large.
        query = union(
            photos,
            links.where(models.ProjectAsset.updated_at >= since),
            states.where(models.MetadataState.updated_at >= since),
        )
        rows = await db.scalars(
            query.limit(MAX_CHANGES + 1), execution_options={"include_deleted": True}
        )
        ids = list(rows)
    own = models.Asset.user_id == user_id
    processing = await db.scalar(
        select(func.count()).where(own, models.Asset.status.in_(_BUSY))
    )
    developing = await db.scalar(
        select(func.count()).where(own, models.Asset.developed.is_(False))
    )
    complete = len(ids) <= MAX_CHANGES
    return Changes(
        until, ids if complete else [], complete, processing or 0, developing or 0
    )
