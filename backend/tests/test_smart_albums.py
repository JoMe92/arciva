import json
import uuid

import pytest

from backend.app import models

from test_image_pipeline import _jpeg, add_photo  # noqa: F401
from test_photo_dates import _set

URL = "/v1/smart-albums"


@pytest.mark.asyncio
async def test_albums_are_saved_replaced_and_deleted(client):
    filters = {"search": "sea", "ratings": [4], "labels": ["Red"], "types": ["RAW"]}
    saved = await client.put(URL, json={"name": " Best sea ", "filters": filters})
    assert saved.status_code == 200, saved.text
    album = saved.json()
    assert (album["name"], album["filters"]) == ("Best sea", filters)

    dates = {"dateFrom": "2024-05-01", "dateTo": "2024-05-31"}
    again = await client.put(URL, json={"name": "Best sea", "filters": dates})
    assert again.json() == {**album, "filters": dates}
    assert (await client.get(URL)).json() == [again.json()]

    assert (await client.delete(f"{URL}/{album['id']}")).status_code == 204
    assert (await client.delete(f"{URL}/{album['id']}")).status_code == 404
    assert (await client.get(URL)).json() == []


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "filters",
    [
        {},
        {"ratings": []},
        {"ratings": [6]},
        {"dateFrom": "soon"},
        {"ids": [str(uuid.uuid4())]},
    ],
)
async def test_useless_filters_are_refused(client, filters):
    response = await client.put(URL, json={"name": "Album", "filters": filters})
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_an_album_fills_itself(client, add_photo, TestSessionLocal):  # noqa: F811
    camera = f"Camera {uuid.uuid4()}"
    album = (
        await client.put(URL, json={"name": "Mine", "filters": {"cameras": [camera]}})
    ).json()

    async def count():
        params = {"mode": "all", "filters": json.dumps(album["filters"])}
        return (await client.get("/v1/image-hub/assets", params=params)).json()["total"]

    assert await count() == 0
    await _set(TestSessionLocal, await add_photo(_jpeg()), camera=camera)
    assert await count() == 1
    await client.delete(f"{URL}/{album['id']}")


@pytest.mark.asyncio
async def test_albums_of_others_stay_private(client, TestSessionLocal):
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        album = models.SmartAlbum(
            user_id=other.id, name="Private", filters={"search": "a"}
        )
        db.add(album)
        await db.commit()
    assert (await client.get(URL)).json() == []
    assert (await client.delete(f"{URL}/{album.id}")).status_code == 404
    mine = await client.put(URL, json={"name": "Private", "filters": {"search": "b"}})
    assert mine.json()["id"] != str(album.id)
    async with TestSessionLocal() as db:
        kept = await db.get_one(models.SmartAlbum, album.id)
        assert kept.filters == {"search": "a"}
