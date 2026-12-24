"""Photos of a project that lie on each other, like the shots of a burst.

Every photo of a stack has the photo on top as its `stack_id`. That photo may have been
removed from the project since: then the first of the others is on top.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Sequence
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas

_LINK = models.ProjectAsset
_CHUNK = 500


class UnknownPhotos(Exception):
    """Some of the photos are not in the project."""


async def list_stacks(
    db: AsyncSession, project_id: UUID, *, user_id: UUID
) -> list[schemas.PhotoStack]:
    rows = await db.execute(
        select(_LINK.asset_id, _LINK.stack_id)
        .join(models.Asset, models.Asset.id == _LINK.asset_id)
        .where(
            _LINK.project_id == project_id,
            _LINK.user_id == user_id,
            _LINK.stack_id.is_not(None),
        )
        .order_by(models.Asset.taken_at, models.Asset.original_filename)
    )
    members: dict[UUID, list[UUID]] = defaultdict(list)
    for asset_id, stack_id in rows:
        members[stack_id].append(asset_id)
    return [
        schemas.PhotoStack(
            cover_id=stack_id if stack_id in asset_ids else asset_ids[0],
            asset_ids=asset_ids,
        )
        for stack_id, asset_ids in members.items()
        if len(asset_ids) > 1
    ]


async def _links(
    db: AsyncSession, project_id: UUID, user_id: UUID, column, values: Iterable[UUID]
) -> list:
    ids = list(values)
    rows: list = []
    for start in range(0, len(ids), _CHUNK):
        rows += await db.execute(
            select(_LINK.asset_id, _LINK.stack_id, _LINK.pair_id).where(
                _LINK.project_id == project_id,
                _LINK.user_id == user_id,
                column.in_(ids[start : start + _CHUNK]),
            )
        )
    return rows


async def _with_pairs(
    db: AsyncSession, project_id: UUID, user_id: UUID, asset_ids: Sequence[UUID]
) -> list:
    """The links of the photos, and those of the other files of the same shots."""
    links = await _links(db, project_id, user_id, _LINK.asset_id, asset_ids)
    if {link.asset_id for link in links} != set(asset_ids):
        raise UnknownPhotos
    pairs = {link.pair_id for link in links if link.pair_id}
    partners = await _links(db, project_id, user_id, _LINK.pair_id, pairs)
    return list({link.asset_id: link for link in [*links, *partners]}.values())


async def _put(
    db: AsyncSession,
    project_id: UUID,
    user_id: UUID,
    asset_ids: Iterable[UUID],
    stack_id: UUID | None,
) -> None:
    ids = list(asset_ids)
    for start in range(0, len(ids), _CHUNK):
        await db.execute(
            update(_LINK)
            .where(
                _LINK.project_id == project_id,
                _LINK.user_id == user_id,
                _LINK.asset_id.in_(ids[start : start + _CHUNK]),
            )
            .values(stack_id=stack_id)
            .execution_options(synchronize_session=False)
        )


async def make_stack(
    db: AsyncSession,
    project_id: UUID,
    asset_ids: Sequence[UUID],
    cover_id: UUID,
    *,
    user_id: UUID,
) -> None:
    """Photos leave the stacks they are in, and the others there stay together."""
    links = await _with_pairs(db, project_id, user_id, asset_ids)
    chosen = {link.asset_id for link in links}
    left = {link.stack_id for link in links if link.stack_id}
    remaining: dict[UUID, list[UUID]] = defaultdict(list)
    for link in await _links(db, project_id, user_id, _LINK.stack_id, left):
        if link.asset_id not in chosen:
            remaining[link.stack_id].append(link.asset_id)
    for stack_id, others in remaining.items():
        # The new stack may have the photo on top that was on top of them.
        on_top = stack_id if stack_id in others else others[0]
        await _put(db, project_id, user_id, others, on_top if others[1:] else None)
    await _put(db, project_id, user_id, chosen, cover_id)
    await db.commit()


async def replace_photo(
    db: AsyncSession, old: models.ProjectAsset, new: models.ProjectAsset
) -> None:
    """The new photo takes the place of the old one, unless it has its own stack.

    Does not commit.
    """
    if not old.stack_id or new.stack_id not in (None, old.stack_id):
        return
    if old.stack_id != old.asset_id:
        new.stack_id = old.stack_id
        return
    others = await _links(
        db, old.project_id, old.user_id, _LINK.stack_id, [old.stack_id]
    )
    ids = {new.asset_id, *(link.asset_id for link in others)}
    await db.flush()
    await _put(db, old.project_id, old.user_id, ids, new.asset_id)


async def dissolve_stacks(
    db: AsyncSession, project_id: UUID, asset_ids: Sequence[UUID], *, user_id: UUID
) -> None:
    """Dissolves the stacks that have any of these photos."""
    links = await _with_pairs(db, project_id, user_id, asset_ids)
    stacks = {link.stack_id for link in links if link.stack_id}
    members = await _links(db, project_id, user_id, _LINK.stack_id, stacks)
    await _put(db, project_id, user_id, (link.asset_id for link in members), None)
    await db.commit()
