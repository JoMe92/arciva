"""Galleries that are shared by link: for their owner, and for everybody with the link."""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from itsdangerous import BadSignature, SignatureExpired, TimestampSigner
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..deps import get_settings
from ..security import get_current_user, hash_password, is_secure, verify_password
from ..services import attempts, galleries, passwords, sealed, videos
from ..services.devices import address_of
from ..services.export_jobs import file_stem
from ..storage import PosixStorage
from ..utils.projects import ensure_project_access
from .export_jobs import check_turn

router = APIRouter(prefix="/v1/galleries", tags=["galleries"])
public_router = APIRouter(prefix="/v1/shared/{token}", tags=["shared galleries"])

MAX_GALLERIES = 100
USUAL_TIME = timedelta(days=30)
#: How long a visitor may look around before the password is asked again.
VISIT_SECONDS = 24 * 60 * 60
#: Neither search engines nor other websites may learn the address.
PRIVATE_PAGE = {
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
}


def _is_new(gallery: models.Gallery) -> bool:
    """Whether a selection has arrived that the owner has not looked at."""
    return gallery.selection_sent_at is not None and gallery.selection_seen_at is None


def _out(gallery: models.Gallery, chosen: int = 0) -> schemas.GalleryOut:
    return schemas.GalleryOut(
        id=gallery.id,
        title=gallery.title,
        downloads=gallery.downloads,
        expires_at=gallery.expires_at,
        created_at=gallery.created_at,
        token=sealed.unseal(gallery.sealed_token),
        total=gallery.total,
        finished=len(gallery.photos),
        status=galleries.status(gallery),
        error_message=gallery.error_message,
        has_password=gallery.password_hash is not None,
        views=gallery.views or 0,
        last_viewed_at=gallery.last_viewed_at,
        selection=bool(gallery.selection),
        selection_limit=gallery.selection_limit,
        selection_sent_at=gallery.selection_sent_at,
        selection_new=_is_new(gallery),
        chosen=chosen,
    )


async def _password_hash(password: str | None, before: str | None) -> str | None:
    if password is None:
        return before
    password = password.strip()
    if not password:
        return None
    if problem := passwords.gallery_problem(password):
        raise HTTPException(422, problem)
    return await hash_password(password)


async def _own_gallery(
    gallery_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.Gallery:
    gallery = await db.get(models.Gallery, gallery_id)
    if gallery is None or gallery.user_id != user.id:
        raise HTTPException(404, "Gallery not found")
    return gallery


@router.get("", response_model=list[schemas.GalleryOut])
async def list_galleries(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.GalleryOut]:
    rows = await db.scalars(
        select(models.Gallery)
        .where(models.Gallery.user_id == user.id)
        .order_by(models.Gallery.created_at.desc())
    )
    chosen = await db.execute(
        select(models.GalleryChoice.gallery_id, func.count())
        .join(models.Gallery, models.Gallery.id == models.GalleryChoice.gallery_id)
        .where(models.Gallery.user_id == user.id, models.GalleryChoice.chosen)
        .group_by(models.GalleryChoice.gallery_id)
    )
    counts = {gallery_id: count for gallery_id, count in chosen}
    return [_out(gallery, counts.get(gallery.id, 0)) for gallery in rows]


@router.post("", response_model=schemas.GalleryOut, status_code=201)
async def create_gallery(
    body: schemas.GalleryCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.GalleryOut:
    check_turn(user.id)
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
    await db.close()
    password_hash = await _password_hash(body.password, None)
    token = secrets.token_urlsafe(32)
    gallery = models.Gallery(
        user_id=user.id,
        title=body.title,
        token=sealed.fingerprint(token),
        sealed_token=sealed.seal(token),
        downloads=body.downloads,
        # Whoever wants a link without an end has to say so.
        expires_at=(
            body.expires_at
            if "expires_at" in body.model_fields_set
            else datetime.now(timezone.utc) + USUAL_TIME
        ),
        password_hash=password_hash,
        views=0,
        total=len(photo_ids),
        photos=[],
        selection=body.selection,
        selection_limit=body.selection_limit,
        project_id=body.project_id,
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
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.GalleryOut:
    gallery_id = gallery.id
    await db.close()
    password_hash = await _password_hash(body.password, gallery.password_hash)
    # The database was free for others while the password was hashed.
    gallery = await db.get(models.Gallery, gallery_id)
    if gallery is None:
        raise HTTPException(404, "Gallery not found")
    gallery.password_hash = password_hash
    gallery.title = body.title
    gallery.downloads = body.downloads
    gallery.expires_at = body.expires_at
    gallery.selection = body.selection
    gallery.selection_limit = body.selection_limit
    await db.commit()
    choices = await galleries.choices(db, gallery_id)
    return _out(gallery, sum(choice.chosen for choice in choices.values()))


@router.get("/{gallery_id}/photos/{number}/thumb")
async def gallery_thumb(
    number: int,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> FileResponse:
    """For the list of the owner. Neither a password nor the end of the link matter."""
    path = galleries.file(PosixStorage.from_env(), gallery.id, number, galleries.THUMB)
    photos = await galleries.visible_photos(db, gallery)
    if number not in photos or not path.is_file():
        raise HTTPException(404, "Photo not found")
    return FileResponse(
        path,
        media_type="image/jpeg",
        headers={"Cache-Control": "private, max-age=3600"},
    )


@router.get("/{gallery_id}/selection", response_model=schemas.GallerySelectionOut)
async def gallery_selection(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.GallerySelectionOut:
    photos = await galleries.visible_photos(db, gallery)
    project_id = await db.scalar(
        select(models.Project.id).where(
            models.Project.id == gallery.project_id,
            models.Project.user_id == gallery.user_id,
        )
    )
    if _is_new(gallery):
        gallery.selection_seen_at = datetime.now(timezone.utc)
        await db.commit()
    return schemas.GallerySelectionOut(
        project_id=project_id,
        sent_at=gallery.selection_sent_at,
        message=gallery.selection_message or "",
        photos=[
            schemas.GalleryChosenPhoto(
                asset_id=photos[number]["asset_id"],
                number=number,
                chosen=choice.chosen,
                note=choice.note,
            )
            for number, choice in (await galleries.choices(db, gallery.id)).items()
            if number in photos and (choice.chosen or choice.note)
        ],
    )


@router.post("/{gallery_id}/selection/reopen", status_code=204)
async def reopen_selection(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Visitors can change their selection again."""
    gallery.selection_sent_at = None
    await db.commit()


@router.delete("/{gallery_id}", status_code=204)
async def delete_gallery(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    gallery_id = gallery.id
    await db.delete(gallery)
    await db.commit()
    galleries.remove_files(PosixStorage.from_env(), gallery_id)


def _visit_cookie(gallery: models.Gallery) -> str:
    return f"arciva_gallery_{gallery.id.hex}"


def _visit_signer() -> TimestampSigner:
    return TimestampSigner(get_settings().secret_key, salt="arciva-gallery")


def _visit_value(gallery: models.Gallery) -> str:
    # Another password ends all visits.
    digest = hashlib.sha256((gallery.password_hash or "").encode("utf-8"))
    return f"{gallery.id}:{digest.hexdigest()[:32]}"


def _may_enter(request: Request, gallery: models.Gallery) -> bool:
    if gallery.password_hash is None:
        return True
    cookie = request.cookies.get(_visit_cookie(gallery), "")
    try:
        value = _visit_signer().unsign(cookie, max_age=VISIT_SECONDS)
    except (BadSignature, SignatureExpired):
        return False
    return secrets.compare_digest(value, _visit_value(gallery).encode("utf-8"))


async def _open_gallery(
    token: str, db: AsyncSession = Depends(get_db, scope="function")
) -> models.Gallery:
    gallery = await db.scalar(
        select(models.Gallery)
        .join(models.User, models.User.id == models.Gallery.user_id)
        .where(
            models.Gallery.token == sealed.fingerprint(token),
            # A locked account shows nothing to anybody.
            models.User.locked_at.is_(None),
        )
    )
    expires_at = gallery.expires_at if gallery else None
    if expires_at and expires_at.tzinfo is None:
        # SQLite keeps no time zone.
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if gallery is None or (expires_at and expires_at <= datetime.now(timezone.utc)):
        # The same answer for both, so that nobody learns which links existed.
        raise HTTPException(404, "This gallery does not exist any more.")
    return gallery


async def _shared_gallery(
    request: Request, gallery: models.Gallery = Depends(_open_gallery)
) -> models.Gallery:
    if not _may_enter(request, gallery):
        raise HTTPException(403, "This gallery has a password.", headers=PRIVATE_PAGE)
    return gallery


@public_router.post("/visit", status_code=204, max_body_size=4096)
async def visit(
    token: str,
    body: schemas.GalleryPassword,
    request: Request,
    gallery: models.Gallery = Depends(_open_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Response:
    """Lets a visitor in who knows the password."""
    response = Response(status_code=204, headers=PRIVATE_PAGE)
    if gallery.password_hash is None:
        return response
    await db.close()
    key = f"{gallery.id}:{attempts.network_of(address_of(request))}"
    attempts.galleries.count(key)
    # Whoever has many addresses must not get around the limit.
    attempts.whole_galleries.count(str(gallery.id))
    if not await verify_password(body.password.strip(), gallery.password_hash):
        raise HTTPException(400, "This password is wrong.")
    attempts.galleries.forget(key)
    response.set_cookie(
        key=_visit_cookie(gallery),
        value=_visit_signer().sign(_visit_value(gallery)).decode("utf-8"),
        httponly=True,
        secure=is_secure(request),
        samesite="lax",
        max_age=VISIT_SECONDS,
        path=f"/v1/shared/{token}",
    )
    return response


@public_router.get("", response_model=schemas.SharedGalleryOut)
async def shared_gallery(
    response: Response,
    gallery: models.Gallery = Depends(_shared_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.SharedGalleryOut:
    response.headers.update({**PRIVATE_PAGE, "Cache-Control": "no-store"})
    photos = await galleries.visible_photos(db, gallery)
    # Pages ask again and again until all photos are there.
    if galleries.status(gallery) != "rendering":
        await db.execute(
            update(models.Gallery)
            .where(models.Gallery.id == gallery.id)
            .values(
                views=func.coalesce(models.Gallery.views, 0) + 1,
                last_viewed_at=datetime.now(timezone.utc),
            )
            .execution_options(synchronize_session=False)
        )
        await db.commit()
    choices = await galleries.choices(db, gallery.id) if gallery.selection else {}
    return schemas.SharedGalleryOut(
        title=gallery.title,
        downloads=gallery.downloads,
        complete=galleries.status(gallery) != "rendering",
        photos=[
            schemas.SharedPhoto(
                number=number,
                width=photo["width"],
                height=photo["height"],
                chosen=number in choices and choices[number].chosen,
                note=choices[number].note if number in choices else "",
            )
            for number, photo in photos.items()
        ],
        selection=bool(gallery.selection),
        selection_limit=gallery.selection_limit,
        selection_sent=gallery.selection_sent_at is not None,
    )


async def _open_selection(
    gallery: models.Gallery = Depends(_shared_gallery),
) -> models.Gallery:
    if not gallery.selection:
        raise HTTPException(403, "The owner does not ask for a selection.")
    if gallery.selection_sent_at is not None:
        raise HTTPException(409, "The selection was already sent.")
    return gallery


@public_router.put("/choices/{number}", status_code=204, max_body_size=4096)
async def choose_photo(
    number: int,
    body: schemas.GalleryChoiceIn,
    gallery: models.Gallery = Depends(_open_selection),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    if number not in await galleries.visible_photos(db, gallery):
        raise HTTPException(404, "Photo not found")
    await galleries.choose(db, gallery.id, number, body.chosen, body.note)


@public_router.post("/choices/send", status_code=204, max_body_size=16384)
async def send_selection(
    body: schemas.GallerySelectionIn,
    gallery: models.Gallery = Depends(_open_selection),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """The visitors have finished."""
    gallery.selection_sent_at = datetime.now(timezone.utc)
    gallery.selection_message = body.message.strip()
    gallery.selection_seen_at = None
    await db.commit()


@public_router.get("/photos/{number}/{size}")
async def shared_photo(
    request: Request,
    number: int,
    size: str,
    gallery: models.Gallery = Depends(_shared_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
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
