"""Templates for layers, which belong to one account."""

import uuid

import pytest
import pytest_asyncio
from sqlalchemy import delete

from backend.app import models
from backend.app.services import layer_presets

from test_project_backup import second_account  # noqa: F401

PRESETS = "/v1/layer-presets"
GRADIENT = {"type": "linear", "from": [0.5, 0.0], "to": [0.5, 0.6]}
SKY = {
    "name": " Darken sky ",
    "opacity": 0.7,
    "adjustments": {"exposure": {"exposure": -0.5}},
    "start": "linear",
    "mask": [GRADIENT],
    "brush": {"size": 0.1, "hardness": 0.0, "flow": 0.15},
}


@pytest_asyncio.fixture(autouse=True)
async def none_before(TestSessionLocal):
    async with TestSessionLocal() as db:
        await db.execute(delete(models.LayerPreset))
        await db.commit()


async def _add(client, **values):
    response = await client.post(PRESETS, json={**SKY, **values})
    assert response.status_code == 201, response.text
    return response.json()


async def _names(client):
    return [preset["name"] for preset in (await client.get(PRESETS)).json()]


@pytest.mark.asyncio
async def test_templates_are_saved_changed_and_deleted(client):
    sky = await _add(client)
    assert (sky["name"], sky["position"], sky["opacity"]) == ("Darken sky", 0, 0.7)
    assert sky["adjustments"]["exposure"]["exposure"] == -0.5
    assert sky["mask"][0]["from"] == [0.5, 0.0]
    assert sky["brush"] == SKY["brush"]
    assert (await client.get(PRESETS)).json() == [sky]

    url = f"{PRESETS}/{sky['id']}"
    changed = await client.patch(url, json={"name": "Sky", "brush": None})
    assert changed.status_code == 200, changed.text
    expected = {**sky, "name": "Sky"}
    del expected["brush"]
    assert changed.json() == expected
    again = await client.patch(url, json={"opacity": 1, "mask": [], "start": "whole"})
    assert again.json() == {**expected, "opacity": 1, "mask": [], "start": "whole"}
    assert (await client.get(PRESETS)).json() == [again.json()]

    assert (await client.delete(url)).status_code == 204
    assert (await client.get(PRESETS)).json() == []
    assert (await client.delete(url)).status_code == 404


@pytest.mark.asyncio
async def test_nothing_that_was_painted_or_found_is_saved(client):
    stroke = {"points": [0.2, 0.5, 0.3, 0.5], "radius": 0.05}
    drawn = [
        {"type": "brush", "strokes": [stroke]},
        {"type": "image", "image": "0" * 64},
    ]
    preset = await _add(client, mask=[*drawn, GRADIENT])
    assert [part["type"] for part in preset["mask"]] == ["linear"]
    url = f"{PRESETS}/{preset['id']}"
    changed = (await client.patch(url, json={"mask": drawn})).json()
    assert changed["mask"] == []


@pytest.mark.asyncio
async def test_a_template_can_have_several_layers(client):
    layer = {key: value for key, value in SKY.items() if key != "name"}
    drawn = {"type": "image", "image": "0" * 64}
    group = [
        {**layer, "name": "Darken", "mask": [drawn, GRADIENT]},
        {"name": "Lighten", "start": "brush"},
    ]
    preset = await _add(client, group=group)
    assert [entry["name"] for entry in preset["group"]] == ["Darken", "Lighten"]
    assert [part["type"] for part in preset["group"][0]["mask"]] == ["linear"]
    assert "group" not in await _add(client, name="One layer")
    # A new name leaves them as they are.
    url = f"{PRESETS}/{preset['id']}"
    renamed = (await client.patch(url, json={"name": "Light"})).json()
    assert renamed == {**preset, "name": "Light"}
    for wrong in (group[:1], group * 9):
        refused = await client.post(PRESETS, json={**SKY, "name": "x", "group": wrong})
        assert refused.status_code == 422


@pytest.mark.asyncio
async def test_templates_have_an_order(client):
    ids = [(await _add(client, name=name))["id"] for name in "abc"]
    moved = await client.patch(f"{PRESETS}/{ids[2]}", json={"position": 0})
    assert moved.json()["position"] == 0
    assert await _names(client) == ["c", "a", "b"]
    await client.patch(f"{PRESETS}/{ids[2]}", json={"position": 99})
    assert await _names(client) == ["a", "b", "c"]
    await client.delete(f"{PRESETS}/{ids[0]}")
    assert (await _add(client, name="d"))["position"] == 2
    assert await _names(client) == ["b", "c", "d"]


@pytest.mark.asyncio
async def test_a_name_is_there_once(client):
    await _add(client, name="a")
    b = await _add(client, name="b")
    refused = await client.post(PRESETS, json={**SKY, "name": "a"})
    assert refused.status_code == 409
    for change in ({"name": "a"}, {"name": "a", "position": 0}):
        response = await client.patch(f"{PRESETS}/{b['id']}", json=change)
        assert response.status_code == 409, response.text
    assert await _names(client) == ["a", "b"]


@pytest.mark.asyncio
async def test_a_name_counts_in_any_case(client, second_account):  # noqa: F811
    glow = await _add(client, name="Glow")
    other = await _add(client, name="Straße")
    for name in ("glow", "GLOW", "Glo\u00adw"):
        refused = await client.post(PRESETS, json={**SKY, "name": name})
        assert refused.status_code == 409, refused.text
        refused = await client.patch(f"{PRESETS}/{other['id']}", json={"name": name})
        assert refused.status_code == 409, refused.text
    # It can still be written in another way itself.
    renamed = await client.patch(f"{PRESETS}/{glow['id']}", json={"name": "glow"})
    assert renamed.status_code == 200 and renamed.json()["name"] == "glow"
    hidden = await _add(client, name="Lichter zurück\u00adholen")
    assert hidden["name"] == "Lichter zurückholen"
    # Those of another account do not count.
    with second_account():
        await _add(client, name="GLOW")


@pytest.mark.asyncio
async def test_there_is_a_limit(client, monkeypatch):
    monkeypatch.setattr(layer_presets, "MAX_PRESETS", 1)
    await _add(client, name="a")
    refused = await client.post(PRESETS, json={**SKY, "name": "b"})
    assert refused.status_code == 409 and "1 templates" in refused.text


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "values",
    [
        {"name": " "},
        {"name": "x" * 61},
        {"opacity": 2},
        {"start": "sky"},
        {"brush": {"size": -1}},
        {"mask": [{"type": "unknown"}]},
        {"mask": [GRADIENT] * 21},
    ],
)
async def test_wrong_values_are_refused(client, values):
    assert (await client.post(PRESETS, json={**SKY, **values})).status_code == 422


@pytest.mark.asyncio
async def test_other_accounts_see_nothing(client, second_account):  # noqa: F811
    mine = await _add(client)
    with second_account():
        assert (await client.get(PRESETS)).json() == []
        for url in (f"{PRESETS}/{mine['id']}", f"{PRESETS}/{uuid.uuid4()}"):
            assert (await client.patch(url, json={"name": "x"})).status_code == 404
            assert (await client.delete(url)).status_code == 404
        # The same name, and a list of its own.
        theirs = await _add(client)
        assert theirs["position"] == 0
    assert (await client.get(PRESETS)).json() == [mine]
