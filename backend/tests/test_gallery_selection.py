"""Visitors choose photos of a gallery."""

from __future__ import annotations

import asyncio
import uuid

import pytest
from sqlalchemy import func, select

from backend.app import models
from backend.app.services import galleries
from backend.tests.test_galleries import (  # noqa: F401  fixtures
    _share,
    add_photo,
    stranger,
    visitor,
)
from backend.tests.test_image_pipeline import _jpeg


async def _choose(client, gallery, number, chosen=True, note=""):
    url = f"/v1/shared/{gallery['token']}/choices/{number}"
    return await client.put(url, json={"chosen": chosen, "note": note})


@pytest.mark.asyncio
async def test_visitors_choose_and_send(client, visitor, add_photo):  # noqa: F811
    photos = [await add_photo(_jpeg(), f"{n}.jpg") for n in range(3)]
    project = str(add_photo.project_id)
    options = {"selection": True, "selection_limit": 1, "project_id": project}
    gallery = await _share(client, *photos, **options)
    assert (gallery["chosen"], gallery["selection_sent_at"]) == (0, None)

    assert (await _choose(client, gallery, 3)).status_code == 204
    note = " Please brighter "
    assert (await _choose(client, gallery, 1, False, note)).status_code == 204
    assert (await _choose(client, gallery, 2)).status_code == 204
    assert (await _choose(client, gallery, 2, False)).status_code == 204
    assert (await _choose(client, gallery, 4)).status_code == 404
    assert (await _choose(client, gallery, 1, note="x" * 501)).status_code == 422

    shown = (await visitor(f"/v1/shared/{gallery['token']}")).json()
    assert shown["selection_limit"] == 1
    marks = [(p["chosen"], p["note"]) for p in shown["photos"]]
    assert marks == [(False, "Please brighter"), (False, ""), (True, "")]

    url = f"/v1/shared/{gallery['token']}/choices/send"
    assert (await client.post(url, json={"message": "Thanks"})).status_code == 204
    # Nothing changes any more behind the back of the owner.
    assert (await _choose(client, gallery, 2)).status_code == 409
    assert (await client.post(url, json={})).status_code == 409

    own = f"/v1/galleries/{gallery['id']}/selection"
    selection = (await client.get(own)).json()
    assert selection["project_id"] == project
    assert selection["message"] == "Thanks" and selection["sent_at"]
    assert [(p["asset_id"], p["chosen"], p["note"]) for p in selection["photos"]] == [
        (str(photos[0].id), False, "Please brighter"),
        (str(photos[2].id), True, ""),
    ]
    all_ = (await client.get("/v1/galleries")).json()
    listed = next(g for g in all_ if g["id"] == gallery["id"])
    assert listed["chosen"] == 1 and listed["selection_sent_at"]

    assert (await client.post(f"{own}/reopen")).status_code == 204
    assert (await _choose(client, gallery, 2)).status_code == 204


@pytest.mark.asyncio
async def test_only_if_the_owner_asks_for_it(client, visitor, add_photo):  # noqa: F811
    gallery = await _share(client, await add_photo(_jpeg()))
    assert (await _choose(client, gallery, 1)).status_code == 403
    secret = await _share(
        client, await add_photo(_jpeg()), selection=True, password="open sesame"
    )
    assert (await _choose(client, secret, 1)).status_code == 403
    assert (await _choose(client, {"token": "wrong"}, 1)).status_code == 404


@pytest.mark.asyncio
async def test_second_account(client, add_photo, stranger):  # noqa: F811
    gallery = await _share(client, await add_photo(_jpeg()), selection=True)
    await _choose(client, gallery, 1)
    url = f"/v1/galleries/{gallery['id']}/selection"
    with stranger:
        assert (await client.get(url)).status_code == 404
        assert (await client.post(f"{url}/reopen")).status_code == 404
        assert (await client.get("/v1/galleries")).json() == []


@pytest.mark.asyncio
async def test_two_visitors_and_the_end(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg()), selection=True)
    gallery_id = uuid.UUID(gallery["id"])

    async def choose(chosen: bool) -> None:
        async with TestSessionLocal() as db:
            await galleries.choose(db, gallery_id, 1, chosen, "")

    await asyncio.gather(*(choose(n % 2 == 0) for n in range(6)))
    count = select(func.count(models.GalleryChoice.number)).where(
        models.GalleryChoice.gallery_id == gallery_id
    )
    async with TestSessionLocal() as db:
        assert await db.scalar(count) == 1
    assert (await client.delete(f"/v1/galleries/{gallery_id}")).status_code == 204
    async with TestSessionLocal() as db:
        assert await db.scalar(count) == 0


@pytest.mark.asyncio
async def test_a_selection_is_new_until_the_owner_looks(
    client, add_photo, stranger  # noqa: F811
):
    gallery = await _share(client, await add_photo(_jpeg()), selection=True)
    own = f"/v1/galleries/{gallery['id']}/selection"

    async def is_new() -> bool:
        listed = (await client.get("/v1/galleries")).json()
        return next(g for g in listed if g["id"] == gallery["id"])["selection_new"]

    async def send() -> None:
        url = f"/v1/shared/{gallery['token']}/choices/send"
        assert (await client.post(url, json={})).status_code == 204

    await _choose(client, gallery, 1)
    # Looking while visitors still choose does not count.
    await client.get(own)
    assert not await is_new()
    await send()
    assert await is_new()
    with stranger:
        assert (await client.get(own)).status_code == 404
    assert await is_new()
    await client.get(own)
    assert not await is_new()

    assert (await client.post(f"{own}/reopen")).status_code == 204
    assert not await is_new()
    await send()
    assert await is_new()
