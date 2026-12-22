from __future__ import annotations

from io import BytesIO

import arciva_imaging
import pytest
from PIL import Image

from backend.app.imaging import read_exif

ROTATED = 6


def _photo(width: int, height: int, **save_kwargs) -> bytes:
    image = Image.linear_gradient("L").resize((width, height)).convert("RGB")
    with BytesIO() as buffer:
        image.save(buffer, format="JPEG", **save_kwargs)
        return buffer.getvalue()


def test_derivatives_are_upright_and_keep_the_profile() -> None:
    exif = Image.Exif()
    exif[274] = ROTATED
    source = _photo(400, 200, exif=exif, icc_profile=b"display-p3")

    width, height, _, derivatives = arciva_imaging.process_photo(source, [100, 2048])

    assert (width, height) == (200, 400)
    assert [(w, h) for _, w, h in derivatives] == [(50, 100), (200, 400)]
    with Image.open(BytesIO(derivatives[0][0])) as thumb:
        assert thumb.info["icc_profile"] == b"display-p3"
        # The dark top edge of the stored image is on the right when upright.
        assert thumb.getpixel((45, 50)) < thumb.getpixel((5, 50))


def test_read_exif_reports_the_upright_size(tmp_path) -> None:
    exif = Image.Exif()
    exif[274] = ROTATED
    path = tmp_path / "photo.jpg"
    path.write_bytes(_photo(400, 200, exif=exif))
    assert read_exif(path)[1] == (200, 400)


def test_fingerprint_ignores_metadata() -> None:
    plain = arciva_imaging.process_photo(_photo(64, 48), [])[2]
    commented = arciva_imaging.process_photo(_photo(64, 48, comment=b"x"), [])[2]
    other = arciva_imaging.process_photo(_photo(64, 48, quality=60), [])[2]
    assert plain == commented
    assert plain != other


def test_damaged_photo_is_a_value_error() -> None:
    with pytest.raises(ValueError):
        arciva_imaging.process_photo(b"not an image", [64])


@pytest.mark.parametrize("fmt", ["BMP", "GIF", "PNG", "TIFF", "WEBP"])
def test_accepted_formats_are_decoded(fmt: str) -> None:
    with BytesIO() as buffer:
        Image.new("RGB", (40, 20), (200, 40, 40)).save(buffer, format=fmt)
        source = buffer.getvalue()

    width, height, _, derivatives = arciva_imaging.process_photo(source, [256])

    assert (width, height) == (40, 20)
    with Image.open(BytesIO(derivatives[0][0])) as thumb:
        assert thumb.format == "JPEG"
