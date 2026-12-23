"""Names, watermark, sharpening and size limit of exported photos."""

from __future__ import annotations

import zipfile
from datetime import datetime, timezone
from io import BytesIO

import numpy as np
import pytest
from PIL import Image

from backend.app import models
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401  fixture
from backend.tests.test_library_exports import _export


def _pixels(data: bytes) -> np.ndarray:
    with Image.open(BytesIO(data)) as image:
        return np.asarray(image.convert("L")).astype(int)


def _file(image: Image.Image, kind: str) -> bytes:
    out = BytesIO()
    image.save(out, kind)
    return out.getvalue()


@pytest.mark.asyncio
async def test_names_follow_a_pattern(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    assets = [await add_photo(_jpeg(), name) for name in ("one.jpg", "two.jpg")]
    async with TestSessionLocal() as db:
        first = await db.get(models.Asset, assets[0].id)
        first.taken_at = datetime(2024, 5, 17, 8, 3, 9, tzinfo=timezone.utc)
        (await db.get(models.Asset, assets[1].id)).taken_at = None
        await db.commit()
    _, data = await _export(
        client,
        *(asset.id for asset in assets),
        name_pattern="{date}_{number} {name} v1.5",
        first_number=9,
    )
    with zipfile.ZipFile(BytesIO(data)) as files:
        assert sorted(files.namelist()) == [
            "2024-05-17_009 one v1.5.jpg",
            "undated_010 two v1.5.jpg",
        ]
    # The same name for all, and characters that no system allows.
    _, data = await _export(
        client, *(asset.id for asset in assets), name_pattern="../a/b"
    )
    with zipfile.ZipFile(BytesIO(data)) as files:
        names = files.namelist()
        assert len(names) == 2
        assert not any("/" in name for name in names)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "settings, problem",
    [
        ({"name_pattern": "{place}"}, "{place} is unknown"),
        ({"watermark": {"text": "  "}}, "needs a text"),
        ({"watermark": {"text": "© 中"}}, "cannot show these characters: 中"),
        ({"max_file_kb": 1}, "max_file_kb"),
    ],
)
async def test_refused_settings(client, add_photo, settings, problem):  # noqa: F811
    asset = await add_photo(_jpeg())
    response = await client.post(
        "/v1/export-jobs", json={"photo_ids": [str(asset.id)], "settings": settings}
    )
    assert response.status_code == 422
    assert problem in response.text


@pytest.mark.asyncio
async def test_watermark(client, add_photo):  # noqa: F811
    # A PNG without changes would be copied.
    asset = await add_photo(
        _file(Image.new("RGB", (600, 400), (100, 100, 100)), "PNG"), "gray.png"
    )
    mark = {"text": "© Jörg Müller", "place": "bottom-right", "size": 0.4}
    _, data = await _export(client, asset.id, output_format="PNG", watermark=mark)
    changed = np.argwhere(_pixels(data) != 100)
    top, left = changed.min(axis=0)
    bottom, right = changed.max(axis=0)
    assert 225 <= right - left <= 240
    assert (bottom, right) == pytest.approx((387, 587), abs=2)
    assert top > 300 and _pixels(data).max() > 180

    _, data = await _export(client, asset.id, output_format="PNG")
    assert (_pixels(data) == 100).all()


@pytest.mark.asyncio
async def test_sharpening(client, add_photo):  # noqa: F811
    image = Image.new("RGB", (400, 300), (90, 90, 90))
    image.paste((150, 150, 150), (200, 0, 400, 300))
    asset = await add_photo(_file(image, "PNG"), "edge.png")
    contrast = []
    for amount in ("none", "low", "standard", "high"):
        _, data = await _export(
            client, asset.id, output_format="PNG", sharpening=amount
        )
        row = _pixels(data)[150]
        assert (row[50], row[350]) == (90, 150)
        contrast.append(row[200] - row[199])
    assert contrast == sorted(set(contrast))


@pytest.mark.asyncio
async def test_largest_file(client, add_photo):  # noqa: F811
    noise = np.random.default_rng(1).integers(0, 255, (600, 800, 3), "uint8")
    asset = await add_photo(_file(Image.fromarray(noise), "PNG"), "noise.png")
    _, free = await _export(client, asset.id)
    _, small = await _export(client, asset.id, max_file_kb=200)
    assert len(free) > 200 * 1024 >= len(small) > 100 * 1024

    # Nothing is delivered that is larger than asked.
    response = await client.post(
        "/v1/export-jobs",
        json={"photo_ids": [str(asset.id)], "settings": {"max_file_kb": 50}},
    )
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    assert job["status"] == "failed"
    assert "largest file size" in job["error_message"]
