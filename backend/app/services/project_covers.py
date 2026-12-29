"""Automatic covers for project cards and for the settings of one project."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import Row, Select, and_, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from .. import models
from ..db import belongs_to

# Covers do not need the metadata of the original.
COVER_COLUMNS = load_only(
    models.Asset.sha256,
    models.Asset.turn,
    models.Asset.developed,
    models.Asset.width,
    models.Asset.height,
    raiseload=True,
)


def _eligible(user_id: UUID) -> tuple:
    return (
        models.ProjectAsset.is_preview.is_(False),
        models.Asset.status == models.AssetStatus.READY,
        belongs_to(models.Asset.user_id, user_id),
    )


def card_covers(project_ids: list[UUID], user_id: UUID) -> Select:
    """Find one photo for each project without sorting all photos or issuing
    a separate database query per card.
    """
    project, link = models.Project, models.ProjectAsset
    asset, state = models.Asset, models.MetadataState
    order = link.added_at.desc(), link.id
    eligible = _eligible(user_id)

    # Rank only the sparse picks, even when the most recent pick in a
    # project is far behind the latest additions.
    picks = (
        select(
            link.project_id,
            link.asset_id,
            func.row_number()
            .over(partition_by=link.project_id, order_by=order)
            .label("position"),
        )
        .select_from(state)
        .join(link, link.id == state.link_id)
        .join(asset, asset.id == link.asset_id)
        .where(
            belongs_to(link.user_id, user_id),
            text(models.PICKED),
            state.rejected.is_(False),
            *eligible,
        )
        .with_hint(state, f"INDEXED BY {models.PICKED_STATES}", "sqlite")
        .subquery()
    )

    # For a project without eligible picks, stop at the first usable photo
    # in the index of additions. A new photo can still lack a metadata row.
    latest = (
        select(link.asset_id)
        .join(asset, asset.id == link.asset_id)
        .outerjoin(state, state.link_id == link.id)
        .where(
            link.user_id == user_id,
            link.project_id == project.id,
            func.coalesce(state.rejected, False).is_(False),
            *eligible,
        )
        .order_by(*order)
        .limit(1)
        .correlate(project)
        .scalar_subquery()
    )
    return (
        select(project.id, asset)
        .select_from(project)
        .outerjoin(picks, and_(picks.c.project_id == project.id, picks.c.position == 1))
        .join(asset, asset.id == func.coalesce(picks.c.asset_id, latest))
        .where(project.user_id == user_id, project.id.in_(project_ids))
    )


async def _project_covers(
    db: AsyncSession, project_id: UUID, user_id: UUID, count: int
) -> list[Row]:
    """Picks first, then recent photos. Only project settings need several."""
    link, state, asset = models.ProjectAsset, models.MetadataState, models.Asset
    # Reading additions in order to find one old pick can visit every photo.
    # Bound the list of ids too, in case the photographer picked everything.
    budget = 4 * count
    picks = (
        select(link.id)
        .select_from(state)
        .join(link, link.id == state.link_id)
        .where(
            belongs_to(link.user_id, user_id),
            belongs_to(link.project_id, project_id),
            text(models.PICKED),
            state.rejected.is_(False),
            link.is_preview.is_(False),
        )
        .with_hint(state, f"INDEXED BY {models.PICKED_STATES}", "sqlite")
        .limit(budget + 1)
    )
    ids = (await db.scalars(picks)).all()
    photos = (
        select(link.project_id, asset)
        .join(asset, asset.id == link.asset_id)
        .outerjoin(state, state.link_id == link.id)
        .where(*_eligible(user_id), func.coalesce(state.rejected, False).is_(False))
        .order_by(link.added_at.desc(), link.id)
        .options(COVER_COLUMNS)
    )
    recent = photos.where(link.user_id == user_id, link.project_id == project_id)
    result: list[Row] = []
    if ids:
        if len(ids) <= budget:
            chosen = photos.where(
                belongs_to(link.user_id, user_id),
                belongs_to(link.project_id, project_id),
                link.id.in_(ids),
            )
        else:
            chosen = recent
        result.extend(
            await db.execute(chosen.where(state.picked.is_(True)).limit(count))
        )
    if len(result) < count:
        fallback = recent.where(func.coalesce(state.picked, False).is_(False))
        result.extend(await db.execute(fallback.limit(count - len(result))))
    return result


async def find_covers(
    db: AsyncSession, project_ids: list[UUID], user_id: UUID, count: int
) -> list[Row]:
    if count == 1:
        cards = card_covers(project_ids, user_id).options(COVER_COLUMNS)
        return list(await db.execute(cards))

    covers: list[Row] = []
    for project_id in project_ids:
        covers.extend(await _project_covers(db, project_id, user_id, count))
    return covers
