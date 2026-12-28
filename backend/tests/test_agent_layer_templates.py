"""The assistant uses the templates for layers, and leaves painting to the user."""

import copy
import json

import pytest
import pytest_asyncio
from sqlalchemy import delete

from backend.app import models, schemas
from backend.app.services import layer_templates, object_tools

from test_agent_tools import chat  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401
from test_layer_presets import PRESETS, SKY
from test_object_tools import _with_preview
from test_project_backup import second_account  # noqa: F401
from test_turning import _photo

ACROSS = {"type": "linear", "from": [0.5, 0.0], "to": [0.5, 0.6]}


@pytest_asyncio.fixture(autouse=True)
async def none_before(TestSessionLocal):
    async with TestSessionLocal() as db:
        await db.execute(delete(models.LayerPreset))
        await db.commit()


@pytest_asyncio.fixture
async def opened(chat, client, add_photo):  # noqa: F811
    """An open photo with one edit, the assistant, and what the photo has now."""
    asset = await _with_preview(add_photo, _photo((900, 600)))
    path = f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/quick-fix"
    layer = {"id": "own", "name": "Lighten", "mask": [ACROSS]}
    body = {"exposure": {"exposure": 0.2}, "layers": [layer]}
    saved = await client.patch(path, json=body)
    assert saved.is_success, saved.text
    call = await chat(project_id=str(add_photo.project_id), photo_id=asset.id)

    call.path = path

    async def edits():
        return (await call.details(asset.id))["in_project"]["adjustments"]

    return call, edits


async def _own(client, **values):
    response = await client.post(PRESETS, json={**SKY, **values})
    assert response.status_code == 201, response.text
    return response.json()


def _steps(call):
    return [step.label for step in call.turn.answer.steps]


@pytest.mark.asyncio
async def test_lists_what_each_template_needs(opened, client):
    call, edits = opened
    before = await edits()
    await _own(client, name="Evening")
    said = (await call("layer_template")).splitlines()
    assert "Dodge & Burn | the user paints | layers: Darken, Lighten" in said
    assert "Darken the sky | needs an area" in said
    assert "Evening | applies at once | made by the user" in said
    assert len(said) == len(layer_templates.BUILT_IN) + 1
    assert await edits() == before


@pytest.mark.asyncio
async def test_applies_a_gradient_and_takes_it_back_in_one_step(opened):
    call, edits = opened
    before = await edits()
    with pytest.raises(Exception, match="needs an area"):
        await call("layer_template", name="Darken the sky")
    # Painting is up to the user, also in a template that waits for a gradient.
    stroke = {"points": [0.1, 0.1, 0.9, 0.1], "radius": 0.1}
    brush = [{"type": "brush", "strokes": [stroke]}]
    with pytest.raises(Exception, match="can only have"):
        await call("layer_template", name="Darken the sky", area=brush)
    assert await edits() == before

    said = await call(
        "layer_template", name="darken the sky", area=[ACROSS], names=["Himmel"]
    )
    assert said.startswith("Applied “Himmel” to 1 photo.")
    assert "The mask is red" in said and "paint" not in said
    own, sky = (await edits())["layers"]
    assert own == before["layers"][0]
    assert (sky["name"], sky["preset"]) == ("Himmel", "sky")
    assert sky["mask"][0]["from"] == ACROSS["from"]
    assert sky["adjustments"]["exposure"]["exposure"] == -0.25
    assert "Applied “Himmel” to 1 photo" in _steps(call)
    assert (await call.undo()).kept == 0
    assert await edits() == before


@pytest.mark.asyncio
async def test_a_circle_is_as_soft_as_one_that_is_drawn(opened):
    call, edits = opened
    circle = {"type": "radial", "center": [0.5, 0.5], "radius": [0.2, 0.2]}
    for given, feather in ((circle, 0.8), ({**circle, "feather": 0.3}, 0.3)):
        await call("layer_template", name="Brighten a face", area=[given])
        assert (await edits())["layers"][-1]["mask"][0]["feather"] == feather


@pytest.mark.asyncio
async def test_mutes_all_but_a_found_object(opened, monkeypatch):
    async def find_object(key, preview, points, box=None, part=None):
        return [0.9], [b"\xff" * 128 * 256 + bytes(128 * 256)]

    monkeypatch.setattr(object_tools, "find_object", find_object)
    call, edits = opened
    dog = {"type": "object", "box": [0.2, 0.2, 0.8, 0.8]}
    await call("layer_template", name="Mute the background", area=[dog])
    layer = (await edits())["layers"][-1]
    [part] = layer["mask"]
    assert (part["type"], part["invert"]) == ("image", True)
    assert layer["adjustments"]["color"]["saturation"] == -0.35

    async def find_nothing(*_, **__):
        return [0.5], [bytes(256 * 256)]

    monkeypatch.setattr(object_tools, "find_object", find_nothing)
    before = await edits()
    with pytest.raises(Exception, match="no clear object"):
        await call("layer_template", name="Mute the background", area=[dog])
    assert await edits() == before


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "name, made, next_step",
    [
        ("Dodge & Burn", ["Darken", "Lighten 2"], "Every stroke adds a little"),
        ("Softer skin", ["Softer skin"], "leave out eyes and lips"),
        ("Clearer eyes", ["Clearer eyes"], "colored part of the eyes"),
        ("Bring back highlights", ["Bring back highlights"], "bright places"),
    ],
)
async def test_prepares_what_the_user_paints(opened, name, made, next_step):
    call, edits = opened
    before = await edits()
    with pytest.raises(Exception, match="painted by the user"):
        await call("layer_template", name=name, area=[ACROSS])
    said = await call("layer_template", name=name)
    # Not a word of a change, and no picture that would cost and show nothing new.
    assert said.startswith("Prepared “") and "Applied" not in said
    assert "changes nothing until the user paints" in said and next_step in said
    assert "“Edit” and “Layers”" in said
    # Only these two have their brush as soon as they are chosen.
    at_once = name == "Dodge & Burn"
    assert ("turns the brush on" in said) == at_once
    assert ("press “Brush”" in said) != at_once
    assert ("“Brush” is under “Mask”" in said) != at_once
    assert "The result" not in said
    layers = (await edits())["layers"][1:]
    assert [layer["name"] for layer in layers] == made
    for layer in layers:
        first, *rest = layer["mask"]
        assert (first["type"], first["strokes"]) == ("brush", [])
        assert {part["op"] for part in rest} <= {"intersect"}
    assert (await call.undo()).kept == 0
    assert await edits() == before


@pytest.mark.asyncio
async def test_uses_the_own_templates_of_the_user(opened, client):
    call, edits = opened
    preset = await _own(client, name="Evening")
    with pytest.raises(Exception, match="needs none"):
        await call("layer_template", name="Evening", area=[ACROSS])
    await call("layer_template", name="evening")
    layer = (await edits())["layers"][-1]
    assert (layer["preset"], layer["opacity"]) == (preset["id"], 0.7)
    assert layer["mask"][0]["type"] == "linear"

    # One layer of the group works at once, the other one waits for the brush.
    warm = {"name": "Warm", "adjustments": {"color": {"temperature": 0.1}}}
    glow = {**warm, "name": "Glow", "start": "brush"}
    await _own(client, name="Both", group=[warm, glow])
    said = await call("layer_template", name="Both")
    assert "“Glow” changes nothing until" in said and "The result" in said
    warm, glow = (await edits())["layers"][-2:]
    assert warm["mask"] == [] and glow["mask"][0]["strokes"] == []


@pytest.mark.asyncio
async def test_knows_nothing_of_other_accounts(
    opened, client, second_account  # noqa: F811
):
    call, edits = opened
    before = await edits()
    with second_account():
        await _own(client, name="Secret")
    assert "Secret" not in await call("layer_template")
    with pytest.raises(Exception, match="no such template") as error:
        await call("layer_template", name="Secret")
    assert "“Dodge & Burn”" in str(error.value)
    assert await edits() == before


@pytest.mark.asyncio
async def test_adds_nothing_if_there_is_no_room(opened, client):
    call, edits = opened
    many = [{"id": f"l{n}", "name": f"L{n}"} for n in range(schemas.MAX_LAYERS - 1)]
    assert (await client.patch(call.path, json={"layers": many})).is_success
    with pytest.raises(Exception, match="no room"):
        await call("layer_template", name="Dodge & Burn")
    assert len((await edits())["layers"]) == len(many)


def test_a_background_is_the_opposite_of_what_was_found():
    """Compares each combination of three parts with the opposite, as sets."""
    everything = {0, 1, 2, 3, 4, 5, 6, 7}
    #: Every element is in another combination of the three.
    places = [{n for n in everything if n >> bit & 1} for bit in range(3)]

    def covered(mask):
        found = set()
        for number, part in enumerate(mask):
            here = places[part["at"]]
            here = everything - here if part["invert"] else here
            if not number or part["op"] == "add":
                found = found | here
            elif part["op"] == "subtract":
                found = found - here
            else:
                found = found & here
        return found

    ops = ("add", "subtract", "intersect")
    for second in ops:
        for third in ops:
            for inverted in (False, True):
                mask = [
                    {"at": 0, "op": "add", "invert": False},
                    {"at": 1, "op": second, "invert": inverted},
                    {"at": 2, "op": third, "invert": False},
                ]
                before = copy.deepcopy(mask)
                opposite = layer_templates._all_but(mask)
                assert covered(opposite) == everything - covered(mask), mask
                assert mask == before


def test_the_built_in_ones_are_valid():
    for template in layer_templates.BUILT_IN:
        place = [{**ACROSS, "op": "add", "invert": False}]
        layers = layer_templates.layers_of(template, [], place, [])
        assert layers
        for layer in layers:
            schemas.Layer.model_validate(json.loads(json.dumps(layer)))
