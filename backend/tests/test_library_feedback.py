"""Client feedback in the server-backed library and its saved filters."""

import json
from uuid import uuid4

import pytest

from backend.app import models
from backend.tests.test_gallery_selection import (  # noqa: F401  fixtures
    ALL,
    AREA,
    _choose,
    _jpeg,
    _share,
    add_photo,
    people,
    stranger,
)

ASSETS = "/v1/image-hub/assets"
ALBUMS = "/v1/smart-albums"


async def _photos(client, feedback, *, path=ASSETS, **params):
    return await client.get(
        path,
        params={"mode": "all", "filters": json.dumps({"feedback": feedback}), **params},
    )


@pytest.mark.asyncio
async def test_last_photo_is_the_first_match(client, people, add_photo):  # noqa: F811
    a, b, last = [await add_photo(_jpeg(), f"{letter}.jpg") for letter in "abz"]
    gallery = await _share(client, a, b, last, **ALL)
    anna, ben = [await people(gallery, name) for name in ("Anna", "Ben")]
    for number in (1, 3):
        assert (await _choose(anna, number, False, 1)).is_success
    # The stars and the open mark on a.jpg belong to different visitors.
    for person, number in ((ben, 1), (anna, 3)):
        mark = {"text": "Darker", "number": number, "shape": AREA}
        assert (await person.post("/comments", json=mark)).is_success
    # A gallery can contain photos that no longer belong to any project.
    removed = await client.post(
        f"/v1/projects/{add_photo.project_id}/assets:remove",
        json={"asset_ids": [str(last.id)]},
    )
    assert removed.is_success
    criteria = {"stars": 1, "comment": "open", "marked": True}
    page = await _photos(client, criteria, limit=1, sort="name", mode="date")
    assert page.status_code == 200, page.text
    data = page.json()
    assert [p["asset_id"] for p in data["assets"]] == [str(last.id)]
    assert data["total"] == 1 and data["next_cursor"] is None
    assert [bucket["asset_count"] for bucket in data["buckets"]] == [1]
    compact = await _photos(client, criteria, path=f"{ASSETS}/compact")
    assert compact.json()["total"] == 1


@pytest.mark.asyncio
async def test_personal_stars_do_not_require_a_review_or_include_ai(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    personal = await add_photo(_jpeg(), "mine.jpg")
    suggested = await add_photo(_jpeg(), "suggested.jpg")
    async with TestSessionLocal() as db:
        db.add(
            models.PhotoAnalysis(
                asset_id=suggested.id, user_id=suggested.user_id, score=95
            )
        )
        await db.commit()
    project = str(add_photo.project_id)
    rated = await client.post(
        f"/v1/projects/{project}/assets/interactions:apply",
        json={"asset_ids": [str(personal.id)], "rating": 5},
    )
    assert rated.is_success
    page = await _photos(client, {"mine": 5, "project": project})
    assert [photo["asset_id"] for photo in page.json()["assets"]] == [str(personal.id)]


@pytest.mark.asyncio
async def test_comparison_names_one_project(
    client, people, add_photo, stranger  # noqa: F811
):
    asset = await add_photo(_jpeg())
    gallery = await _share(client, asset, **ALL)
    anna = await people(gallery, "Anna")
    assert (await _choose(anna, 1, False, 1)).is_success
    first = str(add_photo.project_id)
    other = await client.post("/v1/projects", json={"title": "Delivery"})
    second = other.json()["id"]
    body = {"asset_ids": [str(asset.id)]}
    assert (
        await client.post(f"/v1/projects/{second}/assets:link", json=body)
    ).is_success
    for project, stars in ((first, 5), (second, 2)):
        rated = await client.post(
            f"/v1/projects/{project}/assets/interactions:apply",
            json={**body, "rating": stars},
        )
        assert rated.is_success
    # The module shares a library. Only this gallery's file is in both projects.
    own = await _photos(client, {"gallery": gallery["id"], "stars": 0})
    assert [row["asset_id"] for row in own.json()["assets"]] == [str(asset.id)]
    criteria = {"stars": 1, "mine": 5, "project": first}
    page = (await _photos(client, criteria)).json()
    assert page["total"] == 1 and page["assets"][0]["rating"] == 5
    for mismatch in ({"project": second}, {"mine": 4}, {"stars": 2}):
        assert (await _photos(client, {**criteria, **mismatch})).json()["total"] == 0
    mine = {"mine": 2, "project": second}
    assert (await _photos(client, mine)).json()["assets"][0]["rating"] == 2
    with stranger:
        assert (await _photos(client, {"stars": 1})).json()["total"] == 0
        assert (await _photos(client, criteria)).status_code == 404
        assert (await _photos(client, {"gallery": gallery["id"]})).status_code == 404


@pytest.mark.asyncio
async def test_album_rechecks_open_requests_and_scopes(
    client, people, add_photo, stranger  # noqa: F811
):
    asset = await add_photo(_jpeg())
    gallery = await _share(client, asset, **ALL)
    url = f"/v1/galleries/{gallery['id']}"
    anna = await people(gallery, "Anna")
    mark = {"number": 1, "text": "Brighter", "shape": AREA}
    assert (await anna.post("/comments", json=mark)).is_success
    detail = (await client.get(url)).json()
    feedback = {
        "gallery": gallery["id"],
        "visitor": detail["visitors"][0]["id"],
        "comment": "open",
        "marked": True,
    }
    body = {"name": "Requests", "filters": {"feedback": feedback}}
    assert (await client.put(ALBUMS, json=body)).is_success
    saved = (await client.get(ALBUMS)).json()[0]["filters"]["feedback"]
    assert saved.items() >= feedback.items()
    assert (await _photos(client, saved)).json()["total"] == 1
    comment = f"{url}/comments/{detail['comments'][0]['id']}"
    assert (await client.put(comment, json={"done": True})).is_success
    assert (await _photos(client, saved)).json()["total"] == 0
    missing = {**saved, "visitor": 1000}
    assert (await _photos(client, missing)).status_code == 404
    assert (await client.delete(url)).is_success
    assert (await _photos(client, saved)).status_code == 404
    with stranger:
        assert (await client.get(ALBUMS)).json() == []


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "feedback",
    [{}, {"mine": 5}, {"project": str(uuid4())}, {"stars": 6}, {"visitor": 1}],
)
async def test_incomplete_criteria_are_not_saved_or_ignored(client, feedback):
    body = {"name": "Stars", "filters": {"feedback": feedback}}
    assert (await client.put(ALBUMS, json=body)).status_code == 422
    assert (await _photos(client, feedback)).status_code == 422
