"""RAW photos with a camera profile, from the choice to the export."""

from io import BytesIO
from itertools import count

import numpy as np
import pytest
import pytest_asyncio
from PIL import Image

from backend.app import models
from backend.app.adapters.raw_py import RawPyAdapter
from backend.app.services.camera_profiles import STANDARD

from raw_files import dng, jpeg
from test_image_pipeline import _export, add_photo  # noqa: F401

ORIGINAL, VIVID, GRAY = "fujifilm-velvia", "fujifilm-velvia-v2", "fujifilm-acros"
#: A photo that was already imported would not be imported again.
_numbers = count(1)


def _scene() -> np.ndarray:
    """Gray stripes above and an orange area below, in linear sRGB."""
    scene = np.empty((400, 600, 3))
    scene[:] = np.linspace(0.02, 0.6, 600)[None, :, None]
    scene[200:] = (0.3, 0.12, 0.05)
    return scene


def _pixels(data: bytes) -> np.ndarray:
    return np.asarray(Image.open(BytesIO(data)).convert("RGB"), float)


def _colorfulness(pixels: np.ndarray) -> float:
    return float(np.ptp(pixels[220:380, 20:580], axis=2).mean())


@pytest_asyncio.fixture
async def raw_photo(add_photo, TestSessionLocal):  # noqa: F811
    from backend.worker import worker

    scene = _scene()
    scene[0, : next(_numbers)] = 0
    photo = await add_photo(dng(scene), "photo.dng", imported=False)
    result = await worker.ingest_asset({}, str(photo.id))
    assert result.get("ok"), result
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        asset.metadata_json = {
            **(asset.metadata_json or {}),
            "EXIF:Make": "FUJIFILM",
            "EXIF:Model": "X-T2",
            "MakerNotes:FilmMode": 0x200,
        }
        await db.commit()
    return photo


def test_unknown_profile_is_the_standard(tmp_path):
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(_scene()))
    adapter = RawPyAdapter()
    plain = adapter.develop(path)
    assert adapter.develop(path, profile=STANDARD) == plain
    assert adapter.develop(path, profile="no-such-look") == plain
    assert adapter.develop(path, profile=VIVID) != plain


def test_profiles_keep_the_brightness(tmp_path):
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(_scene()))
    means = [
        _pixels(RawPyAdapter().develop(path, profile=profile))[20:180].mean()
        for profile in (STANDARD, ORIGINAL, VIVID, GRAY, "sony-standard")
    ]
    assert np.ptp(means) < 20


@pytest.mark.asyncio
async def test_profiles_of_a_photo(client, raw_photo):
    found = (await client.get(f"/v1/assets/{raw_photo.id}/profiles")).json()
    assert found["available"] is True
    assert found["used"] == VIVID
    assert found["profiles"][0]["id"] == STANDARD
    in_camera = {p["id"]: p["in_camera"] for p in found["profiles"]}
    assert in_camera["fujifilm-acros"] and not in_camera["fujifilm-eterna-v2"]
    assert in_camera[VIVID] and ORIGINAL not in in_camera
    vivid = next(p for p in found["profiles"] if p["id"] == VIVID)
    assert vivid["previous"]["id"] == ORIGINAL
    assert vivid["previous"]["measured"] and not vivid["measured"]
    assert not any(name.startswith("sony") for name in in_camera)


@pytest.mark.asyncio
async def test_names_of_profiles_do_not_wait_for_the_file(
    client, raw_photo, monkeypatch
):
    url = f"/v1/assets/{raw_photo.id}/profiles"
    complete = (await client.get(url)).json()

    async def read(source):
        raise AssertionError("The file was read")

    monkeypatch.setattr("backend.app.routers.assets.developer.read", read)
    assert (await client.get(url, params={"check": "false"})).json() == complete
    params = {"check": "false", "selected": "sony-neutral"}
    copied = (await client.get(url, params=params)).json()
    extra = [p for p in copied["profiles"] if p not in complete["profiles"]]
    assert [p["id"] for p in extra] == ["sony-neutral"]
    assert not extra[0]["in_camera"]


@pytest.mark.asyncio
async def test_finished_pictures_have_no_profiles(client, add_photo):  # noqa: F811
    photo = await add_photo(jpeg((90, 120, 150), (300, 200)), "photo.jpg")
    found = (await client.get(f"/v1/assets/{photo.id}/profiles")).json()
    assert found["available"] is False and found["profiles"] == []
    url = f"/v1/assets/{photo.id}/developed/{VIVID}/preview"
    assert (await client.get(url)).status_code == 404


@pytest.mark.asyncio
async def test_preview_zoom_and_export_show_the_profile(
    client, raw_photo, add_photo  # noqa: F811
):
    base = f"/v1/assets/{raw_photo.id}"
    plain = _pixels((await client.get(f"{base}/preview")).content)
    standard = _pixels(
        (await client.get(f"{base}/developed/{STANDARD}/preview")).content
    )
    assert np.abs(standard - plain).mean() < 2

    old = await client.get(f"{base}/developed/{ORIGINAL}/preview")
    response = await client.get(f"{base}/developed/{VIVID}/preview")
    assert old.is_success and old.content != response.content
    vivid = _pixels(response.content)
    assert vivid.shape == (400, 600, 3)
    assert _colorfulness(vivid) > _colorfulness(plain) + 5
    small = _pixels((await client.get(f"{base}/developed/{VIVID}/thumb")).content)
    assert max(small.shape) < 600
    gray = _pixels((await client.get(f"{base}/developed/{GRAY}/preview")).content)
    assert _colorfulness(gray) < 4

    whole = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 600}
    body = {**whole, "adjustments": {"profile": VIVID}}
    zoomed = await client.post(f"{base}/region", json=body)
    assert np.abs(_pixels(zoomed.content) - vivid).mean() < 2

    url = f"/v1/projects/{add_photo.project_id}/assets/{raw_photo.id}/quick-fix"
    saved = await client.patch(url, json={"profile": VIVID})
    assert saved.is_success, saved.text
    job, image = await _export(client, add_photo.project_id, raw_photo)
    assert job["status"] == "completed", job
    assert np.abs(np.asarray(image, float) - vivid).mean() < 2


@pytest.mark.asyncio
async def test_unknown_profile_has_no_preview(client, raw_photo):
    url = f"/v1/assets/{raw_photo.id}/developed/..%2F..%2Fsecret/preview"
    assert (await client.get(url)).status_code == 404
    url = f"/v1/assets/{raw_photo.id}/developed/no-such-look/preview"
    assert (await client.get(url)).status_code == 404


@pytest.mark.asyncio
async def test_photo_with_only_a_profile_is_exported_with_16_bits(
    client, raw_photo, add_photo  # noqa: F811
):
    url = f"/v1/projects/{add_photo.project_id}/assets/{raw_photo.id}/quick-fix"
    assert (await client.patch(url, json={"profile": VIVID})).is_success
    response = await client.post(
        "/v1/export-jobs",
        json={
            "project_id": str(add_photo.project_id),
            "photo_ids": [str(raw_photo.id)],
            "settings": {"output_format": "TIFF"},
        },
    )
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    assert job["status"] == "completed", job
    file = (await client.get(job["download_url"])).content
    assert Image.open(BytesIO(file)).tag_v2[258] == (16, 16, 16)
