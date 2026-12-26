"""Whether the AI functions may see the photos of a phone.

They were switched on for photos. A phone also has screenshots and documents, which show
accounts, chats and codes. So a user allows its photos apart from the others, and can leave
those out. Whatever sends a photo to the AI has to ask here.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any
from uuid import UUID

from sqlalchemy import ColumnElement, and_, false, func, not_, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from .. import db as database
from .. import models
from ..constants import VIDEO_FORMATS
from ..schemas import PhoneConsent
from .app_settings import get_app_setting, set_app_setting
from .pairing import find_same_shot
from .photo_source import PHONE, UNKNOWN

#: Apart from the other settings of the analysis. The worker stores those, and could
#: bring back an old answer.
PREFIX = "photo_analysis_phone"
_LEFT_OUT = ("screenshot", "document")
_WITH_REMOVED = {"include_deleted": True}


async def load(db: AsyncSession, user_id: UUID) -> PhoneConsent:
    known = await get_app_setting(db, f"{PREFIX}:{user_id}")
    # Also for a value of a newer version, which this one does not understand.
    return known if known in ("yes", "photos") else "no"


async def save(db: AsyncSession, user_id: UUID, consent: PhoneConsent) -> None:
    await set_app_setting(db, f"{PREFIX}:{user_id}", consent)


def _others() -> ColumnElement[bool]:
    source = models.Asset.source
    return or_(source.is_(None), source.not_in((PHONE, UNKNOWN)))


def may_wait(consent: PhoneConsent) -> ColumnElement[bool]:
    """Photos that can have a place in the queue, also if nobody knows yet what they
    show."""
    kind = models.Asset.kind
    phone: dict[PhoneConsent, ColumnElement[bool]] = {
        "no": false(),
        "photos": or_(kind.is_(None), kind.not_in(_LEFT_OUT)),
        "yes": true(),
    }
    return or_(_others(), phone[consent])


def may_see(consent: PhoneConsent) -> ColumnElement[bool]:
    """Photos that may be sent now.

    Without screenshots and documents, somebody must have looked at the photo first. The
    rules only know names and albums, and do not notice the photo of a letter. Of films
    nobody knows more than the rules.
    """
    asset = models.Asset
    if consent != "photos":
        return may_wait(consent)
    film = func.upper(asset.format).in_(VIDEO_FORMATS)
    # Never NULL, which would be neither allowed nor refused.
    by = func.coalesce(asset.kind_by, "rule")
    looked = or_(by.in_(("model", "ai", "user")), func.coalesce(film, false()))
    known = and_(asset.kind.is_not(None), asset.kind.not_in(_LEFT_OUT), looked)
    return or_(_others(), known)


async def allows(db: AsyncSession, asset: models.Asset) -> bool:
    """Ask right before a photo is sent, with a session that has read nothing before.

    What a photo shows can also be in others: in all files of the same shot, wherever they
    came from and also in the trash, and in the photos that it was merged from. None of
    them may be left out.
    """
    consent = await load(db, asset.user_id)
    if consent == "yes":
        return True
    seen: set[UUID] = set()
    waiting = [asset]
    while waiting:
        photo = waiting.pop()
        if photo.id in seen:
            continue
        seen.add(photo.id)
        shot = {photo.id} | {file.id for file in await find_same_shot(db, photo)}
        # Somebody has looked at the photo itself. If it is not from the phone, that says
        # nothing, and somebody must have looked at the file that is.
        own = {photo.id} if photo.source == PHONE else shot
        conditions = or_(
            and_(models.Asset.id.in_(own), not_(may_see(consent))),
            and_(models.Asset.id.in_(shot - own), not_(may_wait(consent))),
        )
        refused = await db.scalar(
            select(models.Asset.id).where(conditions).limit(1),
            execution_options=_WITH_REMOVED,
        )
        if refused:
            return False
        sources, some_are_gone = await _merged_from(db, photo)
        # Since there are photos of a phone, the result says itself what it was made
        # from. An older one could be from a phone, unless the user said that it is not.
        if some_are_gone and not photo.source and await has_phone(db, photo.user_id):
            return False
        waiting += sources
    return True


async def has_phone(db: AsyncSession, user_id: UUID) -> bool:
    """Whether photos of a phone are or were in this account."""
    if await get_app_setting(db, f"{PREFIX}:{user_id}") is not None:
        return True
    asset = models.Asset
    found = await db.scalar(
        select(asset.id)
        .where(asset.user_id == user_id, asset.source.in_((PHONE, UNKNOWN)))
        .limit(1),
        execution_options=_WITH_REMOVED,
    )
    return found is not None


async def _merged_from(
    db: AsyncSession, asset: models.Asset
) -> tuple[list[models.Asset], bool]:
    """The photos that it was made from, and whether some were deleted for good."""
    merge = await db.get(models.PhotoMerge, asset.id)
    if not merge:
        return [], False
    ids = [UUID(source) for source in merge.source_ids]
    found = await db.scalars(
        select(models.Asset).where(
            models.Asset.id.in_(ids), models.Asset.user_id == asset.user_id
        ),
        execution_options=_WITH_REMOVED,
    )
    photos = list(found)
    return photos, len(photos) < len(ids)


async def allows_picture(user_id: UUID, asset_id: UUID) -> bool:
    """For the assistant in the chat."""
    async with database.SessionLocal() as db:
        asset = await db.scalar(
            select(models.Asset).where(
                models.Asset.id == asset_id, models.Asset.user_id == user_id
            ),
            execution_options={"include_deleted": True},
        )
        return bool(asset and await allows(db, asset))


def most_careful(photos: Sequence[models.Asset]) -> dict[str, Any]:
    """What a photo has to say about itself that is made from these."""
    if not any(photo.source == PHONE for photo in photos):
        doubt = any(photo.source == UNKNOWN for photo in photos)
        return {"source": UNKNOWN} if doubt else {}
    left_out = next((photo for photo in photos if photo.kind in _LEFT_OUT), None)
    return {
        "source": PHONE,
        "kind": left_out and left_out.kind,
        "kind_by": left_out and left_out.kind_by,
        # Whoever makes a photo wants to have it.
        "keep": True,
    }
