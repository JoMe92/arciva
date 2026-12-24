from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

import arciva_imaging
import pytest
from PIL import Image

from backend.app import imaging
from backend.app.exiftool import ExifTool, ExifToolError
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


def _dated(path: Path, **tags: str) -> Path:
    exif = Image.Exif()
    if "changed" in tags:
        exif[306] = tags["changed"]
    if "taken" in tags:
        exif.get_ifd(0x8769)[0x9003] = tags["taken"]
    path.write_bytes(_photo(64, 48, exif=exif))
    return path


@pytest.mark.parametrize("command", [None, "missing"])
def test_capture_date_is_the_time_of_the_camera(tmp_path, monkeypatch, command) -> None:
    if command:
        monkeypatch.setattr(imaging, "_EXIFTOOL", ExifTool(lambda: [command]))
    taken, changed = "2020:06:01 23:30:00", "2024:12:24 10:00:00"
    photo = _dated(tmp_path / "a.jpg", taken=taken, changed=changed)
    assert read_exif(photo)[0] == datetime(2020, 6, 1, 23, 30, tzinfo=timezone.utc)
    photo = _dated(tmp_path / "b.jpg", changed=changed)
    assert read_exif(photo)[0] == datetime(2024, 12, 24, 10, tzinfo=timezone.utc)


def test_capture_date_ignores_the_time_zone() -> None:
    noted = imaging.capture_date({"XMP:CreateDate": "2020:06:01 23:30:00+02:00"})
    assert noted == datetime(2020, 6, 1, 23, 30, tzinfo=timezone.utc)


def test_exiftool_stays_open_and_recovers(tmp_path) -> None:
    tool = ExifTool(imaging._get_exiftool_cmd)
    photos = [
        _dated(tmp_path / f"{i} ä.jpg", taken=f"20{i}:01:01 00:00:00") for i in (10, 11)
    ]
    broken = tmp_path / "broken.jpg"
    broken.write_bytes(bytes(range(256)))
    try:
        with ThreadPoolExecutor(4) as pool:
            entries = list(pool.map(tool.read, photos * 6))
        years = [entry["EXIF:DateTimeOriginal"][:4] for entry in entries]
        assert years == ["2010", "2011"] * 6
        process = tool._process
        for unreadable in (broken, tmp_path / "missing.jpg", Path("a\nb.jpg")):
            with pytest.raises(ExifToolError):
                tool.read(unreadable)
        assert tool.read(photos[0]) and tool._process is process

        process.kill()
        process.wait()
        assert tool.read(photos[1])["EXIF:DateTimeOriginal"].startswith("2011")
    finally:
        tool.close()
    assert tool._process is None


def test_exiftool_that_hangs_is_stopped(tmp_path) -> None:
    tool = ExifTool(lambda: ["sh", "-c", "exec sleep 30"], answer_seconds=0.2)
    with pytest.raises(ExifToolError):
        tool.read(tmp_path / "photo.jpg")
    assert tool._process is None


def test_exiftool_stops_when_idle(tmp_path) -> None:
    tool = ExifTool(imaging._get_exiftool_cmd, idle_seconds=0.1)
    tool.read(_dated(tmp_path / "photo.jpg", taken="2020:01:01 00:00:00"))
    for _ in range(50):
        if tool._process is None:
            return
        time.sleep(0.1)
    pytest.fail("still running")
