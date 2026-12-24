from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, exists, insert, literal, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import (
    SessionContext,
    check_login,
    clear_session_cookie,
    create_session,
    delete_session,
    get_current_user,
    hash_password,
    renew_session,
    require_session,
    set_session_cookie,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _normalize_email(value: str) -> str:
    return value.strip().lower()


async def _has_accounts(db: AsyncSession) -> bool:
    return (await db.execute(select(models.User.id).limit(1))).first() is not None


async def _create_user(db: AsyncSession, body: schemas.AuthSignupRequest):
    email = _normalize_email(str(body.email))
    existing = await db.execute(
        select(models.User.id).where(models.User.email == email)
    )
    if existing.first():
        raise HTTPException(409, "There is an account with this email address already.")
    user = models.User(email=email, password_hash=await hash_password(body.password))
    db.add(user)
    await db.flush()
    return user


@router.get("/signup", response_model=schemas.SignupState)
async def get_signup_state(db: AsyncSession = Depends(get_db)) -> schemas.SignupState:
    return schemas.SignupState(open=not await _has_accounts(db))


@router.post("/signup", response_model=schemas.UserOut, status_code=201)
async def signup(
    body: schemas.AuthSignupRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> schemas.UserOut:
    """Creates the first account. A user who is logged in creates the others."""
    refusal = HTTPException(
        403, "Somebody with an account can add you in the settings."
    )
    if await _has_accounts(db):
        raise refusal
    password_hash = await hash_password(body.password)
    user_id = uuid.uuid4()
    if db.get_bind().dialect.name == "postgresql":
        await db.execute(text("LOCK TABLE users IN EXCLUSIVE MODE"))
    # In one step with the check, for two requests at the same time.
    created = await db.execute(
        insert(models.User).from_select(
            ["id", "email", "password_hash"],
            select(
                literal(user_id, models.User.id.type),
                literal(_normalize_email(str(body.email))),
                literal(password_hash),
            ).where(~exists(select(models.User.id))),
        )
    )
    if not created.rowcount:
        raise refusal
    user = await db.get_one(models.User, user_id)
    session_token, expires_at = await create_session(db, user)
    await db.commit()
    set_session_cookie(response, session_token, expires_at=expires_at)
    return schemas.UserOut(id=user.id, email=user.email)


@router.post("/accounts", response_model=schemas.UserOut, status_code=201)
async def add_account(
    body: schemas.AuthSignupRequest,
    _: models.User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> schemas.UserOut:
    user = await _create_user(db, body)
    await db.commit()
    return schemas.UserOut(id=user.id, email=user.email)


async def _set_hash(
    db: AsyncSession, user_id: uuid.UUID, checked: str | None, new: str | None
) -> bool:
    """Locks the user. False if the password is no longer the one that was checked."""
    result = await db.execute(
        update(models.User)
        .where(models.User.id == user_id, models.User.password_hash == checked)
        .values(password_hash=new)
        .execution_options(synchronize_session=False)
    )
    return bool(result.rowcount)


@router.post("/login", response_model=schemas.UserOut)
async def login(
    body: schemas.AuthLoginRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> schemas.UserOut:
    email = _normalize_email(str(body.email))
    user = (
        await db.execute(select(models.User).where(models.User.email == email))
    ).scalar_one_or_none()
    refusal = HTTPException(status_code=401, detail="Wrong email or password.")
    checked = user.password_hash if user else None
    if not await check_login(email, body.password, user) or not user:
        raise refusal
    # Before the session refers to the user: a change waits for this session and
    # deletes it.
    if not await _set_hash(db, user.id, checked, checked):
        await db.rollback()
        raise refusal
    session_token, expires_at = await create_session(db, user)
    await db.commit()
    set_session_cookie(response, session_token, expires_at=expires_at)
    return schemas.UserOut(id=user.id, email=user.email)


@router.post("/password", status_code=204)
async def change_password(
    body: schemas.PasswordChange,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db),
):
    """Changes the password and logs out all other devices."""
    user = session_ctx.user
    refusal = HTTPException(400, "The current password is wrong.")
    checked = user.password_hash
    if not await check_login(user.email, body.current_password, user):
        raise refusal
    new_hash = await hash_password(body.new_password)
    if not await _set_hash(db, user.id, checked, new_hash):
        await db.rollback()
        raise refusal
    await db.execute(
        delete(models.UserSession).where(
            models.UserSession.user_id == user.id,
            models.UserSession.id != session_ctx.session.id,
        )
    )
    await db.commit()
    return Response(status_code=204)


@router.post("/logout", status_code=204)
async def logout(
    response: Response,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db),
):
    await delete_session(db, session_ctx.session)
    await db.commit()
    clear_session_cookie(response)
    return Response(status_code=204)


@router.get("/me", response_model=schemas.UserOut)
async def get_me(
    request: Request,
    response: Response,
    session_ctx: SessionContext = Depends(require_session),
    db: AsyncSession = Depends(get_db),
) -> schemas.UserOut:
    """Asked at every start of the app, which also keeps the session alive."""
    await renew_session(request, response, db, session_ctx.session)
    user = session_ctx.user
    return schemas.UserOut(id=user.id, email=user.email)
