"""Galleries that everybody with the link can see."""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from contextlib import AbstractContextManager, contextmanager
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path

import pytest
import pytest_asyncio
from fastapi import HTTPException
from httpx import ASGITransport, AsyncClient, Response
from PIL import Image

from backend.app import models
from backend.app.services import attempts, export_jobs, galleries, passwords
from backend.app.storage import PosixStorage
from backend.share import rules
from backend.tests.test_image_pipeline import (  # noqa: F401  fixture
    _jpeg,
    add_photo,
)


@contextmanager
def _account(app, who):
    from backend.app.security import get_current_user

    app.dependency_overrides[get_current_user] = who
    try:
        yield
    finally:
        del app.dependency_overrides[get_current_user]


@pytest.fixture
def visitor(app, client):
    """Somebody without an account: every route that asks for one refuses."""

    def nobody():
        raise HTTPException(401, "Not authenticated")

    async def get(path: str, **options):
        with _account(app, nobody):
            return await client.get(path, **options)

    return get


@pytest_asyncio.fixture
async def stranger(app, TestSessionLocal):
    """Requests in this block come from a second account."""
    async with TestSessionLocal() as db:
        user = models.User(email=f"{uuid.uuid4().hex}@example.com", password_hash="x")
        db.add(user)
        await db.commit()
    return _account(app, lambda: user)


async def _share(client, *assets, **options) -> dict:
    body = {"title": "Norway", "photo_ids": [str(a.id) for a in assets], **options}
    created = await client.post("/v1/galleries", json=body)
    assert created.status_code == 201, created.text
    all_ = (await client.get("/v1/galleries")).json()
    return next(g for g in all_ if g["id"] == created.json()["id"])


_unmarked = {"chosen": False, "stars": 0, "version": 1}


def _folder(gallery: dict) -> Path:
    return galleries.folder(PosixStorage.from_env(), uuid.UUID(gallery["id"]))


@pytest.mark.asyncio
@pytest.mark.parametrize("detail", [False, True])
async def test_gallery_finishes_during_owner_read(
    client, add_photo, monkeypatch, detail  # noqa: F811
):
    """The copy finished after the row was read but before feedback came back."""
    from sqlalchemy.orm.attributes import set_committed_value

    from backend.app.services import gallery_visits

    photo = await add_photo(_jpeg(), "soon.jpg")
    made = await _share(client, photo)
    gallery_id = uuid.UUID(made["id"])
    path = "/v1/galleries"
    if detail:
        path += f"/{gallery_id}"

    original = gallery_visits.feedback_of
    rendering = {gallery_id}

    async def finish(db, rows):
        feedback = await original(db, rows)
        if rendering:
            earlier = next(row for row in rows if row.id == gallery_id)
            # Only this response still has the earlier, incomplete row.
            set_committed_value(earlier, "photos", [])
            rendering.clear()
        return feedback

    monkeypatch.setattr(galleries, "_rendering", rendering)
    monkeypatch.setattr(gallery_visits, "feedback_of", finish)
    for expected in [("rendering", 0), ("ready", 1)]:
        response = await client.get(path)
        assert response.status_code == 200
        body = response.json()
        row = body if detail else next(r for r in body if r["id"] == made["id"])
        assert (row["status"], row["finished"]) == expected


@pytest.mark.asyncio
async def test_visitors_see_edited_copies(client, visitor, add_photo):  # noqa: F811
    first, second = [await add_photo(_jpeg(), n) for n in ("home.jpg", "b.jpg")]
    url = f"/v1/projects/{add_photo.project_id}/assets/{first.id}/quick-fix"
    square = {"crop": {"aspect_ratio": 1.0}}
    assert (await client.patch(url, json=square)).is_success
    gallery = await _share(client, first, second, project_id=str(add_photo.project_id))
    assert (gallery["status"], gallery["finished"]) == ("ready", 2)
    assert len(gallery["token"]) >= 43

    base = f"/v1/shared/{gallery['token']}"
    shown = await visitor(base)
    end = shown.json().pop("ends_at")
    assert end is not None
    assert shown.json() == {
        "title": "Norway",
        "sender": "",
        "text": "",
        "cover": 1,
        "downloads": None,
        "downloads_paused": False,
        "complete": True,
        "ends_at": end,
        "photos": [
            {**_unmarked, "number": 1, "width": 400, "height": 400},
            {**_unmarked, "number": 2, "width": 600, "height": 400},
        ],
        "selection": False,
        "selection_limit": None,
        "stars": False,
        "comments_allowed": False,
        "comments": [],
        "me": None,
    }
    assert "noindex" in shown.headers["x-robots-tag"]
    assert shown.headers["referrer-policy"] == "no-referrer"
    # Neither names nor ids of the library.
    assert "home" not in shown.text and str(first.id) not in shown.text

    photo = await visitor(f"{base}/photos/1/preview")
    with Image.open(BytesIO(photo.content)) as image:
        assert image.size == (400, 400)
        assert not image.getexif()
    assert (await visitor(f"{base}/photos/2/thumb")).is_success
    etag = {"If-None-Match": photo.headers["etag"]}
    again = await visitor(f"{base}/photos/1/preview", headers=etag)
    assert again.status_code == 304

    # The link opens nothing else.
    assert (await visitor("/v1/galleries")).status_code == 401
    assert (await visitor(f"/v1/assets/{first.id}/preview")).status_code == 401
    for path in ("0/preview", "3/preview", "1/original", "1/..%2F2-preview"):
        assert (await visitor(f"{base}/photos/{path}")).status_code == 404, path
    assert (await visitor("/v1/shared/guessed")).status_code == 404


@pytest.mark.asyncio
async def test_place_and_camera_stay_private(client, visitor, add_photo):  # noqa: F811
    with Image.open(BytesIO(_jpeg())) as image:
        exif = image.getexif()
        exif[0x010F] = "Camera of the owner"
        exif.get_ifd(0x8825)[1] = "N"
        exif.get_ifd(0x8825)[2] = (59.0, 54.0, 0.0)
        source = BytesIO()
        image.save(source, "JPEG", exif=exif)
    assert b"Camera of the owner" in source.getvalue()
    gallery = await _share(client, await add_photo(source.getvalue()), downloads=True)
    for size in ("preview", "thumb", "download"):
        photo = await visitor(f"/v1/shared/{gallery['token']}/photos/1/{size}")
        assert photo.is_success
        assert b"Exif" not in photo.content and b"Camera" not in photo.content


@pytest.mark.asyncio
async def test_downloads_only_if_allowed(client, visitor, add_photo):  # noqa: F811
    gallery = await _share(client, await add_photo(_jpeg()))
    url = f"/v1/shared/{gallery['token']}/photos/1/download"
    assert (await visitor(url)).status_code == 403
    changed = await client.put(
        f"/v1/galleries/{gallery['id']}", json={"title": "Sea/Sun", "downloads": True}
    )
    assert changed.json()["title"] == "Sea/Sun"
    found = await visitor(url)
    assert found.is_success
    assert "''Sea%20Sun-001.jpg" in found.headers["content-disposition"]


@pytest.mark.asyncio
async def test_link_ends(client, visitor, add_photo):  # noqa: F811
    gallery = await _share(client, await add_photo(_jpeg()))
    base = f"/v1/shared/{gallery['token']}"
    mine = f"/v1/galleries/{gallery['id']}"
    now = datetime.now(timezone.utc)
    for days, status in ((-1, 404), (1, 200)):
        ends = {"title": "x", "expires_at": (now + timedelta(days=days)).isoformat()}
        assert (await client.put(mine, json=ends)).is_success
        for path in (base, f"{base}/photos/1/preview", f"{base}/photos/1/thumb"):
            assert (await visitor(path)).status_code == status, path
        # The owner still sees them.
        assert (await client.get(f"{mine}/photos/1/thumb")).is_success

    assert _folder(gallery).is_dir()
    assert (await client.delete(mine)).status_code == 204
    assert (await visitor(f"{base}/photos/1/preview")).status_code == 404
    assert not _folder(gallery).exists()


@pytest.mark.asyncio
async def test_photos_in_the_trash_are_not_shown(
    client, visitor, add_photo, TestSessionLocal  # noqa: F811
):
    first, second = [await add_photo(_jpeg()) for _ in range(2)]
    gallery = await _share(client, first, second)
    base = f"/v1/shared/{gallery['token']}"
    trashed = await client.post("/v1/trash", json={"asset_ids": [str(first.id)]})
    assert trashed.is_success, trashed.text
    # The other photo keeps its number.
    assert [p["number"] for p in (await visitor(base)).json()["photos"]] == [2]
    assert (await visitor(f"{base}/photos/1/preview")).status_code == 404
    assert (await visitor(f"{base}/photos/2/preview")).is_success
    mine = f"/v1/galleries/{gallery['id']}/photos"
    assert (await client.get(f"{mine}/1/thumb")).status_code == 404
    assert (await client.get(f"{mine}/2/thumb")).is_success

    storage = PosixStorage.from_env()
    async with TestSessionLocal() as db:
        # It can still come back.
        await galleries.delete_unused(db, storage)
        assert (_folder(gallery) / "1-preview.jpg").exists()
        await db.execute(
            models.Asset.__table__.delete().where(models.Asset.id == first.id)
        )
        await db.commit()
        orphan = galleries.folder(storage, uuid.uuid4())
        orphan.mkdir(parents=True)
        await galleries.delete_unused(db, storage)
    left = {path.name for path in _folder(gallery).iterdir()}
    assert left == {"2-preview.jpg", "2-thumb.jpg"}
    assert not orphan.exists()


@pytest.mark.asyncio
async def test_second_account(client, add_photo, stranger):  # noqa: F811
    asset = await add_photo(_jpeg())
    gallery = await _share(client, asset)
    mine = f"/v1/galleries/{gallery['id']}"
    with stranger:
        assert (await client.get("/v1/galleries")).json() == []
        assert (await client.put(mine, json={"title": "x"})).status_code == 404
        assert (await client.delete(mine)).status_code == 404
        assert (await client.get(f"{mine}/photos/1/thumb")).status_code == 404
        body = {"title": "x", "photo_ids": [str(asset.id)]}
        assert (await client.post("/v1/galleries", json=body)).status_code == 400
        body["project_id"] = str(add_photo.project_id)
        assert (await client.post("/v1/galleries", json=body)).status_code == 404
    # Other tests make galleries in the same second, so the order is not certain.
    titles = {g["id"]: g["title"] for g in (await client.get("/v1/galleries")).json()}
    assert titles[gallery["id"]] == "Norway"
    thumb = await client.get(f"{mine}/photos/1/thumb")
    assert thumb.headers["content-type"] == "image/jpeg"
    known = {"If-None-Match": thumb.headers["etag"]}
    again = await client.get(f"{mine}/photos/1/thumb", headers=known)
    assert again.status_code == 304
    assert (await client.get(f"{mine}/photos/2/thumb")).status_code == 404


@pytest.mark.asyncio
async def test_failure_is_shown(client, add_photo, monkeypatch):  # noqa: F811
    def fail(*_):
        raise RuntimeError("secret path")

    monkeypatch.setattr(export_jobs, "render_image", fail)
    gallery = await _share(client, await add_photo(_jpeg()))
    assert gallery["status"] == "failed"
    assert gallery["error_message"] == "Not all photos could be prepared."


def test_token_is_not_logged(app):
    from backend.app.main import without_token

    assert without_token("/v1/shared/abc") == "/v1/shared/…"
    assert without_token("/v1/shared/abc/photos/1/thumb") == (
        "/v1/shared/…/photos/1/thumb"
    )
    assert without_token("/g/abc") == "/g/…"
    assert without_token("/v1/galleries/abc") == "/v1/galleries/abc"


@pytest.mark.asyncio
async def test_only_empty_text_removes_a_gallery_password(
    client: AsyncClient,
    visitor: Callable[[str], Awaitable[Response]],
    add_photo: Callable[[bytes], Awaitable[models.Asset]],  # noqa: F811
    stranger: AbstractContextManager[None],
) -> None:
    gallery = await _share(client, await add_photo(_jpeg()), password="fjord and sea")
    url = f"/v1/galleries/{gallery['id']}"
    link = f"/v1/shared/{gallery['token']}"
    remove = {"title": "Norway", "password": ""}
    with stranger:
        assert (await client.put(url, json=remove)).status_code == 404
    blank = await client.put(url, json={"title": "Norway", "password": " \t\u00a0 "})
    assert blank.status_code == 422
    assert (await visitor(link)).status_code == 403
    assert (await client.put(url, json=remove)).is_success
    assert (await visitor(link)).is_success


@pytest.mark.asyncio
async def test_gallery_with_a_password(client, visitor, add_photo):  # noqa: F811
    photo = await add_photo(_jpeg(), "a.jpg")
    body = {"title": "Norway", "photo_ids": [str(photo.id)], "password": "abc"}
    assert (await client.post("/v1/galleries", json=body)).status_code == 422
    gallery = await _share(client, photo, password="fjord and sea")
    assert gallery["has_password"] and "password_hash" not in gallery
    base = f"/v1/shared/{gallery['token']}"
    for path in ("", "/photos/1/preview", "/photos/1/thumb"):
        assert (await visitor(base + path)).status_code == 403, path

    async def enter(password):
        return await client.post(f"{base}/visit", json={"password": password})

    assert (await enter("wrong")).status_code == 400
    entered = await enter("fjord and sea")
    assert entered.status_code == 204
    assert f"Path={base}" in entered.headers["set-cookie"]
    assert (await visitor(base)).is_success
    assert (await visitor(f"{base}/photos/1/preview")).is_success
    listed = (await client.get("/v1/galleries")).json()
    seen = next(entry for entry in listed if entry["id"] == gallery["id"])
    assert seen["views"] == 1 and seen["last_viewed_at"]

    # Other changes leave it, and another one ends the visits.
    url = f"/v1/galleries/{gallery['id']}"
    changed = await client.put(url, json={"title": "Fjords"})
    assert changed.json()["has_password"]
    assert (await visitor(base)).is_success
    await client.put(url, json={"title": "Fjords", "password": "another one"})
    assert (await visitor(base)).status_code == 403
    for _ in range(10):
        assert (await enter("wrong")).status_code == 400
    assert (await enter("another one")).status_code == 429
    opened = await client.put(url, json={"title": "Fjords", "password": ""})
    assert not opened.json()["has_password"]
    assert (await visitor(base)).is_success


@pytest.mark.parametrize("password", ["12345678", "Hochzeit2026", "aaaaaaaaaa", "abc"])
def test_passwords_that_anybody_guesses(password):
    assert passwords.gallery_problem(password)
    assert passwords.gallery_problem("fjord and sea") is None


@pytest.mark.asyncio
async def test_guessing_from_many_addresses(
    client, add_photo, monkeypatch  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg()), password="fjord and sea")
    # Each request comes from another address.
    numbers = iter(range(1000))
    monkeypatch.setattr(rules, "network_of", lambda _: str(next(numbers)))
    name = uuid.UUID(gallery["id"]).hex
    for _ in range(300):
        assert attempts.visitors.allow("password of all", name, 300, 3600)
    answer = await client.post(
        f"/v1/shared/{gallery['token']}/visit", json={"password": "fjord and sea"}
    )
    assert answer.status_code == 429


@pytest.mark.asyncio
async def test_a_locked_account_shows_no_galleries(
    client, visitor, add_photo, TestSessionLocal  # noqa: F811
):
    photo = await add_photo(_jpeg())
    gallery = await _share(client, photo)
    path = f"/v1/shared/{gallery['token']}"
    assert (await visitor(path)).is_success
    for locked, status in ((datetime.now(timezone.utc), 404), (None, 200)):
        async with TestSessionLocal() as db:
            (await db.get(models.User, photo.user_id)).locked_at = locked
            await db.commit()
        assert (await visitor(path)).status_code == status


@pytest.mark.asyncio
async def test_links_end_unless_somebody_wants_otherwise(
    client, add_photo  # noqa: F811
):
    photo = await add_photo(_jpeg(), "a.jpg")
    usual = await _share(client, photo)
    left = datetime.fromisoformat(usual["expires_at"]) - datetime.now(timezone.utc)
    assert timedelta(days=29) < left <= timedelta(days=30)
    assert (await _share(client, photo, expires_at=None))["expires_at"] is None


@pytest.mark.asyncio
async def test_slow_visitors_do_not_hold_the_database(
    client, app, add_photo, test_engine  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg(), "a.jpg"))
    used = []

    async def watched(scope, receive, send):
        async def note(message):
            if message["type"] == "http.response.body":
                used.append(test_engine.pool.checkedout())
            await send(message)

        await app(scope, receive, note)

    before = test_engine.pool.checkedout()
    async with AsyncClient(
        transport=ASGITransport(app=watched), base_url="http://testserver"
    ) as visitor:
        url = f"/v1/shared/{gallery['token']}/photos/1/preview"
        assert (await visitor.get(url)).status_code == 200
    assert used and max(used) <= before
