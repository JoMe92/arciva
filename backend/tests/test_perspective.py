"""Photos that are straightened with lines look the same wherever they are drawn."""

import json
from io import BytesIO
from pathlib import Path
from typing import Any

import arciva_imaging
import pytest
from PIL import Image, ImageChops, ImageStat

from backend.app.services.turning import turn_edits

SIZE = (900, 600)
GEOMETRY = {
    "vertical": 0.0,
    "horizontal": 0.0,
    "flipVertical": False,
    "flipHorizontal": True,
    "corners": [[0.08, 0.02], [0.93, -0.01], [1.05, 1.02], [-0.04, 0.98]],
    "guides": {
        "mode": "both",
        "lines": [{"from": [0.1, 0.2], "to": [0.05, 0.9], "direction": "vertical"}],
        "strength": 1.0,
        "aspect": 0.1,
    },
}
EDITS = {
    "geometry": GEOMETRY,
    "crop": {
        "rotation": 3.0,
        "rect": {"x": 0.15, "y": 0.2, "width": 0.6, "height": 0.55},
    },
    "layers": [
        {
            "id": "a",
            "enabled": True,
            "opacity": 1,
            "adjustments": {"exposure": {"exposure": -2}},
            "mask": [
                {
                    "type": "radial",
                    "center": [0.4, 0.5],
                    "radius": [0.1, 0.1],
                    "angle": 0,
                    "feather": 0.5,
                    "op": "add",
                    "invert": False,
                }
            ],
        }
    ],
    "retouch": [
        {
            "type": "clone",
            "strokes": [
                {
                    "points": [0.6, 0.6],
                    "radius": 0.05,
                    "hardness": 0.5,
                    "opacity": 1,
                    "erase": False,
                }
            ],
            "offset": [-0.3, -0.2],
            "opacity": 1,
        }
    ],
}


def _photo(quarters: int = 0) -> bytes:
    """Every place has a color of its own."""
    across = Image.linear_gradient("L").rotate(90).resize(SIZE)
    down = Image.linear_gradient("L").resize(SIZE)
    middle = Image.radial_gradient("L").resize(SIZE)
    image = Image.merge("RGB", (across, down, middle))
    image = image.rotate(-90 * quarters, expand=True)
    with BytesIO() as buffer:
        image.save(buffer, format="PNG")
        return buffer.getvalue()


def _export(photo: bytes, edits: dict[str, Any], folder: Path) -> Image.Image:
    target = folder / "export.png"
    arciva_imaging.export_photo(photo, str(target), "PNG", 90, json.dumps(edits))
    return Image.open(BytesIO(target.read_bytes())).convert("RGB")


def _difference(a: Image.Image, b: Image.Image) -> float:
    return max(ImageStat.Stat(ImageChops.difference(a, b.resize(a.size))).mean)


def test_the_corners_change_the_picture(tmp_path: Path) -> None:
    plain = EDITS | {"geometry": GEOMETRY | {"corners": None}}
    straight = _export(_photo(), EDITS, tmp_path)
    assert _difference(straight, _export(_photo(), plain, tmp_path)) > 3
    # The renderer only takes the corners. The lines are there to be changed.
    unknown = EDITS | {"geometry": GEOMETRY | {"guides": None}}
    assert _difference(straight, _export(_photo(), unknown, tmp_path)) == 0


@pytest.mark.parametrize("quarters", [1, 2, 3])
def test_a_turned_photo_shows_the_same(quarters: int, tmp_path: Path) -> None:
    turned = turn_edits({"quick_fix": EDITS}, quarters)
    assert turned is not None
    result = _export(_photo(quarters), turned["quick_fix"], tmp_path)
    expected = _export(_photo(), EDITS, tmp_path).rotate(-90 * quarters, expand=True)
    assert abs(result.width - expected.width) <= 1
    assert _difference(expected, result) < 1


def test_a_part_for_the_zoom_is_that_of_the_export(tmp_path: Path) -> None:
    whole = _export(_photo(), EDITS, tmp_path)
    photo = arciva_imaging.FinishedPhoto(_photo(), json.dumps(EDITS))
    assert photo.size == whole.size
    part = Image.open(BytesIO(photo.region((0.25, 0.5, 0.5, 0.25), whole.width)))
    width, height = whole.size
    left, top = round(width * 0.25), round(height * 0.5)
    expected = whole.crop((left, top, left + part.width, top + part.height))
    assert _difference(expected, part.convert("RGB")) < 2
