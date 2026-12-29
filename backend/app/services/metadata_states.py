from __future__ import annotations

import uuid
from typing import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from .. import models


def _coerce_color_label(
    value: models.ColorLabel | str | None,
) -> models.ColorLabel:
    if isinstance(value, models.ColorLabel):
        return value
    if isinstance(value, str):
        try:
            return models.ColorLabel(value)
        except ValueError:
            return models.ColorLabel.NONE
    return models.ColorLabel.NONE


def _clamp_rating(value: int | None) -> int:
    if value is None:
        return 0
    return max(0, min(int(value), 5))


async def get_state_for_link(
    db: AsyncSession, link_id: uuid.UUID
) -> models.MetadataState | None:
    return (
        await db.execute(
            select(models.MetadataState).where(models.MetadataState.link_id == link_id)
        )
    ).scalar_one_or_none()


def new_state(
    link: models.ProjectAsset,
    template: models.MetadataState | None = None,
    source_project_id: uuid.UUID | None = None,
) -> models.MetadataState:
    """Rating and edits of a new link, taken from the template if there is one."""
    color_label = _coerce_color_label(template.color_label if template else None)
    rating = _clamp_rating(getattr(template, "rating", None))
    picked = bool(getattr(template, "picked", False)) if template else False
    rejected = bool(getattr(template, "rejected", False)) if template else False
    edits = getattr(template, "edits", None) if template else None
    inherit_source = source_project_id or getattr(template, "source_project_id", None)

    return models.MetadataState(
        link_id=link.id,
        rating=rating,
        color_label=color_label,
        picked=picked,
        rejected=rejected,
        edits=edits,
        rating_basis=getattr(template, "rating_basis", None),
        source_project_id=inherit_source,
        # Last, as the values above set them to now. Marks that somebody gives an
        # untouched photo later on the way here would seem to be older than that.
        marked_at=getattr(template, "marked_at", None),
        edited_at=getattr(template, "edited_at", None),
    )


def has_rating(state: models.MetadataState) -> bool:
    return bool(
        state.rating
        or state.picked
        or state.rejected
        or state.color_label != models.ColorLabel.NONE
    )


async def changed_states(
    db: AsyncSession, asset_ids: Iterable[uuid.UUID]
) -> list[models.MetadataState]:
    """What the user did to photos, in all projects and also in the trash."""
    states = await db.scalars(
        select(models.MetadataState)
        .join(
            models.ProjectAsset,
            models.ProjectAsset.id == models.MetadataState.link_id,
        )
        .where(models.ProjectAsset.asset_id.in_(asset_ids))
        .execution_options(include_deleted=True, populate_existing=True)
    )
    return [state for state in states if has_rating(state) or state.edits]


async def ensure_state_for_link(
    db: AsyncSession,
    link: models.ProjectAsset,
    *,
    template: models.MetadataState | None = None,
    source_project_id: uuid.UUID | None = None,
) -> models.MetadataState:
    existing = await get_state_for_link(db, link.id)
    if existing:
        return existing

    state = new_state(link, template, source_project_id)
    db.add(state)
    await db.flush()
    return state


async def ensure_states_for_links(
    db: AsyncSession,
    links: Iterable[models.ProjectAsset],
    *,
    lock: bool = False,
    marks_only: bool = False,
) -> dict[uuid.UUID, models.MetadataState]:
    link_ids = {link.id for link in links}
    if not link_ids:
        return {}
    state = models.MetadataState
    query = select(state).where(state.link_id.in_(link_ids))
    if lock:
        # Devices and the import lock these rows in the same order. Read the
        # current values under the lock even if this session saw them earlier.
        query = (
            query.order_by(state.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    if marks_only:
        query = query.options(defer(state.edits, raiseload=True))
    by_id = {row.link_id: row for row in await db.scalars(query)}
    if missing := link_ids - by_id.keys():
        for link_id in sorted(missing):
            by_id[link_id] = state(link_id=link_id)
            db.add(by_id[link_id])
        await db.flush()
    return by_id
