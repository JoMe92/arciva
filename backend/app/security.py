from __future__ import annotations

import asyncio
import hashlib
import secrets
import time
import uuid
from collections import deque
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache

from argon2 import PasswordHasher, exceptions as argon2_exceptions
from fastapi import Depends, HTTPException, Request, Response
from itsdangerous import BadSignature, SignatureExpired, TimestampSigner
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from . import models
from .db import get_db
from .deps import Settings, get_settings

_PASSWORD_HASHER = PasswordHasher(
    time_cost=2, memory_cost=102400, parallelism=8, hash_len=32, salt_len=16
)
SESSION_COOKIE_NAME = "arciva_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 14  # two weeks without use
SESSION_MAX_AGE = timedelta(days=90)
SESSION_RENEWAL_INTERVAL = timedelta(days=1)
LAST_SEEN_INTERVAL = timedelta(minutes=5)


@dataclass
class SessionContext:
    user: models.User
    session: models.UserSession


# One hash at a time: each takes 100 MB of memory.
_hashing = asyncio.Lock()

MAX_WRONG_PASSWORDS = 10
WRONG_PASSWORD_WINDOW_SECONDS = 60
#: Times of the last wrong passwords by email address.
_wrong_passwords: dict[str, deque[float]] = {}


async def hash_password(password: str) -> str:
    async with _hashing:
        return await asyncio.to_thread(_PASSWORD_HASHER.hash, password)


async def verify_password(password: str, hashed: str | None) -> bool:
    """Takes as long for an account that does not exist (``None``)."""
    async with _hashing:
        return await asyncio.to_thread(_verify, password, hashed)


@lru_cache
def _unknown_hash() -> str:
    return _PASSWORD_HASHER.hash(secrets.token_urlsafe(32))


def _verify(password: str, hashed: str | None) -> bool:
    try:
        return _PASSWORD_HASHER.verify(hashed or _unknown_hash(), password)
    except (argon2_exceptions.VerificationError, argon2_exceptions.InvalidHashError):
        return False


async def check_login(email: str, password: str, user: models.User | None) -> bool:
    """Whether the password is right. Raises 429 after too many wrong ones."""
    now = time.monotonic()
    for key, times in list(_wrong_passwords.items()):
        while times and now - times[0] > WRONG_PASSWORD_WINDOW_SECONDS:
            times.popleft()
        if not times:
            del _wrong_passwords[key]
    attempts = _wrong_passwords.setdefault(email, deque())
    if len(attempts) >= MAX_WRONG_PASSWORDS:
        raise HTTPException(429, "Too many attempts. Please wait a minute.")
    # Counted before the check, so that many requests at once do not get around it.
    attempts.append(now)
    if not await verify_password(password, user.password_hash if user else None):
        return False
    _wrong_passwords.pop(email, None)
    return True


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _signer(settings: Settings) -> TimestampSigner:
    return TimestampSigner(settings.secret_key, salt="arciva-session")


def _ensure_aware(value: datetime | None) -> datetime | None:
    """
    SQLite stores naive timestamps; treat them as UTC so comparisons succeed.
    """
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _serialize_session_payload(session_id: uuid.UUID, token: str) -> str:
    return f"{session_id}:{token}"


def _deserialize_session_payload(payload: str) -> tuple[uuid.UUID, str] | None:
    if ":" not in payload:
        return None
    session_id_raw, token = payload.split(":", 1)
    try:
        session_id = uuid.UUID(session_id_raw)
    except ValueError:
        return None
    return session_id, token


async def create_session(
    db: AsyncSession,
    user: models.User,
    *,
    settings: Settings | None = None,
) -> tuple[str, datetime]:
    active_settings = settings or get_settings()
    token = secrets.token_urlsafe(32)
    token_hash = _hash_token(token)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=SESSION_TTL_SECONDS)
    record = models.UserSession(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=expires_at,
    )
    db.add(record)
    await db.flush()
    payload = _serialize_session_payload(record.id, token)
    signed = _signer(active_settings).sign(payload).decode("utf-8")
    return signed, expires_at


async def delete_session(
    db: AsyncSession,
    session: models.UserSession,
) -> None:
    await db.delete(session)
    await db.flush()


def set_session_cookie(
    response: Response,
    value: str,
    *,
    expires_at: datetime,
    settings: Settings | None = None,
) -> None:
    active_settings = settings or get_settings()
    secure_cookie = active_settings.app_env.lower() == "prod"
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=value,
        httponly=True,
        secure=secure_cookie,
        samesite="lax",
        max_age=SESSION_TTL_SECONDS,
        expires=int(expires_at.timestamp()),
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")


async def _load_session(
    db: AsyncSession,
    signed_value: str,
    *,
    settings: Settings,
) -> SessionContext | None:
    try:
        payload = _signer(settings).unsign(signed_value, max_age=SESSION_TTL_SECONDS)
    except (BadSignature, SignatureExpired):
        return None
    decoded = payload.decode("utf-8") if isinstance(payload, bytes) else str(payload)
    parsed = _deserialize_session_payload(decoded)
    if not parsed:
        return None
    session_id, raw_token = parsed
    row = (
        await db.execute(
            select(models.UserSession, models.User)
            .join(models.User, models.User.id == models.UserSession.user_id)
            .where(models.UserSession.id == session_id)
        )
    ).one_or_none()
    if not row:
        return None
    session, user = row
    expires_at = _ensure_aware(session.expires_at)
    if expires_at is None:
        return None
    if expires_at < datetime.now(timezone.utc):
        return None
    if session.token_hash != _hash_token(raw_token):
        return None
    now = datetime.now(timezone.utc)
    last_seen = _ensure_aware(session.last_seen_at)
    if last_seen is None or now - last_seen > LAST_SEEN_INTERVAL:
        # Informational only, so most requests stay read-only.
        session.last_seen_at = now
        await db.commit()
    return SessionContext(user=user, session=session)


async def renew_session(
    request: Request, response: Response, db: AsyncSession, session: models.UserSession
) -> None:
    """Start the two weeks again, so that nobody who uses the app has to log in.

    Ninety days after the login, the session ends anyway.
    """
    now = datetime.now(timezone.utc)
    settings = get_settings()
    expires_at = min(
        now + timedelta(seconds=SESSION_TTL_SECONDS),
        _ensure_aware(session.created_at) + SESSION_MAX_AGE,
    )
    if expires_at - _ensure_aware(session.expires_at) < SESSION_RENEWAL_INTERVAL:
        return
    signer = _signer(settings)
    payload = signer.unsign(request.cookies[SESSION_COOKIE_NAME])
    session.expires_at = expires_at
    await db.commit()
    set_session_cookie(
        response, signer.sign(payload).decode("utf-8"), expires_at=expires_at
    )


async def resolve_session(
    request: Request,
    db: AsyncSession,
    *,
    settings: Settings | None = None,
) -> SessionContext | None:
    active_settings = settings or get_settings()
    cookie_value = request.cookies.get(SESSION_COOKIE_NAME)
    if not cookie_value:
        return None
    return await _load_session(db, cookie_value, settings=active_settings)


async def require_session(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> SessionContext:
    ctx = await resolve_session(request, db)
    if not ctx:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return ctx


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> models.User:
    ctx = await resolve_session(request, db)
    if not ctx:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return ctx.user


async def get_optional_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> models.User | None:
    ctx = await resolve_session(request, db)
    if not ctx:
        return None
    return ctx.user
