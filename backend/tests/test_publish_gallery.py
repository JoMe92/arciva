"""A gallery of this server moves to the gallery host."""

from __future__ import annotations

import uuid

import pytest
from argon2 import PasswordHasher

from backend.app import models
from backend.app.services import gallery_host
from backend.tests.test_galleries import _share, stranger  # noqa: F401
from backend.tests.test_gallery_selection import (  # noqa: F401  fixtures
    ALL,
    AREA,
    _choose,
    people,
)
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
    client, connected, visitor, people, add_photo, stranger  # noqa: F811
):
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    gallery = await _share(client, *photos, **ALL)
    own = f"/v1/galleries/{gallery['id']}"
    anna, ben = await people(gallery, "Anna"), await people(gallery, "Ben")
    assert (await _choose(anna, 1, stars=5)).is_success
    said = {"number": 2, "text": "Brighter", "shape": AREA}
    assert (await anna.post("/comments", json=said)).is_success
    assert (await anna.post("/comments", json={"text": "Lovely"})).is_success
    assert (await anna.post("/send", json={"message": "Thanks"})).is_success
    # Has not sent it, and cannot do so any more afterwards.
    assert (await _choose(ben, 2)).is_success
    answer = {"number": 2, "text": "Will do"}
    assert (await client.post(f"{own}/comments", json=answer)).is_success
    before = (await client.get(own)).json()
    assert (before["still_choosing"], before["open_comments"]) == (1, 2)
    assert not any(one["earlier"] for one in before["visitors"] + before["comments"])

    async def look() -> dict:
        detail = (await client.get(own)).json()
        listed = (await client.get("/v1/galleries")).json()[0]
        for key in ("chosen", "still_choosing", "open_comments", "selection_new"):
            assert detail[key] == listed[key], key
        return detail

    def unlike(entries: list[dict]) -> list[dict]:
        return [entry | {"earlier": None} for entry in entries]

    after = await _publish(client, gallery)
    assert after["selection_new"] and after["selection_sent_at"]
    # Not even the IDs change.
    for part in ("visitors", "comments"):
        assert unlike(after[part]) == unlike(before[part])
        assert all(entry["earlier"] for entry in after[part])
    assert after["photos"] == before["photos"]
    # Nobody is waited for who cannot send anything.
    assert (after["still_choosing"], after["open_comments"]) == (0, 2)
    # The old link takes nothing any more, but nothing of it is lost.
    assert (await _choose(ben, 3)).status_code == 404

    # The gallery host has nothing new, and what is fetched replaces nothing.
    await gallery_host.synchronize(fetch=True)
    assert (await look())["visitors"] == after["visitors"]

    # Somebody with the same name, and the IDs begin again there.
    path = _path(after)
    assert (await visitor.get(path)).json()["comments"] == []
    assert (await visitor.put(f"{path}/me", json={"name": "Anna"})).is_success
    for number, stars in ((1, 2), (3, 0)):
        mark = {"chosen": True, "stars": stars}
        assert (await visitor.put(f"{path}/marks/{number}", json=mark)).is_success
    there = {"number": 2, "text": "Darker"}
    assert (await visitor.post(f"{path}/comments", json=there)).is_success
    await gallery_host.synchronize(fetch=True)
    assert (await look())["still_choosing"] == 1
    assert (await visitor.post(f"{path}/send", json={"message": "Bye"})).is_success
    for _ in range(2):
        await gallery_host.synchronize(fetch=True)

    detail = await look()
    assert (detail["chosen"], detail["open_comments"]) == (3, 3)
    assert [
        (v["name"], v["chosen"], v["message"], v["earlier"]) for v in detail["visitors"]
    ] == [
        ("Anna", 2, "Bye", False),
        ("Anna", 1, "Thanks", True),
        ("Ben", 1, "", True),
    ]
    assert detail["photos"][0]["stars"] == [["Anna", 2], ["Anna", 5]]
    assert [len(photo["chosen_by"]) for photo in detail["photos"]] == [2, 1, 1]
    assert [(c["text"], c["earlier"]) for c in detail["comments"]] == [
        ("Brighter", True),
        ("Lovely", True),
        ("Will do", True),
        ("Darker", False),
    ]
    assert detail["comments"][0]["shape"] == AREA
    selection = (await client.get(f"{own}/selection")).json()
    assert selection["message"] == "Anna: Bye\n\nAnna: Thanks"
    assert [(p["number"], p["chosen"], p["note"]) for p in selection["photos"]] == [
        (1, True, ""),
        (2, True, "Brighter\nDarker"),
        (3, True, ""),
    ]

    # Opened again, it would not count as sent, and nobody could send it.
    now, earlier = detail["visitors"][:2]
    reopen = f"{own}/visitors/{earlier['id']}/reopen"
    assert (await client.post(reopen)).status_code == 409
    assert (await client.post(f"{own}/selection/reopen")).status_code == 409
    assert (await look())["visitors"] == detail["visitors"]
    assert (await client.post(f"{own}/visitors/{now['id']}/reopen")).is_success

    # The owner closes and deletes comments of both places.
    with stranger:
        for comment in detail["comments"]:
            url = f"{own}/comments/{comment['id']}"
            assert (await client.put(url, json={"done": True})).status_code == 404
            assert (await client.delete(url)).status_code == 404
        assert (await client.get(own)).status_code == 404
        assert (await client.get(f"{own}/selection")).status_code == 404
        assert (await client.post(reopen)).status_code == 404
        assert (await client.get("/v1/galleries")).json() == []
    assert (await look())["comments"] == detail["comments"]
    done, gone = detail["comments"][:2]
    url = f"{own}/comments/{done['id']}"
    assert (await client.put(url, json={"done": True})).is_success
    assert (await client.delete(f"{own}/comments/{gone['id']}")).is_success
    assert [(c["text"], c["done"]) for c in (await look())["comments"]] == [
        ("Brighter", True),
        ("Will do", False),
        ("Darker", False),
    ]


@pytest.mark.asyncio
async def test_a_password_stays(client, connected, visitor, add_photo):  # noqa: F811
    photo = await add_photo(_jpeg(), "a.jpg")
    gallery = await _share(client, photo, password=PASSWORD)
    assert gallery["has_password"] and not gallery["password_again"]
    path = _path(await _publish(client, gallery))
    await _is_closed(visitor, path)


async def _is_closed(visitor, path: str) -> None:  # noqa: F811
    assert (await visitor.get(path)).status_code == 403
    entered = await visitor.post(f"{path}/visit", json={"password": PASSWORD})
    assert entered.is_success
    assert (await visitor.get(path)).status_code == 200


@pytest.mark.asyncio
async def test_a_password_of_an_earlier_version_is_asked_for_again(
    client, connected, visitor, add_photo, TestSessionLocal  # noqa: F811
):
    """The gallery host has too little memory to check its hash."""
    photo = await add_photo(_jpeg(), "a.jpg")
    gallery = await _share(client, photo, password=PASSWORD)
    async with TestSessionLocal() as db:
        row = await db.get(models.Gallery, uuid.UUID(gallery["id"]))
        row.password_hash = PasswordHasher().hash(PASSWORD)
        await db.commit()
    url = f"/v1/galleries/{gallery['id']}"
    assert (await client.get(url)).json()["password_again"]
    for body in ({}, {"password": " "}, {"password": "short"}):
        assert (await client.post(f"{url}/publish", json=body)).status_code == 422
    # It is still here, and still closed.
    shared = f"/v1/shared/{gallery['token']}"
    assert (await client.get(shared)).status_code == 403

    after = await _publish(client, gallery, password=PASSWORD)
    assert after["has_password"] and not after["password_again"]
    await _is_closed(visitor, _path(after))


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
