"""Galleries that are shared by link, for their owner.

What visitors see and do is in `backend/share`.
"""

from __future__ import annotations

import asyncio
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from backend.share import rules
from ..services import (
    galleries,
    gallery_host,
    gallery_visits,
    passwords,
    sealed,
    videos,
)
from ..storage import PosixStorage
from ..utils.projects import ensure_project_access
from .export_jobs import check_turn

router = APIRouter(prefix="/v1/galleries", tags=["galleries"])
public_router = APIRouter(prefix="/v1/shared/{token}", tags=["shared galleries"])

MAX_GALLERIES = 100
#: In the list of the owner.
FIRST_PHOTOS = 8
USUAL_TIME = timedelta(days=30)

#: What visitors said, see `gallery_visits.feedback_of`.
Feedback = dict[str, list[dict[str, Any]]]


def _sent(feedback: Feedback) -> tuple[str | None, int]:
    """When a visitor has sent a selection last, and how many have chosen photos but not
    sent them."""
    visitors = feedback["visitors"]
    waiting = {visitor["id"] for visitor in visitors if not visitor["sent_at"]}
    choosing = {mark["visitor_id"] for mark in feedback["marks"] if mark["chosen"]}
    sent = [visitor["sent_at"] for visitor in visitors if visitor["sent_at"]]
    return max(sent, default=None, key=datetime.fromisoformat), len(waiting & choosing)


def _chosen(feedback: Feedback) -> set[int]:
    return {mark["number"] for mark in feedback["marks"] if mark["chosen"]}


async def _out_of(db: AsyncSession, gallery: models.Gallery) -> schemas.GalleryOut:
    feedback = await gallery_visits.feedback_of(db, [gallery])
    return _out(gallery, feedback[gallery.id], await gallery_host.address(db))


def _out(
    gallery: models.Gallery, feedback: Feedback, host: str | None
) -> schemas.GalleryOut:
    token = sealed.unseal(gallery.sealed_token)
    removed = sum(bool(photo.get("removed")) for photo in gallery.photos)
    on_host = bool(gallery.on_host)
    sent_at, choosing = _sent(feedback)
    return schemas.GalleryOut(
        on_host=on_host,
        link=f"{host}/g/{token}" if on_host and host and token else None,
        published=not on_host or gallery.published is not None,
        publish_problem=gallery.publish_problem,
        text=gallery.text or "",
        sender=gallery.sender or "",
        stars=bool(gallery.stars),
        comments_allowed=bool(gallery.comments_allowed),
        full_size=bool(gallery.full_size),
        cover=gallery.cover,
        open_comments=sum(
            comment["visitor_id"] is not None and not comment["done"]
            for comment in feedback["comments"]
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
        selection_new=bool(gallery.feedback_new),
        chosen=len(_chosen(feedback)),
        first_photos=[
            {"number": number, "version": photo.get("version", 1)}
            for number, photo in enumerate(gallery.photos, start=1)
            if not photo.get("removed")
        ][:FIRST_PHOTOS],
    )


async def _password_hash(password: str | None, before: str | None) -> str | None:
    if password is None:
        return before
    password = password.strip()
    if not password:
        return None
    if problem := passwords.gallery_problem(password):
        raise HTTPException(422, problem)
    # As the gallery host needs it, which has less memory to check a password with.
    return await asyncio.to_thread(rules.passwords.hash, password)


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
    own = rows.all()
    feedback = await gallery_visits.feedback_of(db, own)
    return [_out(gallery, feedback[gallery.id], host) for gallery in own]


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
        on_host=body.on_host,
    )
    _take_options(gallery, body)
    db.add(gallery)
    await db.commit()
    await db.refresh(gallery)
    galleries.announce(gallery.id)
    background_tasks.add_task(galleries.render, gallery.id, body.project_id, photo_ids)
    return await _out_of(db, gallery)


def _photo(
    request: Request,
    path: Path,
    size: str,
) -> Response:
    """Browsers ask each time, so that a deleted gallery is gone at once."""
    headers = {
        "Cache-Control": "private, no-cache",
        "ETag": f'"{path.stat().st_mtime_ns:x}-{size}"',
    }
    if request.headers.get("if-none-match") == headers["ETag"]:
        return Response(status_code=304, headers=headers)
    return FileResponse(path, media_type="image/jpeg", headers=headers)


def _take_options(gallery: models.Gallery, body: schemas.GalleryIn) -> None:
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
    _take_options(gallery, body)
    if gallery.full_size and galleries.status(gallery) == "ready":
        if any("full" not in photo.get("files", {}) for photo in gallery.photos):
            await _make_again(db, gallery, background_tasks)
    await db.commit()
    gallery_host.wake()
    return await _out_of(db, gallery)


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
    feedback = (await gallery_visits.feedback_of(db, [gallery]))[gallery.id]
    names = {visitor["id"]: visitor["name"] for visitor in feedback["visitors"]}
    marks = feedback["marks"]
    return schemas.GalleryDetail(
        **_out(gallery, feedback, host).model_dump(),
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
                ],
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
            for visitor in feedback["visitors"]
        ],
        comments=[
            schemas.GalleryCommentOut(
                **{key: comment[key] for key in _COMMENT},
                by_owner=comment["visitor_id"] is None,
                name=names.get(comment["visitor_id"]),
            )
            for comment in feedback["comments"]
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


async def _order(
    db: AsyncSession, gallery: models.Gallery, method: str, path: str, **options: Any
) -> None:
    """Passes on what the owner says to the gallery host."""
    if not gallery.on_host or gallery.published is None:
        raise HTTPException(409, "This gallery is not on the gallery host.")
    gallery_id = gallery.id
    # The gallery host may take a while to wake up.
    await db.close()
    try:
        await gallery_host.order(gallery_id, method, path, **options)
    except gallery_host.HostProblem as exc:
        raise HTTPException(502, str(exc)) from exc


@router.post("/{gallery_id}/comments", status_code=204)
async def answer(
    body: schemas.GalleryAnswerIn,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Visitors read it below their comments."""
    if gallery.on_host:
        await _order(db, gallery, "POST", "comments", json=body.model_dump())
    else:
        await gallery_visits.answer(db, gallery.id, body.number, body.text)


@router.put("/{gallery_id}/comments/{comment_id}", status_code=204)
async def change_comment(
    comment_id: int,
    body: schemas.GalleryCommentChange,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    if gallery_visits.is_here(comment_id):
        await gallery_visits.close_comment(db, gallery.id, comment_id, body.done)
    else:
        path = f"comments/{comment_id}"
        await _order(db, gallery, "PUT", path, json=body.model_dump())


@router.delete("/{gallery_id}/comments/{comment_id}", status_code=204)
async def delete_comment(
    comment_id: int,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    if gallery_visits.is_here(comment_id):
        await gallery_visits.delete_comment(db, gallery.id, comment_id)
    else:
        await _order(db, gallery, "DELETE", f"comments/{comment_id}")


@router.post("/{gallery_id}/visitors/{visitor_id}/reopen", status_code=204)
async def reopen_visitor(
    visitor_id: int,
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """This visitor can change the selection again."""
    if gallery_visits.is_here(visitor_id):
        await gallery_visits.reopen(db, gallery.id, visitor_id)
    else:
        await _order(db, gallery, "POST", f"visitors/{visitor_id}/reopen")


@router.get("/{gallery_id}/selection", response_model=schemas.GallerySelectionOut)
async def gallery_selection(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.GallerySelectionOut:
    """What any visitor has chosen, or written about a photo."""
    photos = await galleries.visible_photos(db, gallery)
    feedback = (await gallery_visits.feedback_of(db, [gallery]))[gallery.id]
    if gallery.feedback_new:
        gallery.feedback_new = False
        await db.commit()
    chosen = _chosen(feedback)
    notes: dict[int, list[str]] = {}
    for comment in feedback["comments"]:
        if comment["visitor_id"] is not None and comment["number"] is not None:
            notes.setdefault(comment["number"], []).append(comment["text"])
    messages = [
        (visitor["name"], visitor["message"])
        for visitor in feedback["visitors"]
        if visitor["sent_at"] and visitor["message"]
    ]
    return schemas.GallerySelectionOut(
        project_id=await _project_of(db, gallery),
        sent_at=_sent(feedback)[0],
        message=(
            messages[0][1]
            if len(messages) == 1
            else "\n\n".join(
                f"{name}: {text}" if name else text for name, text in messages
            )
        ),
        photos=[
            schemas.GalleryChosenPhoto(
                asset_id=photos[number]["asset_id"],
                number=number,
                chosen=number in chosen,
                note="\n".join(notes.get(number, [])),
            )
            for number in sorted((chosen | notes.keys()) & photos.keys())
        ],
    )


@router.post("/{gallery_id}/selection/reopen", status_code=204)
async def reopen_selection(
    gallery: models.Gallery = Depends(_own_gallery),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """All visitors at this server can change their selection again."""
    await gallery_visits.reopen(db, gallery.id)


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


# Browsers may still have the page of an earlier version. It shows these texts.
@public_router.put("/choices/{number}", status_code=204)
@public_router.post("/choices/send", status_code=204)
async def earlier_page() -> None:
    raise HTTPException(409, "This page is out of date. Please load it again.")
