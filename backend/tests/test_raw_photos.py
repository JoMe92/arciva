"""RAW photos from the import to the export."""

from io import BytesIO
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageOps, ImageStat

from backend.app import models
from backend.app.adapters.raw_py import RawPyAdapter, RawPyAdapterError, _reference
from backend.app.constants import RAW_EXTENSIONS

from raw_files import dng
from test_image_pipeline import _export, add_photo  # noqa: F401

SAMPLES = Path(__file__).parent / "fixtures" / "local" / "raw"
#: Nothing but the camera itself can read the sensor data of these.
NOT_SUPPORTED = {"GoPro_HERO9-Black.GPR"}


def _scene() -> np.ndarray:
    """Gray stripes above and an orange area below, in linear sRGB."""
    scene = np.empty((400, 600, 3))
    scene[:] = np.linspace(0.02, 0.6, 600)[None, :, None]
    scene[200:] = (0.4, 0.15, 0.05)
    return scene


def _pixels(data: bytes) -> np.ndarray:
    return np.asarray(Image.open(BytesIO(data)).convert("RGB"), float)


def _camera_picture(gain: float) -> bytes:
    """What the camera makes of the scene."""
    linear = np.clip(_scene() * gain, 0, 1)
    values = (255 * linear ** (1 / 2.2)).round().astype(np.uint8)
    buffer = BytesIO()
    Image.fromarray(values).save(buffer, "JPEG", quality=95)
    return buffer.getvalue()


def test_neutral_colors_stay_neutral(tmp_path):
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(_scene()))
    pixels = _pixels(RawPyAdapter().develop(path))
    assert pixels.shape == (400, 600, 3)
    gray, orange = pixels[20:180, 20:580], pixels[220:380, 20:580]
    assert np.ptp(gray, axis=2).max() <= 3
    # Brighter from left to right, without steps back.
    assert (np.diff(gray.mean(axis=(0, 2))) > -0.6).all()
    red, green, blue = orange.mean(axis=(0, 1))
    assert red > green + 40 > blue + 60
    assert orange.std(axis=(0, 1)).max() < 2


@pytest.mark.parametrize("gain", [0.6, 1.5])
def test_photo_is_as_bright_as_the_picture_of_the_camera(tmp_path, gain):
    picture = _camera_picture(gain)
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(_scene(), preview=picture))
    pixels = _pixels(RawPyAdapter().develop(path))
    # The contrast is that of the profile, the brightness that of the camera.
    assert abs(np.median(pixels) - np.median(_pixels(picture))) < 12


def test_lens_is_corrected_like_the_camera_did(tmp_path):
    """Bent lines and dark corners in the sensor data, but not in the picture."""
    y, x = np.mgrid[-399.5:400, -599.5:600]
    square = (x**2 + y**2) / (599.5**2 + 399.5**2)

    def scene(x, y):
        waves = np.sin(x / 31) * np.cos(y / 37) + np.sin(x / 101 + y / 67)
        return 0.22 + 0.08 * waves + 0.05 * (np.floor(x / 47) % 2)

    # The camera enlarges the corners less, so that lines become straight.
    scale = 0.99 - 0.05 * square
    straight = np.clip(scene(x * scale, y * scale), 0, 1)
    values = (255 * straight ** (1 / 2.2)).round().astype(np.uint8)
    buffer = BytesIO()
    Image.fromarray(values).convert("RGB").save(buffer, "JPEG", quality=95)
    seen = scene(x, y) / (1 + 0.8 * square)
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(np.repeat(seen[..., None], 3, 2), preview=buffer.getvalue()))

    pixels = _pixels(RawPyAdapter().develop(path))
    assert pixels.shape == (800, 1200, 3)
    assert np.abs(pixels - _pixels(buffer.getvalue())).mean() < 5


@pytest.mark.parametrize("orientation, corner", [(3, 2), (6, 1), (8, 3)])
def test_photo_is_upright(tmp_path, orientation, corner):
    scene = np.full((400, 600, 3), 0.05)
    scene[:200, :300] = 0.6
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(scene, orientation))
    pixels = _pixels(RawPyAdapter().develop(path)).mean(axis=2)
    height, width = pixels.shape
    assert (width, height) == ((600, 400) if orientation == 3 else (400, 600))
    # Clockwise from the upper left.
    corners = [pixels[20, 20], pixels[20, -20], pixels[-20, -20], pixels[-20, 20]]
    assert int(np.argmax(corners)) == corner


def test_damaged_file_is_an_error(tmp_path):
    path = tmp_path / "photo.nef"
    path.write_bytes(b"damaged")
    with pytest.raises(RawPyAdapterError):
        RawPyAdapter().develop(path)


@pytest.mark.asyncio
async def test_screen_zoom_and_export_show_the_same(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    from backend.worker import worker

    # The camera stored only a small picture, like many do.
    small = Image.open(BytesIO(_camera_picture(1.5))).resize((150, 100))
    buffer = BytesIO()
    small.save(buffer, "JPEG")
    photo = await add_photo(
        dng(_scene(), preview=buffer.getvalue()), "photo.DNG", imported=False
    )
    result = await worker.ingest_asset({}, str(photo.id))
    assert result.get("ok"), result
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        assert (asset.format, asset.width, asset.height) == ("RAW", 600, 400)
        assert "EXIF_PIL_LOAD_FAILED" not in (asset.metadata_warnings or "")

    preview = await client.get(f"/v1/assets/{photo.id}/preview")
    shown = _pixels(preview.content)
    assert shown.shape == (400, 600, 3)

    whole = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 600}
    zoomed = await client.post(f"/v1/assets/{photo.id}/region", json=whole)
    assert np.abs(_pixels(zoomed.content) - shown).mean() < 2

    job, image = await _export(client, add_photo.project_id, photo)
    assert job["status"] == "completed", job
    assert np.abs(np.asarray(image, float) - shown).mean() < 2

    url = f"/v1/projects/{add_photo.project_id}/assets/{photo.id}/quick-fix"
    saved = await client.patch(url, json={"exposure": {"exposure": 0.5}})
    assert saved.is_success, saved.text
    _, brighter = await _export(client, add_photo.project_id, photo)
    assert ImageStat.Stat(brighter).mean[1] > ImageStat.Stat(image).mean[1] + 10


@pytest.mark.asyncio
async def test_unchanged_photo_is_exported_with_16_bits(
    client, add_photo  # noqa: F811
):
    photo = await add_photo(dng(_scene()), "photo.dng")
    response = await client.post(
        "/v1/export-jobs",
        json={
            "project_id": str(add_photo.project_id),
            "photo_ids": [str(photo.id)],
            "settings": {"output_format": "TIFF"},
        },
    )
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    assert job["status"] == "completed", job
    file = (await client.get(job["download_url"])).content
    assert Image.open(BytesIO(file)).tag_v2[258] == (16, 16, 16)


@pytest.mark.skipif(not SAMPLES.is_dir(), reason="No RAW samples were downloaded")
@pytest.mark.parametrize(
    "path", sorted(SAMPLES.glob("*")) if SAMPLES.is_dir() else [], ids=lambda p: p.name
)
def test_samples_of_many_cameras(path):
    """See tools/raw_tests/download_samples.py."""
    if path.name in NOT_SUPPORTED:
        pytest.skip("LibRaw cannot read it")
    assert path.suffix.lower() in RAW_EXTENSIONS
    adapter = RawPyAdapter()
    image = Image.open(BytesIO(adapter.develop(path)))
    assert min(image.size) >= 1000
    picture = Image.open(BytesIO(_reference(adapter.read(path).thumbnail)))
    ours, theirs = (
        np.asarray(photo.convert("RGB").resize((60, 40)), float)
        for photo in (ImageOps.exif_transpose(image), picture)
    )
    assert np.abs(ours - theirs).mean() < 25
    # Gray stays gray: without this, wrong black levels show up as a tint. Strong colors
    # differ, as cameras exaggerate them.
    vividness = np.ptp(theirs, axis=2)
    gray = vividness <= max(25, np.percentile(vividness, 10))
    tint = (ours - theirs)[gray].mean(axis=0)
    assert np.ptp(tint) < 20, tint
