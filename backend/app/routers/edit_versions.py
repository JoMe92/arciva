from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import edit_images, quick_fixes
from ..storage import PosixStorage

router = APIRouter(
    prefix="/v1/projects/{project_id}/assets/{asset_id}/versions",
    tags=["edit versions"],
)

MAX_VERSIONS = 50


async def _link_id(
    project_id: UUID,
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> UUID:
    link_id = await db.scalar(
        select(models.ProjectAsset.id).where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.asset_id == asset_id,
            models.ProjectAsset.user_id == user.id,
        )
    )
    if link_id is None:
        raise HTTPException(404, "Photo not found in this project")
    return link_id


def _out(version: models.EditVersion) -> schemas.EditVersionOut:
    return schemas.EditVersionOut(
        id=version.id,
        name=version.name,
        adjustments=version.edits.get("quick_fix") or {},
    )


@router.get("", response_model=list[schemas.EditVersionOut])
async def list_versions(
    link_id: UUID = Depends(_link_id),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> list[schemas.EditVersionOut]:
    versions = await db.scalars(
        select(models.EditVersion)
        .where(models.EditVersion.link_id == link_id)
        .order_by(models.EditVersion.created_at, func.lower(models.EditVersion.name))
    )
    return [_out(version) for version in versions]


@router.put("", response_model=schemas.EditVersionOut)
async def save_version(
    asset_id: UUID,
    body: schemas.EditVersionIn,
    link_id: UUID = Depends(_link_id),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.EditVersionOut:
    """Keep edits under a name, or replace the version of the same name."""
    if edit_images.missing(PosixStorage.from_env(), asset_id, body.adjustments):
        raise HTTPException(422, "A file of these edits is missing.")
    version = await db.scalar(
        select(models.EditVersion).where(
            models.EditVersion.link_id == link_id,
            models.EditVersion.name == body.name,
        )
    )
    if version is None:
        count = await db.scalar(
            select(func.count())
            .select_from(models.EditVersion)
            .where(models.EditVersion.link_id == link_id)
        )
        if (count or 0) >= MAX_VERSIONS:
            raise HTTPException(
                409, f"A photo can have {MAX_VERSIONS} versions. Delete one first."
            )
        version = models.EditVersion(link_id=link_id, name=body.name)
        db.add(version)
    version.edits = {
        "quick_fix": body.adjustments.model_dump(mode="json", exclude_none=True)
    }
    await quick_fixes.edits_arrived(db, [asset_id])
    await db.commit()
    return _out(version)


@router.delete("/{version_id}", status_code=204)
async def delete_version(
    version_id: UUID,
    link_id: UUID = Depends(_link_id),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    version = await db.get(models.EditVersion, version_id)
    if version is None or version.link_id != link_id:
        raise HTTPException(404, "Version not found")
    await db.delete(version)
    await db.commit()
