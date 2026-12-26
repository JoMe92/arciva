from __future__ import annotations

import asyncio
import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache

from argon2 import PasswordHasher, exceptions as argon2_exceptions
from fastapi import Depends, HTTPException, Request, Response
from itsdangerous import BadSignature, SignatureExpired, TimestampSigner
from sqlalchemy import bindparam, select
from sqlalchemy.ext.asyncio import AsyncSession

from . import models, photo_owner
from .db import get_db
from .deps import Settings, get_settings
from .services import attempts
from .services.devices import address_of, describe

_PASSWORD_HASHER = PasswordHasher(
    time_cost=2, memory_cost=102400, parallelism=8, hash_len=32, salt_len=16
)
SESSION_COOKIE_NAME = "arciva_session"
#: Over HTTPS. Browsers send it to no other host and accept it from nobody else.
SECURE_SESSION_COOKIE_NAME = "__Host-arciva_session"
DEVICE_COOKIE_NAME = "arciva_device"
DEVICE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365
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
_waiting = 0
#: More are refused. Strangers may not fill the queue: the rest is for known devices.
MAX_WAITING_STRANGERS = 6
MAX_WAITING = 12


async def _hash_slowly(function, *args, known: bool):
    global _waiting
    if _waiting >= (MAX_WAITING if known else MAX_WAITING_STRANGERS):
        raise HTTPException(
            429,
            "Many people are logging in. Please try again in a moment.",
            headers={"Retry-After": "5"},
        )
    _waiting += 1
    try:
        async with _hashing:
            return await asyncio.to_thread(function, *args)
    finally:
        _waiting -= 1


async def hash_password(password: str) -> str:
    """Give the database connection back first: this may wait for others."""
    return await _hash_slowly(_PASSWORD_HASHER.hash, password, known=True)


async def verify_password(
    password: str, hashed: str | None, *, known: bool = False
) -> bool:
    """Takes as long for an account that does not exist (``None``)."""
    return await _hash_slowly(_verify, password, hashed, known=known)


@lru_cache
def _unknown_hash() -> str:
    return _PASSWORD_HASHER.hash(secrets.token_urlsafe(32))


def _verify(password: str, hashed: str | None) -> bool:
    try:
        return _PASSWORD_HASHER.verify(hashed or _unknown_hash(), password)
    except (argon2_exceptions.VerificationError, argon2_exceptions.InvalidHashError):
        return False


async def check_password(db: AsyncSession, user: models.User, password: str) -> None:
    """Asks a user who is logged in once more. Raises 400 for a wrong password."""
    await db.close()
    key = f"session:{user.id}"
    attempts.passwords.count(key)
    if not await verify_password(password, user.password_hash, known=True):
        raise HTTPException(400, "The current password is wrong.")
    attempts.passwords.forget(key)


async def check_login(
    request: Request, email: str, password: str, user: models.User | None
) -> bool:
    """Whether the password is right. Raises 429 after too many wrong ones.

    A device on which the account was used before has its own count. Otherwise,
    strangers could lock the owner out with wrong passwords.
    """
    known = user is not None and is_known_device(request, user)
    account = f"{'known' if known else 'new'}:{email}"
    address = attempts.network_of(address_of(request))
    if not known:
        attempts.addresses.check(address)
    attempts.passwords.count(account)
    if not known:
        attempts.addresses.count(address)
    if not await verify_password(
        password, user.password_hash if user else None, known=known
    ):
        return False
    attempts.passwords.forget(account)
    return True


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _signer(settings: Settings) -> TimestampSigner:
    return TimestampSigner(settings.secret_key, salt="arciva-session")


def _device_signer(settings: Settings) -> TimestampSigner:
    return TimestampSigner(settings.secret_key, salt="arciva-device")


def _device_value(user: models.User) -> str:
    # A new password makes all other devices unknown again.
    return f"{user.id}:{_hash_token(user.password_hash)[:32]}"


def is_known_device(request: Request, user: models.User) -> bool:
    """Whether somebody logged in to this account here with the current password."""
    try:
        value = _device_signer(get_settings()).unsign(
            request.cookies.get(DEVICE_COOKIE_NAME, ""), max_age=DEVICE_COOKIE_MAX_AGE
        )
    except (BadSignature, SignatureExpired):
        return False
    return secrets.compare_digest(value, _device_value(user).encode("utf-8"))


def remember_device(request: Request, response: Response, user: models.User) -> None:
    value = _device_signer(get_settings()).sign(_device_value(user)).decode("utf-8")
    response.set_cookie(
        key=DEVICE_COOKIE_NAME,
        value=value,
        httponly=True,
        secure=is_secure(request),
        samesite="lax",
        max_age=DEVICE_COOKIE_MAX_AGE,
        # Only the log in needs it.
        path="/auth",
    )


def is_secure(request: Request) -> bool:
    """Whether the browser speaks HTTPS, with this server or with a proxy before it."""
    if get_settings().app_env.lower() == "prod" or request.url.scheme == "https":
        return True
    # Whoever sends this header without a proxy only changes the own cookie.
    forwarded = request.headers.get("x-forwarded-proto", "")
    return forwarded.split(",")[0].strip().lower() == "https"


def session_cookie(request: Request) -> str | None:
    """The value of the session, whichever name the cookie has."""
    return request.cookies.get(SECURE_SESSION_COOKIE_NAME) or request.cookies.get(
        SESSION_COOKIE_NAME
    )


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
    request: Request | None = None,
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
        device=describe(request) if request else None,
        ip_address=address_of(request) if request else None,
        new_device=not is_known_device(request, user) if request else None,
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


def set_session_cookie(request: Request, response: Response, value: str) -> None:
    secure = is_secure(request)
    response.set_cookie(
        key=SECURE_SESSION_COOKIE_NAME if secure else SESSION_COOKIE_NAME,
        value=value,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=SESSION_TTL_SECONDS,
        path="/",
    )
    if secure and SESSION_COOKIE_NAME in request.cookies:
        # From before the server had HTTPS. Other programs on this host receive it.
        response.delete_cookie(SESSION_COOKIE_NAME, path="/")


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE_NAME, path="/")
    # Browsers ignore this one without these attributes.
    response.delete_cookie(
        SECURE_SESSION_COOKIE_NAME, path="/", secure=True, httponly=True, samesite="lax"
    )


#: The requests of each account, if there is a limit.
account_requests = attempts.Limit(0, 60)


#: Made once, as each request asks it.
_SESSION_QUERY = (
    select(models.UserSession, models.User)
    .join(models.User, models.User.id == models.UserSession.user_id)
    .where(models.UserSession.id == bindparam("session_id"))
    # It has no photos, so there is nothing to leave out.
    .execution_options(include_deleted=True)
)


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
    row = (await db.execute(_SESSION_QUERY, {"session_id": session_id})).one_or_none()
    if not row:
        return None
    session, user = row
    expires_at = _ensure_aware(session.expires_at)
    if expires_at is None:
        return None
    if expires_at < datetime.now(timezone.utc):
        return None
    if not secrets.compare_digest(session.token_hash, _hash_token(raw_token)):
        return None
    if user.locked_at is not None:
        return None
    limit = settings.max_requests_per_minute
    if limit > 0:
        account_requests.count = limit
        if account_requests.is_reached(str(user.id)):
            raise HTTPException(
                429, "Too many requests. Please wait.", headers={"Retry-After": "60"}
            )
        account_requests.note(str(user.id))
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
    has_old_name = is_secure(request) and SESSION_COOKIE_NAME in request.cookies
    renewal = expires_at - _ensure_aware(session.expires_at)
    if renewal < SESSION_RENEWAL_INTERVAL and not has_old_name:
        return
    signer = _signer(settings)
    payload = signer.unsign(session_cookie(request) or "")
    session.expires_at = expires_at
    await db.commit()
    set_session_cookie(request, response, signer.sign(payload).decode("utf-8"))


def has_signed_session(request: Request) -> bool:
    """Whether this server gave out the cookie. The session may have ended since."""
    try:
        _signer(get_settings()).unsign(
            session_cookie(request) or "", max_age=SESSION_TTL_SECONDS
        )
    except (BadSignature, SignatureExpired):
        return False
    return True


async def resolve_session(
    request: Request,
    db: AsyncSession,
    *,
    settings: Settings | None = None,
) -> SessionContext | None:
    active_settings = settings or get_settings()
    cookie_value = session_cookie(request)
    if not cookie_value:
        return None
    ctx = await _load_session(db, cookie_value, settings=active_settings)
    if ctx and lacks_second_factor(ctx.user) and request.url.path.startswith("/v1/"):
        # The routes below /auth/ stay open, as they set it up.
        raise HTTPException(403, "This server requires a second factor. Set it up.")
    if ctx:
        photo_owner.begin(ctx.user.id)
    return ctx


def requires_second_factor() -> bool:
    return get_settings().require_second_factor


def lacks_second_factor(user: models.User) -> bool:
    return requires_second_factor() and user.totp_enabled_at is None


async def require_session(
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> SessionContext:
    ctx = await resolve_session(request, db)
    if not ctx:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return ctx


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> models.User:
    ctx = await resolve_session(request, db)
    if not ctx:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return ctx.user


async def get_optional_user(
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> models.User | None:
    ctx = await resolve_session(request, db)
    if not ctx:
        return None
    return ctx.user


async def require_owner(
    ctx: SessionContext = Depends(require_session),
) -> SessionContext:
    if not ctx.user.is_owner:
        raise HTTPException(403, "Only the owner of this server can do that.")
    return ctx
