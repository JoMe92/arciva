from __future__ import annotations

import pytest
from httpx import ASGITransport, AsyncClient

HTML = {"accept": "text/html"}


@pytest.mark.asyncio
async def test_app_is_served_for_every_page(app, tmp_path, monkeypatch):
    from backend.app.main import create_app

    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<title>Arciva</title>")
    (tmp_path / "assets" / "index-abc.js").write_text("console.log(1)\n" * 200)
    monkeypatch.setenv("FRONTEND_DIST_DIR", str(tmp_path))
    transport = ASGITransport(app=create_app())
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        page = await client.get("/projects/1234", headers=HTML)
        assert page.status_code == 200
        assert "Arciva" in page.text
        assert page.headers["cache-control"] == "no-cache"

        script = await client.get("/assets/index-abc.js")
        assert script.headers["content-encoding"] == "gzip"
        assert "immutable" in script.headers["cache-control"]

        assert (await client.get("/assets/missing.js")).status_code == 404
        assert (await client.get("/v1/missing", headers=HTML)).status_code == 404


@pytest.mark.asyncio
async def test_visitors_get_their_own_page(app, tmp_path, monkeypatch):
    from backend.app.main import create_app

    (tmp_path / "index.html").write_text("<title>Arciva</title>")
    (tmp_path / "gallery.html").write_text("<title>Gallery</title>")
    monkeypatch.setenv("FRONTEND_DIST_DIR", str(tmp_path))
    transport = ASGITransport(app=create_app())
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        for method, path in (
            ("GET", "/g/secret"),
            ("GET", "/g/secret/"),
            ("HEAD", "/g/secret"),
        ):
            page = await client.request(method, path, headers=HTML)
            assert page.status_code == 200, path
            assert "Arciva" not in page.text
            assert page.headers["cache-control"] == "no-store"
            assert "noindex" in page.headers["x-robots-tag"]
            assert page.headers["referrer-policy"] == "no-referrer"
            assert "default-src 'none'" in page.headers["content-security-policy"]
            assert "set-cookie" not in page.headers
        page = await client.get("/galleries", headers=HTML)
        assert "Arciva" in page.text


@pytest.mark.asyncio
async def test_only_local_desktop_lists_use_fast_compression() -> None:
    from starlette.responses import Response

    from backend.app.main import TextGZipMiddleware

    body = b'{"id":"photo","status":"READY"},' * 2000
    path = "/v1/projects/one/assets"

    async def size(
        host: str, url: str = path, desktop: bool = True, encoding: str = "gzip"
    ) -> int:
        app = TextGZipMiddleware(Response(body), 1024, 5, desktop=desktop)
        transport = ASGITransport(app=app, client=(host, 54321))
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get(url, headers={"accept-encoding": encoding})
        assert response.content == body
        assert response.headers.get("content-encoding", "identity") == encoding
        return int(response.headers["content-length"])

    local = await size("127.0.0.1")
    assert await size("::1") == local
    network = await size("192.0.2.1")
    assert network < local < len(body)
    assert await size("127.0.0.1", desktop=False) == network
    assert await size("127.0.0.1", "/v1/projects") == network
    assert await size("127.0.0.1", encoding="identity") == len(body)
