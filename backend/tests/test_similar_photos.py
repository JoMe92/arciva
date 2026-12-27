import math
import uuid
from datetime import datetime
from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy import select, update

from backend.app import models
from backend.app.services import similar
from backend.app.storage import PosixStorage

from test_image_pipeline import add_photo  # noqa: F401
from test_things import as_other  # noqa: F401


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


@pytest.fixture(autouse=True)
def database(TestSessionLocal, monkeypatch):
    monkeypatch.setattr(similar, "SessionLocal", TestSessionLocal)


async def _compare() -> None:
    """What the worker does beside its jobs."""
    while await similar.describe_waiting():
        pass
    while await similar.compare_waiting():
        pass


@pytest.fixture
def add_shot(add_photo, TestSessionLocal):  # noqa: F811
    """A photo with its small picture, as after an import."""
    mark = uuid.uuid4().hex[:8]

    async def _add(name, scene, small=True, **values):
        data = _scene(*scene)
        asset = await add_photo(data, f"{mark}-{name}")
        if small:
            storage = PosixStorage.from_env()
            storage.derivative_path(asset.sha256, "thumb_256", "jpg").write_bytes(data)
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == asset.id)
                .values(taken_at=datetime(2031, 5, 1, 12, 0), **values)
            )
            await db.commit()
        return str(asset.id)

    return _add


async def _similar(client, own):
    response = await client.get("/v1/image-hub/similar", params={"limit": 100})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == len(body["groups"])
    groups = [
        [shot["asset_ids"] for shot in group["shots"]]
        for group in body["groups"]
        if set(own) & {shot["asset"]["asset_id"] for shot in group["shots"]}
    ]
    return body, groups


@pytest.mark.asyncio
async def test_similar_photos(client, add_shot, add_photo):  # noqa: F811
    ids = {
        name: await add_shot(name, scene, **values) for name, scene, values in PHOTOS
    }
    own = set(ids.values())

    # Nothing is compared while the page waits for its answer.
    body, groups = await _similar(client, own)
    assert groups == []
    assert body["photos"] - body["compared"] >= len(PHOTOS)

    await _compare()
    body, groups = await _similar(client, own)
    assert groups == [
        [[ids["a1.jpg"]], [ids["a2.jpg"], ids["a2.nef"]], [ids["a3.jpg"]]]
    ]
    assert body["compared"] == body["photos"]
    [group] = [
        group
        for group in body["groups"]
        if group["shots"][0]["asset"]["asset_id"] == ids["a1.jpg"]
    ]
    assert group["shots"][0]["asset"]["thumb_url"]
    assert group["best_asset_id"] == ids["a2.jpg"]

    # What somebody liked is better than a larger file.
    url = f"/v1/projects/{add_photo.project_id}/assets/interactions:apply"
    rated = await client.post(url, json={"asset_ids": [ids["a1.jpg"]], "rating": 4})
    assert rated.is_success, rated.text
    body, _ = await _similar(client, own)
    assert ids["a1.jpg"] in {group["best_asset_id"] for group in body["groups"]}

    # Without the others there is no group, and with them it is back at once.
    others = [ids["a2.jpg"], ids["a2.nef"], ids["a3.jpg"]]
    assert (await client.post("/v1/trash", json={"asset_ids": others})).is_success
    assert (await _similar(client, own))[1] == []
    restored = await client.post("/v1/trash/restore", json={"asset_ids": others})
    assert restored.is_success, restored.text
    assert len((await _similar(client, own))[1]) == 1


@pytest.mark.asyncio
async def test_new_photos_join_what_is_known(
    client, add_shot, TestSessionLocal, monkeypatch
):
    first = [await add_shot(f"b{i}.jpg", (3, i)) for i in range(2)]
    alone = await add_shot("c0.jpg", (7, 0))
    await _compare()
    assert (await _similar(client, first))[1] == [[[first[0]], [first[1]]]]

    # Only the new ones are compared, in parts that an import can interrupt.
    monkeypatch.setattr(similar, "CHUNK", 1)
    starts = []
    pairs = similar.arciva_imaging.similar_pairs

    def watched(photos, first_new):
        starts.append(first_new)
        return pairs(photos, first_new)

    monkeypatch.setattr(similar.arciva_imaging, "similar_pairs", watched)
    third = await add_shot("b2.jpg", (3, 2))
    partner = await add_shot("c1.jpg", (7, 1))
    while await similar.describe_waiting():
        pass
    assert await similar.compare_waiting(lambda: False)
    body, _ = await _similar(client, [third, partner])
    assert body["photos"] - body["compared"] == 1
    assert await similar.compare_waiting()
    assert not await similar.compare_waiting()
    assert len(starts) == 2 and starts[0] > 0 and starts[1] == starts[0] + 1

    _, groups = await _similar(client, [*first, alone])
    assert sorted(groups) == sorted(
        [[[first[0]], [first[1]], [third]], [[alone], [partner]]]
    )
    async with TestSessionLocal() as db:
        look = models.PhotoLook
        rows = await db.execute(
            select(look.group_id).where(look.asset_id.in_([*first, third]))
        )
        assert len(set(rows.scalars())) == 1


@pytest.mark.asyncio
async def test_small_picture_that_comes_later(client, add_shot, TestSessionLocal):
    known = await add_shot("d0.jpg", (4, 0))
    late = await add_shot("d1.jpg", (4, 1), small=False)
    await _compare()
    body, groups = await _similar(client, [known, late])
    # It does not hold up the others.
    assert groups == [] and body["compared"] == body["photos"]

    async with TestSessionLocal() as db:
        sha = await db.scalar(
            select(models.Asset.sha256).where(models.Asset.id == uuid.UUID(late))
        )
    storage = PosixStorage.from_env()
    storage.derivative_path(sha, "thumb_256", "jpg").write_bytes(_scene(4, 1))
    assert await similar.describe_again() >= 1
    await _compare()
    assert (await _similar(client, [known, late]))[1] == [[[known], [late]]]


@pytest.mark.asyncio
async def test_other_account(
    client, add_shot, as_other, TestSessionLocal
):  # noqa: F811
    mine = [await add_shot(f"e{i}.jpg", (5, i)) for i in range(2)]
    other = as_other()
    theirs = models.Asset(
        id=uuid.uuid4(),
        user_id=other.id,
        format="JPEG",
        original_filename="e2.jpg",
        mime="image/jpeg",
        size_bytes=1,
        status=models.AssetStatus.READY,
        sha256=uuid.uuid4().hex * 2,
        taken_at=datetime(2031, 5, 1, 12, 0),
    )
    storage = PosixStorage.from_env()
    storage.derivative_path(theirs.sha256, "thumb_256", "jpg").write_bytes(_scene(5, 2))
    async with TestSessionLocal() as db:
        db.add(theirs)
        await db.commit()
    await _compare()

    # The other account sees neither the photos nor how many there are.
    body = (await client.get("/v1/image-hub/similar")).json()
    assert body == {"groups": [], "total": 0, "photos": 1, "compared": 1}
    async with TestSessionLocal() as db:
        groups = dict(
            (
                await db.execute(
                    select(models.PhotoLook.asset_id, models.PhotoLook.group_id)
                )
            ).all()
        )
    # It looks like mine, and still is in no group with them.
    assert groups[theirs.id] is None
    one, two = (groups[uuid.UUID(id_)] for id_ in mine)
    assert one and one == two
