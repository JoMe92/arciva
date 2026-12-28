from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..deps import get_settings
from ..security import get_current_user
from ..services import library, trash
from ..services.unfinished_uploads import not_uploaded
from ..storage import PosixStorage
from ..utils.projects import ensure_project_access

router = APIRouter(prefix="/v1", tags=["trash"])


@router.get("/trash", response_model=schemas.TrashPage)
async def list_trash(
    cursor: int = Query(0, ge=0, le=schemas.MAX_ROWS),
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.TrashPage:
    trashed = (models.Asset.user_id == user.id, models.Asset.trashed_at.is_not(None))
    total = await db.scalar(
        select(func.count(models.Asset.id)).where(*trashed),
        execution_options=trash.INCLUDE_DELETED,
    )
    assets = await db.scalars(
        select(models.Asset)
        .where(*trashed)
        .order_by(models.Asset.trashed_at.desc(), models.Asset.id)
        .offset(cursor)
        .limit(limit),
        execution_options=trash.INCLUDE_DELETED,
    )
    storage = PosixStorage.from_env()
    items = [library.hub_asset(asset, storage) for asset in assets]
    waiting = await not_uploaded(db, user.id)
    for item in items:
        item.not_uploaded = item.asset_id in waiting
    end = cursor + len(items)
    return schemas.TrashPage(
        assets=items,
        total=total or 0,
        next_cursor=str(end) if items and end < (total or 0) else None,
        retention_days=get_settings().trash_retention_days,
    )


@router.post("/trash", response_model=schemas.PhotosChanged)
async def move_to_trash(
    body: schemas.PhotoIds,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PhotosChanged:
    return schemas.PhotosChanged(
        changed=await trash.move_to_trash(db, body.asset_ids, user.id)
    )


@router.post("/trash/restore", response_model=schemas.PhotosChanged)
async def restore_from_trash(
    body: schemas.PhotoIds,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PhotosChanged:
    return schemas.PhotosChanged(
        changed=await trash.restore_from_trash(
            db, body.asset_ids, user.id, PosixStorage.from_env()
        )
    )


@router.post("/trash/delete", response_model=schemas.PhotosChanged)
async def delete_for_good(
    body: schemas.TrashDelete,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PhotosChanged:
    if body.all == bool(body.asset_ids):
        raise HTTPException(422, "Name the photos, or choose all")
    return schemas.PhotosChanged(
        changed=await trash.empty_trash(
            db,
            PosixStorage.from_env(),
            user_id=user.id,
            asset_ids=None if body.all else body.asset_ids,
        )
    )


@router.post(
    "/projects/{project_id}/assets:remove", response_model=schemas.PhotosChanged
)
async def remove_from_project(
    project_id: UUID,
    body: schemas.PhotoIds,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PhotosChanged:
    return await _set_removed(db, project_id, body, user, removed=True)


@router.post(
    "/projects/{project_id}/assets:restore", response_model=schemas.PhotosChanged
)
async def restore_to_project(
    project_id: UUID,
    body: schemas.PhotoIds,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PhotosChanged:
    return await _set_removed(db, project_id, body, user, removed=False)


async def _set_removed(
    db: AsyncSession,
    project_id: UUID,
    body: schemas.PhotoIds,
    user: models.User,
    *,
    removed: bool,
) -> schemas.PhotosChanged:
    await ensure_project_access(db, project_id=project_id, user_id=user.id)
    return schemas.PhotosChanged(
        changed=await trash.set_removed(
            db,
            project_id=project_id,
            asset_ids=body.asset_ids,
            user_id=user.id,
            removed=removed,
        )
    )
