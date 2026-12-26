"""Whether the AI functions may see the photos of a phone.

They were switched on for photos. A phone also has screenshots and documents, which show
accounts, chats and codes. So a user allows its photos apart from the others, and can leave
those out. Whatever sends a photo to the AI has to ask here.
"""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import ColumnElement, and_, false, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from .. import db as database
from .. import models
from ..constants import VIDEO_FORMATS
from ..schemas import PhoneConsent
from .app_settings import get_app_setting, set_app_setting
from .pairing import find_partner
from .photo_source import PHONE

#: Apart from the other settings of the analysis. The worker stores those, and could
#: bring back an old answer.
PREFIX = "photo_analysis_phone"
_LEFT_OUT = ("screenshot", "document")


async def load(db: AsyncSession, user_id: UUID) -> PhoneConsent:
    known = await get_app_setting(db, f"{PREFIX}:{user_id}")
    # Also for a value of a newer version, which this one does not understand.
    return known if known in ("yes", "photos") else "no"


async def save(db: AsyncSession, user_id: UUID, consent: PhoneConsent) -> None:
    await set_app_setting(db, f"{PREFIX}:{user_id}", consent)


def _others() -> ColumnElement[bool]:
    source = models.Asset.source
    return or_(source.is_(None), source != PHONE)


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
    looked = or_(asset.kind_by.in_(("model", "ai", "user")), film)
    known = and_(asset.kind.is_not(None), asset.kind.not_in(_LEFT_OUT), looked)
    return or_(_others(), known)


async def allows(db: AsyncSession, asset: models.Asset) -> bool:
    """Ask right before a photo is sent, with a session that has read nothing before.

    Both files of a RAW and JPEG pair show the same. If one of them is a document, the
    other one is not sent either.
    """
    consent = await load(db, asset.user_id)
    if consent == "yes":
        return True
    partner = await find_partner(db, asset)
    conditions = [and_(models.Asset.id == asset.id, may_see(consent))]
    if partner:
        conditions.append(and_(models.Asset.id == partner.id, may_wait(consent)))
    allowed = await db.scalar(
        select(func.count()).select_from(models.Asset).where(or_(*conditions)),
        execution_options={"include_deleted": True},
    )
    return allowed == len(conditions)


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
