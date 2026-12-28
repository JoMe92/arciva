"""Finding dust. The model is replaced where only what happens around it matters."""

import uuid
from io import BytesIO

import numpy as np
import pytest
from PIL import Image

from backend.app import models
from backend.app.services import dust

from test_image_pipeline import add_photo  # noqa: F401


def _sky(size=(900, 600), spots=()) -> np.ndarray:
    """A soft gradient with noise, and the shadows of dust as (x, y, radius, depth)."""
    width, height = size
    ys, xs = np.mgrid[0:height, 0:width].astype(np.float32)
    light = 150 + 50 * ys / height
    for x, y, radius, depth in spots:
        away = np.hypot(xs - x, ys - y) / radius
        light = light * (1 - depth / (1 + np.exp((away - 1).clip(-9, 9) * 6)))
    noise = np.random.default_rng(1).normal(0, 1.2, (height, width, 1))
    colors = light[..., None] * np.array([0.7, 0.85, 1.1]) + noise
    return colors.clip(0, 255).astype(np.uint8)


def _jpeg(pixels: np.ndarray) -> bytes:
    with BytesIO() as buffer:
        Image.fromarray(pixels).save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


class FakeModel:
    """Takes everything that is almost black for dust."""

    seen: list[tuple[int, ...]] = []

    def run(self, outputs, inputs, options=None):
        image = inputs["image"]
        self.seen.append(image.shape)
        dark = (image.max(1, keepdims=True) < 0.1).astype(np.float32)
        return [dark[:, :, ::2, ::2] * 0.9]


@pytest.fixture
def model(monkeypatch):
    monkeypatch.setattr(dust, "_session", FakeModel)
    monkeypatch.setattr(FakeModel, "seen", [])
    return FakeModel


def _dotted(size, places, half=5) -> np.ndarray:
    pixels = _sky(size)
    for x, y in places:
        pixels[y - half : y + half, x - half : x + half] = 0
    return pixels


@pytest.mark.asyncio
async def test_every_spot_gets_a_clean_source(model):
    places = [(40, 50), (1020, 300), (1030, 1026), (2000, 1200), (60, 50)]
    size = (2100, 1300)
    with BytesIO() as png:
        Image.fromarray(_dotted(size, places)).save(png, "PNG")
        found = await dust.find(png.getvalue())
    # The photo is seen in parts, whose borders do not cut or repeat anything.
    assert len(model.seen) == 6
    assert all(side % 32 == 0 for shape in model.seen for side in shape[2:])
    middles = sorted((r.points[0] * size[0], r.points[1] * size[1]) for r in found)
    assert np.allclose(middles, sorted(places), atol=2)
    for repair in found:
        radius = repair.radius * max(size)
        assert 7 < radius < 16
        x = (repair.points[0] + repair.offset[0]) * size[0]
        y = (repair.points[1] + repair.offset[1]) * size[1]
        assert radius <= x <= size[0] - radius and radius <= y <= size[1] - radius
        assert all(np.hypot(x - a, y - b) > radius + 5 for a, b in places)


def test_a_fibre_becomes_a_line():
    certainty = np.zeros((100, 100), np.float32)
    certainty[50:52, 20:70] = 0.8
    (spot,) = dust._spots(certainty)
    assert len(spot.points) > 3
    assert spot.radius < 10
    xs = [x for x, _ in spot.points]
    assert min(xs) < 60 and max(xs) > 120


def test_uncertain_and_too_many():
    certainty = np.zeros((200, 200), np.float32)
    certainty[::4, ::4] = 0.5
    certainty[100, 100] = 0.95
    spots = dust._spots(certainty)
    assert len(spots) == dust.MAX_SPOTS
    assert spots[0].confidence == pytest.approx(0.95)
    assert dust._spots(np.full((20, 20), 0.1, np.float32)) == []


@pytest.mark.asyncio
async def test_the_real_model_finds_dust():
    places = [(200, 150, 9, 0.3), (600, 400, 14, 0.12), (450, 100, 5, 0.4)]
    found = await dust.find(_jpeg(_sky(spots=places)))
    sure = [repair for repair in found if repair.confidence > 0.5]
    middles = sorted((r.points[0] * 900, r.points[1] * 600) for r in sure)
    assert np.allclose(middles, sorted(place[:2] for place in places), atol=4)
    for repair in await dust.find(_jpeg(_sky())):
        assert repair.confidence < 0.5


def test_dust_is_a_shadow_in_a_smooth_place():
    def certainty_of(pixels, noise=1.2, model=0.85):
        spot = dust.Spot([(100.0, 100.0)], 15, model)
        nothing = np.zeros(pixels.shape[:2], bool)
        return dust._check(pixels, nothing, noise, spot).confidence

    shadow = [(100, 100, 9, 0.3)]
    assert certainty_of(_sky((200, 200), shadow)) == pytest.approx(0.85)
    # Faint dust in a sky that gets brighter to one side is dust as well.
    slope = np.linspace(-40, 40, 200)[:, None, None]
    sky = _sky((200, 200), [(100, 100, 9, 0.03)]) + slope
    assert certainty_of(sky.clip(0, 255).astype(np.uint8)) > 0.8
    # Without a shadow, only what the model is very certain of remains.
    assert certainty_of(_sky((200, 200))) < 0.6
    bright = 255 - _sky((200, 200), shadow)
    assert certainty_of(bright) < 0.6
    # The edge of a roof is dark on one side only.
    roof = _sky((200, 200))
    roof[100:] = 20
    assert certainty_of(roof) < 0.5
    # It can still be reached with the sensitivity, and the model may be sure.
    assert certainty_of(roof) >= dust.LEAST_CONFIDENCE
    assert certainty_of(roof, model=0.95) >= 0.5
    # Faint dust in the sky stays, even if trees are next to it.
    trees = _sky((200, 200), [(100, 100, 9, 0.02)])
    trees[118:] = 20
    assert certainty_of(trees) == pytest.approx(0.85)
    # In leaves, a dark place is hardly ever dust.
    leaves = np.random.default_rng(2).normal(0, 9, (200, 200, 1))
    rough = (_sky((200, 200), shadow) + leaves).clip(0, 255).astype(np.uint8)
    assert certainty_of(rough) < 0.7
    # Unless the whole photo is that noisy.
    assert certainty_of(rough, noise=9) == pytest.approx(0.85)


@pytest.mark.asyncio
async def test_find_dust(client, add_photo, model):  # noqa: F811
    asset = await add_photo(_jpeg(_dotted((900, 600), [(300, 200)], half=8)))
    response = await client.post(f"/v1/assets/{asset.id}/dust")
    assert response.status_code == 200, response.text
    (spot,) = response.json()["spots"]
    assert spot["confidence"] == pytest.approx(0.9)
    repair = spot["repair"]
    assert (repair["type"], repair["dust"]) == ("heal", True)
    x, y = repair["strokes"][0]["points"]
    assert (x * 900, y * 600) == (pytest.approx(300, abs=2), pytest.approx(200, abs=2))

    # The answer can be saved as it is, and covers the spot in what is rendered.
    region = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 900}
    region["adjustments"] = {"retouch": [repair]}
    response = await client.post(f"/v1/assets/{asset.id}/region", json=region)
    assert response.status_code == 200, response.text
    shown = np.asarray(Image.open(BytesIO(response.content)))
    assert shown[190:210, 290:310].min() > 90


@pytest.mark.asyncio
async def test_dust_of_others(client, add_photo, model, TestSessionLocal):  # noqa: F811
    asset = await add_photo(_jpeg(_sky()))
    async with TestSessionLocal() as session:
        user = models.User(
            id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
        )
        session.add(user)
        await session.flush()
        (await session.get(models.Asset, asset.id)).user_id = user.id
        await session.commit()
    response = await client.post(f"/v1/assets/{asset.id}/dust")
    assert response.status_code == 404
    assert not model.seen
