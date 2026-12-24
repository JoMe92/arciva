"""HEIC, HEIF and AVIF. The files in fixtures/heic were made for these tests."""

from io import BytesIO
from pathlib import Path

import pytest
from PIL import Image
from sqlalchemy import select

from backend.app import models
from backend.app.services import modern_photos
from backend.app.services.derivatives import (
    RAW_PREVIEW_VARIANT,
    create_missing_derivatives,
)
from backend.app.storage import PosixStorage

from test_image_pipeline import _export, add_photo  # noqa: F401

# Four quarters: red, green, blue, yellow. Turned, blue is at the upper left.
HEIC = Path(__file__).parent / "fixtures" / "heic"


def _near(pixel, color):
    return all(abs(a - b) < 25 for a, b in zip(pixel, color))


@pytest.mark.asyncio
async def test_import_and_export_of_a_phone_photo(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    from backend.worker import worker

    photo = await add_photo(
        (HEIC / "turned.heic").read_bytes(), "IMG_1.HEIC", imported=False
    )
    result = await worker.ingest_asset({}, str(photo.id))
    assert result.get("ok"), result
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        assert (asset.format, asset.width, asset.height) == ("HEIC", 480, 640)
        assert asset.taken_at.isoformat().startswith("2024-05-06T07:08:09")
        assert not asset.metadata_warnings
        assert asset.storage_uri.endswith("/IMG_1.HEIC")

    preview = await client.get(f"/v1/assets/{photo.id}/preview")
    image = Image.open(BytesIO(preview.content))
    assert image.size == (480, 640)
    assert image.info["icc_profile"]
    assert _near(image.getpixel((50, 50)), (40, 40, 220))

    part = {"x": 0.5, "y": 0.5, "width": 0.5, "height": 0.5, "photo_width": 9000}
    response = await client.post(f"/v1/assets/{photo.id}/region", json=part)
    assert Image.open(BytesIO(response.content)).size == (240, 320)

    for settings in ({}, {"output_format": "TIFF"}):
        job, image = await _export(client, add_photo.project_id, photo, **settings)
        assert job["status"] == "completed", job
        assert image.size == (480, 640)
        assert image.info["icc_profile"]
        assert image.getexif().get(274, 1) == 1
        assert _near(image.convert("RGB").getpixel((50, 50)), (40, 40, 220))


@pytest.mark.asyncio
async def test_photo_of_an_earlier_version_gets_its_picture(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    photo = await add_photo((HEIC / "plain.heic").read_bytes(), "old.heic")
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        assert await create_missing_derivatives(db, asset, PosixStorage.from_env())
        await db.commit()
    preview = await client.get(f"/v1/assets/{photo.id}/preview")
    assert Image.open(BytesIO(preview.content)).size == (320, 240)
    async with TestSessionLocal() as db:
        variants = await db.scalars(
            select(models.Derivative.variant).where(
                models.Derivative.asset_id == photo.id
            )
        )
        assert RAW_PREVIEW_VARIANT in set(variants)


@pytest.mark.asyncio
async def test_damaged_photo_is_kept(add_photo, TestSessionLocal):  # noqa: F811
    from backend.worker import worker

    data = (HEIC / "plain.heic").read_bytes()[:500]
    photo = await add_photo(data, "damaged.heic", imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        assert "DERIVATIVES_FAILED" in asset.metadata_warnings


def test_avif_with_transparency(tmp_path):
    path = tmp_path / "photo.avif"
    Image.new("RGBA", (40, 20), (200, 0, 0, 0)).save(path)
    assert modern_photos.supports("Photo.AVIF")
    image = Image.open(BytesIO(modern_photos.to_jpeg(path)))
    assert (image.size, image.mode) == ((40, 20), "RGB")
    assert _near(image.getpixel((5, 5)), (255, 255, 255))
