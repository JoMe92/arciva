"""An automatic cover for each card of a project overview."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import Select, and_, func, select, text

from .. import models
from ..db import belongs_to


def card_covers(project_ids: list[UUID], user_id: UUID) -> Select:
    """Find one photo for each project without sorting all photos or issuing
    a separate database query per card.
    """
    project, link = models.Project, models.ProjectAsset
    asset, state = models.Asset, models.MetadataState
    order = link.added_at.desc(), link.id
    eligible = (
        link.is_preview.is_(False),
        asset.status == models.AssetStatus.READY,
        belongs_to(asset.user_id, user_id),
    )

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
