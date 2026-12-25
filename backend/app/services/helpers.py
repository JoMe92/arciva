"""The other computers that help this server: connecting them, and whether they do.

A helper has a login of its own. It opens the work that was handed out to it, and
nothing else: no photo of an account, no settings, no database.
"""

from __future__ import annotations

import hashlib
import logging
import re
import secrets
from datetime import datetime, timedelta
from typing import Any, NamedTuple
from uuid import UUID

import arciva_imaging
from itsdangerous import BadSignature, Signer
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..deps import get_settings
from ..version import VERSION
from . import leases
from .app_settings import get_app_setting, set_app_setting
from .leases import aware, now

logger = logging.getLogger("arciva.helpers")

DEVELOP = "develop"
RECOGNIZE = "recognize"
RENDER = "render"
#: Films and merged photos.
COMBINE = "combine"
KINDS = (DEVELOP, RECOGNIZE, RENDER, COMBINE)

#: Changes when server and helper would no longer understand each other.
PROTOCOL = 1

CODE_LIFETIME = timedelta(minutes=10)
#: Without letters and digits that look alike.
_CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 8
_CODE_KEY = "helper_code"
_SETTINGS_KEY = "helpers"

#: Asks at least this often, so it is gone after that.
PRESENT = timedelta(seconds=45)
#: A helper that is there but finishes nothing does not keep the server from working.
MAKES_PROGRESS = timedelta(minutes=5)
#: More often would only write the same to the database.
_NOTE_SEEN = timedelta(seconds=10)


class CodeRefused(Exception):
    pass


def _hash(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


# --- connecting ---


async def new_code(
    db: AsyncSession, key: str = _CODE_KEY, **details: Any
) -> tuple[str, datetime]:
    """Replaces an earlier one with the same key. Valid once and for a short time."""
    code = "".join(secrets.choice(_CODE_LETTERS) for _ in range(_CODE_LENGTH))
    until = now() + CODE_LIFETIME
    await set_app_setting(
        db, key, {**details, "hash": _hash(code), "until": until.isoformat()}
    )
    await db.commit()
    return f"{code[:4]}-{code[4:]}", until


async def use_code(
    db: AsyncSession, typed: str, key: str = _CODE_KEY
) -> dict[str, Any]:
    """What was noted with the code. Raises ``CodeRefused``."""
    setting = await db.get(
        models.AppSetting, key, with_for_update=True, populate_existing=True
    )
    known = setting.value if setting else {}
    given = _hash(re.sub(r"[^A-Z0-9]", "", typed.upper()))
    if (
        not known.get("hash")
        or now() >= datetime.fromisoformat(known["until"])
        or not secrets.compare_digest(known["hash"], given)
    ):
        raise CodeRefused()
    used = await db.execute(
        delete(models.AppSetting)
        .where(models.AppSetting.key == key)
        .execution_options(synchronize_session=False)
    )
    if not used.rowcount:
        raise CodeRefused()
    return known


async def connect(
    db: AsyncSession, code: str, name: str, address: str | None
) -> tuple[models.Helper, str]:
    """A new helper and its login. Raises ``CodeRefused``."""
    await use_code(db, code)
    token = secrets.token_urlsafe(32)
    helper = models.Helper(
        name=await _free_name(db, name), token_hash=_hash(token), ip_address=address
    )
    db.add(helper)
    await db.flush()
    db.add_all([models.HelperWork(helper_id=helper.id, kind=kind) for kind in KINDS])
    await db.flush()
    signed = _signer().sign(f"{helper.id}:{token}").decode("utf-8")
    return helper, signed


async def add_missing_kinds(db: AsyncSession, helper: models.Helper) -> None:
    """For helpers that were connected before this server knew all kinds."""
    known = set(
        await db.scalars(
            select(models.HelperWork.kind).where(
                models.HelperWork.helper_id == helper.id
            )
        )
    )
    for kind in KINDS:
        if kind not in known:
            db.add(models.HelperWork(helper_id=helper.id, kind=kind))


async def _free_name(db: AsyncSession, name: str) -> str:
    name = " ".join(name.split())[:50] or "Computer"
    taken = set(await db.scalars(select(models.Helper.name)))
    if name not in taken:
        return name
    return next(n for i in range(2, 1000) if (n := f"{name} {i}") not in taken)


def _signer() -> Signer:
    return Signer(
        get_settings().secret_key, salt="arciva-helper", digest_method=hashlib.sha256
    )


def _login_of(authorization: str | None) -> tuple[UUID, str] | None:
    scheme, _, signed = (authorization or "").partition(" ")
    if scheme.lower() != "bearer":
        return None
    try:
        helper_id, _, token = _signer().unsign(signed).decode("utf-8").partition(":")
        return UUID(helper_id), token
    except (BadSignature, ValueError):
        return None


def has_signed_login(authorization: str | None) -> bool:
    """Whether this server gave out the login. It may have been removed since."""
    return _login_of(authorization) is not None


async def who_is(db: AsyncSession, authorization: str | None) -> models.Helper | None:
    login = _login_of(authorization)
    if login is None:
        return None
    helper = await db.get(models.Helper, login[0])
    if helper is None or not secrets.compare_digest(helper.token_hash, _hash(login[1])):
        return None
    return helper


async def remove(db: AsyncSession, helper: models.Helper) -> None:
    """Its login and its work end at once."""
    await db.execute(delete(models.Lease).where(models.Lease.helper_id == helper.id))
    await db.execute(
        delete(models.HelperWork).where(models.HelperWork.helper_id == helper.id)
    )
    await db.delete(helper)


# --- what a helper may do ---


def source_stamp() -> str:
    return str(getattr(arciva_imaging, "SOURCE", ""))


def fits(version: str | None, source: str | None) -> bool:
    """Only the same program gives the same photos."""
    return version == VERSION and source == source_stamp()


async def note_seen(
    db: AsyncSession, helper: models.Helper, address: str | None
) -> None:
    seen = aware(helper.last_seen_at)
    if seen and now() - seen < _NOTE_SEEN and helper.ip_address == address:
        return
    helper.last_seen_at = now()
    helper.ip_address = address
    await db.commit()


async def note_gone(db: AsyncSession, helper: models.Helper) -> None:
    helper.last_seen_at = None
    await leases.end_all_of(db, helper.id)
    await db.commit()


class Refusal(NamedTuple):
    #: outdated, paused, off or resting
    reason: str
    seconds: float


async def may_work(
    db: AsyncSession, helper: models.Helper, kind: str
) -> Refusal | None:
    if not fits(helper.version, helper.source):
        return Refusal("outdated", 60)
    if helper.paused:
        return Refusal("paused", 15)
    work = await db.get(models.HelperWork, (helper.id, kind))
    if work is None or not work.enabled:
        return Refusal("off", 15)
    rests = aware(work.rests_until)
    if rests and rests > now():
        return Refusal("resting", min(60.0, (rests - now()).total_seconds() + 0.1))
    return None


async def note_asked(db: AsyncSession, helper: models.Helper, kind: str) -> None:
    await db.execute(
        update(models.HelperWork)
        .where(models.HelperWork.helper_id == helper.id, models.HelperWork.kind == kind)
        .values(asked_at=now())
        .execution_options(synchronize_session=False)
    )
    await db.commit()


# --- does the server have to work itself? ---


async def server_helps_along(db: AsyncSession) -> bool:
    return bool((await get_app_setting(db, _SETTINGS_KEY, {})).get("server_helps"))


async def let_server_help_along(db: AsyncSession, helps: bool) -> None:
    await set_app_setting(db, _SETTINGS_KEY, {"server_helps": helps})
    await db.commit()


async def is_covered(db: AsyncSession, kind: str) -> bool:
    """Whether helpers do this work, so that the server stays free for its users.

    Being there is not enough: one that hangs still says that it lives.
    """
    helper, work, moment = models.Helper, models.HelperWork, now()
    found = await db.scalar(
        select(func.count())
        .select_from(helper)
        .join(work, work.helper_id == helper.id)
        .where(
            work.kind == kind,
            work.enabled.is_(True),
            helper.paused.is_(False),
            helper.version == VERSION,
            helper.source == source_stamp(),
            helper.last_seen_at > moment - PRESENT,
            or_(work.rests_until.is_(None), work.rests_until <= moment),
            or_(
                work.asked_at > moment - PRESENT,
                work.done_at > moment - MAKES_PROGRESS,
            ),
        )
    )
    return bool(found)


async def leaves_to_helpers(db: AsyncSession, kind: str) -> bool:
    return not await server_helps_along(db) and await is_covered(db, kind)
