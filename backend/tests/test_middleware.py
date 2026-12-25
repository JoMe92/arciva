"""What protects the server before a route is reached."""

from __future__ import annotations

import re
from pathlib import Path
from types import SimpleNamespace

import pytest
from httpx import ASGITransport, AsyncClient
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from backend.app.middleware import (
    MAX_JSON_BYTES,
    ClientAddressMiddleware,
    KnownHostMiddleware,
    content_security_policy,
)


@pytest.mark.asyncio
async def test_large_json_is_refused(client):
    async def parts(size):
        for _ in range(size // 65536):
            yield b"x" * 65536

    json = {"Content-Type": "application/json"}
    for url, limit in (("/auth/login", 64 * 1024), ("/v1/projects", MAX_JSON_BYTES)):
        # Once with a length, and once without.
        for body in (b"x" * (limit + 1), parts(limit + 131072)):
            response = await client.post(url, content=body, headers=json)
            assert response.status_code == 413, url
    # Files are larger, and have a limit of their own.
    response = await client.post(
        "/v1/projects/backups", content=b"x" * (MAX_JSON_BYTES + 1)
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_nothing_of_strangers_is_read(monkeypatch):
    from backend.app import security
    from backend.app.middleware import SignedInMiddleware

    monkeypatch.setattr(security, "has_signed_session", lambda _: False)
    reached = []

    async def inner(scope, _receive, _send):
        reached.append(scope["path"])

    async def receive():
        raise AssertionError("read the request")

    async def ask(method, path):
        sent = []

        async def send(message):
            sent.append(message)

        scope = {"type": "http", "method": method, "path": path, "headers": []}
        await SignedInMiddleware(inner)(scope, receive, send)
        return sent[0]["status"] if sent else None

    assert await ask("POST", "/v1/projects") == 401
    assert await ask("PUT", "/v1/uploads/1") == 401
    for method, path in (
        ("POST", "/auth/login"),
        ("POST", "/v1/shared/token/visit"),
        ("GET", "/v1/projects"),
    ):
        assert await ask(method, path) is None
        assert reached.pop() == path


@pytest.mark.asyncio
async def test_headers(client):
    response = await client.get("/health")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    policy = response.headers["content-security-policy"]
    assert "frame-ancestors 'none'" in policy and "'unsafe-eval'" not in policy
    assert "strict-transport-security" not in response.headers


def test_maps_are_allowed():
    url = "https://{s}.tile.example.com/{z}/{x}/{y}.png"
    assert "https://*.tile.example.com" in content_security_policy(url)
    assert "https://maps.example.com;" in content_security_policy(
        "https://maps.example.com/{z}/{x}/{y}.png"
    )


@pytest.mark.asyncio
async def test_other_websites_cannot_change_anything(client, monkeypatch, app):
    from backend.app.middleware import SameOriginMiddleware

    reached = []

    async def inner(scope, receive, send):
        reached.append(scope["method"])
        await send({"type": "http.response.start", "status": 204, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    settings = SimpleNamespace(allowed_origins=["http://localhost:5173"])
    guarded = SameOriginMiddleware(inner, settings)
    transport = ASGITransport(app=guarded)
    async with AsyncClient(transport=transport, base_url="http://pi:8000") as page:

        async def send(method="POST", **headers):
            headers = {name.replace("_", "-"): v for name, v in headers.items()}
            return (await page.request(method, "/x", headers=headers)).status_code

        assert await send(origin="http://pi:8000") == 204
        assert await send(origin="http://localhost:5173") == 204
        assert await send(sec_fetch_site="same-origin", origin="https://pi") == 204
        assert await send(origin="https://a.org", x_forwarded_host="a.org") == 204
        # Scripts and the desktop application are no websites.
        assert await send() == 204
        # Another program on the same computer, and a website.
        assert await send(origin="http://pi:3000", sec_fetch_site="same-site") == 403
        assert await send(origin="http://pi:3000") == 403
        assert await send(origin="null") == 403
        assert await send(sec_fetch_site="cross-site") == 403
        assert await send("GET", origin="https://evil.example") == 204
    assert reached.count("GET") == 1


@pytest.mark.asyncio
async def test_known_hosts():
    async def inner(_scope, _receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b""})

    async def ask(allowed, host):
        guarded = KnownHostMiddleware(inner, SimpleNamespace(allowed_hosts=allowed))
        transport = ASGITransport(app=guarded)
        async with AsyncClient(transport=transport, base_url=f"http://{host}") as page:
            return (await page.get("/")).status_code

    assert await ask("", "anything.example") == 200
    assert await ask("photos.example.com", "photos.example.com:8000") == 200
    assert await ask("photos.example.com", "127.0.0.1:8000") == 200
    assert await ask("photos.example.com", "evil.example") == 421


def test_traces_do_not_contain_links():
    trace = pytest.importorskip("opentelemetry.sdk.trace")
    from backend.app.main import hide_tokens

    span = (
        trace.TracerProvider()
        .get_tracer("test")
        .start_span(
            "GET /v1/shared/secret",
            attributes={
                "http.url": "http://pi/v1/shared/secret/photos/1/thumb",
                "http.target": "/v1/shared/secret/photos/1/thumb",
                "http.status_code": 200,
            },
        )
    )
    hide_tokens(span, {"method": "GET", "path": "/v1/shared/secret/photos/1/thumb"})
    assert "secret" not in str(dict(span.attributes)) + span.name


def test_public_secrets_are_refused():
    from backend.app.deps import Settings, _check_secrets, address_for_log

    url = "postgresql+asyncpg://arciva:{}@db:5432/arciva"
    good = {"app_env": "prod", "secret_key": "x" * 32, "database_url": url.format("k")}
    _check_secrets(Settings(**good))
    _check_secrets(Settings(**{**good, "app_env": "dev", "secret_key": "changeme"}))
    for bad in (
        {"secret_key": "changeme"},
        {"secret_key": "change-me"},
        {"secret_key": "short"},
        {"database_url": url.format("change-me")},
        # The default up to version 0.49.
        {"database_url": url.format("arciva")},
    ):
        with pytest.raises(RuntimeError):
            _check_secrets(Settings(**{**good, **bad}))
    for address in (url.format("geheim"), "postgresql://a@db/arciva?password=geheim"):
        assert "geheim" not in address_for_log(address)
        assert "@db" in address_for_log(address)


async def _address_seen(app, headers, proxy="172.18.0.5"):
    """Which address a route sees behind the proxy."""
    seen = {}

    async def receive():
        return {"type": "http.request", "body": b""}

    async def inner(scope, _receive, _send):
        seen["client"] = scope["client"]

    raw = [(name.lower().encode(), value.encode()) for name, value in headers]
    scope = {"type": "http", "scheme": "http", "client": (proxy, 5), "headers": raw}
    await app(inner)(scope, receive, None)
    return seen["client"][0]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "values, address",
    [
        (["203.0.113.7"], "203.0.113.7"),
        ([" 2001:db8::7 "], "2001:db8::7"),
        # Both ways to write an address have one limit.
        (["::ffff:203.0.113.7"], "203.0.113.7"),
        # The proxy replaces the header, so these did not come from it.
        (["198.51.100.1, 203.0.113.7"], "172.18.0.5"),
        (["198.51.100.1", "203.0.113.7"], "172.18.0.5"),
        (["somebody"], "172.18.0.5"),
        ([""], "172.18.0.5"),
        ([], "172.18.0.5"),
    ],
)
async def test_address_in_the_header_of_the_proxy(values, address):
    headers = [("X-Forwarded-For", "192.0.2.9")]
    headers += [("Fly-Client-IP", value) for value in values]
    seen = await _address_seen(
        lambda inner: ClientAddressMiddleware(inner, "Fly-Client-IP"), headers
    )
    assert seen == address


def _trusted_networks() -> str:
    """What the container makes of `FORWARDED_ALLOW_IPS=*`."""
    script = Path(__file__).parents[2] / "docker" / "entrypoint.sh"
    found = re.search(r'export FORWARDED_ALLOW_IPS="([^"]+)"', script.read_text())
    assert found
    return found[1]


@pytest.mark.asyncio
async def test_visitors_cannot_invent_their_address():
    def app(inner):
        return ProxyHeadersMiddleware(inner, trusted_hosts=_trusted_networks())

    # The proxy added the last one, the visitor wrote the others.
    for forwarded in ("203.0.113.7", "198.51.100.1, 10.0.0.1, 203.0.113.7"):
        headers = [("X-Forwarded-For", forwarded)]
        assert await _address_seen(app, headers) == "203.0.113.7"
    # Without a proxy, nothing in the header counts.
    headers = [("X-Forwarded-For", "198.51.100.1")]
    assert await _address_seen(app, headers, proxy="203.0.113.7") == "203.0.113.7"
