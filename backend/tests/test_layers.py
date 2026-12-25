"""Layers and repairs: keeping them, their images, and what they do to an export."""

import os
import uuid
from io import BytesIO

import pytest
from PIL import Image
from pydantic import ValidationError

from backend.app import models, schemas
from backend.app.services import edit_images
from backend.app.services.agent_tools import _with_style
from backend.app.services.turning import turn_edits
from backend.app.storage import PosixStorage

from test_image_pipeline import _export, add_photo  # noqa: F401

BRIGHT = {"exposure": {"exposure": 0.8}}
STROKE = {"points": [0.2, 0.5, 0.3, 0.5], "radius": 0.05}
GRADIENT = {"type": "linear", "from": [0.4, 0.5], "to": [0.6, 0.5]}


def _png(image: Image.Image) -> bytes:
    with BytesIO() as buffer:
        image.save(buffer, format="PNG")
        return buffer.getvalue()


def _photo(size=(600, 400)) -> bytes:
    with BytesIO() as buffer:
        Image.new("RGB", size, (90, 90, 90)).save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


def _left_half(size=(60, 40)) -> bytes:
    """As browsers make it, with four channels."""
    image = Image.new("RGBA", size, (0, 0, 0, 255))
    image.paste((255, 255, 255, 255), (0, 0, size[0] // 2, size[1]))
    return _png(image)


def _layer(*mask, **values):
    return {"id": "a", "name": "Sky", "adjustments": BRIGHT, "mask": mask, **values}


async def _upload(client, asset, data):
    url = f"/v1/assets/{asset.id}/edit-images"
    return await client.post(url, content=data, headers={"Content-Type": "image/png"})


def _quick_fix(response):
    assert response.status_code == 200, response.text
    return (response.json()["metadata_state"]["edits"] or {}).get("quick_fix")


@pytest.mark.asyncio
async def test_images_of_edits(client, add_photo, TestSessionLocal):  # noqa: F811
    asset = await add_photo(_photo())
    response = await _upload(client, asset, _left_half())
    assert response.status_code == 201, response.text
    name = response.json()["name"]
    assert (await _upload(client, asset, _left_half())).json()["name"] == name

    url = f"/v1/assets/{asset.id}/edit-images/"
    image = await client.get(f"{url}{name}?v={name}")
    assert image.headers["content-type"] == "image/png"
    assert "immutable" in image.headers["cache-control"]
    assert Image.open(BytesIO(image.content)).mode == "L"

    # What was under transparent places is needed at soft edges.
    patch = await _upload(client, asset, _png(Image.new("RGBA", (4, 4), (9, 8, 7, 0))))
    patch = await client.get(url + patch.json()["name"])
    assert Image.open(BytesIO(patch.content)).getpixel((0, 0)) == (9, 8, 7, 0)

    assert (await client.get(url + "0" * 64)).status_code == 404
    assert (await client.get(url + "nonsense")).status_code == 422
    assert (await _upload(client, asset, b"no image")).status_code == 422
    assert (await _upload(client, asset, _photo())).status_code == 422
    wide = _png(Image.new("L", (edit_images.MAX_SIDE + 1, 1)))
    assert (await _upload(client, asset, wide)).status_code == 422

    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Asset, asset.id)).user_id = other.id
        await db.commit()
    assert (await client.get(url + name)).status_code == 404
    assert (await _upload(client, asset, _left_half())).status_code == 404


@pytest.mark.asyncio
async def test_too_large_images_are_refused(
    client, add_photo, monkeypatch  # noqa: F811
):
    asset = await add_photo(_photo())
    monkeypatch.setattr(edit_images, "MAX_BYTES", 20)
    assert (await _upload(client, asset, _left_half())).status_code == 413


@pytest.mark.asyncio
async def test_layers_are_saved_and_exported(client, add_photo):  # noqa: F811
    asset = await add_photo(_photo())
    name = (await _upload(client, asset, _left_half())).json()["name"]
    project_id = add_photo.project_id
    url = f"/v1/projects/{project_id}/assets/{asset.id}/quick-fix"
    layers = [
        _layer({"type": "image", "image": name}),
        _layer({"type": "brush", "strokes": []}, id="b"),
    ]
    patch = (
        await _upload(client, asset, _png(Image.new("RGB", (20, 20), (250, 0, 0))))
    ).json()["name"]
    retouch = [
        {"type": "patch", "image": patch, "rect": [0.75, 0.25, 0.2, 0.3]},
        {"type": "heal", "strokes": [STROKE], "offset": [0.1, 0.1]},
    ]
    body = {"layers": layers, "retouch": retouch}
    saved = _quick_fix(await client.patch(url, json=body))
    assert saved["layers"][0]["mask"][0]["image"] == name
    assert [step["type"] for step in saved["retouch"]] == ["patch", "heal"]

    def check(image, left, right, patched):
        assert image.getpixel(left)[0] > image.getpixel(right)[0] + 30
        red = image.getpixel(patched)
        assert red[0] > 200 and red[1] < 60

    _, image = await _export(client, project_id, asset)
    check(image, (100, 60), (500, 60), (510, 160))
    region = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 600}
    shown = await client.post(
        f"/v1/assets/{asset.id}/region", json={**region, "adjustments": saved}
    )
    check(Image.open(BytesIO(shown.content)), (100, 60), (500, 60), (510, 160))

    turned = await client.post(
        f"/v1/projects/{project_id}/assets:turn",
        json={"asset_ids": [str(asset.id)], "quarters": 1},
    )
    assert turned.status_code == 200, turned.text
    _, image = await _export(client, project_id, asset)
    assert image.size == (400, 600)
    check(image, (340, 100), (340, 500), (240, 510))

    # An open page from before an update does not know layers.
    kept = _quick_fix(await client.patch(url, json={"exposure": {"exposure": 0.1}}))
    assert len(kept["layers"]) == 2 and len(kept["retouch"]) == 2
    empty = {"layers": [], "retouch": []}
    assert not _quick_fix(await client.patch(url, json=empty))

    lost = [_layer({"type": "image", "image": "0" * 64})]
    assert (await client.patch(url, json={"layers": lost})).status_code == 422


@pytest.mark.asyncio
async def test_unused_images_are_deleted(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_photo())
    storage = PosixStorage.from_env()
    used, unused, new = [
        (await _upload(client, asset, _png(Image.new("L", (size, size), 200)))).json()[
            "name"
        ]
        for size in (8, 9, 10)
    ]
    url = f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/quick-fix"
    layers = [_layer({"type": "image", "image": used})]
    _quick_fix(await client.patch(url, json={"layers": layers}))
    folder = storage.edit_images(asset.id)
    for name in (used, unused):
        os.utime(folder / f"{name}.png", (0, 0))

    # A removed photo can come back, with its edits.
    removal = {"asset_ids": [str(asset.id)]}
    base = f"/v1/projects/{add_photo.project_id}"
    response = await client.post(f"{base}/assets:remove", json=removal)
    assert response.status_code < 300, response.text
    async with TestSessionLocal() as db:
        assert await edit_images.delete_unused(db, storage) == 1
    assert {path.stem for path in folder.iterdir()} == {used, new}

    storage.remove_edit_images(asset.id)
    assert not folder.exists()


def test_places_turn_with_the_photo():
    quick_fix = {
        "retouch": [
            {"type": "clone", "strokes": [STROKE], "offset": [0.1, -0.2]},
            {"type": "patch", "image": "a", "rect": [0.1, 0.2, 0.5, 0.25]},
        ],
        "layers": [
            _layer(
                GRADIENT,
                {"type": "radial", "center": [0.2, 0.3], "radius": [0.1, 0.2]},
                {"type": "brush", "strokes": [STROKE]},
                {"type": "luma", "min": 0.5},
            )
        ],
    }
    turned = turn_edits({"quick_fix": quick_fix}, 1)["quick_fix"]
    clone, patch = turned["retouch"]
    assert clone["strokes"][0]["points"] == pytest.approx([0.5, 0.2, 0.5, 0.3])
    assert clone["offset"] == pytest.approx([0.2, 0.1])
    assert patch["rect"] == pytest.approx([0.55, 0.1, 0.25, 0.5])
    assert patch["quarters"] == 1
    linear, radial, brush, luma = turned["layers"][0]["mask"]
    assert linear["from"] == pytest.approx([0.5, 0.4])
    assert linear["to"] == pytest.approx([0.5, 0.6])
    assert radial["center"] == pytest.approx([0.7, 0.2]) and radial["angle"] == 90
    assert brush["strokes"][0]["points"] == pytest.approx([0.5, 0.2, 0.5, 0.3])
    assert luma == {"type": "luma", "min": 0.5}

    back = turn_edits({"quick_fix": turned}, 3)["quick_fix"]
    assert back["retouch"][0]["offset"] == pytest.approx([0.1, -0.2])
    assert back["retouch"][1]["rect"] == pytest.approx([0.1, 0.2, 0.5, 0.25])
    assert back["retouch"][1]["quarters"] == 0
    assert back["layers"][0]["mask"][0]["from"] == pytest.approx([0.4, 0.5])


@pytest.mark.parametrize(
    "wrong",
    [
        {"layers": [_layer({"type": "unknown"})]},
        {"layers": [_layer({"type": "image", "image": "../../secret"})]},
        {"retouch": [{"type": "heal", "strokes": [], "offset": [0, 0]}]},
        {"layers": [_layer({**GRADIENT, "to": [float("nan"), 0]})]},
        {"layers": [_layer(opacity=2)]},
        {"sharpen": {"radius": 1e9}},
        {"layers": [_layer(adjustments={"sharpen": {"radius": 1e9}})]},
        {"exposure": {"exposure": float("inf")}},
        {"color": {"tint": float("nan")}},
        {"curves": {"master": {"points": [{"x": 0, "y": 0}] * 1001}}},
        {"layers": [_layer()] * (schemas.MAX_LAYERS + 1)},
        {"retouch": [{"type": "heal", "strokes": [STROKE]}]},
        {
            "retouch": [
                {
                    "type": "clone",
                    "strokes": [{**STROKE, "points": [0, 0, 0]}],
                    "offset": [0, 0],
                }
            ]
        },
    ],
)
def test_wrong_layers_are_refused(wrong):
    with pytest.raises(ValidationError):
        schemas.QuickFixAdjustments.model_validate(wrong)


def test_looks_leave_out_what_belongs_to_one_photo():
    sky, painted = _layer(GRADIENT), _layer({"type": "brush", "strokes": [STROKE]})
    retouch = [{"type": "heal", "strokes": [STROKE], "offset": [0.1, 0.1]}]
    look = schemas.LookAdjustments.model_validate(
        {"layers": [sky, painted], "retouch": retouch}
    ).model_dump(mode="json", exclude_none=True)
    assert "retouch" not in look
    assert [part["type"] for part in look["layers"][0]["mask"]] == ["linear"]
    assert len(look["layers"]) == 1
    assert look["layers"][0]["mask"][0]["from"] == [0.4, 0.5]

    # The assistant copies them the same way.
    target = {"layers": [_layer(), {**painted, "id": "own"}], "retouch": ["own"]}
    result = _with_style({"layers": [sky, painted], "retouch": retouch})("", target)
    assert result["retouch"] == ["own"]
    assert [layer["id"] for layer in result["layers"]] == ["a", "own"]
