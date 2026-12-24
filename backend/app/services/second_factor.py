"""One-time codes of an authenticator app (TOTP, RFC 6238), and codes for the drawer."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from . import sealed

_STEP_SECONDS = 30
_DIGITS = 6
#: Clocks of phones differ a little.
_STEPS_AROUND = 1
RECOVERY_CODES = 10
_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii")


def code_at(secret: str, step: int) -> str:
    digest = hmac.new(
        base64.b32decode(secret), struct.pack(">Q", step), hashlib.sha1
    ).digest()
    start = digest[-1] & 0x0F
    number = struct.unpack(">I", digest[start : start + 4])[0] & 0x7FFFFFFF
    return str(number % 10**_DIGITS).zfill(_DIGITS)


def matching_step(secret: str, code: str) -> int | None:
    now = int(time.time()) // _STEP_SECONDS
    for step in range(now - _STEPS_AROUND, now + _STEPS_AROUND + 1):
        if hmac.compare_digest(code_at(secret, step), code):
            return step
    return None


def address(secret: str, email: str) -> str:
    """What the authenticator app reads from the QR code."""
    return (
        f"otpauth://totp/{quote(f'Arciva:{email}')}"
        f"?secret={secret}&issuer=Arciva&digits={_DIGITS}&period={_STEP_SECONDS}"
    )


def new_recovery_codes() -> list[str]:
    codes = []
    for _ in range(RECOVERY_CODES):
        letters = "".join(secrets.choice(_ALPHABET) for _ in range(12))
        codes.append("-".join(letters[i : i + 4] for i in range(0, 12, 4)))
    return codes


def _clean(code: str) -> str:
    return "".join(code.split()).replace("-", "").lower()


def hash_recovery_code(code: str) -> str:
    # Random enough that a slow hash would protect nothing.
    return hashlib.sha256(_clean(code).encode("utf-8")).hexdigest()


async def use_code(db: AsyncSession, user: models.User, code: str) -> str | None:
    """Accepts a code once. Returns "app", "recovery" or None. Commits nothing."""
    code = _clean(code)
    if not user.totp_secret:
        return None
    if len(code) == _DIGITS and code.isascii() and code.isdigit():
        secret = sealed.unseal(user.totp_secret)
        step = matching_step(secret, code) if secret else None
        if step is None:
            return None
        # In one step with the check, for two requests with the same code.
        used = await db.execute(
            update(models.User)
            .where(
                models.User.id == user.id,
                models.User.totp_secret == user.totp_secret,
                or_(
                    models.User.totp_last_step.is_(None),
                    models.User.totp_last_step < step,
                ),
            )
            .values(totp_last_step=step)
            .execution_options(synchronize_session=False)
        )
        return "app" if used.rowcount else None
    hashed = hash_recovery_code(code)
    known = await db.scalar(
        select(models.User.recovery_codes)
        .where(models.User.id == user.id)
        .with_for_update()
    )
    if not known or hashed not in known:
        return None
    left = [other for other in known if other != hashed]
    used = await db.execute(
        update(models.User)
        .where(models.User.id == user.id)
        .values(recovery_codes=left)
        .execution_options(synchronize_session=False)
    )
    return "recovery" if used.rowcount else None
