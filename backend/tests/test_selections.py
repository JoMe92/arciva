"""Exact masks from rough places. The model is replaced, as it is large."""

import io
import json
import uuid

import numpy as np
import pytest
from PIL import Image, ImageDraw

from backend.app import models, schemas
from backend.app.services import object_tools, selections, series
from backend.app.services.model_sessions import Stop

from test_image_pipeline import add_photo  # noqa: F401
from test_object_tools import _with_preview
from test_turning import _photo


def _scene(tmp_path, size=(800, 600)):
    """A bright sky above dark ground, with a small bright ball on it."""
    image = Image.new("RGB", size, (120, 170, 230))
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 300, *size), fill=(40, 45, 30))
    draw.ellipse((380, 430, 440, 490), fill=(230, 200, 60))
    path = tmp_path / "scene.png"
    image.save(path)
    return path


def _pixels(selection):
    with Image.open(io.BytesIO(selection.png)) as mask:
        assert mask.mode == "L"
        return np.asarray(mask)


def _model(preview):
    """Finds pixels like that at the first place, as the real one would, but blurred."""

    async def find_object(key, _, points, box=None, part=None):
        left, top, right, bottom = part or (0, 0, 1, 1)
        with Image.open(preview) as file:
            width, height = file.size
            view = file.convert("RGB").resize(
                (256, 256),
                Image.Resampling.BILINEAR,
                box=(left * width, top * height, right * width, bottom * height),
            )
        pixels = np.asarray(view, np.int16)
        wanted = [(x, y) for x, y, keep in points if keep]
        x, y = wanted[0] if wanted else ((box[0] + box[2]) / 2, (box[1] + box[3]) / 2)
        color = pixels[int(y * 255), int(x * 255)]
        same = (np.abs(pixels - color).max(axis=2) < 40).astype(np.uint8) * 255
        find_object.asked.append((points, box, part))
        return [0.3, 0.9], [bytes(256 * 256), same.tobytes()]

    find_object.asked = []
    return find_object


@pytest.mark.asyncio
async def test_small_object_is_seen_from_close(tmp_path, monkeypatch):
    preview = _scene(tmp_path)
    model = _model(preview)
    monkeypatch.setattr(object_tools, "find_object", model)
    wanted = schemas.ObjectSelection(type="object", box=(0.45, 0.7, 0.57, 0.84))
    mask = _pixels(await selections.select("a", preview, wanted))
    truth = Image.new("L", (800, 600))
    ImageDraw.Draw(truth).ellipse((380, 430, 440, 490), fill=255)
    inside = np.asarray(truth) > 127
    assert ((mask > 127) & inside).sum() / ((mask > 127) | inside).sum() > 0.95
    assert [part is None for *_, part in model.asked] == [True, False]


@pytest.mark.asyncio
async def test_sky_ends_at_the_horizon(tmp_path, monkeypatch):
    preview = _scene(tmp_path)
    model = _model(preview)
    monkeypatch.setattr(object_tools, "find_object", model)
    sky = schemas.SkySelection(type="sky")
    selection = await selections.select("b", preview, sky)
    mask = _pixels(selection)
    assert mask[:294].min() > 200 and mask[306:].max() < 60
    assert selection.covered == pytest.approx(0.5, abs=0.02)
    assert all((y < 0.5) == keep for (_, y, keep) in model.asked[0][0])
    assert not all(keep for *_, keep in model.asked[0][0])

    noise = np.random.default_rng(1).integers(0, 255, (300, 400, 3), np.uint8)
    inside = tmp_path / "wall.png"
    Image.fromarray(noise).resize((800, 600), Image.Resampling.NEAREST).save(inside)
    with pytest.raises(selections.NothingFound, match="No sky"):
        await selections.select("c", inside, sky)


@pytest.mark.asyncio
async def test_rough_outline_snaps_to_the_edge(tmp_path):
    preview = _scene(tmp_path)
    outline = schemas.OutlineSelection(
        type="outline", points=[(0, 0), (1, 0), (1, 0.51), (0, 0.51)]
    )
    mask = _pixels(await selections.select("d", preview, outline))
    # Drawn six pixels too far.
    assert mask[290, 100] > 200 and mask[305, 100] < 110


@pytest.mark.asyncio
async def test_brush_paints_and_erases(tmp_path):
    preview = tmp_path / "plain.png"
    Image.new("RGB", (400, 300), (90, 90, 90)).save(preview)
    strokes = [
        {"points": [0.1, 0.5, 0.9, 0.5], "radius": 0.1},
        {"points": [0.5, 0.5], "radius": 0.05, "erase": True},
    ]
    brush = schemas.BrushSelection(type="brush", strokes=strokes)
    mask = _pixels(await selections.select("e", preview, brush))
    assert mask[150, 80] > 200 and mask[150, 200] < 60 and mask[20, 200] == 0


@pytest.mark.asyncio
async def test_selections_belong_to_an_account(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await _with_preview(add_photo, _photo((640, 480)))
    outline = {"type": "outline", "points": [[0, 0], [1, 0], [1, 0.5], [0, 0.5]]}
    url = f"/v1/assets/{asset.id}"
    made = await client.post(f"{url}/selections", json=outline)
    assert made.status_code == 201, made.text
    assert made.json()["covered"] == pytest.approx(0.5, abs=0.05)
    view = {"mask": [{"type": "image", "image": made.json()["image"]}], "size": 400}
    shown = await client.post(f"{url}/mask-view", json=view)
    assert shown.headers["content-type"] == "image/jpeg"
    assert float(shown.headers["x-covered"]) == pytest.approx(0.5, abs=0.05)
    missing = {"mask": [{"type": "image", "image": "0" * 64}]}
    assert (await client.post(f"{url}/mask-view", json=missing)).status_code == 422
    for wrong in ({"type": "object"}, {"type": "object", "box": [0.5, 0, 0.2, 1]}):
        answer = await client.post(f"{url}/selections", json=wrong)
        assert answer.status_code == 422

    async with TestSessionLocal() as db:
        other = models.User(
            id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
        )
        db.add(other)
        await db.flush()
        (await db.get(models.Asset, asset.id)).user_id = other.id
        await db.commit()
    for path, body in (("selections", outline), ("mask-view", view)):
        answer = await client.post(f"{url}/{path}", json=body)
        assert answer.status_code == 404


def test_model_gets_a_box_as_two_corners(tmp_path, monkeypatch):
    asked = []

    class Model:
        def run(self, _, inputs, options):
            asked.append(inputs)
            return [np.zeros((1, 1, 3)), np.zeros((1, 1, 3, 256, 256))]

    monkeypatch.setattr(object_tools, "open_model", lambda _: Model())
    monkeypatch.setattr(object_tools, "_look_at", lambda *_: [np.zeros(1)])
    box = (0.25, 0.25, 0.75, 0.5)
    object_tools._find(Stop(), "x", tmp_path, [(0.5, 0.4, True)], box)
    assert asked[0]["input_labels"].tolist() == [[[2, 3, 1]]]
    assert asked[0]["input_points"][0, 0, :2].tolist() == [[256, 256], [768, 512]]


def test_series_names_what_stands_out():
    def photo(color):
        ramp = np.linspace(0.5, 1.2, 200)[None, :, None] * np.array(color)
        pixels = np.repeat(ramp, 100, axis=0).clip(0, 255).astype(np.uint8)
        with io.BytesIO() as target:
            Image.fromarray(pixels).save(target, "PNG")
            return target.getvalue()

    same, dark, blue = (130, 130, 130), (75, 75, 75), (118, 130, 150)
    said = series.report(
        {1: photo(same), 2: photo(same), 3: photo(dark), 4: photo(blue)}
    )
    lines = {line.split("|")[0]: line for line in said.splitlines() if "|" in line}
    assert lines["1"].endswith("|")
    assert lines["3"].endswith("darker") and lines["4"].endswith("cooler")
    assert json.dumps(said)
