"""One person's rating and their own request, on both kinds of link."""

from __future__ import annotations

import json
from contextlib import AsyncExitStack
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient

from backend.app import schemas
from backend.tests.test_gallery_selection import ALL, AREA, _choose, _share
from backend.tests.test_share_from_arciva import (  # noqa: F401
    ADDRESS,
    _jpeg,
    _path,
    _published,
    add_photo,
    connected,
    host,
    nothing_of_other_tests,
)
from backend.tests.test_galleries import stranger  # noqa: F401


@pytest.mark.asyncio
@pytest.mark.parametrize("online", [False, True])
async def test_six_photos(
    client, app, connected, add_photo, stranger, online  # noqa: F811
):
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(6)]
    project = str(add_photo.project_id)
    make = _published if online else _share
    g = await make(client, *photos, project_id=project, **ALL)
    path = _path(g) if online else f"/v1/shared/{g['token']}"
    url = f"/v1/galleries/{g['id']}"
    grid = f"/v1/galleries/project/{project}?reviews=true"
    scope = f"/v1/galleries/feedback/list?project_id={project}"
    photo = f"/v1/galleries/asset/{photos[0].id}"

    async with AsyncExitStack() as stack:

        async def visit() -> AsyncClient:
            browser = await stack.enter_async_context(
                AsyncClient(
                    transport=ASGITransport(app=connected if online else app),
                    base_url=(ADDRESS if online else "http://testserver") + path,
                )
            )
            # Self-reported names may be the same.
            assert (await browser.put("/me", json={"name": "Lea"})).is_success
            return browser

        lea, ben = await visit(), await visit()
        for number in range(1, 6):
            assert (await _choose(lea, number, False, 1)).is_success
        assert (await _choose(lea, 6)).is_success
        assert (await _choose(ben, 1, False, 5)).is_success
        assert (await _choose(ben, 2, False, 4)).is_success
        done_id = None
        for number in [1, 2, 3, 4, 4, 5, 6]:
            who = ben if number == 2 else lea
            body = {"number": number, "text": "A request"}
            if number != 3 and not (number == 4 and done_id):
                body["shape"] = AREA
            answer = await who.post("/comments", json=body)
            assert answer.is_success, answer.text
            if number == 4 and "shape" in body:
                done_id = answer.json()["id"]
        assert (await ben.post("/comments", json={"text": "General"})).is_success

    assert (await client.post(f"{url}/sync")).status_code == 204
    detail = (await client.get(url)).json()
    assert detail["selection_new"]
    assert bool(detail["feedback_checked_at"]) == online
    revision = detail["feedback_revision"]
    assert revision > 0
    assert (await client.get(f"{url}/selection")).is_success
    assert (await client.get(url)).json()["selection_new"]
    change = f"{url}/comments/{done_id if online else -done_id}"
    assert (await client.put(change, json={"done": True})).is_success
    assert (await client.post(f"{url}/seen?revision={revision}")).is_success
    latest = (await client.get(url)).json()
    assert latest["feedback_revision"] > revision and latest["selection_new"]
    latest_revision = latest["feedback_revision"]
    assert (await client.post(f"{url}/seen?revision={latest_revision}")).is_success
    assert not (await client.get(url)).json()["selection_new"]

    choices = (await client.get(scope)).json()
    assert [item["id"] for item in choices] == [g["id"]]
    assert len(choices[0]["visitors"]) == 2
    reviews = (await client.get(grid)).json()
    by_photo = {row["asset_id"]: row for row in reviews}
    assert set(by_photo) == {str(p.id) for p in photos}
    assert (await client.get(photo)).json() == [by_photo[str(photos[0].id)]]
    first = by_photo[str(photos[0].id)]["reviews"]
    assert {row["stars"] for row in first} == {1, 5}
    assert len({row["visitor"] for row in first}) == 2
    assert all("text" not in row and "shape" not in row for row in first)
    assert latest["comments"][0]["visitor_id"] in {row["visitor"] for row in first}
    assert latest["comments"][0]["version"] == 1
    assert latest["photos"][0]["reviews"] == first

    # Run every step of the six-photo example through the actual library query.
    owners = [str(p.id) for i, p in enumerate(photos, 1) if i != 5]
    rated = await client.post(
        f"/v1/projects/{project}/assets/interactions:apply",
        json={"asset_ids": owners, "rating": 5},
    )
    assert rated.is_success
    criteria = {}
    for step, expected in [
        ({"stars": 0}, {1, 2, 3, 4, 5}),
        ({"stars": 1}, {1, 2, 3, 4, 5}),
        ({"mine": 5, "project": project}, {1, 2, 3, 4}),
        ({"comment": "any"}, {1, 3, 4}),
        ({"marked": True}, {1, 4}),
        ({"comment": "open"}, {1}),
    ]:
        criteria.update(step)
        found = await client.get(
            "/v1/image-hub/assets",
            params={"mode": "all", "filters": json.dumps({"feedback": criteria})},
        )
        assert found.is_success, found.text
        assert {p["asset_id"] for p in found.json()["assets"]} == {
            str(photos[n - 1].id) for n in expected
        }

    with stranger:
        for route in [grid, photo, scope]:
            assert (await client.get(route)).status_code == 404
        assert (await client.post(f"{url}/sync")).status_code == 404
        assert (await client.get("/v1/galleries/feedback/list")).json() == []


def test_visitor_requires_gallery():
    with pytest.raises(ValueError):
        schemas.ClientFilter(visitor=1)
    assert schemas.ClientFilter(gallery=UUID(int=1), visitor=-1).visitor == -1
