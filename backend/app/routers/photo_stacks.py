from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import photo_stacks
from ..utils.projects import ensure_project_access

router = APIRouter(prefix="/v1/projects/{project_id}/stacks", tags=["photo stacks"])


async def _project(
    project_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> UUID:
    await ensure_project_access(db, project_id=project_id, user_id=user.id)
    return project_id


@router.get("", response_model=list[schemas.PhotoStack])
async def list_stacks(
    project_id: UUID = Depends(_project),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.PhotoStack]:
    return await photo_stacks.list_stacks(db, project_id, user_id=user.id)


@router.put("", response_model=list[schemas.PhotoStack])
async def make_stack(
    body: schemas.PhotoStackIn,
    project_id: UUID = Depends(_project),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.PhotoStack]:
    """Put photos on a stack, or another photo of a stack on top. Returns all stacks."""
    try:
        await photo_stacks.make_stack(
            db, project_id, body.asset_ids, body.cover_id, user_id=user.id
        )
    except photo_stacks.UnknownPhotos:
        raise HTTPException(404, "Some photos are not in this project.") from None
    return await photo_stacks.list_stacks(db, project_id, user_id=user.id)


@router.post(":dissolve", response_model=list[schemas.PhotoStack])
async def dissolve_stacks(
    body: schemas.StackedPhotos,
    project_id: UUID = Depends(_project),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.PhotoStack]:
    """Dissolve the stacks that have any of these photos. Returns those that are left."""
    try:
        await photo_stacks.dissolve_stacks(
            db, project_id, body.asset_ids, user_id=user.id
        )
    except photo_stacks.UnknownPhotos:
        raise HTTPException(404, "Some photos are not in this project.") from None
    return await photo_stacks.list_stacks(db, project_id, user_id=user.id)
