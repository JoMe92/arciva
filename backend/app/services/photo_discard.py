"""Photos of a phone that their owner will hardly miss.

The AI says how much, and why. That is only a suggestion: nothing is ever deleted because
of it, and whatever the user says about a photo ends it.
"""

from __future__ import annotations

from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import ColumnElement, and_, exists, false, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from .. import models, schemas
from . import recognition_settings, thing_kinds
from .app_settings import get_app_setting
from .pairing import find_partner, same_shot
from .photo_opinion import Worth
from .photo_source import PHONE, UNKNOWN

#: A photo that is missed less than this gets a suggestion. Measured, see
#: `openspec/changes/phone-photos/design.md`.
MISSED_FROM = 20

# SQLite limits the number of values in one statement.
_BATCH = 500


def as_details(worth: Worth) -> dict[str, str | None]:
    """For ``PhotoAnalysis.details``. The number has a column of its own."""
    return {"kind": worth.kind, "reason": worth.reason, "sentence": worth.sentence}


def worth_of(analysis: models.PhotoAnalysis) -> Worth | None:
    details = (analysis.details or {}).get("discard")
    if not details or analysis.discard is None:
        return None
    return Worth(
        details["kind"], analysis.discard, details["reason"], details["sentence"]
    )


async def suggested(db: AsyncSession, user_id: UUID) -> ColumnElement[bool]:
    """A condition on ``Asset``. It reads what is known now, so that a name for a person,
    a star or edits of the phone end a suggestion at once."""
    asset = models.Asset
    # The settings of `photo_analysis`, which needs this module.
    settings = await get_app_setting(db, f"photo_analysis:{user_id}", {})
    if not settings.get("enabled"):
        return false()
    # Names of their own, as most lists ask for some of these tables, too.
    analysis = aliased(models.PhotoAnalysis)
    link, state = aliased(models.ProjectAsset), aliased(models.MetadataState)
    thing, subject = aliased(models.PhotoThing), aliased(models.Subject)
    scan, other = aliased(models.PhotoScan), aliased(models.Asset)
    # What was found in the other file of a RAW and JPEG pair counts for both.
    looked_at = func.coalesce(
        select(scan.same_as)
        .where(scan.asset_id == asset.id)
        .correlate(asset)
        .scalar_subquery(),
        asset.id,
    )
    reason = analysis.details["discard"]["reason"].as_string()
    accident = reason == "accident"
    # A contract looks dull and is important.
    careful: list[ColumnElement[bool]] = [
        or_(asset.kind.is_(None), asset.kind != "document", accident),
    ]
    # What counts for the other files of the same shot. They are often scanned and edited
    # apart from this one, and cameras round their time in different ways.
    on_other: list[ColumnElement[bool]] = [
        other.edits_pending.is_(True),
        other.keep.is_(True),
        and_(other.kind == "document", ~accident),
        exists()
        .where(
            thing.asset_id == other.id,
            thing.user_id == user_id,
            thing.hidden.is_(False),
            subject.id == thing.subject_id,
            subject.kind == thing_kinds.PERSON,
            subject.name.is_not(None),
        )
        .correlate(other),
        exists()
        .where(
            link.asset_id == other.id,
            link.removed_at.is_(None),
            state.link_id == link.id,
            or_(state.rating > 0, state.picked, state.rejected),
        )
        .correlate(other),
    ]
    if not (await recognition_settings.load_settings(db, user_id)).people:
        # Nobody can say who it is.
        somebody = (
            exists().where(
                thing.asset_id == looked_at,
                thing.user_id == user_id,
                thing.kind == thing_kinds.PERSON,
                thing.hidden.is_(False),
            )
            # Two levels below the list, SQLAlchemy would look at all photos here.
            .correlate(asset)
        )
        careful.append(or_(~somebody, accident))
        on_other.append(
            and_(
                exists()
                .where(
                    thing.asset_id == other.id,
                    thing.user_id == user_id,
                    thing.kind == thing_kinds.PERSON,
                    thing.hidden.is_(False),
                )
                .correlate(other),
                ~accident,
            )
        )
    # In `careful`, as only few photos come so far.
    careful.append(
        ~exists()
        .where(
            # Again, so that the index is used.
            other.user_id == user_id,
            same_shot(asset, other),
            func.coalesce(or_(*on_other), False),
        )
        .correlate(asset, analysis)
    )
    return and_(
        asset.source == PHONE,
        func.coalesce(asset.keep, False).is_(False),
        func.coalesce(asset.edits_pending, False).is_(False),
        exists().where(
            analysis.asset_id == asset.id,
            analysis.user_id == user_id,
            analysis.discard < MISSED_FROM,
            reason.is_not(None),
            *careful,
        ),
        ~exists().where(
            thing.asset_id == looked_at,
            thing.user_id == user_id,
            thing.hidden.is_(False),
            subject.id == thing.subject_id,
            subject.kind == thing_kinds.PERSON,
            subject.name.is_not(None),
        ),
        ~exists().where(
            link.asset_id == asset.id,
            link.removed_at.is_(None),
            state.link_id == link.id,
            or_(state.rating > 0, state.picked, state.rejected),
        ),
    )


async def is_suggested(db: AsyncSession, asset: models.Asset) -> bool:
    if asset.source != PHONE:
        return False
    condition = await suggested(db, asset.user_id)
    query = select(models.Asset.id).where(models.Asset.id == asset.id, condition)
    return await db.scalar(query) is not None


async def opinion_on(
    db: AsyncSession, asset: models.Asset, analysis: models.PhotoAnalysis
) -> schemas.AiWorth | None:
    worth = worth_of(analysis)
    if not worth or asset.source != PHONE:
        return None
    return schemas.AiWorth(
        missed=worth.missed,
        reason=worth.reason,
        sentence=worth.sentence,
        suggested=await is_suggested(db, asset),
    )


async def keep(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID], wanted: bool
) -> list[UUID]:
    """The user wants to keep these, whatever the AI says. Returns those that changed.

    Both files of a RAW and JPEG pair, as they have one suggestion. It is not committed.
    """
    asset = models.Asset
    changed: list[UUID] = []
    ids = list(dict.fromkeys(asset_ids))
    for start in range(0, len(ids), _BATCH):
        chosen = (
            await db.scalars(
                select(asset).where(
                    asset.id.in_(ids[start : start + _BATCH]),
                    asset.user_id == user_id,
                    asset.source == PHONE,
                )
            )
        ).all()
        partners = [await find_partner(db, photo) for photo in chosen]
        both = {photo.id for photo in (*chosen, *filter(None, partners))}
        rows = await db.scalars(
            update(asset)
            .where(asset.id.in_(both), func.coalesce(asset.keep, False).is_not(wanted))
            .values(keep=wanted or None, changed_at=func.now())
            .returning(asset.id)
            .execution_options(synchronize_session=False)
        )
        changed += rows.all()
    return changed


async def count_groups(db: AsyncSession, user_id: UUID) -> schemas.SortOut:
    asset = models.Asset
    size = func.coalesce(func.sum(asset.size_bytes), 0)
    shown = (
        asset.user_id == user_id,
        asset.status == models.AssetStatus.READY,
        asset.source == PHONE,
    )

    def group(photos: int, size_bytes: int) -> schemas.SortOutGroup:
        return schemas.SortOutGroup(photos=photos, bytes=int(size_bytes))

    rows = await db.execute(
        select(asset.kind, func.count(), size).where(*shown).group_by(asset.kind)
    )
    by_kind = {kind: (photos, size_bytes) for kind, photos, size_bytes in rows}
    condition = await suggested(db, user_id)
    found = (
        await db.execute(select(func.count(), size).where(*shown, condition))
    ).one()
    lost = (
        await db.execute(
            select(func.count(), size).where(
                asset.user_id == user_id,
                asset.status == models.AssetStatus.READY,
                asset.source == UNKNOWN,
            )
        )
    ).one()
    # Those that nobody has sorted yet are in the filter for photos, too.
    unsorted, photos = by_kind.pop(None, (0, 0)), by_kind.get("photo", (0, 0))
    if any(unsorted):
        by_kind["photo"] = (photos[0] + unsorted[0], photos[1] + unsorted[1])
    total = [sum(values) for values in zip(*by_kind.values())] or (0, 0)
    return schemas.SortOut(
        everything=group(*total),
        suggested=group(*found),
        kinds={kind: group(*values) for kind, values in by_kind.items()},
        unknown=group(*lost),
    )
