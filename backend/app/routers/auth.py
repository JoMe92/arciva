from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import segno
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import ColumnElement, and_, delete, exists, func, insert, literal
from sqlalchemy import or_, select, text, true, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import (
    SessionContext,
    check_login,
    check_password,
    clear_session_cookie,
    create_session,
    delete_session,
    hash_password,
    lacks_second_factor,
    remember_device,
    renew_session,
    require_owner,
    require_session,
    requires_second_factor,
    set_session_cookie,
)
from ..services import (
    accounts,
    attempts,
    passwords,
    sealed,
    second_factor,
    setup_code,
)
from ..services.security_events import login_changes, record, record_failure

# Account forms and the IDs of devices the user has seen.
router = APIRouter(prefix="/auth", tags=["auth"], max_body_size=64 * 1024)


def _normalize_email(value: str) -> str:
    return value.strip().lower()


def _check_new_password(password: str, email: str) -> None:
    if problem := passwords.problem(password, email):
        raise HTTPException(422, problem)


def _out(user: models.User) -> schemas.UserOut:
    return schemas.UserOut(
        id=user.id,
        email=user.email,
        is_owner=bool(user.is_owner),
        second_factor=user.totp_enabled_at is not None,
        second_factor_required=requires_second_factor(),
        second_factor_missing=lacks_second_factor(user),
        analog_tools=bool(user.analog_tools),
    )


async def _log_in(
    db: AsyncSession, request: Request, response: Response, user: models.User
) -> None:
    value, _ = await create_session(db, user, request=request)
    await db.commit()
    set_session_cookie(request, response, value)
    remember_device(request, response, user)


@router.get("/signup", response_model=schemas.SignupState)
async def get_signup_state(
    request: Request, db: AsyncSession = Depends(get_db, scope="function")
) -> schemas.SignupState:
    is_open = not await setup_code.has_accounts(db)
    return schemas.SignupState(
        open=is_open, needs_code=is_open and not setup_code.is_own_window(request)
    )


@router.post("/signup", response_model=schemas.UserOut, status_code=201)
async def signup(
    body: schemas.AuthSignupRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.UserOut:
    """Creates the first account, which owns the server and creates the others."""
    refusal = HTTPException(403, "The owner of this server can add you.")
    if await setup_code.has_accounts(db):
        raise refusal
    await setup_code.check(db, request, body.setup_code)
    email = _normalize_email(str(body.email))
    _check_new_password(body.password, email)
    await db.close()
    password_hash = await hash_password(body.password)
    user_id = uuid.uuid4()
    if db.get_bind().dialect.name == "postgresql":
        await db.execute(text("LOCK TABLE users IN EXCLUSIVE MODE"))
    # In one step with the check, for two requests at the same time.
    created = await db.execute(
        insert(models.User).from_select(
            ["id", "email", "password_hash", "is_owner"],
            select(
                literal(user_id, models.User.id.type),
                literal(email),
                literal(password_hash),
                true(),
            ).where(~exists(select(models.User.id))),
        )
    )
    if not created.rowcount:
        raise refusal
    user = await db.get_one(models.User, user_id)
    await setup_code.forget(db)
    record(db, "server_set_up", user=user, request=request)
    # The next device would otherwise report this one.
    user.devices_seen_at = datetime.now(timezone.utc) + timedelta(seconds=1)
    await _log_in(db, request, response, user)
    return _out(user)


async def _set_hash(
    db: AsyncSession, user_id: uuid.UUID, checked: str | None, new: str | None
) -> bool:
    """Locks the user. False if the password is no longer the one that was checked."""
    result = await db.execute(
        update(models.User)
        .where(
            models.User.id == user_id,
            models.User.password_hash == checked,
            models.User.locked_at.is_(None),
        )
        .values(password_hash=new)
        .execution_options(synchronize_session=False)
    )
    return bool(result.rowcount)


@router.post("/login", response_model=schemas.UserOut)
async def login(
    body: schemas.AuthLoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.UserOut:
    email = _normalize_email(str(body.email))
    user = (
        await db.execute(
            select(models.User).where(
                models.User.email == email, models.User.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    # Checking the password may wait for others, who need the connection.
    await db.close()
    refusal = HTTPException(status_code=401, detail="Wrong email or password.")
    if not await check_login(request, email, body.password, user) or not user:
        await record_failure(db, user, request)
        raise refusal
    if user.locked_at:
        raise HTTPException(403, "The owner of this server has locked this account.")
    if user.totp_enabled_at:
        if not (body.code or "").strip():
            raise HTTPException(428, "Enter the code of your authenticator app.")
        attempts.codes.count(str(user.id))
    # Before the session refers to the user: a change waits for this session and
    # deletes it.
    if not await _set_hash(db, user.id, user.password_hash, user.password_hash):
        await db.rollback()
        raise refusal
    if user.totp_enabled_at:
        used = await second_factor.use_code(db, user, body.code or "")
        if not used:
            await db.rollback()
            await record_failure(db, user, request, kind="wrong_code")
            raise HTTPException(401, "This code is wrong or was used already.")
        attempts.codes.forget(str(user.id))
        if used == "recovery":
            record(db, "recovery_code_used", user=user, request=request)
    record(db, "login", user=user, request=request)
    await _log_in(db, request, response, user)
    return _out(user)


@router.post("/password", status_code=204)
async def change_password(
    body: schemas.PasswordChange,
    request: Request,
    response: Response,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """Changes the password and logs out all other devices."""
    user = session_ctx.user
    checked = user.password_hash
    _check_new_password(body.new_password, user.email)
    await check_password(db, user, body.current_password)
    new_hash = await hash_password(body.new_password)
    if not await _set_hash(db, user.id, checked, new_hash):
        await db.rollback()
        raise HTTPException(400, "The current password is wrong.")
    await accounts.log_out(db, user.id, except_session=session_ctx.session.id)
    record(db, "password_changed", user=user, request=request)
    await db.commit()
    user.password_hash = new_hash
    remember_device(request, response, user)
    response.status_code = 204
    return response


@router.post("/logout", status_code=204)
async def logout(
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    await delete_session(db, session_ctx.session)
    await db.commit()
    # The browser keeps previews for a day, also for the next person at this computer.
    response = Response(status_code=204, headers={"Clear-Site-Data": '"cache"'})
    clear_session_cookie(response)
    return response


def _is_new(user: models.User, current: models.UserSession):
    unseen = models.UserSession.new_device.is_(True)
    if user.devices_seen_at:
        unseen = and_(unseen, models.UserSession.created_at > user.devices_seen_at)
    return and_(unseen, models.UserSession.id != current.id)


def _alive():
    return models.UserSession.expires_at > datetime.now(timezone.utc)


def _new_devices(ctx: SessionContext) -> ColumnElement[bool]:
    return and_(
        models.UserSession.user_id == ctx.user.id,
        _alive(),
        _is_new(ctx.user, ctx.session),
    )


@router.get("/me", response_model=schemas.MeOut)
async def get_me(
    request: Request,
    response: Response,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.MeOut:
    """Asked at every start of the app, which also keeps the session alive."""
    await renew_session(request, response, db, session_ctx.session)
    user = session_ctx.user
    new_devices = await db.scalar(
        select(func.count())
        .select_from(models.UserSession)
        .where(_new_devices(session_ctx))
    )
    return schemas.MeOut(
        **_out(user).model_dump(),
        new_devices=new_devices or 0,
        login_changes=await login_changes(db, user, request),
    )


@router.patch("/me", response_model=schemas.UserOut)
async def change_me(
    body: schemas.MeChange,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.UserOut:
    """What the user chose for the interface on all devices."""
    session_ctx.user.analog_tools = body.analog_tools
    await db.commit()
    return _out(session_ctx.user)


@router.get("/devices", response_model=list[schemas.DeviceOut])
async def list_devices(
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> list[schemas.DeviceOut]:
    rows = await db.execute(
        select(models.UserSession, _is_new(session_ctx.user, session_ctx.session))
        .where(models.UserSession.user_id == session_ctx.user.id, _alive())
        .order_by(models.UserSession.last_seen_at.desc())
    )
    return [
        schemas.DeviceOut(
            id=session.id,
            name=session.device or "Unknown device",
            ip_address=session.ip_address,
            created_at=session.created_at,
            last_seen_at=session.last_seen_at,
            current=session.id == session_ctx.session.id,
            new=bool(new),
        )
        for session, new in rows
    ]


@router.post("/devices:seen", status_code=204)
async def note_devices_seen(
    request: Request,
    body: schemas.DevicesSeen | None = None,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    user = session_ctx.user
    seen_at = datetime.now(timezone.utc)
    # Only "That was me" answers the whole notice. A list can be out of date by
    # the time it scrolls into view, even with the same number of new devices.
    if body is not None:
        current = await db.scalars(
            select(models.UserSession.id).where(_new_devices(session_ctx))
        )
        if set(current) != body.ids or await login_changes(db, user, request):
            raise HTTPException(
                409, "Account activity has changed. Reload Arciva to check it."
            )
    user.devices_seen_at = seen_at
    await db.commit()


@router.post("/devices:log-out-others", status_code=204)
async def log_out_others(
    request: Request,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    await accounts.log_out(
        db, session_ctx.user.id, except_session=session_ctx.session.id
    )
    record(db, "devices_logged_out", user=session_ctx.user, request=request)
    await db.commit()


@router.delete("/devices/{session_id}", status_code=204)
async def log_out_device(
    session_id: uuid.UUID,
    request: Request,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    deleted = await db.execute(
        delete(models.UserSession).where(
            models.UserSession.id == session_id,
            models.UserSession.user_id == session_ctx.user.id,
        )
    )
    if not deleted.rowcount:
        raise HTTPException(404, "This device is not logged in any more.")
    record(db, "devices_logged_out", user=session_ctx.user, request=request)
    await db.commit()


@router.post("/second-factor", response_model=schemas.SecondFactorSetup)
async def prepare_second_factor(
    body: schemas.OwnPassword,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.SecondFactorSetup:
    """Starts with a new secret. It counts after the first right code."""
    user = session_ctx.user
    if user.totp_enabled_at:
        raise HTTPException(409, "The second factor is on already.")
    await check_password(db, user, body.own_password)
    secret = second_factor.new_secret()
    await db.execute(
        update(models.User)
        .where(models.User.id == user.id, models.User.totp_enabled_at.is_(None))
        .values(totp_secret=sealed.seal(secret), totp_last_step=None)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    picture = segno.make(second_factor.address(secret, user.email), micro=False)
    return schemas.SecondFactorSetup(
        secret=secret, qr_code=picture.svg_data_uri(scale=4, border=4, light="#fff")
    )


@router.put("/second-factor", response_model=schemas.RecoveryCodes)
async def turn_on_second_factor(
    body: schemas.SecondFactorCode,
    request: Request,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.RecoveryCodes:
    user = session_ctx.user
    if user.totp_enabled_at or not user.totp_secret:
        raise HTTPException(409, "Please start again.")
    attempts.codes.count(str(user.id))
    if await second_factor.use_code(db, user, body.code) != "app":
        await db.rollback()
        raise HTTPException(400, "This code is wrong. Is the clock of the phone right?")
    attempts.codes.forget(str(user.id))
    codes = second_factor.new_recovery_codes()
    await db.execute(
        update(models.User)
        .where(models.User.id == user.id)
        .values(
            totp_enabled_at=datetime.now(timezone.utc),
            recovery_codes=[second_factor.hash_recovery_code(code) for code in codes],
        )
        .execution_options(synchronize_session=False)
    )
    # They logged in without it.
    await accounts.log_out(db, user.id, except_session=session_ctx.session.id)
    record(db, "second_factor_on", user=user, request=request)
    await db.commit()
    return schemas.RecoveryCodes(codes=codes)


@router.post("/second-factor:remove", status_code=204)
async def turn_off_second_factor(
    body: schemas.SecondFactorRemoval,
    request: Request,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    user = session_ctx.user
    if not user.totp_enabled_at:
        raise HTTPException(409, "The second factor is off already.")
    if requires_second_factor():
        raise HTTPException(409, "This server requires a second factor.")
    await check_password(db, user, body.own_password)
    attempts.codes.count(str(user.id))
    if not await second_factor.use_code(db, user, body.code):
        await db.rollback()
        raise HTTPException(400, "This code is wrong or was used already.")
    attempts.codes.forget(str(user.id))
    await _remove_second_factor(db, user.id)
    record(db, "second_factor_off", user=user, request=request)
    await db.commit()


async def _remove_second_factor(db: AsyncSession, user_id: uuid.UUID) -> None:
    await db.execute(
        update(models.User)
        .where(models.User.id == user_id)
        .values(
            totp_secret=None,
            totp_enabled_at=None,
            totp_last_step=None,
            recovery_codes=None,
        )
        .execution_options(synchronize_session=False)
    )


@router.get("/events", response_model=list[schemas.SecurityEventOut])
async def list_events(
    everybody: bool = False,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> list[schemas.SecurityEventOut]:
    """What happened to the account lately. The owner can see it for all accounts."""
    user = session_ctx.user
    if everybody and not user.is_owner:
        raise HTTPException(403, "Only the owner of this server can do that.")
    event = models.SecurityEvent
    query = (
        select(event, models.User.email)
        .outerjoin(models.User, models.User.id == event.user_id)
        .where(or_(everybody, event.user_id == user.id))
        .order_by(event.created_at.desc())
        .limit(100)
    )
    return [
        schemas.SecurityEventOut(
            kind=row.kind,
            email=email,
            detail=row.detail,
            device=row.device,
            ip_address=row.ip_address,
            created_at=row.created_at,
        )
        for row, email in await db.execute(query)
    ]


@router.get("/accounts", response_model=list[schemas.AccountOut])
async def list_accounts(
    _: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> list[schemas.AccountOut]:
    return await accounts.list_accounts(db)


@router.post("/accounts", response_model=schemas.UserOut, status_code=201)
async def add_account(
    body: schemas.AccountCreate,
    request: Request,
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.UserOut:
    email = _normalize_email(str(body.email))
    _check_new_password(body.password, email)
    await check_password(db, owner.user, body.own_password)
    taken = HTTPException(409, "There is an account with this email address already.")
    if (await db.execute(select(models.User.id).filter_by(email=email))).first():
        raise taken
    await db.close()
    user = models.User(
        id=uuid.uuid4(),
        email=email,
        password_hash=await hash_password(body.password),
        is_owner=False,
    )
    if (await db.execute(select(models.User.id).filter_by(email=email))).first():
        raise taken
    db.add(user)
    await db.flush()
    record(db, "account_created", user=user, request=request)
    await db.commit()
    return _out(user)


async def _other_account(
    account_id: uuid.UUID,
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> models.User:
    user = await db.get(models.User, account_id)
    if user is None or user.deleted_at:
        raise HTTPException(404, "There is no such account.")
    if user.is_owner:
        raise HTTPException(409, "This is the account of the owner.")
    return user


@router.post("/accounts/{account_id}/lock", status_code=204)
async def lock_account(
    body: schemas.AccountLock,
    request: Request,
    owner: SessionContext = Depends(require_owner),
    user: models.User = Depends(_other_account),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Logs the account out everywhere and keeps its photos."""
    await check_password(db, owner.user, body.own_password)
    await db.execute(
        update(models.User)
        .where(models.User.id == user.id)
        .values(locked_at=datetime.now(timezone.utc) if body.locked else None)
        .execution_options(synchronize_session=False)
    )
    if body.locked:
        await accounts.log_out(db, user.id)
    kind = "account_locked" if body.locked else "account_unlocked"
    record(db, kind, user=user, request=request)
    await db.commit()


@router.post("/accounts/{account_id}/password", status_code=204)
async def reset_password(
    body: schemas.AccountPassword,
    request: Request,
    owner: SessionContext = Depends(require_owner),
    user: models.User = Depends(_other_account),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """For somebody who has forgotten the password."""
    _check_new_password(body.new_password, user.email)
    await check_password(db, owner.user, body.own_password)
    new_hash = await hash_password(body.new_password)
    await db.execute(
        update(models.User)
        .where(models.User.id == user.id)
        .values(password_hash=new_hash)
        .execution_options(synchronize_session=False)
    )
    if body.remove_second_factor:
        await _remove_second_factor(db, user.id)
        record(db, "second_factor_off", user=user, request=request)
    await accounts.log_out(db, user.id)
    record(db, "password_reset", user=user, request=request)
    await db.commit()


@router.post("/accounts/{account_id}/delete", status_code=204)
async def delete_account(
    body: schemas.OwnPassword,
    request: Request,
    owner: SessionContext = Depends(require_owner),
    user: models.User = Depends(_other_account),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Deletes the account with all of its photos."""
    await check_password(db, owner.user, body.own_password)
    await accounts.mark_deleted(db, user)
    # Belongs to the owner, as the events of the account go with it.
    record(db, "account_deleted", user=owner.user, request=request, detail=user.email)
    await db.commit()
    await accounts.start_deleting()
