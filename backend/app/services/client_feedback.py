"""Owner-only feedback, grouped before the facts about a visit can be lost."""

from __future__ import annotations

from collections import defaultdict
from typing import Any
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from . import galleries, gallery_visits

Photos = dict[int, dict[str, Any]]
Feedback = dict[str, list[dict[str, Any]]]


def reviews(
    gallery_id: UUID, photos: Photos, feedback: Feedback
) -> dict[int, list[schemas.ClientReview]]:
    """One row per visitor and numbered copy. Never use a display name as a key."""
    by_photo: dict[int, dict[int, schemas.ClientReview]] = defaultdict(dict)

    def visit(number: int, visitor: int) -> schemas.ClientReview:
        visitors = by_photo[number]
        if visitor not in visitors:
            visitors[visitor] = schemas.ClientReview(
                gallery=gallery_id,
                number=number,
                visitor=visitor,
                current_version=photos[number].get("version", 1),
            )
        return visitors[visitor]

    for mark in feedback["marks"]:
        if mark["number"] in photos and (mark["chosen"] or mark["stars"]):
            item = visit(mark["number"], mark["visitor_id"])
            item.stars = mark["stars"]
            item.chosen = mark["chosen"]
            item.version = mark.get("version")
    for comment in feedback["comments"]:
        number, visitor = comment["number"], comment["visitor_id"]
        if number not in photos or visitor is None:
            continue
        item = visit(number, visitor)
        if comment["done"]:
            item.done += 1
            item.done_marked += int(bool(comment["shape"]))
        else:
            item.open += 1
            item.open_marked += int(bool(comment["shape"]))
    return {n: list(group.values()) for n, group in by_photo.items()}


def matches(review: schemas.ClientReview, filters: schemas.ClientFilter) -> bool:
    if filters.gallery and filters.gallery != review.gallery:
        return False
    if filters.visitor is not None and filters.visitor != review.visitor:
        return False
    if filters.chosen and not review.chosen:
        return False
    if filters.stars is not None and (
        not review.stars or (filters.stars and filters.stars != review.stars)
    ):
        return False
    if not filters.comment and not filters.marked:
        return True
    pending = review.open_marked if filters.marked else review.open
    done = review.done_marked if filters.marked else review.done
    if filters.comment == "open":
        return pending > 0
    if filters.comment == "done":
        return done > 0
    return pending + done > 0


async def _scope(
    db: AsyncSession,
    user_id: UUID,
    *,
    project_id: UUID | None = None,
    asset_id: UUID | None = None,
    gallery_id: UUID | None = None,
) -> list[tuple[models.Gallery, Photos]]:
    query = select(models.Gallery).where(models.Gallery.user_id == user_id)
    if gallery_id:
        query = query.where(models.Gallery.id == gallery_id)
    own = (await db.scalars(query.order_by(models.Gallery.created_at.desc()))).all()
    if not own:
        return []
    # Bound the lookup by the galleries, even in a library of millions of photos.
    candidates = list(
        {
            UUID(photo["asset_id"])
            for gallery in own
            for photo in gallery.photos
            if not photo.get("removed")
        }
    )
    if asset_id:
        candidates = [asset_id] if asset_id in candidates else []
    lookup = select(models.Asset.id).where(models.Asset.user_id == user_id)
    if project_id:
        links = models.ProjectAsset
        lookup = lookup.join(links, links.asset_id == models.Asset.id).where(
            links.project_id == project_id, links.user_id == user_id
        )
    present: set[UUID] = set()
    for start in range(0, len(candidates), 5000):
        batch = candidates[start : start + 5000]
        present.update(await db.scalars(lookup.where(models.Asset.id.in_(batch))))
    return [(g, galleries.shown_photos(g, present)) for g in own]


async def feedback_galleries(
    db: AsyncSession, user_id: UUID, project_id: UUID | None
) -> list[schemas.FeedbackGallery]:
    if project_id:
        scope = await _scope(db, user_id, project_id=project_id)
        own = [g for g, photos in scope if photos]
    else:
        own = list(
            await db.scalars(
                select(models.Gallery)
                .where(models.Gallery.user_id == user_id)
                .order_by(models.Gallery.created_at.desc())
            )
        )
    visitors: dict[UUID, list[schemas.FeedbackVisitor]] = defaultdict(list)
    if own:
        local = models.GalleryVisitor
        rows = await db.execute(
            select(local.gallery_id, local.id, local.name)
            .where(local.gallery_id.in_([g.id for g in own]))
            .order_by(local.id)
        )
        earlier = {g.id for g in own if g.on_host}
        for gallery_id, id_, name in rows:
            visitors[gallery_id].append(
                schemas.FeedbackVisitor(
                    id=-id_, name=name, earlier=gallery_id in earlier
                )
            )
    for gallery in own:
        for visitor in (gallery.feedback or {}).get("visitors", []):
            visitors[gallery.id].append(
                schemas.FeedbackVisitor(
                    id=visitor["id"], name=visitor["name"], earlier=False
                )
            )
    return [
        schemas.FeedbackGallery(
            id=g.id,
            title=g.title,
            selection_new=bool(g.feedback_new),
            on_host=bool(g.on_host),
            feedback_revision=g.feedback_revision or 0,
            feedback_checked_at=g.feedback_checked_at,
            visitors=visitors[g.id],
        )
        for g in own
    ]


async def photo_feedback(
    db: AsyncSession,
    user_id: UUID,
    *,
    project_id: UUID | None = None,
    asset_id: UUID | None = None,
    include_reviews: bool = True,
    filters: schemas.ClientFilter | None = None,
) -> list[schemas.GalleryPhotoFeedback]:
    scope = await _scope(
        db,
        user_id,
        project_id=project_id,
        asset_id=asset_id,
        gallery_id=filters.gallery if filters else None,
    )
    own = [g for g, photos in scope if photos or (filters and filters.gallery)]
    data = await gallery_visits.feedback_of(db, own) if own else {}
    if filters and filters.gallery:
        said = data.get(filters.gallery)
        if not said or (
            filters.visitor is not None
            and not any(v["id"] == filters.visitor for v in said["visitors"])
        ):
            raise HTTPException(
                404, "Gallery or visitor no longer available. Change the filter."
            )

    found: dict[UUID, schemas.GalleryPhotoFeedback] = {}
    for gallery, photos in scope:
        if not photos:
            continue
        groups = reviews(gallery.id, photos, data[gallery.id])
        for number, group in groups.items():
            if filters:
                group = [r for r in group if matches(r, filters)]
                if not group:
                    continue
            chosen = any(r.chosen for r in group)
            commented = any(r.open or r.done for r in group)
            if not include_reviews and not chosen and not commented:
                continue
            asset = UUID(photos[number]["asset_id"])
            if asset not in found:
                found[asset] = schemas.GalleryPhotoFeedback(
                    asset_id=asset, reviews=[] if include_reviews else None
                )
            item = found[asset]
            item.chosen |= chosen
            item.open_comments += sum(r.open for r in group)
            if commented and gallery.id not in item.galleries:
                item.galleries.append(gallery.id)
            if item.reviews is not None:
                item.reviews.extend(group)
    return list(found.values())


async def matching_assets(
    db: AsyncSession, user_id: UUID, filters: schemas.ClientFilter
) -> set[UUID]:
    """The hub applies the personal rating on its selected project link."""
    return {
        item.asset_id for item in await photo_feedback(db, user_id, filters=filters)
    }
