# backend/app/routers/projects.py
from __future__ import annotations

import logging
from datetime import datetime, timezone
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import Row, Select, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from .. import models, schemas
from ..db import belongs_to, get_db
from ..security import get_current_user
from ..services.assets import only_uploaded
from ..services.derivatives import derivative_urls
from ..services.pairing import set_stacks_pairs, stacks_pairs
from ..services.project_covers import card_covers
from ..services.trash import move_to_trash
from ..storage import PosixStorage

MAX_PREVIEW_IMAGES = 36
# Reading the metadata of all covers takes longer than everything else.
_COVER_COLUMNS = load_only(
    models.Asset.sha256,
    models.Asset.turn,
    models.Asset.developed,
    models.Asset.width,
    models.Asset.height,
    raiseload=True,
)


def _covers(user_id: UUID) -> Select:
    """Photos that can be a cover although nobody chose them as one."""
    link = models.ProjectAsset
    return (
        select(link.project_id, models.Asset)
        .join(models.Asset, models.Asset.id == link.asset_id)
        .where(
            link.user_id == user_id,
            link.is_preview.is_(False),
            models.Asset.status == models.AssetStatus.READY,
        )
        .order_by(link.added_at.desc(), link.id)
        .options(_COVER_COLUMNS)
    )


async def _find_covers(
    db: AsyncSession, project_ids: list[UUID], user_id: UUID, count: int
) -> list[Row]:
    """Picks first, then the newest photos, up to ``count`` of each project."""
    if count == 1:
        cards = card_covers(project_ids, user_id).options(_COVER_COLUMNS)
        return list(await db.execute(cards))

    link, state = models.ProjectAsset, models.MetadataState
    picks = (
        select(link.project_id)
        .join(state, state.link_id == link.id)
        .where(belongs_to(link.user_id, user_id), text(models.PICKED))
        .distinct()
        # A library has few picks. Without them, this reads the state of every photo.
        .with_hint(state, f"INDEXED BY {models.PICKED_STATES}", "sqlite")
    )
    with_picks = set(await db.scalars(picks))
    covers: list[Row] = []
    # Only the settings of one project ask for several photos. Read those
    # straight from the index in the order they were added.
    for project_id in project_ids:
        found = 0
        for picked in (True, False) if project_id in with_picks else (False,):
            query = (
                _covers(user_id)
                .outerjoin(state, state.link_id == link.id)
                .where(
                    link.project_id == project_id,
                    func.coalesce(state.picked, False).is_(picked),
                    func.coalesce(state.rejected, False).is_(False),
                )
            )
            rows = (await db.execute(query.limit(count - found))).all()
            covers += rows
            found += len(rows)
            if found == count:
                break
    return covers


async def load_preview_map(
    db: AsyncSession,
    project_ids: list[UUID],
    *,
    user_id: UUID,
    count: int = MAX_PREVIEW_IMAGES,
) -> dict[UUID, list[schemas.ProjectPreviewImage]]:
    """Up to ``count`` covers for each project. Chosen ones are always complete."""
    if not project_ids:
        return {}

    rows = (
        await db.execute(
            select(models.ProjectAsset, models.Asset)
            .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
            .where(
                models.ProjectAsset.project_id.in_(project_ids),
                models.ProjectAsset.user_id == user_id,
                text(models.CHOSEN),
            )
            .order_by(
                models.ProjectAsset.project_id,
                models.ProjectAsset.preview_order.asc().nulls_last(),
                models.ProjectAsset.added_at.desc(),
            )
            .options(_COVER_COLUMNS)
            .with_hint(
                models.ProjectAsset, f"INDEXED BY {models.CHOSEN_COVERS}", "sqlite"
            )
        )
    ).all()

    storage = PosixStorage.from_env()
    preview_map: dict[UUID, list[tuple[int, models.Asset]]] = {
        pid: [] for pid in project_ids
    }
    seen_assets: dict[UUID, set[UUID]] = {pid: set() for pid in project_ids}
    for project_asset, asset in rows:
        order = (
            project_asset.preview_order
            if project_asset.preview_order is not None
            else 10_000
        )
        project_id = project_asset.project_id
        preview_map.setdefault(project_id, []).append((order, asset))
        seen_assets.setdefault(project_id, set()).add(asset.id)

    max_order_by_project: dict[UUID, int] = {
        pid: max((entry[0] for entry in entries), default=-1)
        for pid, entries in preview_map.items()
    }
    slots_remaining: dict[UUID, int] = {
        pid: count - len(preview_map.get(pid, [])) for pid in project_ids
    }
    fallback_targets = [pid for pid in project_ids if slots_remaining.get(pid, 0) > 0]

    if fallback_targets:
        # Every project gets a cover, also if nobody chose one.
        fallback_rows = await _find_covers(db, fallback_targets, user_id, count)
        for project_id, asset in fallback_rows:
            if project_id not in slots_remaining:
                continue
            if slots_remaining[project_id] <= 0:
                continue
            project_seen = seen_assets.setdefault(project_id, set())
            if asset.id in project_seen:
                continue
            next_order = max_order_by_project.get(project_id, -1) + 1
            max_order_by_project[project_id] = next_order
            preview_map.setdefault(project_id, []).append((next_order, asset))
            project_seen.add(asset.id)
            slots_remaining[project_id] -= 1

    normalized_map: dict[UUID, list[schemas.ProjectPreviewImage]] = {}
    for project_id, entries in preview_map.items():
        entries.sort(key=lambda item: item[0])
        images = normalized_map[project_id] = []
        for index, (_, asset) in enumerate(entries):
            urls = derivative_urls(asset, storage)
            images.append(
                schemas.ProjectPreviewImage(
                    asset_id=asset.id,
                    thumb_url=urls.thumb_url,
                    medium_url=urls.medium_url,
                    grid_url=urls.grid_url,
                    order=index,
                    width=asset.width,
                    height=asset.height,
                )
            )

    return normalized_map


logger = logging.getLogger("arciva.projects")

router = APIRouter(prefix="/v1/projects", tags=["projects"])


def _project_out(
    project: models.Project,
    stack_pairs: bool,
    asset_count: int = 0,
    previews: list[schemas.ProjectPreviewImage] | None = None,
) -> schemas.ProjectOut:
    return schemas.ProjectOut(
        id=project.id,
        title=project.title,
        client=project.client,
        note=project.note,
        created_at=project.created_at,
        updated_at=project.updated_at,
        asset_count=asset_count,
        preview_images=previews or [],
        stack_pairs_enabled=stack_pairs,
        tags=project.tags or [],
        archived=project.archived_at is not None,
    )


@router.post("", response_model=schemas.ProjectOut, status_code=201)
async def create_project(
    body: schemas.ProjectCreate,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    logger.info("create_project: user=%s", current_user.id)
    if body.id and (known := await db.get(models.Project, body.id)):
        if known.user_id != current_user.id:
            raise HTTPException(409, "Choose another id for the project.")
        return _project_out(known, await stacks_pairs(db, current_user.id))
    # insert
    p = models.Project(
        id=body.id or uuid4(),
        user_id=current_user.id,
        title=body.title,
        client=body.client,
        note=body.note,
        tags=body.tags,
    )
    db.add(p)
    await db.flush()

    # load server defaults (created_at/updated_at)
    await db.refresh(p)

    # commit (session uses expire_on_commit=False so `p` remains populated)
    await db.commit()

    result = _project_out(p, await stacks_pairs(db, current_user.id))
    logger.info("create_project: success id=%s", p.id)
    return result


@router.get("", response_model=list[schemas.ProjectOut])
async def list_projects(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    logger.info("list_projects: fetching projects")
    # Count from the index per project. Grouping a join sorts a copy of the
    # whole project row for every photo, including its notes and tags.
    count = (
        select(func.count())
        .select_from(models.ProjectAsset)
        .where(
            models.ProjectAsset.project_id == models.Project.id,
            models.ProjectAsset.user_id == current_user.id,
            await only_uploaded(db, current_user.id),
        )
        .scalar_subquery()
    )
    rows = (
        await db.execute(
            select(models.Project, count.label("asset_count"))
            .where(models.Project.user_id == current_user.id)
            .order_by(models.Project.created_at.desc(), models.Project.id)
        )
    ).all()

    project_ids = [proj.id for proj, _ in rows]
    # Only the settings of a project show more, and they ask for that project.
    preview_map = await load_preview_map(
        db, project_ids, user_id=current_user.id, count=1
    )

    stack_pairs = await stacks_pairs(db, current_user.id)
    response = [
        _project_out(proj, stack_pairs, asset_count, preview_map.get(proj.id))
        for proj, asset_count in rows
    ]
    logger.info("list_projects: returned %d projects", len(response))
    return response


@router.get("/{project_id}", response_model=schemas.ProjectOut)
async def get_project(
    project_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    logger.info("get_project: id=%s", project_id)
    proj = (
        await db.execute(
            select(models.Project).where(
                models.Project.id == project_id,
                models.Project.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not proj:
        logger.warning("get_project: id=%s not found", project_id)
        raise HTTPException(status_code=404, detail="Project not found")

    count = (
        await db.execute(
            select(func.count())
            .select_from(models.ProjectAsset)
            .where(
                models.ProjectAsset.project_id == proj.id,
                models.ProjectAsset.user_id == current_user.id,
                await only_uploaded(db, current_user.id),
            )
        )
    ).scalar_one()

    preview_map = await load_preview_map(db, [proj.id], user_id=current_user.id)

    stack_pairs = await stacks_pairs(db, current_user.id)
    result = _project_out(proj, stack_pairs, count, preview_map.get(proj.id))
    logger.info("get_project: id=%s asset_count=%s", proj.id, count)
    return result


@router.patch("/{project_id}", response_model=schemas.ProjectOut)
async def update_project(
    project_id: UUID,
    body: schemas.ProjectUpdate,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    logger.info("update_project: id=%s", project_id)
    proj = (
        await db.execute(
            select(models.Project).where(
                models.Project.id == project_id,
                models.Project.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not proj:
        logger.warning("update_project: id=%s not found", project_id)
        raise HTTPException(status_code=404, detail="Project not found")

    updated = False
    if body.title is not None:
        proj.title = body.title
        updated = True
    if body.client is not None:
        proj.client = body.client or None
        updated = True
    if body.note is not None:
        proj.note = body.note or None
        updated = True
    if body.tags is not None:
        proj.tags = body.tags
        updated = True
    if body.archived is not None and body.archived != (proj.archived_at is not None):
        proj.archived_at = datetime.now(timezone.utc) if body.archived else None
        updated = True
    if body.stack_pairs_enabled is not None:
        # One setting for the library and all projects.
        await set_stacks_pairs(db, current_user.id, body.stack_pairs_enabled)
        updated = True

    if updated:
        await db.flush()
        await db.commit()
        await db.refresh(proj)
    else:
        await db.flush()

    count = (
        await db.execute(
            select(func.count())
            .select_from(models.ProjectAsset)
            .where(
                models.ProjectAsset.project_id == proj.id,
                models.ProjectAsset.user_id == current_user.id,
                await only_uploaded(db, current_user.id),
            )
        )
    ).scalar_one()

    preview_map = await load_preview_map(db, [proj.id], user_id=current_user.id)

    stack_pairs = await stacks_pairs(db, current_user.id)
    result = _project_out(proj, stack_pairs, count, preview_map.get(proj.id))
    logger.info("update_project: id=%s success", project_id)
    return result


@router.delete("/{project_id}", status_code=204)
async def delete_project(
    project_id: UUID,
    body: schemas.ProjectDelete,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    logger.info(
        "delete_project: id=%s delete_assets=%s",
        project_id,
        body.delete_assets,
    )
    proj = (
        await db.execute(
            select(models.Project).where(
                models.Project.id == project_id,
                models.Project.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not proj:
        logger.warning("delete_project: id=%s not found", project_id)
        raise HTTPException(status_code=404, detail="Project not found")

    confirmed = body.confirm_title.strip()
    if confirmed != proj.title.strip():
        logger.warning(
            "delete_project: id=%s confirmation mismatch provided=%r " "expected=%r",
            project_id,
            confirmed,
            proj.title,
        )
        raise HTTPException(
            status_code=400, detail="Project title confirmation mismatch"
        )

    if body.delete_assets:
        used_elsewhere = select(models.ProjectAsset.asset_id).where(
            models.ProjectAsset.project_id != project_id,
            models.ProjectAsset.user_id == current_user.id,
        )
        only_here = await db.scalars(
            select(models.ProjectAsset.asset_id).where(
                models.ProjectAsset.project_id == project_id,
                models.ProjectAsset.user_id == current_user.id,
                models.ProjectAsset.asset_id.not_in(used_elsewhere),
            )
        )
        await move_to_trash(db, only_here.all(), current_user.id)

    # The links go with the project.
    await db.delete(proj)
    await db.commit()

    logger.info("delete_project: id=%s success", project_id)
    return None
