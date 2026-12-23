from __future__ import annotations

import uuid

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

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
async def test_only_the_first_account_signs_up(browser, account, monkeypatch):
    from backend.app import security
    from backend.app.routers import auth

    client = browser()
    assert (await client.get("/auth/signup")).json() == {"open": False}
    assert (await client.post("/auth/signup", json=account)).status_code == 403

    async def no_accounts(_db):
        return False

    monkeypatch.setattr(auth, "_has_accounts", no_accounts)
    assert (await client.get("/auth/signup")).json() == {"open": True}
    assert (await client.post("/auth/signup", json=account)).status_code == 201
    assert security.SESSION_COOKIE_NAME in client.cookies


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
