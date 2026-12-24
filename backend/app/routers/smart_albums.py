from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user

router = APIRouter(prefix="/v1/smart-albums", tags=["smart albums"])

MAX_ALBUMS = 100


def _out(album: models.SmartAlbum) -> schemas.SmartAlbumOut:
    return schemas.SmartAlbumOut(id=album.id, name=album.name, filters=album.filters)


@router.get("", response_model=list[schemas.SmartAlbumOut])
async def list_albums(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.SmartAlbumOut]:
    albums = await db.scalars(
        select(models.SmartAlbum)
        .where(models.SmartAlbum.user_id == user.id)
        .order_by(func.lower(models.SmartAlbum.name))
    )
    return [_out(album) for album in albums]


@router.put("", response_model=schemas.SmartAlbumOut)
async def save_album(
    body: schemas.SmartAlbumIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.SmartAlbumOut:
    """Create an album, or replace the filters of the one of the same name."""
    album = await db.scalar(
        select(models.SmartAlbum).where(
            models.SmartAlbum.user_id == user.id, models.SmartAlbum.name == body.name
        )
    )
    if album is None:
        count = await db.scalar(
            select(func.count())
            .select_from(models.SmartAlbum)
            .where(models.SmartAlbum.user_id == user.id)
        )
        if (count or 0) >= MAX_ALBUMS:
            raise HTTPException(
                409, f"You can have {MAX_ALBUMS} albums. Delete one first."
            )
        album = models.SmartAlbum(user_id=user.id, name=body.name)
        db.add(album)
    album.filters = body.filters.model_dump(mode="json", exclude_none=True)
    await db.commit()
    return _out(album)


@router.delete("/{album_id}", status_code=204)
async def delete_album(
    album_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    album = await db.get(models.SmartAlbum, album_id)
    if album is None or album.user_id != user.id:
        raise HTTPException(404, "Album not found")
    await db.delete(album)
    await db.commit()
