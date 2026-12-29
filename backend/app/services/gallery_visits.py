"""Galleries at the address of this server: what visitors see, do and say there.

Pages, rules and answers are those of `backend/share`, as on the gallery host. This is
only where they are kept: in the database, beside the library. Nothing of the library
gets out but the copies in the gallery.
"""

from __future__ import annotations

import functools
import hashlib
import hmac
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Concatenate
from uuid import UUID

from anyio import from_thread
from fastapi import HTTPException, Request
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from backend.share import place, rules

from .. import db as database
from .. import models, schemas
from ..deps import get_settings
from ..models import GalleryComment, GalleryMark, GalleryVisitor
from ..security import is_secure
from ..storage import PosixStorage
from . import galleries, sealed


@dataclass(frozen=True)
class _Own(place.Shared):
    #: What `galleries.visible_photos` says, so that it is asked once for a request.
    visible: dict[int, dict[str, Any]] | None = None


def _transaction[
    **P, R
](
    method: Callable[Concatenate[HomePlace, Session, P], R],
) -> Callable[
    Concatenate[HomePlace, P], R
]:
    """The routes of `backend/share` run in threads, but the database in the loop."""

    @functools.wraps(method)
    def call(self: HomePlace, /, *args: P.args, **options: P.kwargs) -> R:
        async def run() -> R:
            async with database.SessionLocal() as db:
                result = await db.run_sync(
                    lambda session: method(self, session, *args, **options)
                )
                await db.commit()
                return result

        return from_thread.run(run)

    return call


def _utc(time: datetime | None) -> datetime | None:
    # SQLite keeps no time zone.
    return time.replace(tzinfo=timezone.utc) if time and not time.tzinfo else time


def _text(time: datetime | None) -> str | None:
    time = _utc(time)
    return time.isoformat(timespec="seconds") if time else None


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _comment(comment: GalleryComment, name: str | None) -> dict[str, Any]:
    return {
        "id": comment.id,
        "number": comment.number,
        "version": comment.version,
        "visitor_id": comment.visitor_id,
        "name": name,
        "text": comment.text,
        "shape": comment.shape,
        "created_at": _text(comment.created_at),
        "done": comment.done,
    }


class HomePlace:
    """See `backend.share.place.Place`."""

    @property
    def signing_key(self) -> bytes:
        key = get_settings().secret_key.encode("utf-8")
        return hmac.digest(key, b"arciva-gallery-visits", hashlib.sha256)

    def is_secure(self, request: Request) -> bool:
        return is_secure(request)

    @_transaction
    def find(self, db: Session, token: str) -> _Own | None:
        gallery = db.scalar(
            select(models.Gallery)
            .join(models.User, models.User.id == models.Gallery.user_id)
            .where(
                models.Gallery.token == sealed.fingerprint(token),
                # On the gallery host, its own link is the only one.
                models.Gallery.on_host.is_not(True),
                # A locked account shows nothing to anybody.
                models.User.locked_at.is_(None),
                models.User.deleted_at.is_(None),
            )
        )
        ends_at = _utc(gallery.expires_at) if gallery else None
        if gallery is None or (ends_at and ends_at <= _now()):
            return None
        there = set(db.scalars(galleries.present_photos(gallery)))
        photos = galleries.shown_photos(gallery, there)
        return _Own(
            id=gallery.id.hex,
            page=galleries.page_of(gallery, photos),
            password_hash=gallery.password_hash,
            ends_at=_text(ends_at),
            complete=galleries.status(gallery) != "rendering",
            visible=photos,
        )

    @_transaction
    def visitor(
        self, db: Session, gallery: _Own, secret: str | None
    ) -> place.Visitor | None:
        its_own = GalleryVisitor.gallery_id == UUID(gallery.id)
        known = secret and db.scalar(
            select(GalleryVisitor).where(
                its_own, GalleryVisitor.secret == sealed.fingerprint(secret)
            )
        )
        # What was chosen before names were asked for is shown to everybody, as it was
        # then, until somebody goes on with it.
        found = known or db.scalar(
            select(GalleryVisitor).where(its_own, GalleryVisitor.secret.is_(None))
        )
        return (
            place.Visitor(found.id, found.name if known else "", _text(found.sent_at))
            if found
            else None
        )

    @_transaction
    def count_view(self, db: Session, gallery: _Own) -> None:
        # Pages ask again and again until all photos are there.
        if gallery.complete:
            db.execute(
                update(models.Gallery)
                .where(models.Gallery.id == UUID(gallery.id))
                .values(
                    views=func.coalesce(models.Gallery.views, 0) + 1,
                    last_viewed_at=_now(),
                )
            )

    def version(self, gallery: _Own, number: int) -> int | None:
        photo = (gallery.visible or {}).get(number)
        return photo.get("version", 1) if photo else None

    @_transaction
    def photos(
        self, db: Session, gallery: _Own, me: place.Visitor | None
    ) -> list[dict[str, Any]]:
        marks = {}
        if me:
            rows = db.scalars(
                select(GalleryMark).where(GalleryMark.visitor_id == me.id)
            )
            marks = {mark.number: mark for mark in rows}
        return [
            {
                "number": number,
                "version": photo.get("version", 1),
                "width": photo["width"],
                "height": photo["height"],
                "stars": marks[number].stars if number in marks else 0,
                "chosen": number in marks and marks[number].chosen,
            }
            for number, photo in (gallery.visible or {}).items()
        ]

    @_transaction
    def comments(self, db: Session, gallery: _Own) -> list[dict[str, Any]]:
        rows = db.execute(
            select(GalleryComment, GalleryVisitor.name)
            .outerjoin(GalleryVisitor, GalleryVisitor.id == GalleryComment.visitor_id)
            .where(GalleryComment.gallery_id == UUID(gallery.id))
            .order_by(GalleryComment.id)
        )
        return [_comment(comment, name) for comment, name in rows]

    def file(self, gallery_id: str, number: int, version: int, size: str) -> Path:
        storage = PosixStorage.from_env()
        path = galleries.file(storage, UUID(gallery_id), number, size)
        if size == galleries.FULL and not path.is_file():
            # Making it has failed, which the owner reads. Better than no photo.
            return galleries.file(storage, UUID(gallery_id), number, galleries.PREVIEW)
        return path

    @_transaction
    def rename(self, db: Session, me: place.Visitor, name: str) -> None:
        db.execute(
            update(GalleryVisitor).where(GalleryVisitor.id == me.id).values(name=name)
        )

    @_transaction
    def add_visitor(self, db: Session, gallery: _Own, name: str, secret: str) -> None:
        gallery_id = UUID(gallery.id)
        named = {"name": name, "secret": sealed.fingerprint(secret)}
        # Goes on with what was chosen before names were asked for. Only the first can.
        taken = db.execute(
            update(GalleryVisitor)
            .where(
                GalleryVisitor.gallery_id == gallery_id, GalleryVisitor.secret.is_(None)
            )
            .values(**named)
            .execution_options(synchronize_session=False)
        )
        if taken.rowcount:
            return
        count = select(func.count(GalleryVisitor.id)).where(
            GalleryVisitor.gallery_id == gallery_id
        )
        if (db.scalar(count) or 0) >= rules.MAX_VISITORS:
            raise HTTPException(409, place.TOO_MANY_VISITORS)
        db.add(GalleryVisitor(gallery_id=gallery_id, message="", **named))

    @staticmethod
    def _change(db: Session, me: place.Visitor, **values: Any) -> None:
        """Writes first, so that nobody can send the selection in between."""
        changed = db.execute(
            update(GalleryVisitor)
            .where(GalleryVisitor.id == me.id, GalleryVisitor.sent_at.is_(None))
            .values(**(values or {"name": GalleryVisitor.name}))
            .execution_options(synchronize_session=False)
        )
        if not changed.rowcount:
            raise HTTPException(409, place.ALREADY_SENT)

    @_transaction
    def mark(
        self,
        db: Session,
        gallery: _Own,
        me: place.Visitor,
        number: int,
        chosen: bool,
        stars: int,
    ) -> None:
        self._change(db, me)
        self._put(db, me, [number], ("chosen", "stars"), chosen=chosen, stars=stars)

    @_transaction
    def choose(
        self,
        db: Session,
        gallery: _Own,
        me: place.Visitor,
        numbers: list[int],
        chosen: bool,
    ) -> None:
        self._change(db, me)
        self._put(db, me, numbers, ("chosen",), chosen=chosen, stars=0)

    @staticmethod
    def _put(
        db: Session,
        me: place.Visitor,
        numbers: list[int],
        changed: tuple[str, ...],
        **values: Any,
    ) -> None:
        """Marks that are there already change only in `changed`."""
        is_sqlite = db.get_bind().dialect.name == "sqlite"
        insert = sqlite_insert if is_sqlite else postgresql_insert
        put = insert(GalleryMark)
        db.execute(
            put.on_conflict_do_update(
                index_elements=["visitor_id", "number"],
                set_={name: put.excluded[name] for name in changed},
            ),
            [{"visitor_id": me.id, "number": number, **values} for number in numbers],
        )

    @staticmethod
    def _tell_owner(db: Session, gallery: _Own) -> None:
        db.execute(
            update(models.Gallery)
            .where(models.Gallery.id == UUID(gallery.id))
            .values(feedback_new=True)
        )

    @_transaction
    def send(self, db: Session, gallery: _Own, me: place.Visitor, message: str) -> None:
        self._change(db, me, sent_at=_now(), message=message)
        self._tell_owner(db, gallery)

    @_transaction
    def add_comment(
        self,
        db: Session,
        gallery: _Own,
        me: place.Visitor,
        said: rules.Comment,
        version: int | None,
    ) -> dict[str, Any]:
        gallery_id = UUID(gallery.id)
        count = select(func.count(GalleryComment.id)).where(
            GalleryComment.gallery_id == gallery_id
        )
        if (db.scalar(count) or 0) >= rules.MAX_COMMENTS:
            raise HTTPException(409, place.TOO_MANY_COMMENTS)
        comment = GalleryComment(
            gallery_id=gallery_id,
            number=said.number,
            version=version,
            visitor_id=me.id,
            text=said.text,
            shape=said.shape.model_dump(mode="json") if said.shape else None,
            created_at=_now(),
            done=False,
        )
        db.add(comment)
        db.flush()
        self._tell_owner(db, gallery)
        return _comment(comment, me.name)

    @_transaction
    def take_back(
        self, db: Session, gallery: _Own, me: place.Visitor, comment_id: int
    ) -> bool:
        comment = db.scalar(
            select(GalleryComment).where(
                GalleryComment.id == comment_id,
                GalleryComment.gallery_id == UUID(gallery.id),
                GalleryComment.visitor_id == me.id,
            )
        )
        if comment:
            db.delete(comment)
        return comment is not None


# For the owner. The IDs of this server are below zero there, so that they differ from
# those of the gallery host: a gallery can have been in both places.


async def feedback_of(
    db: AsyncSession, shown: Iterable[models.Gallery]
) -> dict[UUID, dict[str, list[dict[str, Any]]]]:
    """What visitors said about these galleries, in the form of `Gallery.feedback`."""
    found: dict[UUID, dict[str, list[dict[str, Any]]]] = {
        gallery.id: {
            part: list((gallery.feedback or {}).get(part, []))
            for part in ("visitors", "marks", "comments")
        }
        for gallery in shown
    }
    # Galleries only move from here to the gallery host, so these were written before.
    later = {id_: said["comments"] for id_, said in found.items()}
    for said in found.values():
        said["comments"] = []
    visitors = await db.scalars(
        select(GalleryVisitor)
        .where(GalleryVisitor.gallery_id.in_(found))
        .order_by(GalleryVisitor.id)
    )
    for visitor in visitors:
        found[visitor.gallery_id]["visitors"].append(
            {
                "id": -visitor.id,
                "name": visitor.name,
                "sent_at": _text(visitor.sent_at),
                "message": visitor.message,
            }
        )
    marks = await db.execute(
        select(GalleryVisitor.gallery_id, GalleryMark)
        .join(GalleryMark, GalleryMark.visitor_id == GalleryVisitor.id)
        .where(
            GalleryVisitor.gallery_id.in_(found),
            GalleryMark.chosen | (GalleryMark.stars > 0),
        )
        .order_by(GalleryMark.number, GalleryMark.visitor_id)
    )
    for gallery_id, mark in marks:
        found[gallery_id]["marks"].append(
            {
                "visitor_id": -mark.visitor_id,
                "number": mark.number,
                "chosen": mark.chosen,
                "stars": mark.stars,
            }
        )
    comments = await db.scalars(
        select(GalleryComment)
        .where(GalleryComment.gallery_id.in_(found))
        .order_by(GalleryComment.id)
    )
    for comment in comments:
        by = comment.visitor_id
        found[comment.gallery_id]["comments"].append(
            {
                **_comment(comment, None),
                "id": -comment.id,
                "visitor_id": None if by is None else -by,
            }
        )
    for id_, comments_there in later.items():
        found[id_]["comments"] += comments_there
    return found


async def project_feedback(
    db: AsyncSession, project_id: UUID, user_id: UUID
) -> list[schemas.GalleryPhotoFeedback]:
    own = (
        await db.scalars(
            select(models.Gallery)
            .where(models.Gallery.user_id == user_id)
            .order_by(models.Gallery.created_at.desc())
        )
    ).all()
    if not own:
        return []
    links = models.ProjectAsset
    present = set(
        await db.scalars(
            select(models.Asset.id)
            .join(links, links.asset_id == models.Asset.id)
            .where(
                links.project_id == project_id,
                links.user_id == user_id,
                models.Asset.user_id == user_id,
            )
        )
    )
    photos = {g.id: galleries.shown_photos(g, present) for g in own}
    shared = [g for g in own if photos[g.id]]
    if not shared:
        return []
    feedback = await feedback_of(db, shared)
    found: dict[UUID, schemas.GalleryPhotoFeedback] = {}
    for gallery in shared:
        said = feedback[gallery.id]
        chosen = {m["number"] for m in said["marks"] if m["chosen"]}
        requests: dict[int, int] = {}
        for comment in said["comments"]:
            number = comment["number"]
            if number is not None and comment["visitor_id"] is not None:
                requests[number] = requests.get(number, 0) + int(not comment["done"])
        for number, photo in photos[gallery.id].items():
            if number not in chosen and number not in requests:
                continue
            asset = UUID(photo["asset_id"])
            if asset not in found:
                found[asset] = schemas.GalleryPhotoFeedback(asset_id=asset)
            item = found[asset]
            if number in chosen:
                item.chosen = True
            if number in requests:
                item.open_comments += requests[number]
                item.galleries.append(gallery.id)
    return list(found.values())


def is_here(id_: int) -> bool:
    """Whether a visitor or comment of `feedback_of` is one of this server."""
    return id_ < 0


async def answer(
    db: AsyncSession, gallery_id: UUID, number: int | None, text: str
) -> None:
    db.add(
        GalleryComment(
            gallery_id=gallery_id,
            number=number,
            text=text,
            created_at=_now(),
            done=False,
        )
    )
    await db.commit()


def _own_comment(gallery_id: UUID, id_: int) -> tuple[Any, ...]:
    return GalleryComment.gallery_id == gallery_id, GalleryComment.id == -id_


async def close_comment(
    db: AsyncSession, gallery_id: UUID, id_: int, done: bool
) -> None:
    await db.execute(
        update(GalleryComment).where(*_own_comment(gallery_id, id_)).values(done=done)
    )
    await db.commit()


async def delete_comment(db: AsyncSession, gallery_id: UUID, id_: int) -> None:
    comment = await db.scalar(
        select(GalleryComment).where(*_own_comment(gallery_id, id_))
    )
    if comment:
        await db.delete(comment)
        await db.commit()


async def reopen(db: AsyncSession, gallery_id: UUID, id_: int | None = None) -> None:
    """This visitor can change the selection again, or without an ID all of them."""
    which = [GalleryVisitor.gallery_id == gallery_id]
    if id_ is not None:
        which.append(GalleryVisitor.id == -id_)
    await db.execute(update(GalleryVisitor).where(*which).values(sent_at=None))
    await db.commit()
