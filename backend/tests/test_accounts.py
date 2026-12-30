from __future__ import annotations

import asyncio
import time
import uuid
from collections.abc import Callable
from types import SimpleNamespace

import pytest
import pytest_asyncio
from fastapi import HTTPException, Response
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from starlette.requests import Request

# Imported in the tests: the app fixture replaces parts of these modules first.

OWNER_PASSWORD = "password of the owner"
OLD, NEW = "old horse battery", "new horse battery"


def _client(app, address: str = "192.0.2.1", scheme: str = "http") -> AsyncClient:
    transport = ASGITransport(app=app, client=(address, 5000))
    return AsyncClient(transport=transport, base_url=f"{scheme}://testserver")


@pytest_asyncio.fixture
async def browser(app):
    """Creates clients with their own cookies."""
    clients = []

    def _open(**options):
        clients.append(_client(app, **options))
        return clients[-1]

    yield _open
    for client in clients:
        await client.aclose()


@pytest_asyncio.fixture
async def owner(browser, mock_user, TestSessionLocal):
    """The owner of the server, logged in."""
    from backend.app import models, security

    hashed = await security.hash_password(OWNER_PASSWORD)
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.User)
            .where(models.User.email == "test@example.com")
            .values(password_hash=hashed, is_owner=True)
        )
        await db.commit()
    client = browser()
    body = {"email": "test@example.com", "password": OWNER_PASSWORD}
    assert (await client.post("/auth/login", json=body)).status_code == 200
    return client


@pytest_asyncio.fixture
async def account(owner):
    credentials = {"email": f"{uuid.uuid4().hex}@example.com", "password": OLD}
    body = {**credentials, "own_password": OWNER_PASSWORD}
    created = await owner.post("/auth/accounts", json=body)
    assert created.status_code == 201, created.text
    return {**credentials, "id": created.json()["id"]}


def _login(client, account, **more):
    body = {"email": account["email"], "password": account["password"], **more}
    return client.post("/auth/login", json=body)


@pytest.mark.asyncio
async def test_sign_up_is_closed(client):
    state = (await client.get("/auth/signup")).json()
    assert state == {"open": False, "needs_code": False}
    account = {"email": "late@example.com", "password": OLD}
    assert (await client.post("/auth/signup", json=account)).status_code == 403


def _request(
    app, host="photos.example.com", client="203.0.113.7", **headers
) -> Request:
    raw = [(b"host", host.encode())]
    raw += [(k.replace("_", "-").encode(), v.encode()) for k, v in headers.items()]
    return Request(
        {
            "type": "http",
            "method": "POST",
            "scheme": "http",
            "path": "/auth/signup",
            "query_string": b"",
            "headers": raw,
            "client": (client, 1),
            "server": ("testserver", 80),
            "app": app,
        }
    )


@pytest_asyncio.fixture
async def new_server(app, tmp_path):
    from backend.app import models
    from backend.app.db import configure_sqlite

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path}/new.db")
    configure_sqlite(engine)
    async with engine.begin() as connection:
        await connection.run_sync(models.Base.metadata.create_all)
    yield lambda: AsyncSession(engine, expire_on_commit=False)
    await engine.dispose()


@pytest.mark.asyncio
async def test_first_account_needs_the_code(app, new_server, caplog):
    from backend.app import models, schemas, security
    from backend.app.routers import auth
    from backend.app.services import setup_code

    async with new_server() as db:
        await setup_code.announce(db)
        code = await setup_code.current(db)
    assert code in caplog.text

    async def sign_up(email, code):
        async with new_server() as db:
            body = schemas.AuthSignupRequest(email=email, password=OLD, setup_code=code)
            response = Response()
            try:
                user = await auth.signup(body, _request(app), response, db)
            except HTTPException as error:
                return error.status_code
            assert security.SESSION_COOKIE_NAME in response.headers["set-cookie"]
            assert user.is_owner
            return user.email

    async with new_server() as db:
        state = await auth.get_signup_state(_request(app), db)
        assert state.open and state.needs_code
    assert await sign_up("a@example.com", None) == 403
    assert await sign_up("a@example.com", "wrong") == 403
    # Two people at the same time, and one typed it without the lines.
    codes = [code, code.replace("-", "").upper(), code]
    results = await asyncio.gather(
        *(sign_up(f"{i}@example.com", code) for i, code in enumerate(codes))
    )
    assert sorted(map(str, results))[1:] == ["403"] * 2
    async with new_server() as db:
        assert not (await auth.get_signup_state(_request(app), db)).open
        # Nothing is left to find.
        assert (await db.scalars(select(models.AppSetting))).all() == []
        # The next device does not report this one as new.
        first = (await db.scalars(select(models.UserSession))).one()
        owner = (await db.scalars(select(models.User))).one()
        assert not await db.scalar(
            select(auth._is_new(owner, SimpleNamespace(id=uuid.uuid4()))).where(
                models.UserSession.id == first.id
            )
        )
        caplog.clear()
        await setup_code.announce(db)
        assert not caplog.text


@pytest.mark.asyncio
async def test_a_late_sign_up_leaves_no_code_behind(app, new_server):
    from backend.app import models
    from backend.app.services import setup_code

    async with new_server() as db:
        code = await setup_code.current(db)
        # Somebody else was faster, after this one saw a server without accounts.
        await setup_code.forget(db)
        await db.commit()
        with pytest.raises(HTTPException) as error:
            await setup_code.check(db, _request(app), code)
        assert error.value.status_code == 403
        assert (await db.scalars(select(models.AppSetting))).all() == []


@pytest.mark.asyncio
async def test_code_cannot_be_guessed(app, new_server):
    from backend.app.services import setup_code

    async with new_server() as db:
        await setup_code.announce(db)
        for attempt in range(10):
            with pytest.raises(HTTPException) as error:
                await setup_code.check(db, _request(app), f"guess-{attempt}")
            assert error.value.status_code == 403
        with pytest.raises(HTTPException) as error:
            await setup_code.check(db, _request(app), await setup_code.current(db))
        assert error.value.status_code == 429


def test_only_the_own_window_needs_no_code(monkeypatch):
    from backend.app.services.setup_code import is_own_window

    window = SimpleNamespace(state=SimpleNamespace(is_window=True))
    server = SimpleNamespace(state=SimpleNamespace())
    here = {"host": "127.0.0.1:47800", "client": "127.0.0.1"}
    assert is_own_window(_request(window, **here))
    assert is_own_window(_request(window, **here, origin="http://127.0.0.1:47800"))
    assert not is_own_window(_request(server, **here))
    assert not is_own_window(_request(window, **{**here, "client": "192.0.2.1"}))
    # Tailscale or another proxy on this computer.
    assert not is_own_window(_request(window, **{**here, "host": "pc.ts.net"}))
    assert not is_own_window(_request(window, **here, x_forwarded_for="100.64.0.2"))
    assert not is_own_window(_request(window, **here, origin="https://evil.example"))


@pytest.mark.asyncio
async def test_change_password_logs_out_other_devices(browser, account):
    computer, phone = browser(), browser()
    for device in (computer, phone):
        assert (await _login(device, account)).status_code == 200

    change = {"current_password": "wrong", "new_password": NEW}
    response = await computer.post("/auth/password", json=change)
    assert response.status_code == 400
    change["current_password"] = account["password"]
    for weak in ("short", "password1234", f"{account['email']}1"):
        response = await computer.post(
            "/auth/password", json={**change, "new_password": weak}
        )
        assert response.status_code == 422, weak
        assert isinstance(response.json()["detail"], str)
    response = await computer.post("/auth/password", json=change)
    assert response.status_code == 204

    left = await computer.post("/auth/logout")
    assert left.status_code == 204
    # Previews must not stay for the next person at this computer.
    assert left.headers["clear-site-data"] == '"cache"'
    # A session that is gone cannot be logged out.
    assert (await phone.post("/auth/logout")).status_code == 401
    assert (await _login(phone, account)).status_code == 401
    account["password"] = NEW
    assert (await _login(phone, account)).status_code == 200


@pytest.mark.asyncio
async def test_passwords_during_a_password_change(
    client, browser, account, monkeypatch, TestSessionLocal
):
    from backend.app.routers import auth
    from backend.tools import set_password

    monkeypatch.setattr(set_password, "SessionLocal", TestSessionLocal)
    check_login, check_password = auth.check_login, auth.check_password

    async def change_after_check(*args):
        right = await check_login(*args)
        await set_password.set_password(account["email"], NEW)
        return right

    monkeypatch.setattr(auth, "check_login", change_after_check)
    assert (await _login(client, account)).status_code == 401
    monkeypatch.setattr(auth, "check_login", check_login)
    account["password"] = NEW
    device = browser()
    assert (await _login(device, account)).status_code == 200

    async def reset_after_check(*args):
        await check_password(*args)
        await set_password.set_password(account["email"], "reset horse battery")

    monkeypatch.setattr(auth, "check_password", reset_after_check)
    change = {"current_password": NEW, "new_password": "late horse battery"}
    assert (await device.post("/auth/password", json=change)).status_code == 400
    account["password"] = "reset horse battery"
    assert (await _login(client, account)).status_code == 200


def test_new_password_in_the_terminal(monkeypatch, capsys, tmp_path):
    from backend.desktop.__main__ import main
    from backend.tools import set_password

    changed = []

    async def set_it(*values):
        changed.append(values)
        return values[0] == "me@example.com"

    monkeypatch.setattr(set_password, "set_password", set_it)
    monkeypatch.setattr("backend.desktop.__main__.prepare", lambda *_: None)
    monkeypatch.setattr(set_password.getpass, "getpass", lambda _: NEW)
    command = ["password", "--data-dir", str(tmp_path), "--account"]
    assert main([*command, "me@example.com"]) == 0
    assert main([*command, "other@example.com", "--remove-second-factor"]) == 1
    assert changed == [("me@example.com", NEW, False), ("other@example.com", NEW, True)]
    answers = iter((NEW, "another horse battery"))
    monkeypatch.setattr(set_password.getpass, "getpass", lambda _: next(answers))
    assert main([*command, "me@example.com"]) == 1
    assert len(changed) == 2
    assert NEW not in capsys.readouterr().out
    with pytest.raises(SystemExit):
        main(["password", "--data-dir", str(tmp_path)])


def test_real_passwords_are_hashed_slowly(fast_passwords):
    """The other tests use a fast one."""
    assert fast_passwords.memory_cost >= 64 * 1024 and fast_passwords.time_cost >= 2
    hashed = fast_passwords.hash("correct horse")
    assert hashed.startswith("$argon2id$")
    assert fast_passwords.verify(hashed, "correct horse")


@pytest.mark.asyncio
async def test_guessing_does_not_lock_the_owner_out(browser, account, monkeypatch):
    from backend.app.services import attempts

    known = browser(address="198.51.100.1")
    assert (await _login(known, account)).status_code == 200
    await known.post("/auth/logout")

    attacker = browser(address="198.51.100.2")
    wrong = {**account, "password": "wrong horse battery"}
    for _ in range(10):
        response = await _login(attacker, wrong)
        assert response.status_code == 401
    unknown = {**wrong, "email": "nobody@example.com"}
    assert (await _login(attacker, unknown)).json() == response.json()
    # From other addresses as well, even with the right password.
    assert (await _login(browser(address="198.51.100.3"), account)).status_code == 429
    # But not where the account was used before.
    assert (await _login(known, account)).status_code == 200

    # That device cannot guess for ever either.
    for _ in range(10):
        assert (await _login(known, wrong)).status_code == 401
    assert (await _login(known, account)).status_code == 429
    attempts.forget_all()
    assert (await _login(known, account)).status_code == 200


@pytest.mark.asyncio
async def test_one_password_for_many_accounts(browser, account):
    attacker = browser(address="2001:db8::1")
    neighbour = browser(address="2001:db8::2")
    for number in range(30):
        guess = {"email": f"{number}@example.com", "password": "summer in the city"}
        device = attacker if number % 2 else neighbour
        assert (await _login(device, guess)).status_code == 401
    assert (await _login(attacker, account)).status_code == 429
    assert (await _login(browser(address="2001:db8:1::1"), account)).status_code == 200


@pytest.mark.alone
@pytest.mark.asyncio
async def test_many_logins_do_not_block_the_server(
    browser, account, monkeypatch, test_engine
):
    from backend.app import security

    device = browser(address="198.51.100.9")
    assert (await _login(device, account)).status_code == 200
    checked = []

    def slow(password, hashed):
        checked.append(test_engine.pool.checkedout())
        time.sleep(0.1)
        return False

    monkeypatch.setattr(security, "_verify", slow)
    # The one of the module belongs to the loop of the first test that waited for it.
    monkeypatch.setattr(security, "_hashing", asyncio.Lock())

    async def attack(number):
        attacker = browser(address=f"203.0.113.{number}")
        guess = {"email": f"{number}@example.com", "password": "wrong"}
        return (await _login(attacker, guess)).status_code

    attacks = [asyncio.create_task(attack(number)) for number in range(40)]
    await asyncio.sleep(0.15)
    start = time.monotonic()
    assert (await device.get("/auth/me")).status_code == 200
    assert time.monotonic() - start < 1
    results = await asyncio.gather(*attacks)
    # The rest does not wait in the memory.
    assert set(results) == {401, 429}
    assert results.count(401) < 25 and security._waiting == 0
    # Nobody holds a connection while a password is checked.
    assert checked[-1] <= 1 and test_engine.pool.checkedout() == 0


@pytest.mark.asyncio
async def test_forgotten_password(browser, account, TestSessionLocal, monkeypatch):
    from backend.tools import set_password

    monkeypatch.setattr(set_password, "SessionLocal", TestSessionLocal)
    phone = browser()
    await _login(phone, account)
    assert await set_password.set_password(account["email"].upper(), NEW)
    assert not await set_password.set_password("nobody@example.com", NEW)
    assert (await phone.post("/auth/logout")).status_code == 401
    account["password"] = NEW
    assert (await _login(phone, account)).status_code == 200


@pytest.mark.asyncio
async def test_session_lasts_while_it_is_used(browser, account, db_session):
    from datetime import datetime, timedelta, timezone

    from backend.app import models

    device = browser()
    response = await _login(device, account)
    # A year of 2083, as in earlier versions, would be an error of ours.
    assert "Max-Age=1209600" in response.headers["set-cookie"]
    assert "expires" not in response.headers["set-cookie"].lower()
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


@pytest.mark.asyncio
async def test_cookie_of_https(browser, account):
    from backend.app import security

    device = browser()
    old_name = (await _login(device, account)).cookies[security.SESSION_COOKIE_NAME]

    # The same server has got HTTPS since.
    secure = browser(scheme="https")
    secure.cookies.set(security.SESSION_COOKIE_NAME, old_name)
    response = await secure.get("/auth/me")
    assert response.status_code == 200
    cookies = response.headers.get_list("set-cookie")
    new = next(c for c in cookies if c.startswith(security.SECURE_SESSION_COOKIE_NAME))
    assert "Secure" in new and "HttpOnly" in new and "Path=/" in new
    # Other programs on this host do not get it any more.
    assert any(c.startswith(f'{security.SESSION_COOKIE_NAME}=""') for c in cookies)
    secure.cookies.delete(security.SESSION_COOKIE_NAME)
    assert (await secure.get("/auth/me")).status_code == 200
    assert (await secure.post("/auth/logout")).status_code == 204
    assert (await secure.get("/auth/me")).status_code == 401


def _code(secret: str, steps: int = 0) -> str:
    from backend.app.services import second_factor

    return second_factor.code_at(secret, int(time.time()) // 30 + steps)


def test_codes_of_the_standard():
    from backend.app.services import second_factor

    # From RFC 6238, appendix B, shortened to six digits.
    secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
    for seconds, code in (
        (59, "287082"),
        (1111111109, "081804"),
        (2000000000, "279037"),
    ):
        assert second_factor.code_at(secret, seconds // 30) == code


@pytest.mark.asyncio
async def test_second_factor(browser, account, owner):
    computer, phone = browser(), browser()
    for device in (computer, phone):
        await _login(device, account)
    wrong = await computer.post("/auth/second-factor", json={"own_password": "wrong"})
    assert wrong.status_code == 400
    own = {"own_password": account["password"]}
    started = (await computer.post("/auth/second-factor", json=own)).json()
    assert started["qr_code"].startswith("data:image/svg+xml")
    # Not in use before the first right code.
    assert (await _login(browser(), account)).status_code == 200
    refused = await computer.put("/auth/second-factor", json={"code": "000000"})
    assert refused.status_code == 400
    first = _code(started["secret"], -1)
    turned_on = await computer.put("/auth/second-factor", json={"code": first})
    codes = turned_on.json()["codes"]
    assert len(set(codes)) == 10
    assert (await phone.get("/auth/me")).status_code == 401
    me = (await computer.get("/auth/me")).json()
    assert me["second_factor"] is True
    assert me["second_factor_required"] is False

    assert (await _login(phone, account)).status_code == 428
    assert (await _login(phone, account, code="123 456")).status_code == 401
    # Seen by somebody else, so each code counts once.
    assert (await _login(phone, account, code=first)).status_code == 401
    now = _code(started["secret"])
    assert (
        await _login(phone, account, code=f"{now[:3]} {now[3:]}")
    ).status_code == 200
    assert (await _login(phone, account, code=now)).status_code == 401
    assert (await _login(phone, account, code=codes[0].upper())).status_code == 200
    assert (await _login(phone, account, code=codes[0])).status_code == 401

    remove = {**own, "code": codes[1]}
    off = await computer.post("/auth/second-factor:remove", json=remove)
    assert off.status_code == 204
    assert (await _login(phone, account)).status_code == 200
    kinds = [event["kind"] for event in (await computer.get("/auth/events")).json()]
    for kind in ("second_factor_on", "recovery_code_used", "wrong_code", "login"):
        assert kind in kinds


@pytest.mark.asyncio
async def test_server_can_require_a_second_factor(browser, account, owner, monkeypatch):
    from backend.app import security

    protected = "/v1/backup"
    assert (await owner.get(protected)).status_code == 200
    settings = security.get_settings()
    monkeypatch.setattr(settings, "require_second_factor", True)
    refused = await owner.get(protected)
    assert refused.status_code == 403
    assert "second factor" in refused.json()["detail"]

    device = browser()
    login = (await _login(device, account)).json()
    assert login["second_factor_required"] is True
    assert login["second_factor_missing"] is True
    own = {"own_password": account["password"]}
    secret = (await device.post("/auth/second-factor", json=own)).json()["secret"]
    # Preparing one is not enough.
    assert (await device.get("/auth/me")).json()["second_factor_missing"] is True
    turned_on = await device.put("/auth/second-factor", json={"code": _code(secret)})
    recovery = turned_on.json()["codes"][0]
    me = (await device.get("/auth/me")).json()
    assert me["second_factor"] is True
    assert me["second_factor_required"] is True
    assert me["second_factor_missing"] is False
    assert (await owner.get("/auth/me")).json()["second_factor_missing"] is True
    remove = {**own, "code": recovery}
    off = await device.post("/auth/second-factor:remove", json=remove)
    assert off.status_code == 409


@pytest.mark.asyncio
async def test_codes_cannot_be_guessed(browser, account):
    device = browser()
    await _login(device, account)
    own = {"own_password": account["password"]}
    secret = (await device.post("/auth/second-factor", json=own)).json()["secret"]
    await device.put("/auth/second-factor", json={"code": _code(secret)})
    for _ in range(5):
        assert (await _login(device, account, code="000000")).status_code == 401
    right = _code(secret, 1)
    assert (await _login(device, account, code=right)).status_code == 429


@pytest.mark.parametrize(
    ("agent", "name"),
    [
        (
            "Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro Build/BP2A.1; wv) "
            "Version/4.0 Chrome/159.0 Mobile Safari/537.36 ArcivaApp",
            "Arciva app on Android (Pixel 10 Pro)",
        ),
        (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ArcivaApp (iPad)",
            "Arciva app on iPad",
        ),
        ("Mozilla/5.0 (Android 16; <b>x</b>) ArcivaApp", "Arciva app on Android"),
        ("Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0 Safari", "Chrome on Android"),
        ("", "Unknown device"),
    ],
)
def test_names_of_devices(agent, name):
    from backend.app.services import devices

    request = Request({"type": "http", "headers": [(b"user-agent", agent.encode())]})
    assert devices.describe(request) == name


@pytest.mark.asyncio
async def test_changes_of_the_login_are_told_on_other_devices(browser, account):
    computer, phone = browser(), browser(address="198.51.100.7")
    await _login(phone, account)
    body = {"current_password": account["password"], "new_password": "Long enough 42 x"}
    assert (await phone.post("/auth/password", json=body)).status_code == 204
    assert (await phone.get("/auth/me")).json()["login_changes"] == []
    await _login(computer, {**account, "password": body["new_password"]})
    changes = (await computer.get("/auth/me")).json()["login_changes"]
    assert changes == ["password_changed"]
    devices = (await computer.get("/auth/devices")).json()
    seen = {"ids": [device["id"] for device in devices if device["new"]]}
    assert seen["ids"]
    assert (await computer.post("/auth/devices:seen", json=seen)).status_code == 409
    assert (await computer.get("/auth/me")).json()["login_changes"] == changes
    stranger = browser()
    login = {"email": "test@example.com", "password": OWNER_PASSWORD}
    await stranger.post("/auth/login", json=login)
    assert (await stranger.get("/auth/me")).json()["login_changes"] == []
    await computer.post("/auth/devices:seen")
    assert (await computer.get("/auth/me")).json()["login_changes"] == []


@pytest.mark.asyncio
async def test_only_the_devices_in_the_current_list_are_confirmed(
    browser: Callable[[], AsyncClient], account: dict[str, str], owner: AsyncClient
) -> None:
    computer, phone, tablet = browser(), browser(), browser()
    await _login(computer, account)
    await _login(phone, account)
    devices = (await computer.get("/auth/devices")).json()
    seen = {"ids": [device["id"] for device in devices if device["new"]]}
    assert len(seen["ids"]) == 1
    url = "/auth/devices:seen"
    assert (await owner.post(url, json=seen)).status_code == 409
    assert (await computer.get("/auth/me")).json()["new_devices"] == 1

    # The count is unchanged, but the list on the computer is out of date.
    await phone.post("/auth/logout")
    await _login(tablet, account)
    assert (await computer.post(url, json=seen)).status_code == 409
    assert (await computer.get("/auth/me")).json()["new_devices"] == 1
    devices = (await computer.get("/auth/devices")).json()
    current = {"ids": [device["id"] for device in devices if device["new"]]}
    assert (await computer.post(url, json=current)).status_code == 204
    assert (await computer.get("/auth/me")).json()["new_devices"] == 0


@pytest.mark.asyncio
async def test_devices(browser, account):
    agent = {"User-Agent": "Mozilla/5.0 (Linux; Android 16) Chrome/140.0 Mobile Safari"}
    computer, phone = browser(), browser(address="198.51.100.7")
    await _login(computer, account)
    phone.headers.update(agent)
    await _login(phone, account)

    assert (await computer.get("/auth/me")).json()["new_devices"] == 1
    devices = (await computer.get("/auth/devices")).json()
    other = next(device for device in devices if not device["current"])
    assert (other["name"], other["ip_address"]) == ("Chrome on Android", "198.51.100.7")
    assert other["new"]
    await computer.post("/auth/devices:seen")
    assert (await computer.get("/auth/me")).json()["new_devices"] == 0

    # Known now, so a second log in is no news.
    await phone.post("/auth/logout")
    await _login(phone, account)
    assert (await computer.get("/auth/me")).json()["new_devices"] == 0

    devices = (await computer.get("/auth/devices")).json()
    other = next(device for device in devices if not device["current"])
    stranger = browser()
    body = {"email": "test@example.com", "password": OWNER_PASSWORD}
    await stranger.post("/auth/login", json=body)
    url = f"/auth/devices/{other['id']}"
    assert (await stranger.delete(url)).status_code == 404
    assert (await phone.get("/auth/me")).status_code == 200
    assert (await computer.delete(url)).status_code == 204
    assert (await phone.get("/auth/me")).status_code == 401
    await _login(phone, account)
    assert (await computer.post("/auth/devices:log-out-others")).status_code == 204
    assert (await phone.get("/auth/me")).status_code == 401
    assert (await computer.get("/auth/me")).status_code == 200


@pytest.mark.asyncio
async def test_each_account_chooses_the_tools_for_film(browser, account, owner):
    phone, computer = browser(), browser()
    assert (await _login(phone, account)).json()["analog_tools"] is False
    await _login(computer, account)

    changed = await phone.patch("/auth/me", json={"analog_tools": True})
    assert changed.json()["analog_tools"] is True
    assert (await computer.get("/auth/me")).json()["analog_tools"] is True
    assert (await owner.get("/auth/me")).json()["analog_tools"] is False

    assert (await phone.patch("/auth/me", json={})).status_code == 422
    stranger = await browser().patch("/auth/me", json={"analog_tools": True})
    assert stranger.status_code == 401


@pytest.mark.asyncio
async def test_only_the_owner_manages_accounts(browser, account, owner):
    member = browser()
    await _login(member, account)
    me = (await member.get("/auth/me")).json()
    assert me["is_owner"] is False
    own = {"own_password": account["password"]}
    new = {"email": "third@example.com", "password": NEW}
    url = f"/auth/accounts/{account['id']}"
    for response in (
        await member.get("/auth/accounts"),
        await member.post("/auth/accounts", json={**new, **own}),
        await member.post(f"{url}/lock", json={**own, "locked": True}),
        await member.post(f"{url}/password", json={**own, "new_password": NEW}),
        await member.post(f"{url}/delete", json=own),
        await member.get("/auth/events", params={"everybody": True}),
    ):
        assert response.status_code == 403

    # A stolen session is not enough.
    wrong = {"own_password": "wrong"}
    assert (
        await owner.post("/auth/accounts", json={**new, **wrong})
    ).status_code == 400
    assert (await owner.post(f"{url}/delete", json=wrong)).status_code == 400
    # Nobody locks the last door from the inside.
    mine = (await owner.get("/auth/me")).json()["id"]
    body = {"own_password": OWNER_PASSWORD, "locked": True}
    locked = await owner.post(f"/auth/accounts/{mine}/lock", json=body)
    assert locked.status_code == 409


@pytest.mark.asyncio
async def test_lock_and_reset(browser, account, owner):
    member = browser()
    await _login(member, account)
    url = f"/auth/accounts/{account['id']}"
    own = {"own_password": OWNER_PASSWORD}
    lock = await owner.post(f"{url}/lock", json={**own, "locked": True})
    assert lock.status_code == 204
    assert (await member.get("/auth/me")).status_code == 401
    assert (await _login(member, account)).status_code == 403
    listed = (await owner.get("/auth/accounts")).json()
    assert next(a for a in listed if a["id"] == account["id"])["locked"]
    await owner.post(f"{url}/lock", json={**own, "locked": False})
    assert (await _login(member, account)).status_code == 200

    reset = {**own, "new_password": NEW}
    assert (await owner.post(f"{url}/password", json=reset)).status_code == 204
    assert (await member.get("/auth/me")).status_code == 401
    assert (await _login(member, account)).status_code == 401
    account["password"] = NEW
    assert (await _login(member, account)).status_code == 200
    events = (await owner.get("/auth/events", params={"everybody": True})).json()
    kinds = {event["kind"] for event in events if event["email"] == account["email"]}
    assert {"account_locked", "account_unlocked", "password_reset"} <= kinds
    # Members only see what happened to them.
    mine = (await member.get("/auth/events")).json()
    assert {event["email"] for event in mine} == {account["email"]}


@pytest.mark.asyncio
async def test_delete_an_account(
    browser, account, owner, TestSessionLocal, monkeypatch, test_settings
):
    from pathlib import Path

    from backend.app import models
    from backend.app.services import accounts, jobs
    from backend.app.storage import PosixStorage

    queued = []

    async def enqueue(function, *args):
        queued.append(function)

    monkeypatch.setattr(jobs, "enqueue", enqueue)
    monkeypatch.setattr(accounts, "get_settings", lambda: test_settings)
    storage = PosixStorage.from_env()
    user_id = uuid.UUID(account["id"])
    kept = storage.originals / f"{uuid.uuid4().hex}.jpg"
    gone = storage.originals / f"{uuid.uuid4().hex}.jpg"
    signed_in = Path(test_settings.ai_config_root) / "claude" / str(user_id)
    signed_in.mkdir(parents=True)
    music = storage.root / "sounds" / str(user_id)
    music.mkdir(parents=True)
    me = uuid.UUID((await owner.get("/auth/me")).json()["id"])
    async with TestSessionLocal() as db:
        for owner_id, path in ((me, kept), (user_id, gone)):
            path.write_bytes(b"photo")
            db.add(
                models.Asset(
                    user_id=owner_id,
                    original_filename="a.jpg",
                    mime="image/jpeg",
                    size_bytes=5,
                    sha256=path.stem,
                    status=models.AssetStatus.READY,
                    storage_uri=storage.storage_key_for(path),
                )
            )
            for table in (models.Look, models.LayerPreset):
                saved = {"name": "Mine", "user_id": owner_id}
                values = (
                    {"adjustments": {}}
                    if table is models.Look
                    else {"settings": {}, "position": 0}
                )
                db.add(table(**saved, **values))
        await db.commit()
    member = browser()
    await _login(member, account)

    url = f"/auth/accounts/{account['id']}/delete"
    deleted = await owner.post(url, json={"own_password": OWNER_PASSWORD})
    assert deleted.status_code == 204
    assert queued == ["delete_accounts"]
    assert (await member.get("/auth/me")).status_code == 401
    assert (await _login(member, account)).status_code == 401
    ids = [listed["id"] for listed in (await owner.get("/auth/accounts")).json()]
    assert account["id"] not in ids
    # The address is free at once.
    body = {**account, "own_password": OWNER_PASSWORD}
    assert (await owner.post("/auth/accounts", json=body)).status_code == 201

    async with TestSessionLocal() as db:
        await accounts.delete_marked(db, storage)
        assert await db.get(models.User, user_id) is None
        left = await db.scalars(
            select(models.Asset.user_id).where(models.Asset.user_id == user_id)
        )
        assert left.all() == []
        for table in (models.Look, models.LayerPreset):
            owners = await db.scalars(select(table.user_id).where(table.name == "Mine"))
            assert owners.all() == [me]
            await db.execute(delete(table).where(table.name == "Mine"))
        await db.commit()
    assert not music.exists()
    assert kept.exists() and not gone.exists() and not signed_in.exists()
    kept.unlink()


@pytest.mark.asyncio
async def test_limit_of_requests(browser, account, owner, monkeypatch):
    from backend.app import security

    monkeypatch.setattr(security.get_settings(), "max_requests_per_minute", 5)
    security.account_requests.clear()
    device = browser()
    await _login(device, account)
    results = [(await device.get("/auth/me")).status_code for _ in range(7)]
    assert results == [200] * 5 + [429] * 2
    assert (await owner.get("/auth/me")).status_code == 200


@pytest.mark.asyncio
async def test_updates_are_looked_up_only_if_the_owner_wants_it(
    browser, account, owner, monkeypatch
):
    from backend.app.services import updates

    monkeypatch.setattr(updates, "_KEY", "update_consent_test")
    monkeypatch.setattr(updates, "_CACHE", "release_test")
    asked = []

    class GitHub:
        def __init__(self, **_):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            pass

        async def get(self, url):
            asked.append(url)
            return SimpleNamespace(
                raise_for_status=lambda: None, json=lambda: {"tag_name": "v999.0.0"}
            )

    monkeypatch.setattr(updates.httpx, "AsyncClient", GitHub)
    path, questions = "/v1/settings/updates", "/v1/settings/questions"
    assert (await owner.get(path)).json()["enabled"] is False
    # The owner is asked once, and nothing is sent before the answer.
    assert (await owner.get(questions)).json()["updates"] is True
    assert (await owner.get(f"{path}/android")).json() is None
    assert (await owner.post(f"{path}/check")).json()["enabled"] is False
    assert not asked
    assert (await owner.put(path, json={"enabled": False})).json()["enabled"] is False
    assert (await owner.get(questions)).json()["updates"] is False
    assert not asked

    turned_on = (await owner.put(path, json={"enabled": True})).json()
    assert turned_on["version"] == "999.0.0"
    assert turned_on["url"].endswith("/releases/tag/v999.0.0")
    assert (await owner.get(path)).json() == turned_on
    assert len(asked) == 1
    assert (await owner.post(f"{path}/check")).json() == turned_on
    assert len(asked) == 2

    other = browser()
    assert (await _login(other, account)).status_code == 200
    assert (await other.get(path)).status_code == 403
    assert (await other.put(path, json={"enabled": False})).status_code == 403
    assert (await other.get(questions)).status_code == 403
    assert (await other.post(f"{path}/check")).status_code == 403


@pytest.mark.parametrize("tag", ["nightly", None, "v1.0.0/../x", "v2.0.0-rc1"])
def test_no_update_for_invalid_tags(tag: str | None) -> None:
    from backend.app.services import updates

    with pytest.raises(ValueError):
        updates._parse({"tag_name": tag})


@pytest.mark.asyncio
async def test_only_the_owner_moves_the_database(
    app, owner, browser, account, tmp_path
):
    # Not above: it needs the settings of the tests.
    from backend.desktop.database import DatabasePlace
    from backend.desktop.environment import Preferences

    url = "/v1/database-place"
    body = {"folder": str(tmp_path / "fast")}
    # A server that is no desktop application.
    assert (await owner.get(url)).json()["available"] is False
    assert (await owner.put(url, json=body)).status_code == 409

    place = DatabasePlace(tmp_path, Preferences(tmp_path / "preferences.json"))
    app.state.database_place = place
    try:
        answer = await owner.put(url, json=body)
        assert answer.status_code == 200, answer.text
        assert answer.json()["next_folder"] == body["folder"]
        refused = await owner.put(url, json={"folder": "fast"})
        assert refused.status_code == 422
        assert refused.json()["detail"] == "Enter the whole path of the folder."

        member = browser()
        assert (await _login(member, account)).status_code == 200
        for request in (member.get(url), member.put(url, json={"folder": None})):
            assert (await request).status_code == 403
        assert place.state()["next_folder"] == body["folder"]
    finally:
        app.state.database_place = None


@pytest.mark.asyncio
async def test_install_only_in_the_owners_window(
    app, browser, owner, account, monkeypatch: pytest.MonkeyPatch
) -> None:
    from unittest.mock import AsyncMock, Mock

    from backend.app.services import updates
    from backend.app.services.window_folders import WindowFolders
    from backend.desktop.update import DesktopUpdate

    folders = WindowFolders()
    updater = DesktopUpdate("arciva-windows-x64-setup.exe")
    close = Mock()
    updater.close = close
    download = AsyncMock()
    monkeypatch.setattr(updater, "download", download)
    monkeypatch.setattr(app.state, "is_window", True, raising=False)
    monkeypatch.setattr(app.state, "window_folders", folders, raising=False)
    monkeypatch.setattr(app.state, "desktop_update", updater, raising=False)
    release = updates.Release("999.0.0", {updater.name: 400, "arciva-android.apk": 10})
    monkeypatch.setattr(updates, "latest", AsyncMock(return_value=release))
    path = "/v1/settings/updates"
    body = {"version": release.version}
    headers = {"X-Arciva-Window": folders.key}
    window = browser(address="127.0.0.1")
    member = browser(address="127.0.0.1")
    for session in (window, member):
        session.base_url = "http://127.0.0.1:47800"
    await _login(window, {"email": "test@example.com", "password": OWNER_PASSWORD})
    await _login(member, account)
    answer = (await window.put(path, json={"enabled": True})).json()
    assert answer["size"] == 400
    assert answer["target"] == "windows"
    assert (await member.get(f"{path}/android")).json() == body
    for action in ("download", "install"):
        url = f"{path}/{action}"
        assert (await window.post(url, json=body)).status_code == 403
        for other in (member, owner):
            result = await other.post(url, json=body, headers=headers)
            assert result.status_code == 403
        proxy = {**headers, "Via": "proxy"}
        assert (await window.post(url, json=body, headers=proxy)).status_code == 403
        stale = await window.post(url, json={"version": "0.0.1"}, headers=headers)
        assert stale.status_code == 409
    download.assert_not_called()
    window.headers.update(headers)
    assert (await window.post(f"{path}/install", json=body)).status_code == 409
    result = await window.post(f"{path}/download", json=body)
    assert result.status_code == 204, result.text
    download.assert_awaited_once()
    close.assert_not_called()
    updater._ready = release.version
    assert (await window.post(f"{path}/install", json=body)).status_code == 204
    close.assert_called_once()
    assert (await window.post(f"{path}/install", json=body)).status_code == 409
    release.sizes.clear()
    assert (await window.get(path)).json()["version"] is None
    assert (await member.get(f"{path}/android")).json() is None
