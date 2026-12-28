"""Grain of a film stays gray in a black and white photo."""

import json

import pytest

from backend.app import schemas
from backend.app.services import lookup_tables
from backend.app.services.camera_profiles import PROFILES
from backend.app.services.film_grain import is_black_white
from backend.app.storage import PosixStorage

GRAIN = {"amount": 0.4, "size": "medium", "profile": "neg-portrait-400", "color": 0.3}
GRAY = {"color": {"saturation": -1.0}}
FILM = {"black": [1, 1, 1], "white": [0, 0, 0]}


def _grain(edits: dict) -> tuple[schemas.QuickFixAdjustments, dict]:
    adjustments = schemas.QuickFixAdjustments.model_validate(edits)
    text = lookup_tables.for_renderer(PosixStorage.from_env(), adjustments)
    return adjustments, json.loads(text)


@pytest.mark.parametrize(
    "edits, gray",
    [
        ({}, False),
        ({"color": {"saturation": -0.9}}, False),
        (GRAY, True),
        ({"blackWhite": {"enabled": True}}, True),
        ({"look": {"strength": 1.0, "adjustments": GRAY}}, True),
        ({"look": {"strength": 0.5, "adjustments": GRAY}}, False),
        ({"profile": "fujifilm-acros-ye"}, True),
        ({"profile": "fujifilm-velvia"}, False),
        ({"film": {**FILM, "kind": "bw"}}, True),
        ({"film": {**FILM, "kind": "color"}}, False),
    ],
)
def test_grain_of_a_film_has_no_colors_in_black_and_white(edits, gray):
    adjustments, values = _grain({**edits, "grain": GRAIN})
    assert values["grain"]["color"] == (0.0 if gray else GRAIN["color"])
    # Only for the renderer: what is saved stays.
    assert adjustments.grain.color == GRAIN["color"]


def test_grain_of_a_look_and_simple_grain():
    look = {"strength": 1.0, "adjustments": {**GRAY, "grain": GRAIN}}
    _, values = _grain({"look": look})
    assert values["look"]["adjustments"]["grain"]["color"] == 0.0
    simple = {"amount": 0.4, "size": "coarse"}
    _, values = _grain({**GRAY, "grain": simple})
    assert values["grain"] == simple


def test_knows_all_profiles_without_colors():
    found = {
        name
        for name in PROFILES
        if is_black_white(schemas.QuickFixAdjustments(profile=name))
    }
    words = ("acros", "mono", "black-white", "sepia")
    assert found == {name for name in PROFILES if any(word in name for word in words)}
