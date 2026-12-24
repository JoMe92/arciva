"""Galleries that are shared by link: for their owner, and for everybody with the link."""

from __future__ import annotations

import secrets
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import galleries, videos
from ..services.export_jobs import file_stem
from ..storage import PosixStorage
from ..utils.projects import ensure_project_access

router = APIRouter(prefix="/v1/galleries", tags=["galleries"])
public_router = APIRouter(prefix="/v1/shared/{token}", tags=["shared galleries"])

MAX_GALLERIES = 100
#: Neither search engines nor other websites may learn the address.
PRIVATE_PAGE = {
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
}


def _out(gallery: models.Gallery) -> schemas.GalleryOut:
    return schemas.GalleryOut(
        id=gallery.id,
        title=gallery.title,
        downloads=gallery.downloads,
        expires_at=gallery.expires_at,
        created_at=gallery.created_at,
        token=gallery.token,
        total=gallery.total,
        finished=len(gallery.photos),
        status=galleries.status(gallery),
        error_message=gallery.error_message,
    )


async def _own_gallery(
    gallery_id: UUID,
    db: AsyncSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
) -> models.Gallery:
    gallery = await db.get(models.Gallery, gallery_id)
    if gallery is None or gallery.user_id != user.id:
        raise HTTPException(404, "Gallery not found")
    return gallery


@router.get("", response_model=list[schemas.GalleryOut])
async def list_galleries(
    db: AsyncSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
) -> list[schemas.GalleryOut]:
    rows = await db.scalars(
        select(models.Gallery)
        .where(models.Gallery.user_id == user.id)
        .order_by(models.Gallery.created_at.desc())
    )
    return [_out(gallery) for gallery in rows]


@router.post("", response_model=schemas.GalleryOut, status_code=201)
async def create_gallery(
    body: schemas.GalleryCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
    user: models.User = Depends(get_current_user),
) -> schemas.GalleryOut:
    photo_ids = list(dict.fromkeys(body.photo_ids))
    known = select(models.Asset.id).where(
        models.Asset.id.in_(photo_ids), models.Asset.user_id == user.id
    )
    if body.project_id:
        await ensure_project_access(db, project_id=body.project_id, user_id=user.id)
        known = known.join(
            models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id
        ).where(models.ProjectAsset.project_id == body.project_id)
    if set(await db.scalars(known)) != set(photo_ids):
        raise HTTPException(400, "Some of these photos are not there any more.")
    if await videos.are_among(db, photo_ids):
        raise HTTPException(422, "Galleries cannot have videos. Take them out first.")
    count = await db.scalar(
        select(func.count())
        .select_from(models.Gallery)
        .where(models.Gallery.user_id == user.id)
    )
    if (count or 0) >= MAX_GALLERIES:
        raise HTTPException(
            409, f"You can have {MAX_GALLERIES} galleries. Delete one first."
        )
    gallery = models.Gallery(
        user_id=user.id,
        title=body.title,
        token=secrets.token_urlsafe(32),
        downloads=body.downloads,
        expires_at=body.expires_at,
        total=len(photo_ids),
        photos=[],
    )
    db.add(gallery)
    await db.commit()
    await db.refresh(gallery)
    galleries.announce(gallery.id)
    background_tasks.add_task(galleries.render, gallery.id, body.project_id, photo_ids)
    return _out(gallery)


@router.put("/{gallery_id}", response_model=schemas.GalleryOut)
async def change_gallery(
    body: schemas.GalleryIn,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db),
) -> schemas.GalleryOut:
    gallery.title = body.title
    gallery.downloads = body.downloads
    gallery.expires_at = body.expires_at
    await db.commit()
    return _out(gallery)


@router.delete("/{gallery_id}", status_code=204)
async def delete_gallery(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db),
) -> None:
    gallery_id = gallery.id
    await db.delete(gallery)
    await db.commit()
    galleries.remove_files(PosixStorage.from_env(), gallery_id)


async def _shared_gallery(
    token: str, db: AsyncSession = Depends(get_db)
) -> models.Gallery:
    gallery = await db.scalar(
        select(models.Gallery).where(models.Gallery.token == token)
    )
    expires_at = gallery.expires_at if gallery else None
    if expires_at and expires_at.tzinfo is None:
        # SQLite keeps no time zone.
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if gallery is None or (expires_at and expires_at <= datetime.now(timezone.utc)):
        # The same answer for both, so that nobody learns which links existed.
        raise HTTPException(404, "This gallery does not exist any more.")
    return gallery


@public_router.get("", response_model=schemas.SharedGalleryOut)
async def shared_gallery(
    response: Response,
    gallery: models.Gallery = Depends(_shared_gallery),
    db: AsyncSession = Depends(get_db),
) -> schemas.SharedGalleryOut:
    response.headers.update({**PRIVATE_PAGE, "Cache-Control": "no-store"})
    photos = await galleries.visible_photos(db, gallery)
    return schemas.SharedGalleryOut(
        title=gallery.title,
        downloads=gallery.downloads,
        complete=galleries.status(gallery) != "rendering",
        photos=[
            schemas.SharedPhoto(
                number=number, width=photo["width"], height=photo["height"]
            )
            for number, photo in photos.items()
        ],
    )


@public_router.get("/photos/{number}/{size}")
async def shared_photo(
    request: Request,
    number: int,
    size: str,
    gallery: models.Gallery = Depends(_shared_gallery),
    db: AsyncSession = Depends(get_db),
) -> Response:
    download = size == "download"
    if size not in (galleries.PREVIEW, galleries.THUMB, "download"):
        raise HTTPException(404, "Photo not found")
    if download and not gallery.downloads:
        raise HTTPException(403, "The owner does not offer downloads.")
    path = galleries.file(
        PosixStorage.from_env(),
        gallery.id,
        number,
        galleries.PREVIEW if download else size,
    )
    photos = await galleries.visible_photos(db, gallery)
    if number not in photos or not path.is_file():
        raise HTTPException(404, "Photo not found")
    # Browsers ask each time, so that a deleted gallery is gone at once.
    headers = {
        **PRIVATE_PAGE,
        "Cache-Control": "private, no-cache",
        "ETag": f'"{path.stat().st_mtime_ns:x}-{size}"',
    }
    if request.headers.get("if-none-match") == headers["ETag"]:
        return Response(status_code=304, headers=headers)
    title = file_stem(f"{gallery.title.replace('/', '-')}.x")
    name = f"{title}-{number:03}.jpg" if download else None
    return FileResponse(path, media_type="image/jpeg", headers=headers, filename=name)
