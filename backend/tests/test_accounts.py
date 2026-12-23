from __future__ import annotations

import asyncio
import uuid

import pytest
import pytest_asyncio
from fastapi import HTTPException, Response
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

# Imported in the tests: the app fixture replaces parts of these modules first.


@pytest_asyncio.fixture
async def browser(app):
    """Creates clients with their own cookies."""
    clients = []

    def _open():
        client = AsyncClient(
            transport=ASGITransport(app=app), base_url="http://testserver"
        )
        clients.append(client)
        return client

    yield _open
    for client in clients:
        await client.aclose()


@pytest.fixture
def account():
    return {"email": f"{uuid.uuid4().hex}@example.com", "password": "old-password"}


@pytest.mark.asyncio
async def test_sign_up_is_closed(client):
    assert (await client.get("/auth/signup")).json() == {"open": False}
    account = {"email": "late@example.com", "password": "old-password"}
    assert (await client.post("/auth/signup", json=account)).status_code == 403


@pytest.mark.asyncio
async def test_only_one_first_account(app, tmp_path):
    from backend.app import models, schemas, security
    from backend.app.db import configure_sqlite
    from backend.app.routers import auth

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path}/new.db")
    configure_sqlite(engine)
    async with engine.begin() as connection:
        await connection.run_sync(models.Base.metadata.create_all)

    async def sign_up(email):
        async with AsyncSession(engine, expire_on_commit=False) as db:
            body = schemas.AuthSignupRequest(email=email, password="old-password")
            response = Response()
            try:
                user = await auth.signup(body, response, db)
            except HTTPException as error:
                return error.status_code
            assert security.SESSION_COOKIE_NAME in response.headers["set-cookie"]
            return user.email

    async with AsyncSession(engine) as db:
        assert (await auth.get_signup_state(db)).open
    results = await asyncio.gather(*(sign_up(f"{i}@example.com") for i in range(4)))
    assert sorted(map(str, results))[1:] == ["403"] * 3
    async with AsyncSession(engine) as db:
        assert not (await auth.get_signup_state(db)).open
    await engine.dispose()


@pytest.mark.asyncio
async def test_change_password_logs_out_other_devices(client, browser, account):
    assert (await client.post("/auth/accounts", json=account)).status_code == 201
    assert (await client.post("/auth/accounts", json=account)).status_code == 409
    computer, phone = browser(), browser()
    for device in (computer, phone):
        assert (await device.post("/auth/login", json=account)).status_code == 200

    change = {"current_password": "wrong", "new_password": "new-password"}
    response = await computer.post("/auth/password", json=change)
    assert response.status_code == 400
    change["current_password"] = account["password"]
    response = await computer.post("/auth/password", json=change)
    assert response.status_code == 204

    assert (await computer.post("/auth/logout")).status_code == 204
    # A session that is gone cannot be logged out.
    assert (await phone.post("/auth/logout")).status_code == 401
    assert (await phone.post("/auth/login", json=account)).status_code == 401
    account["password"] = "new-password"
    assert (await phone.post("/auth/login", json=account)).status_code == 200


@pytest.mark.asyncio
async def test_passwords_during_a_password_change(
    client, account, monkeypatch, TestSessionLocal
):
    from backend.app.routers import auth
    from backend.tools import set_password

    monkeypatch.setattr(set_password, "SessionLocal", TestSessionLocal)

    await client.post("/auth/accounts", json=account)
    check_login = auth.check_login

    async def change_after_check(*args):
        right = await check_login(*args)
        await set_password.set_password(account["email"], "new-password")
        return right

    monkeypatch.setattr(auth, "check_login", change_after_check)
    assert (await client.post("/auth/login", json=account)).status_code == 401
    monkeypatch.setattr(auth, "check_login", check_login)
    account["password"] = "new-password"
    assert (await client.post("/auth/login", json=account)).status_code == 200

    async def reset_after_check(*args):
        right = await check_login(*args)
        await set_password.set_password(account["email"], "reset-password")
        return right

    monkeypatch.setattr(auth, "check_login", reset_after_check)
    change = {"current_password": "new-password", "new_password": "late-password"}
    assert (await client.post("/auth/password", json=change)).status_code == 400
    monkeypatch.setattr(auth, "check_login", check_login)
    account["password"] = "reset-password"
    assert (await client.post("/auth/login", json=account)).status_code == 200


@pytest.mark.asyncio
async def test_too_many_wrong_passwords(client, account, monkeypatch):
    from backend.app import security

    await client.post("/auth/accounts", json=account)
    wrong = {**account, "password": "wrong-password"}
    unknown = {**wrong, "email": "nobody@example.com"}
    for _ in range(security.MAX_WRONG_PASSWORDS):
        response = await client.post("/auth/login", json=wrong)
        assert response.status_code == 401
    assert (await client.post("/auth/login", json=unknown)).json() == response.json()
    assert (await client.post("/auth/login", json=account)).status_code == 429

    monkeypatch.setattr(security, "WRONG_PASSWORD_WINDOW_SECONDS", 0)
    assert (await client.post("/auth/login", json=account)).status_code == 200
    assert account["email"] not in security._wrong_passwords


@pytest.mark.asyncio
async def test_forgotten_password(client, browser, account, TestSessionLocal):
    from backend.tools import set_password

    set_password.SessionLocal = TestSessionLocal
    await client.post("/auth/accounts", json=account)
    phone = browser()
    await phone.post("/auth/login", json=account)
    assert await set_password.set_password(account["email"].upper(), "found-again")
    assert not await set_password.set_password("nobody@example.com", "found-again")
    assert (await phone.post("/auth/logout")).status_code == 401
    account["password"] = "found-again"
    assert (await phone.post("/auth/login", json=account)).status_code == 200


@pytest.mark.asyncio
async def test_session_lasts_while_it_is_used(browser, account, client, db_session):
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import select, update

    from backend.app import models

    assert (await client.post("/auth/accounts", json=account)).status_code == 201
    device = browser()
    assert (await device.post("/auth/login", json=account)).status_code == 200
    session = await db_session.scalar(
        select(models.UserSession)
        .join(models.User)
        .where(models.User.email == account["email"])
    )
    now = datetime.now(timezone.utc)

    async def visit(age: int, left: int):
        await db_session.execute(
            update(models.UserSession)
            .where(models.UserSession.id == session.id)
            .values(
                created_at=now - timedelta(days=age),
                expires_at=now + timedelta(days=left),
            )
        )
        await db_session.commit()
        response = await device.get("/auth/me")
        assert response.status_code == 200
        await db_session.refresh(session)
        expires_at = session.expires_at.replace(tzinfo=timezone.utc)
        return "set-cookie" in response.headers, round(
            (expires_at - now) / timedelta(days=1)
        )

    assert await visit(age=0, left=14) == (False, 14)
    assert await visit(age=10, left=4) == (True, 14)
    # A stolen session does not live forever.
    assert await visit(age=88, left=2) == (False, 2)
    assert await visit(age=80, left=1) == (True, 10)
    assert (await device.get("/auth/me")).status_code == 200
