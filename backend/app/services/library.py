"""The photos of the library as JSON, and what has changed since the last look."""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
from typing import NamedTuple
from uuid import UUID

import arciva_imaging
from sqlalchemy import case, func, select, union, union_all
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..constants import VIDEO_FORMATS
from ..db import belongs_to
from ..storage import PosixStorage
from .assets import color_label_to_schema, raw_columns
from .broken_photos import is_broken, without_picture
from .derivatives import derivative_urls, listed_images
from .folders import is_exported
from .pairing import library_pairs, stacks_pairs
from .photo_discard import suggested
from .photo_suggestions import pick_limit, stars_of
from .unfinished_uploads import given_up_since

#: More than this is loaded faster from the start.
MAX_CHANGES = 2000
#: A change has its time before others can see it.
_OVERLAP = timedelta(seconds=10)

_BUSY = (models.AssetStatus.QUEUED, models.AssetStatus.PROCESSING)

# Fields of `LibraryRow` in native/src/list.rs, in order. Seven more follow.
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
    """What `hub_asset` returns for each photo, fast enough for thousands.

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
            *raw_columns(models.Asset, "source kind placeholder"),
            case((await suggested(db, user_id), 1), else_=0).label("ai_discard"),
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


async def project_refs(
    db: AsyncSession, asset_ids: Sequence[UUID], user_id: UUID
) -> dict[UUID, list[schemas.HubAssetProjectRef]]:
    """The projects of each photo with its rating there, the latest first."""
    link, state = models.ProjectAsset, models.MetadataState
    rows = await db.execute(
        select(link, models.Project, state)
        .join(models.Project, models.Project.id == link.project_id)
        .outerjoin(state, state.link_id == link.id)
        .where(link.asset_id.in_(asset_ids), belongs_to(link.user_id, user_id))
        .order_by(link.added_at.desc())
    )
    refs: dict[UUID, list[schemas.HubAssetProjectRef]] = {}
    for linked, project, rated in rows:
        refs.setdefault(linked.asset_id, []).append(
            schemas.HubAssetProjectRef(
                project_id=project.id,
                title=project.title,
                linked_at=linked.added_at,
                metadata_state=rated
                and schemas.MetadataStateOut(
                    id=rated.id,
                    link_id=linked.id,
                    rating=int(rated.rating or 0),
                    color_label=color_label_to_schema(rated.color_label),
                    project_id=project.id,
                    picked=bool(rated.picked),
                    rejected=bool(rated.rejected),
                    rating_basis=rated.rating_basis,
                    edits=rated.edits,
                    source_project_id=rated.source_project_id,
                    created_at=rated.created_at,
                    updated_at=rated.updated_at,
                ),
            )
        )
    return refs


def hub_asset(
    asset: models.Asset,
    storage: PosixStorage,
    projects: Sequence[schemas.HubAssetProjectRef] = (),
) -> schemas.HubAsset:
    """A single photo, for lists that show only a few."""
    asset_format = (asset.format or "").upper()
    state = projects[0].metadata_state if projects else None
    return schemas.HubAsset(
        asset_id=asset.id,
        original_filename=asset.original_filename,
        type=(
            "RAW"
            if asset_format == "RAW"
            else "VIDEO" if asset_format in VIDEO_FORMATS else "JPEG"
        ),
        broken=is_broken(asset),
        width=asset.width,
        height=asset.height,
        created_at=asset.created_at,
        taken_at=asset.taken_at,
        **derivative_urls(asset, storage)._asdict(),
        rating=state.rating if state else 0,
        label=state.color_label if state else schemas.ColorLabel.NONE,
        projects=list(projects),
        source=asset.source,
        kind=asset.kind,
        placeholder=asset.placeholder,
    )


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
        asset, link, state = models.Asset, models.ProjectAsset, models.MetadataState
        photos = select(asset.id).where(
            asset.user_id == user_id, asset.changed_at >= since
        )
        links = select(link.asset_id).where(link.user_id == user_id)
        given_up = given_up_since(user_id, since)
        if project_id:
            # Probe membership only for changed photos. An IN subquery can build
            # two lists of the whole project on every poll, even when idle.
            member = links.where(
                link.project_id == project_id, link.asset_id == asset.id
            ).exists()
            photos = photos.where(member)
            given_up = given_up.where(member)
            links = links.where(belongs_to(link.project_id, project_id))
        states = links.join(state, state.link_id == link.id)
        branches = (
            photos,
            links.where(link.updated_at >= since),
            states.where(state.updated_at >= since),
            given_up,
        )
        # Both plans limit distinct photos, even with multiple changed links.
        # SQLite can stop a DISTINCT on streamed rows early, but builds the
        # whole UNION. PostgreSQL can merge a UNION in index order instead.
        if db.get_bind().dialect.name == "sqlite":
            candidates = union_all(*branches).subquery()
            query = select(candidates.c.id).distinct()
        else:
            query = union(*branches)
        rows = await db.scalars(
            query.limit(MAX_CHANGES + 1), execution_options={"include_deleted": True}
        )
        ids = list(rows)
    own = models.Asset.user_id == user_id
    counts = select(
        select(func.count())
        .where(own, models.Asset.status.in_(_BUSY))
        .scalar_subquery(),
        select(func.count())
        .where(own, models.Asset.developed.is_(False))
        .scalar_subquery(),
    )
    processing, developing = (await db.execute(counts)).one()
    complete = len(ids) <= MAX_CHANGES
    return Changes(
        until, ids if complete else [], complete, processing or 0, developing or 0
    )


async def project_total(db: AsyncSession, user_id: UUID, project_id: UUID) -> int:
    """Count visible links, checking duplicate uploads only for the few in flight."""
    link, upload = models.ProjectAsset, models.Upload
    all_links = select(func.count()).where(
        link.user_id == user_id, link.project_id == project_id
    )
    # Probe the same account and project index for the few stand-ins.
    # Joining uploads here can instead scan every photo and probe per row.
    duplicates = select(upload.asset_id).where(upload.duplicate_id.is_not(None))
    hidden = all_links.where(link.asset_id.in_(duplicates))
    visible = all_links.scalar_subquery() - hidden.scalar_subquery()
    return (await db.execute(select(visible))).scalar_one()
