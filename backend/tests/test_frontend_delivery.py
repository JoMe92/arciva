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
