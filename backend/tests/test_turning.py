import json
import uuid
from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image
from sqlalchemy import select

from backend.app import models
from backend.app.services.turning import turn_edits
from backend.app.storage import PosixStorage
from backend.worker import worker

from test_image_pipeline import _export, add_photo  # noqa: F401

CROP = {
    "aspect_ratio": 2.0,
    "rotation": 3.0,
    "rect": {"x": 0.1, "y": 0.2, "width": 0.5, "height": 0.25},
}


def _photo(size=(600, 400)) -> bytes:
    """Bright in the top left quarter only."""
    image = Image.new("RGB", size, (5, 5, 5))
    image.paste((250, 250, 250), (0, 0, size[0] // 2, size[1] // 2))
    with BytesIO() as buffer:
        image.save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


def _corner(image: bytes | Image.Image) -> str:
    if isinstance(image, bytes):
        image = Image.open(BytesIO(image))
    image = image.convert("L")
    w, h = image.size
    corners = {
        "top left": (w // 4, h // 4),
        "top right": (w * 3 // 4, h // 4),
        "bottom left": (w // 4, h * 3 // 4),
        "bottom right": (w * 3 // 4, h * 3 // 4),
    }
    return " ".join(k for k, point in corners.items() if image.getpixel(point) > 150)


def test_edits_turn_with_the_photo():
    edits = {
        "note": "kept",
        "quick_fix": {
            "exposure": {"exposure": 0.5},
            "crop": CROP,
            "geometry": {"vertical": 0.3, "horizontal": 0.1, "flipVertical": True},
        },
    }
    turned = turn_edits(edits, 1)
    quick_fix = turned["quick_fix"]
    assert turned["note"] == "kept"
    assert quick_fix["exposure"] == {"exposure": 0.5}
    assert quick_fix["crop"]["aspect_ratio"] == 0.5
    assert quick_fix["crop"]["rotation"] == 3.0
    assert quick_fix["crop"]["rect"] == pytest.approx(
        {"x": 0.55, "y": 0.1, "width": 0.25, "height": 0.5}
    )
    assert quick_fix["geometry"] == {
        "vertical": 0.1,
        "horizontal": -0.3,
        "flipVertical": False,
        "flipHorizontal": True,
    }
    assert edits["quick_fix"]["crop"] == CROP

    back = turn_edits(turned, 3)["quick_fix"]
    assert back["crop"]["rect"] == pytest.approx(CROP["rect"])
    assert back["geometry"]["vertical"] == 0.3
    assert back["geometry"]["flipVertical"] is True
    assert turn_edits(None, 1) is None


def test_phone_undoes_the_same_turns():
    """The app turns edits back when a phone is used without its server.

    `turning.test.ts` of the interface checks that with the same file. If this test fails
    after a change of `turning.py`, `turning.ts` has to follow.
    """
    file = Path(__file__).parent / "fixtures" / "turned_edits.json"
    turned = json.loads(file.read_text())
    for quarters, expected in enumerate(turned["server"], start=1):
        assert turn_edits({"quick_fix": turned["phone"]}, quarters) == {
            "quick_fix": expected
        }


@pytest.mark.asyncio
async def test_turned_everywhere(client, add_photo, TestSessionLocal):  # noqa: F811
    asset = await add_photo(_photo())
    await worker.ingest_asset({}, str(asset.id))
    project = add_photo.project_id
    other = (await client.post("/v1/projects", json={"title": "Other"})).json()["id"]
    await client.post(
        f"/v1/projects/{other}/assets:link", json={"asset_ids": [str(asset.id)]}
    )
    saved = await client.patch(
        f"/v1/projects/{other}/assets/{asset.id}/quick-fix", json={"crop": CROP}
    )
    assert saved.status_code == 200

    async def turn(quarters: int, *ids):
        response = await client.post(
            f"/v1/projects/{project}/assets:turn",
            json={"asset_ids": [str(i) for i in ids], "quarters": quarters},
        )
        assert response.status_code == 200, response.text
        return response.json()["items"]

    # A photo of nobody is left out.
    (item,) = await turn(1, asset.id, uuid.uuid4())
    assert (item["width"], item["height"]) == (400, 600)
    for name in ("thumb_url", "medium_url", "grid_url", "preview_url"):
        response = await client.get(item[name])
        assert _corner(response.content) == "top right", name
        assert "immutable" in response.headers["cache-control"]

    (elsewhere,) = (await client.get(f"/v1/projects/{other}/assets")).json()
    assert elsewhere["preview_url"] == item["preview_url"]
    crop = elsewhere["metadata_state"]["edits"]["quick_fix"]["crop"]
    assert crop["rect"]["x"] == pytest.approx(0.55)

    _, exported = await _export(client, project, asset)
    assert _corner(exported) == "top right"

    # Processing the photo again does not turn it back.
    await worker.ingest_asset({}, str(asset.id))
    async with TestSessionLocal() as db:
        stored = await db.scalar(
            select(models.Asset).where(models.Asset.id == asset.id)
        )
        assert (stored.width, stored.height, stored.turn) == (400, 600, 1)

    (item,) = await turn(3, asset.id)
    assert (item["width"], item["height"]) == (600, 400)
    detail = await client.get(f"/v1/assets/{asset.id}")
    sizes = {
        d["variant"]: (d["width"], d["height"]) for d in detail.json()["derivatives"]
    }
    assert sizes["preview_2048"] == (600, 400)
    assert sizes["thumb_256"] == (256, 171)
    assert _corner((await client.get(item["preview_url"])).content) == "top left"


@pytest.mark.asyncio
async def test_photo_without_file_stays(client, add_photo):  # noqa: F811
    asset = await add_photo(_photo())
    PosixStorage.from_env().path_from_key(asset.storage_uri).unlink()
    url = f"/v1/projects/{add_photo.project_id}"
    body = {"asset_ids": [str(asset.id)], "quarters": 1}
    response = await client.post(f"{url}/assets:turn", json=body)
    assert response.json() == {"items": []}
    (item,) = (await client.get(f"{url}/assets")).json()
    assert item.get("width") == asset.width


@pytest.mark.asyncio
async def test_raw_photo_keeps_its_turn_when_its_jpeg_is_exported(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    jpeg = await add_photo(_photo(), "DSC1.jpg")
    raw = await add_photo(_photo(), "DSC1.raf")
    project = add_photo.project_id

    async def turn(asset, turn: int):
        async with TestSessionLocal() as db:
            (await db.get(models.Asset, asset.id)).turn = turn
            await db.commit()

    await turn(raw, 1)
    _, exported = await _export(client, project, raw)
    assert (exported.size, _corner(exported)) == ((400, 600), "top right")
    _, exported = await _export(client, project, jpeg)
    assert (exported.size, _corner(exported)) == ((600, 400), "top left")

    # Edits of the JPEG were made for the way the JPEG is turned.
    await turn(jpeg, 2)
    crop = {"aspect_ratio": 1.5, "rect": {"x": 0.5, "y": 0.5, "width": 0.5}}
    crop["rect"]["height"] = 0.5
    saved = await client.patch(
        f"/v1/projects/{project}/assets/{jpeg.id}/quick-fix", json={"crop": crop}
    )
    assert saved.status_code == 200
    for asset, size in ((jpeg, (300, 200)), (raw, (200, 300))):
        _, exported = await _export(client, project, asset)
        assert exported.size == size
        assert exported.convert("L").resize((1, 1)).getpixel((0, 0)) > 240


@pytest.mark.asyncio
@pytest.mark.parametrize("output_format", ["PNG", "TIFF"])
async def test_turned_export_keeps_bit_depth(
    client, add_photo, TestSessionLocal, output_format  # noqa: F811
):
    with BytesIO() as buffer:
        Image.new("I;16", (60, 40), 12345).save(buffer, format=output_format)
        asset = await add_photo(buffer.getvalue(), f"scan.{output_format.lower()}")
    async with TestSessionLocal() as db:
        (await db.get(models.Asset, asset.id)).turn = 1
        await db.commit()
    _, image = await _export(
        client, add_photo.project_id, asset, output_format=output_format
    )
    assert (image.mode, image.size) == ("I;16", (40, 60))
    assert image.getpixel((5, 5)) == 12345


@pytest.mark.asyncio
async def test_turn_in_the_library(client, add_photo, TestSessionLocal):  # noqa: F811
    mine, foreign = [await add_photo(_photo((660, 440))) for _ in range(2)]
    await worker.ingest_asset({}, str(mine.id))
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get(models.Asset, foreign.id)).user_id = other.id
        await db.commit()
    response = await client.post(
        "/v1/image-hub/assets:turn",
        json={"asset_ids": [str(mine.id), str(foreign.id)], "quarters": 1},
    )
    (item,) = response.json()
    assert (item["asset_id"], item["width"], item["height"]) == (
        str(mine.id),
        440,
        660,
    )
    assert _corner((await client.get(item["preview_url"])).content) == "top right"
    async with TestSessionLocal() as db:
        assert not (await db.get(models.Asset, foreign.id)).turn
