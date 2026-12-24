"""Photos exported as AVIF."""

from __future__ import annotations

from io import BytesIO

import numpy as np
import pytest
from PIL import Image, ImageCms

from backend.tests.test_image_pipeline import add_photo  # noqa: F401  fixture
from backend.tests.test_library_exports import _export

GPS = 0x8825


def _photo(kind: str = "JPEG", **options) -> bytes:
    y, x = np.mgrid[0:400, 0:600]
    noise = np.random.default_rng(1).normal(0, 6, (400, 600))
    pixels = np.stack([x / 3 + noise, y / 2 + noise, 120 + noise], axis=2)
    out = BytesIO()
    Image.fromarray(pixels.clip(0, 255).astype("uint8")).save(out, kind, **options)
    return out.getvalue()


def _exif() -> Image.Exif:
    exif = Image.Exif()
    exif[0x0110] = "Camera One"
    exif[0x8298] = "Jörg"
    exif.get_ifd(GPS).update(
        {1: "N", 2: (52.0, 30.0, 0.0), 3: "E", 4: (13.0, 0.0, 0.0)}
    )
    return exif


@pytest.mark.asyncio
async def test_smaller_than_jpeg_with_metadata(client, add_photo):  # noqa: F811
    profile = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    original = _photo(quality=95, icc_profile=profile, exif=_exif())
    asset = await add_photo(original)
    _, jpeg = await _export(client, asset.id, output_format="JPEG")
    job, avif = await _export(client, asset.id, output_format="AVIF")
    assert job["artifact_filename"] == "photo.avif"
    assert len(avif) < len(jpeg)
    with Image.open(BytesIO(avif)) as image, Image.open(BytesIO(jpeg)) as same:
        assert (image.format, image.size) == ("AVIF", (600, 400))
        assert image.info["icc_profile"] == same.info["icc_profile"]
        assert image.getexif()[0x0110] == "Camera One"
        assert not image.getexif().get_ifd(GPS)

    def loss(data: bytes) -> float:
        with Image.open(BytesIO(data)) as image, Image.open(BytesIO(original)) as photo:
            pixels = np.asarray(image.convert("RGB")).astype(int)
            return float(np.abs(pixels - np.asarray(photo)).mean())

    assert loss(avif) <= loss(jpeg)

    _, avif = await _export(
        client, asset.id, output_format="AVIF", include_location=True
    )
    with Image.open(BytesIO(avif)) as image:
        assert image.getexif().get_ifd(GPS)


@pytest.mark.asyncio
async def test_quality_and_size(client, add_photo):  # noqa: F811
    asset = await add_photo(_photo(quality=95))
    options = {"output_format": "AVIF", "size_mode": "resize", "long_edge": 300}
    _, small = await _export(client, asset.id, **options, jpeg_quality=50)
    _, large = await _export(client, asset.id, **options, jpeg_quality=100)
    assert len(small) < len(large)
    with Image.open(BytesIO(small)) as image:
        assert image.size == (300, 200)


@pytest.mark.asyncio
async def test_transparency_is_kept(client, add_photo):  # noqa: F811
    out = BytesIO()
    Image.new("RGBA", (300, 200), (200, 40, 40, 0)).save(out, "PNG")
    asset = await add_photo(out.getvalue(), "clear.png")
    _, avif = await _export(client, asset.id, output_format="AVIF")
    with Image.open(BytesIO(avif)) as image:
        assert image.mode == "RGBA"
        assert image.getpixel((10, 10))[3] == 0


@pytest.mark.asyncio
async def test_photo_with_16_bits(client, add_photo):  # noqa: F811
    # Pillow can only write such a PNG in grey.
    out = BytesIO()
    Image.fromarray(np.full((200, 300), 32768, dtype=np.uint16)).save(out, "PNG")
    asset = await add_photo(out.getvalue(), "deep.png")
    _, avif = await _export(client, asset.id, output_format="AVIF")
    with Image.open(BytesIO(avif)) as image:
        assert image.convert("L").getpixel((10, 10)) == pytest.approx(128, abs=3)
