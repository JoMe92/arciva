import asyncio
import os
import uuid
from io import BytesIO

import numpy as np
import pytest
from PIL import Image
from sqlalchemy import select

from backend.app import models
from backend.app.services import upright
from backend.app.services.upright import is_available
from backend.worker import worker

from test_image_pipeline import add_photo  # noqa: F401
from test_local_fixtures import LOCAL_FIXTURES_DIR
from test_turning import _corner, _photo


def _bright_side(image: Image.Image) -> str:
    """The side of the test photo that has the bright quarter, going clockwise."""
    with BytesIO() as buffer:
        image.save(buffer, format="PNG")
        return _corner(buffer.getvalue())


@pytest.fixture(autouse=True)
def database(TestSessionLocal, monkeypatch):
    monkeypatch.setattr(upright, "SessionLocal", TestSessionLocal)


@pytest.fixture
def model(monkeypatch):
    """Takes a photo for upright when its bright quarter is on the top right."""
    needed = {"top right": 0, "top left": 1, "bottom left": 2, "bottom right": 3}

    def scores(image):
        result = np.full(4, 0.02)
        result[needed[_bright_side(image)]] = 0.94
        return result

    monkeypatch.setattr(upright, "is_available", lambda: True)
    monkeypatch.setattr(upright, "_scores", scores)


def _with_orientation(value: int) -> bytes:
    exif = Image.Exif()
    exif[0x0112] = value
    with BytesIO() as buffer:
        Image.open(BytesIO(_photo())).save(buffer, format="JPEG", exif=exif)
        return buffer.getvalue()


@pytest.mark.parametrize("quarters", range(4))
def test_finds_the_turn(model, quarters):
    image = Image.open(BytesIO(_photo()))
    if quarters != 1:
        image = image.rotate(90 * (quarters - 1), expand=True)
    with BytesIO() as buffer:
        image.save(buffer, format="PNG")
        assert upright.find_turn(buffer.getvalue()) == quarters


def test_contradicting_answers_do_not_turn(monkeypatch):
    # Sure of itself, but the answer does not turn with the photo.
    monkeypatch.setattr(
        upright, "_scores", lambda _: np.array([0.02, 0.94, 0.02, 0.02])
    )
    assert upright.find_turn(_photo()) == 0


def test_the_model_answers_only_as_often_as_needed(monkeypatch):
    """The same results as with all four answers, for all kinds of doubts."""
    random = np.random.default_rng(1)
    asked = []
    monkeypatch.setattr(upright, "_scores", lambda _: asked.append(1) or next(answers))

    def ask_all(scores):
        if scores[0][0] >= upright.MIN_CONFIDENCE:
            return 0
        total = sum(np.roll(one, turn) for turn, one in enumerate(scores)) / 4
        best = int(total.argmax())
        return best if total[best] >= upright.MIN_CONFIDENCE else 0

    found = set()
    for _ in range(400):
        turn = random.integers(4)
        # From sure to clueless, sometimes with one answer that differs.
        scores = random.dirichlet(np.full(4, random.choice([0.02, 0.1, 1])), size=4)
        if random.random() < 0.7:
            certain = np.eye(4)[turn]
            weight = random.uniform(0.6, 1)
            scores = np.array(
                [
                    weight * np.roll(certain, -shown) + (1 - weight) * one
                    for shown, one in enumerate(scores)
                ]
            )
        expected = ask_all(scores)
        for wanted in ((1, 2, 3), (1, 3)):
            answers = iter(scores)
            turned = upright.find_turn(_photo(), wanted)
            assert turned == (expected if expected in wanted else 0)
        found.add(expected)
    assert found == {0, 1, 2, 3}

    # Rather upright, but not certain: this was asked four times before.
    asked.clear()
    answers = iter([np.array([0.7, 0.1, 0.1, 0.1])] * 4)
    assert upright.find_turn(_photo()) == 0
    assert len(asked) == 1


async def _import(add_photo, TestSessionLocal, data):  # noqa: F811
    asset = await add_photo(data, imported=False)
    result = await worker.ingest_asset({}, str(asset.id))
    assert result.get("ok"), result
    while await upright.check_next():
        pass
    async with TestSessionLocal() as db:
        return await db.scalar(select(models.Asset).where(models.Asset.id == asset.id))


@pytest.mark.asyncio
async def test_import_turns_photo(
    client, add_photo, TestSessionLocal, model  # noqa: F811
):
    asset = await _import(add_photo, TestSessionLocal, _photo((604, 404)))
    assert (asset.width, asset.height, asset.turn) == (404, 604, 1)
    url = f"/v1/projects/{add_photo.project_id}/assets"
    (item,) = (await client.get(url)).json()
    for name in ("thumb_url", "medium_url", "grid_url", "preview_url"):
        assert _corner((await client.get(item[name])).content) == "top right", name

    # The user knows better, also when the photo is processed again.
    body = {"asset_ids": [str(asset.id)], "quarters": 3}
    await client.post(f"{url}:turn", json=body)
    await worker.ingest_asset({}, str(asset.id))
    async with TestSessionLocal() as db:
        stored = await db.get(models.Asset, asset.id)
        assert (stored.width, stored.height, stored.turn) == (604, 404, 0)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "data",
    [
        pytest.param(_with_orientation(1), id="orientation noted"),
        pytest.param(_photo((404, 608)), id="tall"),
    ],
)
async def test_import_leaves_photo(
    client, add_photo, TestSessionLocal, model, data  # noqa: F811
):
    assert not (await _import(add_photo, TestSessionLocal, data)).turn


@pytest.mark.skipif(
    not hasattr(os, "geteuid") or os.geteuid() == 0, reason="needs rights of files"
)
@pytest.mark.asyncio
async def test_import_with_a_model_that_nobody_may_read(
    client, add_photo, TestSessionLocal, monkeypatch, tmp_path  # noqa: F811
):
    folder = tmp_path / "models"
    folder.mkdir()
    (folder / "orientation.onnx").write_bytes(b"model")
    monkeypatch.setenv("ORIENTATION_MODEL_PATH", str(folder / "orientation.onnx"))
    # Other tests go without a model.
    monkeypatch.setattr(upright, "is_available", is_available)
    assert upright.is_available()
    folder.chmod(0o644)
    try:
        asset = await _import(add_photo, TestSessionLocal, _photo((624, 404)))
    finally:
        folder.chmod(0o755)
    assert asset.status == models.AssetStatus.READY


@pytest.mark.asyncio
async def test_import_without_model_or_with_error(
    client, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    monkeypatch.setattr(upright, "is_available", lambda: False)
    assert not (await _import(add_photo, TestSessionLocal, _photo((612, 404)))).turn

    def fail(_):
        raise RuntimeError("broken model")

    monkeypatch.setattr(upright, "is_available", lambda: True)
    monkeypatch.setattr(upright, "_scores", fail)
    assert not (await _import(add_photo, TestSessionLocal, _photo((616, 404)))).turn


@pytest.mark.asyncio
async def test_the_import_does_not_wait_for_the_model(
    client, add_photo, TestSessionLocal, model, monkeypatch  # noqa: F811
):
    asked = []
    find = upright.find_turn
    monkeypatch.setattr(upright, "find_turn", lambda *a: asked.append(1) or find(*a))
    photos = [
        await add_photo(_photo((704 + 4 * n, 404)), imported=False) for n in range(3)
    ]
    for photo in photos:
        assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    assert not asked

    # The user is faster with one of them, and knows better.
    url = f"/v1/projects/{add_photo.project_id}/assets"
    body = {"asset_ids": [str(photos[0].id)], "quarters": 2}
    assert (await client.post(f"{url}:turn", json=body)).is_success
    while await upright.check_next():
        pass
    async with TestSessionLocal() as db:
        found = [await db.get(models.Asset, photo.id) for photo in photos]
    assert [photo.turn for photo in found] == [2, 1, 1]
    assert not any(photo.turn_due for photo in found)
    assert len(asked) == 2


@pytest.mark.asyncio
async def test_the_ai_and_the_worker_turn_a_photo_once(
    client, add_photo, TestSessionLocal, model  # noqa: F811
):
    photo = await add_photo(_photo((720, 404)), imported=False)
    await worker.ingest_asset({}, str(photo.id))

    async def check():
        async with TestSessionLocal() as db:
            await upright.turn_unchecked(db, await db.get(models.Asset, photo.id))

    await asyncio.gather(check(), check(), upright.check_next())
    async with TestSessionLocal() as db:
        assert (await db.get(models.Asset, photo.id)).turn == 1


@pytest.mark.asyncio
async def test_find_turns(
    client, add_photo, TestSessionLocal, model, monkeypatch  # noqa: F811
):
    mine, foreign = [await add_photo(_photo((620, 404))) for _ in range(2)]
    await worker.ingest_asset({}, str(mine.id))
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get(models.Asset, foreign.id)).user_id = other.id
        await db.commit()

    async def find():
        return await client.post(
            "/v1/image-hub/assets:find-turns",
            json={"asset_ids": [str(mine.id), str(foreign.id)]},
        )

    # Processing an old photo again did not turn it.
    assert (await find()).json() == [{"asset_id": str(mine.id), "quarters": 1}]
    await client.post(
        "/v1/image-hub/assets:turn",
        json={"asset_ids": [str(mine.id)], "quarters": 1},
    )
    assert (await find()).json() == []
    monkeypatch.setattr(upright, "is_available", lambda: False)
    assert (await find()).status_code == 503


@pytest.mark.skipif(
    not (upright.is_available() and LOCAL_FIXTURES_DIR.exists()),
    reason="Needs the model and local photos",
)
@pytest.mark.parametrize("name, quarters", [("73559", 1), ("73693", 1), ("73689", 0)])
def test_real_photos(name, quarters):
    assert upright.find_turn(LOCAL_FIXTURES_DIR / f"{name}.jpg") == quarters
