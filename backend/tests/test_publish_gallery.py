"""A gallery of this server moves to the gallery host."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta

import pytest

from backend.app import models
from backend.app.services import gallery_host
from backend.tests.test_galleries import _share, stranger  # noqa: F401
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401
from backend.tests.test_share_from_arciva import (  # noqa: F401  fixtures
    _path,
    connected,
    host,
    nothing_of_other_tests,
    visitor,
)

PASSWORD = "fjord-2026"


async def _publish(client, gallery: dict, **body) -> dict:
    url = f"/v1/galleries/{gallery['id']}"
    answer = await client.post(f"{url}/publish", json=body)
    assert answer.status_code == 200, answer.text
    assert not answer.json()["published"]
    await gallery_host.synchronize()
    return (await client.get(url)).json()


@pytest.mark.asyncio
async def test_photos_and_options_stay_and_the_link_changes(
    client, connected, visitor, add_photo  # noqa: F811
):
    photos = [await add_photo(_jpeg(), name) for name in ("a.jpg", "b.jpg")]
    before = await _share(
        client,
        *photos,
        selection=True,
        selection_limit=5,
        comments_allowed=True,
        sender="Studio",
    )
    old = f"/v1/shared/{before['token']}"
    assert (await client.get(old)).status_code == 200

    after = await _publish(client, before)
    kept = ("title", "expires_at", "selection", "selection_limit", "sender", "total")
    assert {key: after[key] for key in kept} == {key: before[key] for key in kept}
    assert after["on_host"] and after["published"] and after["views"] == 0
    assert [photo["asset_id"] for photo in after["photos"]] == [
        str(photo.id) for photo in photos
    ]
    assert after["token"] != before["token"]
    assert (await client.get(old)).status_code == 404
    seen = (await visitor.get(_path(after))).json()
    assert (seen["title"], len(seen["photos"])) == ("Norway", 2)
    # Whoever has the old link does not find the new one with it.
    assert (await visitor.get(old)).status_code == 404

    again = await client.post(f"/v1/galleries/{before['id']}/publish", json={})
    assert again.status_code == 409


@pytest.mark.asyncio
async def test_what_visitors_said_before_is_kept(
    client, connected, visitor, add_photo  # noqa: F811
):
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    gallery = await _share(client, *photos, selection=True)
    shared = f"/v1/shared/{gallery['token']}"
    for number, chosen, note in ((1, True, ""), (2, False, "Brighter")):
        body = {"chosen": chosen, "note": note}
        answer = await client.put(f"{shared}/choices/{number}", json=body)
        assert answer.status_code == 204
    sent = await client.post(f"{shared}/choices/send", json={"message": "Thanks"})
    assert sent.status_code == 204

    after = await _publish(client, gallery)
    assert after["selection_sent_at"] and after["selection_new"]
    own = f"/v1/galleries/{gallery['id']}"

    async def selection() -> tuple[str, list]:
        answer = (await client.get(f"{own}/selection")).json()
        assert answer["sent_at"]
        return answer["message"], [
            (p["number"], p["chosen"], p["note"]) for p in answer["photos"]
        ]

    assert await selection() == ("Thanks", [(1, True, ""), (2, False, "Brighter")])

    # Somebody chooses there as well: one photo again, and another one.
    path = _path(after)
    assert (await visitor.put(f"{path}/me", json={"name": "Jana"})).is_success
    for number in (1, 3):
        mark = {"chosen": True, "stars": 0}
        assert (await visitor.put(f"{path}/marks/{number}", json=mark)).is_success
    assert (await visitor.post(f"{path}/send", json={})).is_success
    await gallery_host.synchronize(fetch=True)

    detail = (await client.get(own)).json()
    # The gallery host keeps whole seconds, so the one from here can seem to be later.
    [here, there] = [
        datetime.fromisoformat(sent)
        for sent in (detail["selection_sent_at"], detail["visitors"][0]["sent_at"])
    ]
    assert timedelta(0) <= here - there < timedelta(seconds=1)
    assert detail["photos"][0]["chosen_by"] == ["Jana", ""]
    listed = (await client.get("/v1/galleries")).json()[0]
    assert detail["chosen"] == listed["chosen"] == 2
    assert await selection() == (
        "Thanks",
        [(1, True, ""), (2, False, "Brighter"), (3, True, "")],
    )


@pytest.mark.asyncio
async def test_a_password_is_asked_for_again(
    client, connected, visitor, add_photo  # noqa: F811
):
    """The gallery host cannot check the hash of this server."""
    photo = await add_photo(_jpeg(), "a.jpg")
    gallery = await _share(client, photo, password=PASSWORD)
    url = f"/v1/galleries/{gallery['id']}/publish"
    for body in ({}, {"password": " "}, {"password": "short"}):
        assert (await client.post(url, json=body)).status_code == 422
    # It is still here, and still closed.
    shared = f"/v1/shared/{gallery['token']}"
    assert (await client.get(shared)).status_code == 403

    path = _path(await _publish(client, gallery, password=PASSWORD))
    assert (await visitor.get(path)).status_code == 403
    entered = await visitor.post(f"{path}/visit", json={"password": PASSWORD})
    assert entered.is_success
    assert (await visitor.get(path)).status_code == 200


@pytest.mark.asyncio
async def test_missing_copies_are_made(
    client, connected, visitor, add_photo, TestSessionLocal  # noqa: F811
):
    """An early version made neither checksums nor full size."""
    photo = await add_photo(_jpeg(), "a.jpg")
    gallery = await _share(client, photo, downloads=True)
    async with TestSessionLocal() as db:
        row = await db.get(models.Gallery, uuid.UUID(gallery["id"]))
        row.photos = [
            {key: value for key, value in entry.items() if key != "files"}
            for entry in row.photos
        ]
        row.full_size = True
        await db.commit()
    after = await _publish(client, gallery)
    answer = await visitor.get(f"{_path(after)}/photos/1/download")
    assert answer.status_code == 200


@pytest.mark.asyncio
async def test_progress_of_the_upload(
    client, connected, add_photo, monkeypatch  # noqa: F811
):
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    gallery = await _share(client, *photos, on_host=True)
    assert gallery["uploaded"] is None
    seen = []
    ask = gallery_host._json

    async def watched(http, method, path, **options):
        if "/files/" in path:
            async with gallery_host.SessionLocal() as db:
                row = await db.get(models.Gallery, uuid.UUID(gallery["id"]))
                seen.append(gallery_host.uploaded(row))
        return await ask(http, method, path, **options)

    monkeypatch.setattr(gallery_host, "_json", watched)
    await gallery_host.synchronize()
    # Two files of each photo.
    assert seen == [0, 0, 1, 1, 2, 2]
    listed = (await client.get("/v1/galleries")).json()[0]
    assert listed["published"] and listed["uploaded"] is None


@pytest.mark.asyncio
async def test_without_a_gallery_host(client, add_photo):  # noqa: F811
    gallery = await _share(client, await add_photo(_jpeg(), "a.jpg"))
    url = f"/v1/galleries/{gallery['id']}/publish"
    assert (await client.post(url, json={})).status_code == 409
    assert (await client.get(f"/v1/shared/{gallery['token']}")).status_code == 200


@pytest.mark.asyncio
async def test_finished_photos_belong_to_their_selection(
    client, add_photo  # noqa: F811
):
    photo = await add_photo(_jpeg(), "a.jpg")
    first = await _share(client, photo, selection=True)
    url = f"/v1/galleries/{first['id']}"
    assert (await client.get(url)).json()["delivery"] is None
    finished = await _share(client, photo, downloads=True, delivers_id=first["id"])
    delivery = (await client.get(url)).json()["delivery"]
    assert delivery["id"] == finished["id"]
    assert delivery["ready"] and not delivery["on_host"]
    assert (await client.delete(f"/v1/galleries/{finished['id']}")).is_success
    assert (await client.get(url)).json()["delivery"] is None


@pytest.mark.asyncio
async def test_second_account(
    client, connected, add_photo, stranger, TestSessionLocal  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg(), "a.jpg"))
    url = f"/v1/galleries/{gallery['id']}"
    with stranger:
        assert (await client.post(f"{url}/publish", json={})).status_code == 404
        body = {
            "title": "x",
            "photo_ids": [str(uuid.uuid4())],
            "delivers_id": gallery["id"],
        }
        assert (await client.post("/v1/galleries", json=body)).status_code == 400
    async with TestSessionLocal() as db:
        # Somebody who has photos cannot tie them to a gallery of another account.
        other = models.User(email=f"{uuid.uuid4().hex}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        theirs = models.Gallery(
            user_id=other.id,
            title="Theirs",
            token="t" * 64,
            downloads=False,
            total=0,
            photos=[],
        )
        db.add(theirs)
        await db.commit()
    photo = await add_photo(_jpeg(), "b.jpg")
    body = {
        "title": "x",
        "photo_ids": [str(photo.id)],
        "delivers_id": str(theirs.id),
    }
    assert (await client.post("/v1/galleries", json=body)).status_code == 404
    unchanged = (await client.get(url)).json()
    assert not unchanged["on_host"] and unchanged["token"] == gallery["token"]
