"""The tools for tones and colors: keeping them, their limits, and the assistant."""

import json
from io import BytesIO

import pytest
from PIL import Image
from pydantic import ValidationError

from backend.app import schemas
from backend.app.services.agent_tools import check_advanced

from test_image_pipeline import _export, add_photo  # noqa: F401

LOOK = {
    "exposure": {"whites": 0.2, "blacks": -0.3, "brightness": 0.4},
    "levels": {"red": {"black": 0.1, "white": 0.9, "gamma": 1.4}},
    "curves": {"luminance": {"points": [{"x": 0, "y": 0.1}, {"x": 1, "y": 1}]}},
    "pointColors": [{"hue": 20, "saturation": 0.5, "luminance": 0.6, "hueShift": 0.5}],
    "blackWhite": {"enabled": False, "blue": -0.6},
    "colorGrading": {"global": {"hue": 200, "saturation": 0.3}, "blending": 0.8},
    "sharpen": {"amount": 0.5, "masking": 0.7},
    "texture": {"amount": -0.4},
}


def _contains(whole, part) -> bool:
    if isinstance(part, dict):
        return all(key in whole and _contains(whole[key], part[key]) for key in part)
    if isinstance(part, list):
        return len(whole) == len(part) and all(map(_contains, whole, part))
    return whole == part


def test_values_reach_the_renderer_as_they_are():
    given = {
        **LOOK,
        "defringe": {"purple": 0.5},
        "layers": [{"id": "a", "adjustments": LOOK}],
    }
    adjustments = schemas.QuickFixAdjustments.model_validate(given)
    # The export hands over this text, and the database keeps the other one.
    assert _contains(json.loads(adjustments.model_dump_json(exclude_none=True)), given)
    kept = adjustments.model_dump(mode="json", exclude_none=True)
    assert _contains(kept, given)
    assert schemas.QuickFixAdjustments.model_validate(kept) == adjustments


@pytest.mark.parametrize(
    "wrong",
    [
        {"exposure": {"whites": 2}},
        {"levels": {"master": {"gamma": 0}}},
        {"pointColors": [{"hue": 20}]},
        {"pointColors": LOOK["pointColors"] * 9},
        {"colorGrading": {"shadows": {"hue": 400}}},
        {"texture": {"amount": float("nan")}},
        {"defringe": {"green": -1}},
    ],
)
def test_wrong_values_are_refused(wrong):
    with pytest.raises(ValidationError):
        schemas.QuickFixAdjustments.model_validate(wrong)


def test_the_assistant_knows_the_names():
    check_advanced(LOOK)
    with pytest.raises(Exception, match="colorGrading has no 'middle'.*global,"):
        check_advanced({"colorGrading": {"middle": {}}})


@pytest.mark.asyncio
async def test_an_export_has_them(client, add_photo):  # noqa: F811
    red, blue = Image.new("RGB", (300, 200), (200, 60, 60)), (60, 60, 200)
    red.paste(blue, (150, 0, 300, 200))
    with BytesIO() as buffer:
        red.save(buffer, format="JPEG", quality=95, subsampling=0)
        asset = await add_photo(buffer.getvalue())
    project_id = add_photo.project_id
    url = f"/v1/projects/{project_id}/assets/{asset.id}/quick-fix"

    async def export(body):
        response = await client.patch(url, json=body)
        assert response.status_code == 200, response.text
        _, image = await _export(client, project_id, asset)
        return [image.getpixel((x, 100)) for x in (70, 230)]

    left, right = await export({"blackWhite": {"red": 0.8, "blue": -0.8}})
    assert max(left) - min(left) < 6 and max(right) - min(right) < 6
    assert left[0] > right[0] + 60

    only_red = {"hue": 0, "saturation": 0.56, "luminance": 0.51, "saturationShift": -1}
    left, right = await export({"pointColors": [only_red]})
    assert max(left) - min(left) < 40
    assert right[2] - right[0] > 120
