"""Cameras that are newer than LibRaw, or whose files it reads only in part."""

from types import SimpleNamespace

import numpy as np
import pytest

from backend.app.adapters import raw_colors, raw_py
from backend.app.decoding.raw import RawDecoder

from raw_files import dng
from test_raw_profiles import _scene, raw_photo  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401


def _raw(**changes) -> SimpleNamespace:
    """What rawpy tells about a file, with a covered edge of 40 pixels on the left."""
    pixels = np.full((60, 140), 3000, np.uint16)
    pixels[:, :40] = 512
    sizes = dict(left_margin=40, top_margin=10, width=100, height=50, flip=0)
    crop = dict(crop_left_margin=0, crop_top_margin=0, crop_width=0, crop_height=0)
    values = {
        "raw_image": pixels,
        "sizes": SimpleNamespace(**{**sizes, **crop, **changes.pop("sizes", {})}),
        "black_level_per_channel": [510, 511, 509, 513],
        "white_level": 16383,
        "camera_white_level_per_channel": [14008] * 4,
        "color_matrix": np.zeros((3, 4)),
        "rgb_xyz_matrix": np.zeros((4, 3)),
    }
    return SimpleNamespace(**{**values, **changes})


def test_levels_of_a_known_camera_are_used():
    assert raw_py._levels(_raw()) == ([510, 512, 509], 14008)
    # Most cameras do not tell where they reach their limit.
    raw = _raw(camera_white_level_per_channel=None)
    assert raw_py._levels(raw) == ([510, 512, 509], 16383)


def test_impossible_levels_are_measured_instead():
    wrong = {
        "black_level_per_channel": [0, 58, 145, 113],
        "camera_white_level_per_channel": [172] * 4,
    }
    assert raw_py._levels(_raw(**wrong)) == ([512, 512, 512], 16383)
    # Without a covered edge there is nothing to measure.
    raw = _raw(**wrong, sizes={"left_margin": 0})
    assert raw_py._levels(raw) == ([0, 85.5, 145], 16383)


@pytest.mark.parametrize("flip", [0, 3, 5, 6])
def test_edge_that_the_camera_hides_is_cut_off(flip):
    """Small RAW files by Sony have the photo in a corner, and green around it."""
    photo = np.arange(30 * 40 * 3, dtype=np.uint16).reshape(30, 40, 3)
    pixels = np.full((50, 60, 3), 65535, np.uint16)
    pixels[4:34, 6:46] = photo
    crop = dict(crop_left_margin=6, crop_top_margin=4, crop_width=40, crop_height=30)
    sizes = dict(left_margin=0, top_margin=0, width=60, height=50, flip=flip)
    asked = {}

    def postprocess(**options):
        asked.update(options)
        raw.sizes = SimpleNamespace(**{**vars(raw.sizes), "flip": 0})
        return pixels

    raw = _raw(sizes={**sizes, **crop}, postprocess=postprocess)
    result = raw_py._developed_by_libraw(raw)
    assert asked["user_flip"] == 0
    turns = {0: 0, 3: 2, 5: 1, 6: 3}[flip]
    assert np.array_equal(np.rot90(result, -turns), photo)


def test_stretched_photos_are_not_cut():
    pixels = np.ones((70, 60, 3), np.uint16)
    crop = dict(crop_left_margin=46, crop_top_margin=14, crop_width=40, crop_height=30)
    raw = _raw(sizes=crop, postprocess=lambda **_: pixels)
    assert raw_py._developed_by_libraw(raw).shape == (70, 60, 3)


def test_names_of_cameras():
    camera = raw_colors.camera
    assert camera("NIKON CORPORATION", "NIKON Z5_2\0") == ("NIKON", "Z5_2")
    assert camera("Canon", "Canon EOS R6 Mark III") == ("CANON", "EOS R6 MARK III")
    assert camera("FUJIFILM", "X-E5") == ("FUJIFILM", "X-E5")
    assert camera("", "") == raw_colors.UNKNOWN


def test_new_cameras_have_their_own_or_similar_colors():
    def matrix(raw, *names):
        return raw_py._color_matrix(raw, raw_colors.camera(*names))

    def known(raw, *names):
        return raw_py._knows_colors(raw, raw_colors.camera(*names))

    nothing, older = _raw(), _raw(rgb_xyz_matrix=np.eye(4, 3))
    fuji = matrix(nothing, "FUJIFILM", "X-E5")
    # White stays white, and green gets stronger.
    assert np.allclose(fuji.sum(axis=1), 1, atol=0.002)
    assert fuji[1, 1] > 1.2
    assert known(nothing, "FUJIFILM", "X-E5")
    # LibRaw takes this one for an older camera.
    canon = "Canon", "Canon EOS R6 Mark III"
    assert np.array_equal(matrix(older, *canon), matrix(nothing, *canon))
    assert not known(nothing, "FUJIFILM", "X-T6")
    assert np.array_equal(matrix(nothing, "FUJIFILM", "X-T6"), fuji)
    assert known(older, "Canon", "Canon EOS R5")
    assert not known(nothing, "", "")


@pytest.mark.asyncio
async def test_editor_learns_of_borrowed_colors(
    client, raw_photo, monkeypatch  # noqa: F811
):
    url = f"/v1/assets/{raw_photo.id}/profiles"
    assert (await client.get(url)).json()["colors_known"] is True

    from backend.app.routers import assets
    from backend.app.services.developing import Developer

    small = RawDecoder.small
    monkeypatch.setattr(
        RawDecoder,
        "small",
        lambda *args: small(*args)._replace(colors_known=False),
    )
    monkeypatch.setattr(assets, "developer", Developer())
    found = (await client.get(url)).json()
    assert found["colors_known"] is False and found["available"] is True


def test_dng_files_bring_their_colors(tmp_path):
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(_scene()))
    assert raw_py.RawPyAdapter().small(path, 300).colors_known


def test_white_balance_uses_the_same_colors(tmp_path, monkeypatch):
    path = tmp_path / "photo.dng"
    path.write_bytes(dng(_scene()))
    adapter = raw_py.RawPyAdapter()
    of_file = adapter.white_balance(path)
    new = raw_colors.camera("Canon", "Canon EOS R6 Mark III")
    monkeypatch.setattr(raw_py, "_camera", lambda _: new)
    balance, colors = adapter.white_balance(path)
    assert balance == of_file[0]
    assert np.allclose(colors, raw_colors.measured(new))
    assert not np.allclose(colors, of_file[1])
