"""A turned photo shows no empty corners."""

import math

import pytest

from backend.app.services.cropping import without_empty_corners

SIZES = [(6000, 4000), (4000, 6000), (3000, 3000)]


def _outside(crop, size):
    """How far, in pixels, the corners of the frame are outside of the photo."""
    rect, turn = crop["rect"], math.radians(crop["rotation"])
    far = 0.0
    for right in (0, 1):
        for low in (0, 1):
            x = (rect["x"] + right * rect["width"] - 0.5) * size[0]
            y = (rect["y"] + low * rect["height"] - 0.5) * size[1]
            u = x * math.cos(turn) - y * math.sin(turn)
            v = x * math.sin(turn) + y * math.cos(turn)
            far = max(far, abs(u) - size[0] / 2, abs(v) - size[1] / 2)
    return far


@pytest.mark.parametrize("size", SIZES)
@pytest.mark.parametrize("angle", [-45, -3.2, 0.4, 12, 90])
@pytest.mark.parametrize(
    "own",
    [
        {},
        {"aspect_ratio": "16:9"},
        {"aspect_ratio": 0.8},
        {"rect": {"x": 0, "y": 0, "width": 0.6, "height": 0.7}},
    ],
)
def test_the_frame_has_only_parts_of_the_photo(size, angle, own):
    crop = without_empty_corners({"rotation": angle, **own}, size)
    assert _outside(crop, size) < 1
    rect = crop["rect"]
    assert rect["width"] > 0.2 and rect["height"] > 0.2
    # Again, it changes nothing.
    assert without_empty_corners(crop, size) == crop


def test_keeps_the_ratio():
    crop = {"rotation": 5, "aspect_ratio": "1:1"}
    rect = without_empty_corners(crop, (6000, 4000))["rect"]
    assert rect["width"] * 6000 == pytest.approx(rect["height"] * 4000, abs=1)


def test_leaves_what_has_no_empty_corners():
    rect = {"x": 0.3, "y": 0.4, "width": 0.2, "height": 0.2}
    for crop in ({"rotation": 0}, {"aspect_ratio": 1.5}, {"rotation": 4, "rect": rect}):
        assert without_empty_corners(crop, (6000, 4000)) == crop
