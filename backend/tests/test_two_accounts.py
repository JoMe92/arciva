"""What an account gets of the others, for routes without such a test of their own."""

from __future__ import annotations

import re
import uuid

import pytest
import pytest_asyncio
from fastapi.routing import APIRoute

from backend.app import models

from test_accounts import _login, account, browser, owner  # noqa: F401

OWNER = uuid.UUID("12345678-1234-5678-1234-567812345678")

#: Open without an account. Each has a token or a code of its own, or shows nothing
#: that belongs to somebody.
_OPEN = {
    "/health",
    "/auth/signup",
    "/auth/login",
    "/v1/creations/font.ttf",
}
_OWN_CHECK = ("/v1/shared/", "/v1/helper/", "/v1/storage/")


def _routes(router) -> list[tuple[str, APIRoute]]:
    found = []
    for route in router.routes:
        # FastAPI keeps the routers that were included as they are.
        if included := getattr(route, "original_router", None):
            found += _routes(included)
        elif isinstance(route, APIRoute):
            found += [(method, route) for method in route.methods]
    return found


def _needs(dependant) -> set[str]:
    """The names of everything that runs before a route."""
    found = {getattr(dependant.call, "__name__", "")}
    for inner in dependant.dependencies:
        found |= _needs(inner)
    return found


def test_every_route_asks_who_it_is(app):
    from backend.app import security

    checks = {
        "require_session",
        "require_owner",
        "get_current_user",
        # In its place while the tests run.
        security.get_current_user.__name__,
    }
    routes = _routes(app)
    assert len(routes) > 150
    unprotected = {
        route.path for _, route in routes if not _needs(route.dependant) & checks
    }
    assert {p for p in unprotected if not p.startswith(_OWN_CHECK)} <= _OPEN


def test_the_storage_at_home_signs_each_request(app):
    routes = {
        route.path: _needs(route.dependant)
        for _, route in _routes(app)
        if route.path.startswith("/v1/storage/")
    }
    unsigned = {path for path, needs in routes.items() if "get_signed" not in needs}
    # This one needs a code of the owner.
    assert len(routes) > 5 and unsigned == {"/v1/storage/connect"}


@pytest.mark.asyncio
async def test_only_the_owner_manages_the_server(
    app, browser, account, owner  # noqa: F811
):
    device = browser()
    assert (await _login(device, account)).status_code == 200
    routes = [
        (method, route.path)
        for method, route in _routes(app)
        if "require_owner" in _needs(route.dependant)
    ]
    paths = {path for _, path in routes}
    assert {"/v1/helpers", "/v1/helpers/{helper_id}", "/v1/backup"} <= paths
    for method, path in routes:
        url = re.sub(r"{\w+}", str(uuid.uuid4()), path)
        response = await device.request(method, url, json={})
        assert response.status_code == 403, (method, path)


@pytest_asyncio.fixture
async def catalog(TestSessionLocal, mock_user):
    """A catalog of the owner that was read, and a photo that the AI has judged."""
    move = models.Move(
        id=uuid.uuid4(), user_id=OWNER, name="secret.lrcat", state="ready"
    )
    photo = models.MovePhoto(
        id=uuid.uuid4(), move_id=move.id, name="a.jpg", path="/a.jpg", record={}
    )
    async with TestSessionLocal() as db:
        db.add(move)
        await db.flush()
        db.add(photo)
        await db.commit()
    return move, photo


@pytest_asyncio.fixture
async def stranger(app, TestSessionLocal):
    """Requests of the client come from another account."""
    from backend.app import security

    other = models.User(
        id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
    )
    async with TestSessionLocal() as db:
        db.add(other)
        await db.commit()
    app.dependency_overrides[security.get_current_user] = lambda: other
    yield other
    app.dependency_overrides.pop(security.get_current_user, None)


async def _upload(TestSessionLocal, user_id: uuid.UUID) -> uuid.UUID:
    async with TestSessionLocal() as db:
        asset = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            status=models.AssetStatus.UPLOADING,
            original_filename="a.jpg",
            size_bytes=1,
            mime="image/jpeg",
        )
        db.add(asset)
        await db.commit()
        return asset.id


@pytest.mark.asyncio
async def test_catalogs_of_others(client, catalog, stranger, TestSessionLocal):
    move, photo = catalog
    assert (await client.get("/v1/moves")).json() == []
    url = f"/v1/moves/{move.id}"
    assert (await client.get(url)).status_code == 404
    assert (await client.delete(url)).status_code == 404
    paths = {"paths": ["/a.jpg"]}
    assert (await client.post(f"{url}/match", json=paths)).status_code == 404
    # Neither with an own upload nor with that of the other account.
    body = {"app": "lightroom", "photo_id": str(photo.id)}
    for owner_of_upload in (stranger.id, OWNER):
        asset = await _upload(TestSessionLocal, owner_of_upload)
        refused = await client.put(f"/v1/moves/uploads/{asset}", json=body)
        assert refused.status_code == 404
    async with TestSessionLocal() as db:
        assert (await db.get(models.MovePhoto, photo.id)).asset_id is None
        assert await db.get(models.Move, move.id)


@pytest.mark.asyncio
async def test_opinions_of_the_ai_about_photos_of_others(client, app, TestSessionLocal):
    from backend.app import security

    asset = await _upload(TestSessionLocal, OWNER)
    part = {"score": 50, "reason": "secret"}
    details = {"technique": part, "composition": part, "subject": part}
    async with TestSessionLocal() as db:
        db.add(
            models.PhotoAnalysis(
                asset_id=asset,
                user_id=OWNER,
                status=models.AnalysisStatus.DONE,
                description="secret",
                score=50,
                details=details,
            )
        )
        await db.commit()
    other = models.User(id=uuid.uuid4(), email="o@example.com", password_hash="x")
    app.dependency_overrides[security.get_current_user] = lambda: other
    try:
        refused = await client.get(f"/v1/ai/photos/{asset}")
        notes = await client.post("/v1/ai/notes", json={"asset_ids": [str(asset)]})
        accept = {"asset_ids": [str(asset)]}
        accepted = await client.post("/v1/ai/ratings:accept", json=accept)
    finally:
        app.dependency_overrides.pop(security.get_current_user)
    assert refused.status_code == 404
    assert "secret" not in refused.text + notes.text
    assert notes.json() == {}
    assert accepted.json()["photos"] == 0
