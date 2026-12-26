import math
import uuid
from datetime import datetime
from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy import update

from backend.app import models
from backend.app.storage import PosixStorage

from test_galleries import stranger  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401


def _scene(seed: int, shift: int = 0) -> bytes:
    image = Image.new("RGB", (128, 96))
    image.putdata(
        [
            (
                int(130 + 60 * math.sin((x + shift) / (9 + seed) + seed)),
                int(130 + 60 * math.cos(y / (17 - seed) + 2 * seed)),
                int(100 + 20 * seed + 30 * math.sin((x + shift + y) / 21)),
            )
            for y in range(96)
            for x in range(128)
        ]
    )
    with BytesIO() as buffer:
        image.save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


PHOTOS = [
    ("a1.jpg", (2, 0), {"size_bytes": 100}),
    ("a2.jpg", (2, 1), {"size_bytes": 300}),
    ("a2.nef", (2, 1), {"format": "RAW", "size_bytes": 900}),
    ("a3.jpg", (2, 2), {"size_bytes": 200}),
    ("other.jpg", (6, 0), {}),
    # The two files of one shot are no duplicates of each other.
    ("both.jpg", (9, 0), {}),
    ("both.nef", (9, 0), {"format": "RAW"}),
]


@pytest.mark.asyncio
async def test_similar_photos(
    client, add_photo, stranger, TestSessionLocal  # noqa: F811
):
    storage = PosixStorage.from_env()
    mark = uuid.uuid4().hex[:8]
    ids = {}
    for name, scene, values in PHOTOS:
        data = _scene(*scene)
        asset = await add_photo(data, f"{mark}-{name}")
        ids[name] = str(asset.id)
        path = storage.derivative_path(asset.sha256, "thumb_256", "jpg")
        path.write_bytes(data)
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == asset.id)
                .values(taken_at=datetime(2031, 5, 1, 12, 0), **values)
            )
            await db.commit()

    async def similar(**params):
        response = await client.get(
            "/v1/image-hub/similar", params={"limit": 100, **params}
        )
        assert response.status_code == 200
        body = response.json()
        assert body["total"] == len(body["groups"])
        own = set(ids.values())
        return [
            group
            for group in body["groups"]
            if own & {shot["asset"]["asset_id"] for shot in group["shots"]}
        ]

    [group] = await similar()
    assert [shot["asset_ids"] for shot in group["shots"]] == [
        [ids["a1.jpg"]],
        [ids["a2.jpg"], ids["a2.nef"]],
        [ids["a3.jpg"]],
    ]
    assert group["shots"][0]["asset"]["thumb_url"]
    assert group["best_asset_id"] == ids["a2.jpg"]

    # A group that stays as it is needs no second look.
    keep = "/v1/image-hub/similar/keep"
    everything = [id_ for shot in group["shots"] for id_ in shot["asset_ids"]]
    with stranger:
        assert (await client.post(keep, json={"asset_ids": everything})).is_success
    assert len(await similar()) == 1
    assert (await client.post(keep, json={"asset_ids": everything[:-1]})).is_success
    # One photo of it is new.
    assert len(await similar()) == 1
    assert (await client.post(keep, json={"asset_ids": everything})).is_success
    assert await similar() == []
    back = {"asset_ids": everything, "kept": False}
    assert (await client.post(keep, json=back)).is_success
    [group] = await similar()

    # What somebody liked is better than a larger file.
    url = f"/v1/projects/{add_photo.project_id}/assets/interactions:apply"
    rated = await client.post(url, json={"asset_ids": [ids["a1.jpg"]], "rating": 4})
    assert rated.is_success, rated.text
    [group] = await similar()
    assert group["best_asset_id"] == ids["a1.jpg"]

    async with TestSessionLocal() as db:
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id == uuid.UUID(ids["a3.jpg"]))
            .values(source="phone")
        )
        await db.commit()
    # Only one of them is left, which is similar to nothing.
    assert await similar(source="phone") == []
    [group] = await similar(source="not-phone")
    shown = {id_ for shot in group["shots"] for id_ in shot["asset_ids"]}
    assert shown == {ids["a1.jpg"], ids["a2.jpg"], ids["a2.nef"]}

    # Without the others there is no group.
    others = [ids["a2.jpg"], ids["a2.nef"], ids["a3.jpg"]]
    assert (await client.post("/v1/trash", json={"asset_ids": others})).is_success
    assert await similar() == []
