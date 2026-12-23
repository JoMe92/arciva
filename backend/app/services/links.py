from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from datetime import datetime, timezone
from typing import Tuple

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from .metadata_states import ensure_state_for_link, new_state


async def link_asset_to_project(
    db: AsyncSession,
    *,
    project_id: uuid.UUID,
    asset: models.Asset,
    user_id: uuid.UUID,
    metadata_template: models.MetadataState | None = None,
    source_project_id: uuid.UUID | None = None,
) -> Tuple[models.ProjectAsset, bool]:
    existing = (
        await db.execute(
            select(models.ProjectAsset).where(
                models.ProjectAsset.project_id == project_id,
                models.ProjectAsset.asset_id == asset.id,
            ),
            execution_options={"include_deleted": True},
        )
    ).scalar_one_or_none()
    if existing and existing.removed_at is None:
        return existing, False
    if existing and source_project_id is None:
        # The photo comes back with the edits it had in this project.
        existing.removed_at = None
        existing.added_at = datetime.now(timezone.utc)
        await db.flush()
        return existing, True
    if existing:
        await db.delete(existing)
        await db.flush()

    link = models.ProjectAsset(
        project_id=project_id, asset_id=asset.id, user_id=user_id
    )
    db.add(link)
    await db.flush()
    await ensure_state_for_link(
        db,
        link,
        template=metadata_template,
        source_project_id=source_project_id,
    )
    return link, True


async def link_assets_to_project(
    db: AsyncSession,
    *,
    project_id: uuid.UUID,
    asset_ids: Sequence[uuid.UUID],
    user_id: uuid.UUID,
    inheritance: Mapping[uuid.UUID, uuid.UUID | None],
    inherit_latest: bool = False,
) -> int:
    """Add photos of the user to a project and return how many are new to it.

    A photo starts with the rating and edits it has in the project named by
    `inheritance`. With `inherit_latest`, that is otherwise the project it was
    added to last.
    """
    link = models.ProjectAsset
    existing = {
        row.asset_id: row
        for row in await db.scalars(
            select(link).where(
                link.project_id == project_id, link.asset_id.in_(asset_ids)
            ),
            execution_options={"include_deleted": True},
        )
    }
    wanted = [
        id_
        for id_ in asset_ids
        if id_ not in existing or existing[id_].removed_at is not None
    ]
    if not wanted:
        return 0

    states: dict[tuple[uuid.UUID, uuid.UUID], models.MetadataState] = {}
    latest: dict[uuid.UUID, uuid.UUID] = {}
    if inherit_latest or any(inheritance.values()):
        rows = await db.execute(
            select(link.asset_id, link.project_id, models.MetadataState)
            .join(models.MetadataState, models.MetadataState.link_id == link.id)
            .where(
                link.asset_id.in_(wanted),
                link.user_id == user_id,
                link.project_id != project_id,
            )
            .order_by(link.added_at)
        )
        for asset_id, source_id, state in rows:
            states[asset_id, source_id] = state
            latest[asset_id] = source_id

    now = datetime.now(timezone.utc)
    added: list[tuple[models.ProjectAsset, uuid.UUID | None]] = []
    for asset_id in wanted:
        source = inheritance.get(asset_id)
        if removed := existing.get(asset_id):
            if source is None:
                # The photo comes back with the edits it had in this project.
                removed.removed_at = None
                removed.added_at = now
                continue
            await db.delete(removed)
        if source is None and inherit_latest:
            source = latest.get(asset_id)
        new_link = link(project_id=project_id, asset_id=asset_id, user_id=user_id)
        added.append((new_link, source))
    # A deleted link must be gone before its successor arrives.
    await db.flush()
    db.add_all([new_link for new_link, _ in added])
    await db.flush()
    db.add_all(
        [
            new_state(
                new_link,
                states.get((new_link.asset_id, source)) if source else None,
                source,
            )
            for new_link, source in added
        ]
    )
    await db.flush()

    count = (
        select(func.count())
        .select_from(link)
        .where(link.asset_id == models.Asset.id, link.removed_at.is_(None))
        .correlate(models.Asset)
        .scalar_subquery()
    )
    await db.execute(
        update(models.Asset)
        .where(models.Asset.id.in_(wanted))
        .values(reference_count=count),
        execution_options={"synchronize_session": False},
    )
    return len(wanted)
