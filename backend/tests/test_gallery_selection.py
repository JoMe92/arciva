"""Visitors of a gallery at this server choose photos and write about them."""

from __future__ import annotations

import asyncio
import io
import uuid
import zipfile

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from backend.app import models
from backend.tests.test_galleries import (  # noqa: F401  fixtures
    _share,
    add_photo,
    stranger,
)
from backend.tests.test_image_pipeline import _jpeg

ALL = {"selection": True, "stars": True, "comments_allowed": True}
AREA = {"kind": "area", "points": [[0.1, 0.1], [0.5, 0.5]]}


def _path(gallery: dict) -> str:
    return f"/v1/shared/{gallery['token']}"


@pytest_asyncio.fixture
async def people(app):
    """Browsers of visitors, each with its own cookies."""
    browsers = []

    async def come(gallery: dict, name: str | None = None) -> AsyncClient:
        browser = AsyncClient(
            transport=ASGITransport(app=app),
            base_url=f"http://testserver{_path(gallery)}",
        )
        browsers.append(browser)
        if name:
            said = await browser.put("/me", json={"name": name})
            assert said.status_code == 204, said.text
        return browser

    yield come
    for browser in browsers:
        await browser.aclose()


async def _look(browser: AsyncClient, **options):
    return await browser.get(str(browser.base_url).rstrip("/"), **options)


async def _choose(browser, number, chosen=True, stars=0):
    return await browser.put(
        f"/marks/{number}", json={"chosen": chosen, "stars": stars}
    )


@pytest.mark.asyncio
async def test_visitors_choose_and_send(client, people, add_photo):  # noqa: F811
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    project = str(add_photo.project_id)
    gallery = await _share(client, *photos, **ALL, project_id=project)
    assert (gallery["chosen"], gallery["selection_sent_at"]) == (0, None)
    looking = await people(gallery)
    assert (await _choose(looking, 1)).status_code == 401
    anna, ben = await people(gallery, "Anna"), await people(gallery, "Ben")

    assert (await _choose(anna, 3)).status_code == 204
    assert (await _choose(anna, 2, stars=4)).status_code == 204
    assert (await _choose(anna, 2, False, 4)).status_code == 204
    assert (await _choose(anna, 4)).status_code == 404
    assert (await _choose(ben, 1)).status_code == 204

    async def seen(browser) -> list[tuple[bool, int]]:
        photos = (await _look(browser)).json()["photos"]
        return [(photo["chosen"], photo["stars"]) for photo in photos]

    assert await seen(anna) == [(False, 0), (False, 4), (True, 0)]
    assert await seen(ben) == [(True, 0), (False, 0), (False, 0)]
    assert await seen(looking) == [(False, 0)] * 3

    said = {"number": 1, "text": " Brighter ", "shape": AREA}
    comment = (await anna.post("/comments", json=said)).json()
    assert (comment["text"], comment["mine"]) == ("Brighter", True)
    assert (await anna.post("/send", json={"message": "Thanks"})).status_code == 204
    # Nothing changes any more behind the back of the owner.
    assert (await _choose(anna, 2)).status_code == 409
    assert (await anna.post("/send", json={})).status_code == 409
    assert (await _choose(ben, 2)).status_code == 204

    own = f"/v1/galleries/{gallery['id']}"
    detail = (await client.get(own)).json()
    assert [photo["chosen_by"] for photo in detail["photos"]] == [
        ["Ben"],
        ["Ben"],
        ["Anna"],
    ]
    assert detail["photos"][1]["stars"] == [["Anna", 4]]
    assert [(v["name"], v["chosen"]) for v in detail["visitors"]] == [
        ("Anna", 1),
        ("Ben", 2),
    ]
    assert (detail["still_choosing"], detail["open_comments"]) == (1, 1)
    assert detail["comments"][0]["shape"] == AREA
    selection = (await client.get(f"{own}/selection")).json()
    assert (selection["project_id"], selection["message"]) == (project, "Thanks")
    assert [(p["asset_id"], p["chosen"], p["note"]) for p in selection["photos"]] == [
        (str(photos[0].id), True, "Brighter"),
        (str(photos[1].id), True, ""),
        (str(photos[2].id), True, ""),
    ]

    person = detail["visitors"][0]["id"]
    assert (await client.post(f"{own}/visitors/{person}/reopen")).status_code == 204
    assert (await _choose(anna, 2)).status_code == 204
    assert (await anna.post("/send", json={})).status_code == 204
    assert (await client.post(f"{own}/selection/reopen")).status_code == 204
    assert (await _choose(anna, 2)).status_code == 204


@pytest.mark.asyncio
async def test_many_photos_at_once(client, people, add_photo):  # noqa: F811
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    gallery = await _share(client, *photos, **ALL)
    anna, ben = await people(gallery, "Anna"), await people(gallery, "Ben")

    async def choose(browser, numbers, chosen=True) -> int:
        body = {"numbers": numbers, "chosen": chosen}
        return (await browser.put("/marks", json=body)).status_code

    async def seen(browser) -> list[tuple[bool, int]]:
        photos = (await _look(browser)).json()["photos"]
        return [(photo["chosen"], photo["stars"]) for photo in photos]

    await _choose(anna, 2, False, 4)
    assert await choose(anna, [1, 2, 2]) == 204
    assert await seen(anna) == [(True, 0), (True, 4), (False, 0)]
    assert await seen(ben) == [(False, 0)] * 3
    assert await choose(anna, [3, 4]) == 404
    assert await choose(anna, [1, 2], False) == 204
    assert await seen(anna) == [(False, 0), (False, 4), (False, 0)]
    # A photo in the trash is not there for visitors.
    moved = {"asset_ids": [str(photos[2].id)]}
    assert (await client.post("/v1/trash", json=moved)).status_code < 300
    assert await choose(anna, [3]) == 404
    await anna.post("/send", json={})
    assert await choose(anna, [1]) == 409
    other = await _share(client, photos[0], comments_allowed=True)
    assert await choose(await people(other, "Anna"), [1]) == 403


@pytest.mark.asyncio
async def test_talk_with_the_owner(client, people, add_photo):  # noqa: F811
    gallery = await _share(client, await add_photo(_jpeg()), **ALL, sender="Studio")
    other = await _share(client, await add_photo(_jpeg()), **ALL)
    own, anna = f"/v1/galleries/{gallery['id']}", await people(gallery, "Anna")
    await anna.post("/comments", json={"number": 1, "text": "Lighter"})
    await anna.post("/comments", json={"text": "<b>Great</b>"})
    answer = {"number": 1, "text": "Will do"}
    assert (await client.post(f"{own}/comments", json=answer)).status_code == 204
    first, second, third = (await client.get(own)).json()["comments"]
    # Not with the address of another gallery.
    wrong = f"/v1/galleries/{other['id']}/comments/{first['id']}"
    assert (await client.put(wrong, json={"done": True})).status_code == 204
    assert (await client.delete(wrong)).status_code == 204
    url = f"{own}/comments/{first['id']}"
    seen = (await _look(anna)).json()["comments"]
    assert [(c["text"], c["name"], c["by_owner"], c["done"]) for c in seen] == [
        ("Lighter", "Anna", False, False),
        ("<b>Great</b>", "Anna", False, False),
        ("Will do", "Studio", True, False),
    ]
    assert (await client.put(url, json={"done": True})).status_code == 204
    assert (await client.delete(f"{own}/comments/{second['id']}")).status_code == 204
    seen = (await _look(anna)).json()["comments"]
    assert [(c["text"], c["done"]) for c in seen] == [
        ("Lighter", True),
        ("Will do", False),
    ]
    ben = await people(gallery, "Ben")
    path = f"/comments/{seen[0]['id']}"
    assert (await ben.delete(path)).status_code == 404
    assert (await anna.delete(path)).status_code == 204


@pytest.mark.asyncio
async def test_everything_as_one_file(client, people, add_photo):  # noqa: F811
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(2)]
    closed = await people(await _share(client, *photos))
    assert (await closed.get("/download")).status_code == 403
    gallery = await _share(client, *photos, downloads=True, full_size=True)
    visitor = await people(gallery)
    answer = await visitor.get("/download")
    assert "no-store" in answer.headers["cache-control"]
    with zipfile.ZipFile(io.BytesIO(answer.content)) as archive:
        assert archive.namelist() == ["Norway-001.jpg", "Norway-002.jpg"]
        single = await visitor.get("/photos/2/download")
        assert archive.read("Norway-002.jpg") == single.content


@pytest.mark.asyncio
async def test_only_if_the_owner_asks_for_it(client, people, add_photo):  # noqa: F811
    photo = await add_photo(_jpeg())
    anna = await people(await _share(client, photo), "Anna")
    assert (await _choose(anna, 1)).status_code == 403
    assert (await _choose(anna, 1, False, 3)).status_code == 403
    assert (await anna.post("/comments", json={"text": "x"})).status_code == 403
    assert (await anna.post("/send", json={})).status_code == 403
    secret = await people(await _share(client, photo, **ALL, password="open sesame"))
    for method, path, body in (
        ("PUT", "/me", {"name": "Anna"}),
        ("PUT", "/marks/1", {"chosen": True}),
        ("POST", "/comments", {"text": "x"}),
        ("GET", "/download", None),
    ):
        assert (await secret.request(method, path, json=body)).status_code == 403
    nowhere = await people({"token": "wrong"})
    assert (await nowhere.put("/me", json={"name": "Anna"})).status_code == 404
    large = await nowhere.put("/me", json={"name": "x" * 40_000})
    assert large.status_code == 413


@pytest.mark.asyncio
async def test_a_visitor_stays_in_the_gallery(client, people, add_photo):  # noqa: F811
    photo = await add_photo(_jpeg())
    one, two = [await _share(client, photo, **ALL) for _ in range(2)]
    anna = await people(one, "Anna")
    secret = anna.cookies[f"visitor_{uuid.UUID(one['id']).hex}"]
    other = await people(two)
    name = f"visitor_{uuid.UUID(two['id']).hex}"
    answer = await _look(other, headers={"Cookie": f"{name}={secret}"})
    assert answer.json()["me"] is None


@pytest.mark.asyncio
async def test_second_account(client, people, add_photo, stranger):  # noqa: F811
    gallery = await _share(client, await add_photo(_jpeg()), **ALL)
    anna = await people(gallery, "Anna")
    await _choose(anna, 1)
    await anna.post("/comments", json={"text": "Hello"})
    await anna.post("/send", json={})
    url = f"/v1/galleries/{gallery['id']}"
    detail = (await client.get(url)).json()
    comment = f"/comments/{detail['comments'][0]['id']}"
    person = f"/visitors/{detail['visitors'][0]['id']}/reopen"
    with stranger:
        assert (await client.get("/v1/galleries")).json() == []
        for method, path, body in (
            ("GET", "/selection", None),
            ("POST", "/selection/reopen", None),
            ("POST", "/comments", {"text": "x"}),
            ("PUT", comment, {"done": True}),
            ("DELETE", comment, None),
            ("POST", person, None),
        ):
            answer = await client.request(method, url + path, json=body)
            assert answer.status_code == 404, (method, path)
    unchanged = (await client.get(url)).json()
    assert (unchanged["comments"], unchanged["visitors"]) == (
        detail["comments"],
        detail["visitors"],
    )


@pytest.mark.asyncio
async def test_many_at_once_and_the_end(
    client, people, add_photo, TestSessionLocal  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg()), **ALL)
    anna = await people(gallery, "Anna")
    answers = await asyncio.gather(*(_choose(anna, 1, n % 2 == 0) for n in range(6)))
    assert {answer.status_code for answer in answers} == {204}
    await anna.post("/comments", json={"text": "Hello"})
    sent = await asyncio.gather(*(anna.post("/send", json={}) for _ in range(3)))
    assert sorted(answer.status_code for answer in sent) == [204, 409, 409]
    tables = (models.GalleryVisitor, models.GalleryMark, models.GalleryComment)

    async def left() -> list[int]:
        async with TestSessionLocal() as db:
            of_it = models.GalleryVisitor.gallery_id == uuid.UUID(gallery["id"])
            visitors = select(models.GalleryVisitor.id).where(of_it)
            ids = list(await db.scalars(visitors)) or [person]
            columns = (tables[0].id, tables[1].visitor_id, tables[2].visitor_id)
            return [
                await db.scalar(select(func.count()).where(column.in_(ids)))
                for column in columns
            ]

    person = -(await client.get(f"/v1/galleries/{gallery['id']}")).json()["visitors"][
        0
    ]["id"]
    assert await left() == [1, 1, 1]
    assert (await client.delete(f"/v1/galleries/{gallery['id']}")).status_code == 204
    assert await left() == [0, 0, 0]


@pytest.mark.asyncio
async def test_feedback_is_new_until_the_owner_looks(
    client, people, add_photo, stranger  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg()), **ALL)
    own = f"/v1/galleries/{gallery['id']}"
    anna = await people(gallery, "Anna")

    async def is_new() -> bool:
        listed = (await client.get("/v1/galleries")).json()
        return next(g for g in listed if g["id"] == gallery["id"])["selection_new"]

    await _choose(anna, 1)
    assert not await is_new()
    await anna.post("/send", json={})
    assert await is_new()
    with stranger:
        assert (await client.get(f"{own}/selection")).status_code == 404
        assert (await client.post(f"{own}/seen")).status_code == 404
    assert await is_new()
    await client.get(f"{own}/selection")
    assert await is_new()
    assert (await client.post(f"{own}/seen")).status_code == 204
    assert not await is_new()
    await anna.post("/comments", json={"text": "One more"})
    assert await is_new()
    assert (await client.post(f"{own}/seen")).status_code == 204
    assert not await is_new()


@pytest.mark.asyncio
async def test_a_selection_of_an_earlier_version_goes_on(
    client, people, add_photo, TestSessionLocal  # noqa: F811
):
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(2)]
    gallery = await _share(client, *photos, **ALL)
    async with TestSessionLocal() as db:
        nobody = models.GalleryVisitor(gallery_id=uuid.UUID(gallery["id"]), name="")
        db.add(nobody)
        await db.flush()
        db.add(models.GalleryMark(visitor_id=nobody.id, number=2, chosen=True, stars=0))
        await db.commit()

    async def state(browser) -> tuple[list[bool], dict | None]:
        seen = (await _look(browser)).json()
        return [photo["chosen"] for photo in seen["photos"]], seen["me"]

    # Everybody sees it, as before. It changes only with a name.
    anna, ben = await people(gallery), await people(gallery)
    before = ([False, True], {"name": "", "sent": False, "sent_at": None})
    assert await state(anna) == await state(ben) == before
    assert (await _choose(anna, 1)).status_code == 401
    assert (await anna.put("/me", json={"name": "Anna"})).status_code == 204
    assert (await _choose(anna, 1)).status_code == 204
    assert (await state(anna))[0] == [True, True]
    assert await state(ben) == ([False, False], None)
    assert (await ben.put("/me", json={"name": "Ben"})).status_code == 204
    assert (await state(ben))[0] == [False, False]
    detail = (await client.get(f"/v1/galleries/{gallery['id']}")).json()
    assert [visitor["name"] for visitor in detail["visitors"]] == ["Anna", "Ben"]


@pytest.mark.asyncio
async def test_the_page_of_an_earlier_version(client, people, add_photo):  # noqa: F811
    browser = await people(await _share(client, await add_photo(_jpeg()), **ALL))
    answer = await browser.put("/choices/1", json={"chosen": True, "note": ""})
    assert answer.status_code == 409 and "load it again" in answer.json()["detail"]
    assert (await browser.post("/choices/send", json={})).status_code == 409


@pytest.mark.asyncio
async def test_requests_follow_the_photo_in_own_projects(
    client, people, add_photo, stranger  # noqa: F811
) -> None:
    a, b = [await add_photo(_jpeg(), name) for name in ("a.jpg", "b.jpg")]
    one = await _share(client, a, b, **ALL)
    two = await _share(client, b, a, **ALL)
    anna, ben = await people(one, "Anna"), await people(two, "Ben")
    await _choose(anna, 2)
    await anna.post("/comments", json={"text": "About everything"})
    await anna.post("/comments", json={"text": "First", "number": 1})
    await ben.post("/comments", json={"text": "Second", "number": 2})
    own = f"/v1/galleries/{one['id']}"
    await client.post(f"{own}/comments", json={"number": 1, "text": "Answer"})
    path = f"/v1/galleries/project/{add_photo.project_id}"
    with stranger:
        assert (await client.get(path)).status_code == 404
        assert (await client.get(own)).status_code == 404

    async def index() -> dict:
        return {p["asset_id"]: p for p in (await client.get(path)).json()}

    result = await index()
    first = result[str(a.id)]
    assert first["open_comments"] == 2 and not first["chosen"]
    assert set(first["galleries"]) == {one["id"], two["id"]}
    assert result[str(b.id)] == {
        "asset_id": str(b.id),
        "chosen": True,
        "open_comments": 0,
        "galleries": [],
    }
    comment = (await client.get(own)).json()["comments"][1]
    await client.put(f"{own}/comments/{comment['id']}", json={"done": True})
    assert (await index())[str(a.id)]["open_comments"] == 1
    await client.delete(f"/v1/galleries/{two['id']}/photos/2")
    first = (await index())[str(a.id)]
    assert first["open_comments"] == 0 and first["galleries"] == [one["id"]]
    await client.post("/v1/trash", json={"asset_ids": [str(a.id)]})
    assert set(await index()) == {str(b.id)}


@pytest.mark.asyncio
async def test_mark_keeps_the_crop_of_its_copy(
    client, people, add_photo  # noqa: F811
) -> None:
    asset = await add_photo(_jpeg())
    project = str(add_photo.project_id)
    url = f"/v1/projects/{project}/assets/{asset.id}/quick-fix"
    assert (await client.patch(url, json={"crop": {"aspect_ratio": 1}})).is_success
    gallery = await _share(client, asset, **ALL, project_id=project)
    own = f"/v1/galleries/{gallery['id']}"
    anna = await people(gallery, "Anna")
    said = {"number": 1, "text": "Remove", "shape": AREA}
    assert (await anna.post("/comments", json=said)).is_success
    assert (await client.patch(url, json={"crop": {"aspect_ratio": 2}})).is_success
    assert (await client.post(f"{own}/refresh")).is_success
    assert (await anna.post("/comments", json=said)).is_success
    before, after = (await client.get(own)).json()["comments"]
    assert before["frame"]["turn"] == 0
    assert before["frame"]["crop"]["aspect_ratio"] == 1
    assert after["frame"]["crop"]["aspect_ratio"] == 2
    assert "frame" not in (await _look(anna)).json()["comments"][0]
