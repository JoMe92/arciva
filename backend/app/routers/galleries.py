"""Galleries that are shared by link: for their owner, and for everybody with the link."""

from __future__ import annotations

import asyncio
import hashlib
import secrets
from collections import defaultdict
from collections.abc import Collection
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal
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
from backend.share.rules import passwords as host_passwords
from ..services import (
    attempts,
    galleries,
    gallery_host,
    passwords,
    sealed,
    videos,
)
from ..services.devices import address_of
from ..services.export_jobs import file_stem
from ..storage import PosixStorage
from ..utils.projects import ensure_project_access
from .export_jobs import check_turn

router = APIRouter(prefix="/v1/galleries", tags=["galleries"])
public_router = APIRouter(prefix="/v1/shared/{token}", tags=["shared galleries"])

MAX_GALLERIES = 100
#: In the list of the owner.
FIRST_PHOTOS = 8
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


def _chosen_there(gallery: models.Gallery) -> set[int]:
    """The photos that visitors of the gallery host have chosen."""
    marks = (gallery.feedback or {}).get("marks", [])
    return {mark["number"] for mark in marks if mark["chosen"]}


def _sent_there(gallery: models.Gallery) -> tuple[datetime | None, int]:
    """When a visitor of the gallery host has sent a selection last, and how many
    have chosen photos but not sent them."""
    feedback = gallery.feedback or {}
    visitors = feedback.get("visitors", [])
    waiting = {visitor["id"] for visitor in visitors if not visitor["sent_at"]}
    choosing = {
        mark["visitor_id"] for mark in feedback.get("marks", []) if mark["chosen"]
    }
    sent = [
        datetime.fromisoformat(visitor["sent_at"])
        for visitor in visitors
        if visitor["sent_at"]
    ]
    return max(sent, default=None), len(waiting & choosing)


def _sent(gallery: models.Gallery) -> tuple[datetime | None, int]:
    """The same for both places. A gallery that moved to the gallery host keeps what
    was sent before."""
    here = gallery_host.utc(gallery.selection_sent_at)
    there, choosing = _sent_there(gallery)
    return max(filter(None, (here, there)), default=None), choosing


def _out(
    gallery: models.Gallery, chosen: Collection[int] = (), host: str | None = None
) -> schemas.GalleryOut:
    """`chosen`: the photos that were chosen at this server."""
    token = sealed.unseal(gallery.sealed_token)
    comments = (gallery.feedback or {}).get("comments", [])
    removed = sum(bool(photo.get("removed")) for photo in gallery.photos)
    on_host = bool(gallery.on_host)
    sent_at, choosing = _sent(gallery)
    return schemas.GalleryOut(
        on_host=on_host,
        link=f"{host}/g/{token}" if on_host and host and token else None,
        published=not on_host or gallery.published is not None,
        uploaded=gallery_host.uploaded(gallery),
        publish_problem=gallery.publish_problem,
        text=gallery.text or "",
        sender=gallery.sender or "",
        stars=bool(gallery.stars),
        comments_allowed=bool(gallery.comments_allowed),
        full_size=bool(gallery.full_size),
        cover=gallery.cover,
        open_comments=sum(
            comment["visitor_id"] is not None and not comment["done"]
            for comment in comments
        ),
        id=gallery.id,
        title=gallery.title,
        downloads=gallery.downloads,
        expires_at=gallery.expires_at,
        created_at=gallery.created_at,
        token=token,
        total=gallery.total - removed,
        finished=len(gallery.photos) - removed,
        status=galleries.status(gallery),
        error_message=gallery.error_message,
        has_password=gallery.password_hash is not None,
        views=gallery.views or 0,
        last_viewed_at=gallery.last_viewed_at,
        selection=bool(gallery.selection),
        selection_limit=gallery.selection_limit,
        selection_sent_at=sent_at,
        still_choosing=choosing,
        selection_new=_is_new(gallery) or bool(gallery.feedback_new),
        chosen=len(_chosen_there(gallery).union(chosen)),
        first_photos=[
            {"number": number, "version": photo.get("version", 1)}
            for number, photo in enumerate(gallery.photos, start=1)
            if not photo.get("removed")
        ][:FIRST_PHOTOS],
    )


async def _password_hash(
    password: str | None, before: str | None, on_host: bool
) -> str | None:
    if password is None:
        return before
    password = password.strip()
    if not password:
        return None
    if problem := passwords.gallery_problem(password):
        raise HTTPException(422, problem)
    if on_host:
        # It has less memory to check a password with.
        return await asyncio.to_thread(host_passwords.hash, password)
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
    fresh: bool = False,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.GalleryOut]:
    """`fresh` also asks the gallery host, for the next answer."""
    if fresh:
        gallery_host.wake(fetch=True)
    host = await gallery_host.address(db)
    rows = await db.scalars(
        select(models.Gallery)
        .where(models.Gallery.user_id == user.id)
        .order_by(models.Gallery.created_at.desc())
    )
    chosen: defaultdict[UUID, set[int]] = defaultdict(set)
    for gallery_id, number in await db.execute(
        select(models.GalleryChoice.gallery_id, models.GalleryChoice.number)
        .join(models.Gallery, models.Gallery.id == models.GalleryChoice.gallery_id)
        .where(models.Gallery.user_id == user.id, models.GalleryChoice.chosen)
    ):
        chosen[gallery_id].add(number)
    return [_out(gallery, chosen[gallery.id], host) for gallery in rows]


async def _checked_photos(
    db: AsyncSession, user: models.User, ids: list[UUID], project_id: UUID | None
) -> list[UUID]:
    photo_ids = list(dict.fromkeys(ids))
    known = select(models.Asset.id).where(
        models.Asset.id.in_(photo_ids), models.Asset.user_id == user.id
    )
    if project_id:
        await ensure_project_access(db, project_id=project_id, user_id=user.id)
        known = known.join(
            models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id
        ).where(models.ProjectAsset.project_id == project_id)
    if set(await db.scalars(known)) != set(photo_ids):
        raise HTTPException(400, "Some of these photos are not there any more.")
    if await videos.are_among(db, photo_ids):
        raise HTTPException(422, "Galleries cannot have videos. Take them out first.")
    return photo_ids


@router.post("", response_model=schemas.GalleryOut, status_code=201)
async def create_gallery(
    body: schemas.GalleryCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.GalleryOut:
    check_turn(user.id)
    host = await gallery_host.address(db)
    if body.on_host and host is None:
        raise HTTPException(409, "Arciva is not connected to a gallery host.")
    photo_ids = await _checked_photos(db, user, body.photo_ids, body.project_id)
    if body.delivers_id:
        await _own_gallery(body.delivers_id, db, user)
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
    password_hash = await _password_hash(body.password, None, body.on_host)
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
        on_host=body.on_host,
        delivers_id=body.delivers_id,
    )
    _take_options(gallery, body)
    db.add(gallery)
    await db.commit()
    await db.refresh(gallery)
    galleries.announce(gallery.id)
    background_tasks.add_task(galleries.render, gallery.id, body.project_id, photo_ids)
    return _out(gallery, host=host)


def _photo(
    request: Request,
    path: Path,
    size: str,
    headers: dict[str, str] | None = None,
    name: str | None = None,
) -> Response:
    """Browsers ask each time, so that a deleted gallery is gone at once."""
    headers = {
        **(headers or {}),
        "Cache-Control": "private, no-cache",
        "ETag": f'"{path.stat().st_mtime_ns:x}-{size}"',
    }
    if request.headers.get("if-none-match") == headers["ETag"]:
        return Response(status_code=304, headers=headers)
    return FileResponse(path, media_type="image/jpeg", headers=headers, filename=name)


def _take_options(gallery: models.Gallery, body: schemas.GalleryIn) -> None:
    """What only the gallery host knows."""
    gallery.text = body.text.strip()
    gallery.sender = body.sender.strip()
    gallery.stars = body.stars
    gallery.comments_allowed = body.comments_allowed
    gallery.full_size = body.downloads and body.full_size
    gallery.cover = body.cover


@router.put("/{gallery_id}", response_model=schemas.GalleryOut)
async def change_gallery(
    body: schemas.GalleryIn,
    background_tasks: BackgroundTasks,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.GalleryOut:
    gallery_id = gallery.id
    await db.close()
    password_hash = await _password_hash(
        body.password, gallery.password_hash, bool(gallery.on_host)
    )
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
    _take_options(gallery, body)
    if gallery.full_size and galleries.status(gallery) == "ready":
        if any("full" not in photo.get("files", {}) for photo in gallery.photos):
            await _make_again(db, gallery, background_tasks)
    await db.commit()
    gallery_host.wake()
    return await _with_choices(db, gallery)


async def _with_choices(
    db: AsyncSession, gallery: models.Gallery
) -> schemas.GalleryOut:
    choices = await galleries.choices(db, gallery.id)
    return _out(gallery, _chosen(choices), await gallery_host.address(db))


def _chosen(choices: dict[int, models.GalleryChoice]) -> set[int]:
    return {number for number, choice in choices.items() if choice.chosen}


@router.post("/{gallery_id}/publish", response_model=schemas.GalleryOut)
async def publish_gallery(
    body: schemas.GalleryPublishIn,
    background_tasks: BackgroundTasks,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.GalleryOut:
    """Move a gallery of this server to the gallery host.

    What visitors chose and wrote so far stays here, see `gallery_selection`.
    """
    gallery_id = gallery.id
    await _may_publish(db, gallery)
    password_hash = None
    if (body.password or "").strip():
        await db.close()
        password_hash = await _password_hash(body.password, None, True)
        # The database was free for others meanwhile.
        gallery = await db.get(models.Gallery, gallery_id)
        if gallery is None:
            raise HTTPException(404, "Gallery not found")
        await _may_publish(db, gallery)
    elif gallery.password_hash is not None:
        # The gallery host has too little memory to check the hash of this server, and
        # nobody can make another one of it. Without a password, all would be open.
        raise HTTPException(422, "Enter the password for visitors again.")
    photos = await galleries.visible_photos(db, gallery)
    needed = {galleries.THUMB, galleries.PREVIEW}
    if gallery.full_size:
        needed.add(galleries.FULL)
    if any(needed - photo.get("files", {}).keys() for photo in photos.values()):
        _not_busy(gallery)
        check_turn(gallery.user_id)
        await _make_again(db, gallery, background_tasks)
    # The old link may be in the log of a proxy, and must not lead to the new one.
    token = secrets.token_urlsafe(32)
    gallery.token = sealed.fingerprint(token)
    gallery.sealed_token = sealed.seal(token)
    gallery.password_hash = password_hash
    gallery.on_host = True
    gallery.published = gallery.publish_problem = None
    # They count for a link.
    gallery.views, gallery.last_viewed_at = 0, None
    await db.commit()
    gallery_host.wake()
    return await _with_choices(db, gallery)


async def _may_publish(db: AsyncSession, gallery: models.Gallery) -> None:
    if gallery.on_host:
        raise HTTPException(409, "This gallery is on the internet already.")
    if await gallery_host.address(db) is None:
        raise HTTPException(409, "Arciva is not connected to a gallery host.")
    if galleries.status(gallery) == "failed":
        raise HTTPException(
            409, "Some photos could not be prepared. Update the photos first."
        )


async def _make_again(
    db: AsyncSession, gallery: models.Gallery, background_tasks: BackgroundTasks
) -> None:
    photos = await galleries.visible_photos(db, gallery)
    gallery.error_message = None
    # What could not be prepared is not part of the gallery any more.
    gallery.total = len(gallery.photos)
    galleries.announce(gallery.id)
    background_tasks.add_task(
        galleries.render,
        gallery.id,
        await _project_of(db, gallery),
        [UUID(photo["asset_id"]) for photo in photos.values()],
        list(photos),
    )


async def _project_of(db: AsyncSession, gallery: models.Gallery) -> UUID | None:
    return await db.scalar(
        select(models.Project.id).where(
            models.Project.id == gallery.project_id,
            models.Project.user_id == gallery.user_id,
        )
    )


def _not_busy(gallery: models.Gallery) -> None:
    if galleries.status(gallery) == "rendering":
        raise HTTPException(409, "The photos of this gallery are still prepared.")


@router.get("/{gallery_id}", response_model=schemas.GalleryDetail)
async def gallery_detail(
    fresh: bool = False,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.GalleryDetail:
    """Which photos are shared, and what visitors said about them."""
    if fresh and gallery.on_host:
        gallery_host.wake(fetch=True)
    host = await gallery_host.address(db)
    photos = await galleries.visible_photos(db, gallery)
    here = await galleries.choices(db, gallery.id)
    delivery = await db.scalar(
        select(models.Gallery)
        .where(
            models.Gallery.delivers_id == gallery.id,
            models.Gallery.user_id == gallery.user_id,
        )
        .order_by(models.Gallery.created_at.desc())
        .limit(1)
    )
    feedback = gallery.feedback or {}
    names = {visitor["id"]: visitor["name"] for visitor in feedback.get("visitors", [])}
    marks = feedback.get("marks", [])
    return schemas.GalleryDetail(
        **_out(gallery, _chosen(here), host).model_dump(),
        delivery=delivery
        and schemas.GalleryDeliveryOut(
            id=delivery.id,
            created_at=delivery.created_at,
            on_host=bool(delivery.on_host),
            ready=galleries.status(delivery) == "ready"
            and (not delivery.on_host or delivery.published is not None),
        ),
        project_id=await _project_of(db, gallery),
        photos=[
            schemas.GalleryPhotoOut(
                number=number,
                asset_id=photo["asset_id"],
                version=photo.get("version", 1),
                width=photo["width"],
                height=photo["height"],
                chosen_by=[
                    names.get(mark["visitor_id"], "")
                    for mark in marks
                    if mark["number"] == number and mark["chosen"]
                ]
                + ([""] if number in here and here[number].chosen else []),
                note=here[number].note if number in here else "",
                stars=[
                    (names.get(mark["visitor_id"], ""), mark["stars"])
                    for mark in marks
                    if mark["number"] == number and mark["stars"]
                ],
            )
            for number, photo in photos.items()
        ],
        visitors=[
            schemas.GalleryVisitorOut(
                **visitor,
                chosen=sum(
                    mark["visitor_id"] == visitor["id"] and mark["chosen"]
                    for mark in marks
                ),
            )
            for visitor in feedback.get("visitors", [])
        ],
        comments=[
            schemas.GalleryCommentOut(
                **{key: comment[key] for key in _COMMENT},
                by_owner=comment["visitor_id"] is None,
                name=names.get(comment["visitor_id"]),
            )
            for comment in feedback.get("comments", [])
        ],
    )


_COMMENT = ("id", "number", "text", "shape", "created_at", "done")


@router.post("/{gallery_id}/seen", status_code=204)
async def seen(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """The owner has looked at the feedback."""
    gallery.feedback_new = False
    if _is_new(gallery):
        gallery.selection_seen_at = datetime.now(timezone.utc)
    await db.commit()


@router.get("/{gallery_id}/photos/{number}/{size}")
async def own_photo(
    request: Request,
    number: int,
    size: Literal["thumb", "preview"],
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Response:
    """The copy that visitors see. Neither a password nor the end of the link matter."""
    path = galleries.file(PosixStorage.from_env(), gallery.id, number, size)
    if number not in await galleries.visible_photos(db, gallery) or not path.is_file():
        raise HTTPException(404, "Photo not found")
    return _photo(request, path, size)


@router.post("/{gallery_id}/photos", status_code=204)
async def add_photos(
    body: schemas.GalleryPhotosIn,
    background_tasks: BackgroundTasks,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    """Those that are in the gallery already stay as they are."""
    _not_busy(gallery)
    check_turn(user.id)
    there = {
        photo["asset_id"]
        for photo in (await galleries.visible_photos(db, gallery)).values()
    }
    photo_ids = [
        photo_id
        for photo_id in await _checked_photos(db, user, body.photo_ids, None)
        if str(photo_id) not in there
    ]
    if len(there) + len(photo_ids) > 500:
        raise HTTPException(422, "A gallery can have up to 500 photos.")
    if not photo_ids:
        return
    # The edits are those of the project of the gallery, if the photos are in it.
    project_id = await _project_of(db, gallery)
    if project_id:
        links = select(func.count()).where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.asset_id.in_(photo_ids),
        )
        if await db.scalar(links) != len(photo_ids):
            project_id = None
    gallery.error_message = None
    gallery.total = len(gallery.photos) + len(photo_ids)
    await db.commit()
    galleries.announce(gallery.id)
    background_tasks.add_task(galleries.render, gallery.id, project_id, photo_ids)


@router.post("/{gallery_id}/refresh", status_code=204)
async def refresh_photos(
    background_tasks: BackgroundTasks,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Make all copies again, with the edits the photos have now."""
    _not_busy(gallery)
    check_turn(gallery.user_id)
    await _make_again(db, gallery, background_tasks)
    await db.commit()


@router.delete("/{gallery_id}/photos/{number}", status_code=204)
async def remove_photo(
    number: int,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """The photo stays in the library. The others keep their numbers."""
    _not_busy(gallery)
    if number not in await galleries.visible_photos(db, gallery):
        raise HTTPException(404, "Photo not found")
    photos = list(gallery.photos)
    photos[number - 1] = {**photos[number - 1], "removed": True}
    gallery.photos = photos
    await db.commit()
    for size in (galleries.THUMB, galleries.PREVIEW, galleries.FULL):
        path = galleries.file(PosixStorage.from_env(), gallery.id, number, size)
        path.unlink(missing_ok=True)
    gallery_host.wake()


async def _on_host(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> UUID:
    if not gallery.on_host or gallery.published is None:
        raise HTTPException(409, "This gallery is not on the gallery host.")
    gallery_id = gallery.id
    # The gallery host may take a while to wake up.
    await db.close()
    return gallery_id


async def _order(gallery_id: UUID, method: str, path: str, **options) -> None:
    try:
        await gallery_host.order(gallery_id, method, path, **options)
    except gallery_host.HostProblem as exc:
        raise HTTPException(502, str(exc)) from exc


@router.post("/{gallery_id}/comments", status_code=204)
async def answer(
    body: schemas.GalleryAnswerIn, gallery_id: UUID = Depends(_on_host)
) -> None:
    """Visitors read it below their comments."""
    await _order(gallery_id, "POST", "comments", json=body.model_dump())


@router.put("/{gallery_id}/comments/{comment_id}", status_code=204)
async def change_comment(
    comment_id: int,
    body: schemas.GalleryCommentChange,
    gallery_id: UUID = Depends(_on_host),
) -> None:
    path = f"comments/{comment_id}"
    await _order(gallery_id, "PUT", path, json=body.model_dump())


@router.delete("/{gallery_id}/comments/{comment_id}", status_code=204)
async def delete_comment(comment_id: int, gallery_id: UUID = Depends(_on_host)) -> None:
    await _order(gallery_id, "DELETE", f"comments/{comment_id}")


@router.post("/{gallery_id}/visitors/{visitor_id}/reopen", status_code=204)
async def reopen_visitor(visitor_id: int, gallery_id: UUID = Depends(_on_host)) -> None:
    """This visitor can change the selection again."""
    await _order(gallery_id, "POST", f"visitors/{visitor_id}/reopen")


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
    # What any visitor chose, on the gallery host and before at this server.
    here = await galleries.choices(db, gallery.id)
    chosen = _chosen_there(gallery) | _chosen(here)
    notes = {number: choice.note for number, choice in here.items() if choice.note}
    return schemas.GallerySelectionOut(
        project_id=project_id,
        sent_at=_sent(gallery)[0],
        message=gallery.selection_message or "",
        photos=[
            schemas.GalleryChosenPhoto(
                asset_id=photos[number]["asset_id"],
                number=number,
                chosen=number in chosen,
                note=notes.get(number, ""),
            )
            for number in sorted((chosen | notes.keys()) & photos.keys())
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
    gallery_host.wake(fetch=True)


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
            # On the gallery host, its own link is the only one.
            models.Gallery.on_host.is_not(True),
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
    title = file_stem(f"{gallery.title.replace('/', '-')}.x")
    name = f"{title}-{number:03}.jpg" if download else None
    return _photo(request, path, size, PRIVATE_PAGE, name)
