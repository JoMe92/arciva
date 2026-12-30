"""The code that the first account needs.

Whoever creates the first account owns the server. Only somebody who can read its log,
or who set the code, may do that. Otherwise, the first stranger to find a new server
could take it.
"""

from __future__ import annotations

import logging
import secrets

from fastapi import HTTPException, Request
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..deps import get_settings
from .app_settings import get_app_setting
from . import attempts

logger = logging.getLogger("arciva.setup")

_KEY = "setup_code"
_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


def _clean(code: str) -> str:
    return "".join(code.split()).replace("-", "").lower()


async def has_accounts(db: AsyncSession) -> bool:
    return (await db.execute(select(models.User.id).limit(1))).first() is not None


async def _existing(db: AsyncSession) -> str | None:
    if chosen := get_settings().setup_code.get_secret_value().strip():
        return chosen
    stored = await get_app_setting(db, _KEY)
    return stored["code"] if stored else None


async def current(db: AsyncSession) -> str:
    """The code of this server, which it creates once. All its processes share it."""
    if existing := await _existing(db):
        return existing
    letters = "".join(secrets.choice(_ALPHABET) for _ in range(12))
    code = "-".join(letters[i : i + 4] for i in range(0, 12, 4))
    db.add(models.AppSetting(key=_KEY, value={"code": code}))
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return (await get_app_setting(db, _KEY))["code"]
    return code


async def announce(db: AsyncSession) -> None:
    """Writes the code to the log of a server that has no account yet."""
    if await has_accounts(db):
        return
    if not logger.handlers:
        # Other messages are only in the log file, but `docker compose logs`, where
        # everybody looks for this one, shows the console.
        logger.addHandler(logging.StreamHandler())
    if get_settings().setup_code.get_secret_value().strip():
        logger.warning("This server has no account. SETUP_CODE creates the first one.")
        return
    logger.warning(
        "This server has no account yet. Setup code for the first one: %s",
        await current(db),
    )


def _is_loopback(host: str | None) -> bool:
    name = (host or "").rsplit(":", 1)[0].strip("[]").lower()
    return name in ("127.0.0.1", "localhost", "::1")


def is_own_window(request: Request) -> bool:
    """Whether the request comes from the window of the application on this computer.

    A proxy on this computer connects from it as well, but its visitors do not.
    """
    if not getattr(request.app.state, "is_window", False):
        return False
    if any(name in request.headers for name in ("x-forwarded-for", "forwarded", "via")):
        return False
    origin = request.headers.get("origin")
    return (
        request.client is not None
        and _is_loopback(f"{request.client.host}:0")
        and _is_loopback(request.headers.get("host"))
        and (origin is None or _is_loopback(origin.partition("://")[2]))
    )


async def check(db: AsyncSession, request: Request, code: str | None) -> None:
    if is_own_window(request):
        return
    # Never a new one: somebody else may just have created the first account, which
    # deleted it. The start of the server creates it.
    expected = await _existing(db)
    await db.close()
    attempts.setup_codes.count("all")
    if expected is None or not secrets.compare_digest(
        _clean(code or "").encode("utf-8"), _clean(expected).encode("utf-8")
    ):
        raise HTTPException(
            403, "This setup code is wrong. The server writes it to its log."
        )
    attempts.setup_codes.forget("all")


async def forget(db: AsyncSession) -> None:
    await db.execute(delete(models.AppSetting).where(models.AppSetting.key == _KEY))
