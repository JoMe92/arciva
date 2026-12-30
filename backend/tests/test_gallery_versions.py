"""One version per shared photo and a separate cursor for all visitor feedback."""

from __future__ import annotations

import hashlib
import sqlite3
import uuid
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from backend.app import models
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import gallery_host, gallery_visits
from backend.share.app import create_app
from backend.share.store import Store
from backend.tests.test_gallery_selection import ALL, AREA, people  # noqa: F401
from backend.tests.test_share_from_arciva import (  # noqa: F401
    KEY,
    _jpeg,
    _path,
    _published,
    _share,
    add_photo,
    connected,
    host,
    nothing_of_other_tests,
    visitor,
)


@pytest.mark.asyncio
@pytest.mark.parametrize("online", [False, True])
async def test_old_tab_and_fresh_feedback(
    client,
    connected,  # noqa: F811
    visitor,  # noqa: F811
    add_photo,  # noqa: F811
    people,  # noqa: F811
    TestSessionLocal,
    online,
) -> None:
    photo = await add_photo(_jpeg())
    if online:
        shared = await _published(client, photo, **ALL)
        path = _path(shared)
        assert (await visitor.put(f"{path}/me", json={"name": "Lea"})).is_success
    else:
        shared = await _share(client, photo, **ALL)
        visitor = await people(shared, "Lea")
        path = ""
    gallery_id = uuid.UUID(shared["id"])
    url = f"/v1/galleries/{gallery_id}"

    async def current() -> tuple[int, bool, dict[str, Any]]:
        if online:
            await gallery_host.refresh_feedback(gallery_id)
        async with TestSessionLocal() as db:
            gallery = await db.get(models.Gallery, gallery_id)
            if online:
                assert gallery.feedback_checked_at is not None
            feedback = (await gallery_visits.feedback_of(db, [gallery]))[gallery_id]
            return gallery.feedback_revision, gallery.feedback_new, feedback

    first, new, _ = await current()
    assert not new
    stars = f"{path}/marks/1"
    one = {"stars": 1, "version": 1}
    assert (await visitor.put(stars, json=one)).is_success
    rated, new, feedback = await current()
    assert rated > first and new
    assert feedback["marks"][0]["version"] == 1
    assert (await current())[0] == rated

    async with TestSessionLocal() as db:
        gallery = await db.get(models.Gallery, gallery_id)
        gallery.feedback_new = False
        await db.commit()
    assert (await visitor.put(stars, json=one)).is_success
    assert (await current())[:2] == (rated, False)
    assert (await client.post(f"{url}/refresh")).is_success
    if online:
        await gallery_host.synchronize()
    message = {"number": 1, "version": 1, "text": "Dust", "shape": AREA}
    assert (await visitor.post(f"{path}/comments", json=message)).status_code == 412
    assert (await visitor.put(stars, json={**one, "stars": 2})).status_code == 412
    before, _, feedback = await current()
    assert feedback["marks"][0]["stars"] == 1
    assert feedback["comments"] == []
    change = {"stars": 1, "chosen": True, "version": 2}
    assert (await visitor.put(stars, json=change)).is_success
    chosen, new, feedback = await current()
    assert chosen > before and not new
    assert feedback["marks"][0]["version"] == 1
    assert (await visitor.put(stars, json={**change, "stars": 3})).is_success
    changed, new, feedback = await current()
    assert changed > chosen and new
    assert feedback["marks"][0]["version"] == 2
    message["version"] = 2
    said = await visitor.post(f"{path}/comments", json=message)
    assert said.is_success and said.json()["version"] == 2
    if online:
        await gallery_host.synchronize(fetch=True)
    commented, _, feedback = await current()
    assert commented > changed and feedback["comments"][0]["version"] == 2
    comment = feedback["comments"][0]["id"]
    assert (
        await client.put(f"{url}/comments/{comment}", json={"done": True})
    ).is_success
    closed, _, feedback = await current()
    assert closed > commented and feedback["comments"][0]["done"]
    assert (await client.post(f"{url}/seen?revision={closed}")).is_success
    assert (await visitor.put(stars, json={**change, "stars": 0})).is_success
    withdrawn, new, feedback = await current()
    assert withdrawn > closed and not new
    assert not any(mark["stars"] for mark in feedback["marks"])

    # The response to a read can arrive after someone else has already commented.
    assert (await visitor.post(f"{path}/comments", json=message)).is_success
    newest, new, _ = await current()
    assert newest > withdrawn and new
    assert (await client.post(f"{url}/seen?revision={withdrawn}")).is_success
    assert (await current())[:2] == (newest, True)
    assert (await client.post(f"{url}/seen?revision={newest}")).is_success
    assert (await current())[:2] == (newest, False)


@pytest.mark.asyncio
async def test_refresh_rejects_regressions_and_retries(
    client, connected, visitor, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
) -> None:
    gallery = await _published(client, await add_photo(_jpeg()), **ALL)
    gallery_id, path = uuid.UUID(gallery["id"]), _path(gallery)
    await visitor.put(f"{path}/me", json={"name": "Lea"})
    await visitor.put(f"{path}/marks/1", json={"stars": 1})
    await gallery_host.synchronize(fetch=True)
    async with TestSessionLocal() as db:
        first = await db.get(models.Gallery, gallery_id)
    working = gallery_host.transport
    empty = {"visitors": [], "marks": [], "comments": []}
    later = {"feedback": first.feedback_number + 1, **first.feedback}
    rating = first.feedback["marks"][0]
    for stale in (
        {"feedback": 0, **empty},
        {"feedback": first.feedback_number, **empty},
        {"feedback": first.feedback_number + 1},
        {**later, "marks": [{**rating, "number": 2}]},
        {**later, "marks": [{**rating, "version": 2}]},
    ):
        monkeypatch.setattr(
            gallery_host,
            "transport",
            httpx.MockTransport(lambda request: httpx.Response(200, json=stale)),
        )
        with pytest.raises(gallery_host.HostProblem):
            await gallery_host.refresh_feedback(gallery_id)
    assert (await client.post(f"/v1/galleries/{gallery_id}/sync")).status_code == 502
    async with TestSessionLocal() as db:
        after = await db.get(models.Gallery, gallery_id)
        assert after.feedback == first.feedback
        assert after.feedback_revision == first.feedback_revision
        assert after.feedback_checked_at == first.feedback_checked_at
    monkeypatch.setattr(gallery_host, "transport", working)
    await visitor.put(f"{path}/marks/1", json={"stars": 2})
    await gallery_host.refresh_feedback(gallery_id)
    async with TestSessionLocal() as db:
        updated = await db.get(models.Gallery, gallery_id)
        assert updated.feedback["marks"][0]["stars"] == 2
        assert updated.feedback_revision > first.feedback_revision


def test_host_visitor_keys_are_unambiguous() -> None:
    person = {"id": 1, "name": "A"}
    rating = {"visitor_id": 1, "number": 2, "stars": 5}
    for parts in (
        {"visitors": [person, person]},
        {"visitors": [{"id": -1, "name": "Local"}]},
        {"marks": [rating]},
        {"visitors": [person], "marks": [rating, rating]},
    ):
        with pytest.raises(ValidationError):
            gallery_host.Feedback.model_validate({"feedback": 1, **parts})


def test_upgrade_keeps_earlier_ratings_without_guessing_a_version(
    tmp_path: Path,
) -> None:
    with sqlite3.connect(tmp_path / "galleries.sqlite3") as db:
        db.execute(
            "CREATE TABLE marks (visitor_id INTEGER, number INTEGER, chosen INTEGER,"
            " stars INTEGER, PRIMARY KEY (visitor_id, number))"
        )
        db.execute("INSERT INTO marks VALUES (1, 2, 0, 3)")
    Store(tmp_path)
    with Store(tmp_path).open() as db:
        assert tuple(db.execute("SELECT stars, version FROM marks").fetchone()) == (
            3,
            None,
        )


@pytest.mark.asyncio
async def test_host_replacement_keeps_feedback_and_separates_reused_ids(
    client, connected, visitor, add_photo, tmp_path, monkeypatch  # noqa: F811
) -> None:
    gallery = await _published(client, await add_photo(_jpeg()), **ALL)
    gallery_id, path = uuid.UUID(gallery["id"]), _path(gallery)
    detail = f"/v1/galleries/{gallery_id}"
    await visitor.put(f"{path}/me", json={"name": "Lea"})
    await visitor.put(f"{path}/marks/1", json={"stars": 1})
    await visitor.post(
        f"{path}/comments", json={"number": 1, "text": "Dust", "shape": AREA}
    )
    await gallery_host.refresh_feedback(gallery_id)
    first = (await client.get(detail)).json()

    key = hashlib.sha256(KEY.encode()).hexdigest()
    server = create_app(tmp_path / "next", tmp_path / "pages", key)
    transport = httpx.ASGITransport(app=server)
    monkeypatch.setattr(gallery_host, "transport", transport)
    address = "https://another.example"
    change = {"address": address, "key": KEY}
    assert (await client.put("/v1/gallery-host", json=change)).is_success
    await gallery_host.synchronize()
    await gallery_host.refresh_feedback(gallery_id)
    after = (await client.get(detail)).json()
    assert after["feedback_revision"] > first["feedback_revision"]
    assert after["comments"][0]["earlier"] and after["comments"][0]["shape"] == AREA
    assert after["photos"][0]["stars"] == [["Lea", 1]]

    async with httpx.AsyncClient(transport=transport, base_url=address) as other:
        await other.put(f"{path}/me", json={"name": "Lea"})
        await other.put(f"{path}/marks/1", json={"stars": 5})
        await other.post(f"{path}/comments", json={"number": 1, "text": "Other"})
        await gallery_host.refresh_feedback(gallery_id)
        assert (await client.put("/v1/gallery-host", json=change)).is_success
        await gallery_host.refresh_feedback(gallery_id)
        now = (await client.get(detail)).json()
        assert len(now["visitors"]) == 2
        assert first["visitors"][0]["id"] not in {v["id"] for v in now["visitors"]}
        old_comment = first["comments"][0]["id"]
        live = next(c["id"] for c in now["comments"] if not c["earlier"])
        assert live != old_comment
        stale = await client.delete(f"{detail}/comments/{old_comment}")
        assert not stale.is_success
        valid = await client.put(f"{detail}/comments/{live}", json={"done": True})
        assert valid.is_success
        assert (await client.get(detail)).json()["comments"][-1]["done"]
        assert {v["id"] < 0 for v in now["visitors"]} == {True, False}
        assert sorted(now["photos"][0]["stars"]) == [["Lea", 1], ["Lea", 5]]
        await other.put(f"{path}/marks/1", json={"stars": 4})
        assert (await client.delete("/v1/gallery-host")).is_success
    kept = (await client.get(detail)).json()
    assert sorted(kept["photos"][0]["stars"]) == [["Lea", 1], ["Lea", 4]]
    assert all(v["earlier"] for v in kept["visitors"])


@pytest.mark.asyncio
async def test_existing_galleries_start_at_zero(tmp_path: Path) -> None:
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'old.db'}")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as db:
            for column in (
                "feedback_revision",
                "feedback_checked_at",
                "feedback_id_base",
            ):
                await db.execute(text(f"ALTER TABLE galleries DROP COLUMN {column}"))
            await db.execute(text("ALTER TABLE gallery_marks DROP COLUMN version"))
            await db.execute(
                text(
                    "INSERT INTO users (id, email, password_hash) "
                    "VALUES ('u', 'a@example.com', 'x')"
                )
            )
            await db.execute(
                text(
                    "INSERT INTO galleries (id, user_id, title, token, "
                    "downloads, total, photos) "
                    "VALUES ('g', 'u', 'Coast', 'token', 0, 0, '[]')"
                )
            )
        await ensure_base_schema(engine)
        await ensure_base_schema(engine)
        async with engine.connect() as db:
            row = await db.execute(
                text(
                    "SELECT feedback_revision, feedback_checked_at, feedback_id_base "
                    "FROM galleries"
                )
            )
            assert row.one() == (0, None, 0)
            assert not (
                await db.execute(text("SELECT version FROM gallery_marks"))
            ).all()
    finally:
        await engine.dispose()
