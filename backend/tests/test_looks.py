import json
import uuid
from io import BytesIO

import arciva_imaging
import numpy as np
import pytest
from PIL import Image
from pydantic import ValidationError

from backend.app import models, schemas
from backend.app.services import lookup_tables, looks
from backend.app.storage import PosixStorage

from test_project_backup import second_account  # noqa: F401


@pytest.mark.asyncio
async def test_looks_are_saved_replaced_and_deleted(client):
    edits = {
        "color": {"temperature": 0.4, "tint": 0},
        "crop": {"rotation": 5},
        "geometry": {"vertical": 0.2},
        "distortion": {"k1": 0.1},
    }
    first = await client.put(
        "/v1/looks", json={"name": " Evening ", "adjustments": edits}
    )
    assert first.status_code == 200
    look = first.json()
    assert look["name"] == "Evening"
    color = {"temperature": 0.4, "tint": 0, "saturation": 0, "vibrance": 0}
    assert look["adjustments"] == {"color": color}

    edits["color"]["temperature"] = 0.1
    second = await client.put(
        "/v1/looks", json={"name": "Evening", "adjustments": edits}
    )
    assert second.json()["id"] == look["id"]
    listed = (await client.get("/v1/looks")).json()
    assert [item["adjustments"]["color"]["temperature"] for item in listed] == [0.1]

    assert (await client.delete(f"/v1/looks/{look['id']}")).status_code == 204
    assert (await client.get("/v1/looks")).json() == []
    assert (await client.delete(f"/v1/looks/{look['id']}")).status_code == 404


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {"name": " ", "adjustments": {"clarity": {"amount": 0.2}}},
        {"name": "Only a crop", "adjustments": {"crop": {"rotation": 5}}},
    ],
)
async def test_looks_need_a_name_and_an_edit(client, body):
    assert (await client.put("/v1/looks", json=body)).status_code == 422


@pytest.mark.asyncio
async def test_looks_have_groups_and_can_be_changed(client):
    edits = {"clarity": {"amount": 0.2}}
    body = {"name": "Crisp", "adjustments": edits}
    look = (await client.put("/v1/looks", json=body)).json()
    assert look["category"] == ""
    url = f"/v1/looks/{look['id']}"
    changed = await client.patch(url, json={"name": " Clear ", "category": " Travel "})
    assert changed.status_code == 200, changed.text
    assert changed.json() == {**look, "name": "Clear", "category": "Travel"}

    # An earlier page replaces the values and does not know the group.
    body = {"name": "Clear", "adjustments": {"clarity": {"amount": 0.5}}}
    replaced = (await client.put("/v1/looks", json=body)).json()
    assert (replaced["id"], replaced["category"]) == (look["id"], "Travel")
    new = {"adjustments": {**edits, "crop": {"rotation": 5}}, "category": ""}
    again = (await client.patch(url, json=new)).json()
    assert again == {**look, "name": "Clear"}

    other = {"name": "Other", "category": "Film", "adjustments": edits}
    assert (await client.put("/v1/looks", json=other)).json()["category"] == "Film"
    assert (await client.patch(url, json={"name": "Other"})).status_code == 409
    for wrong in (
        {"name": " "},
        {"category": "x" * 41},
        {"adjustments": {"crop": {"rotation": 5}}},
    ):
        assert (await client.patch(url, json=wrong)).status_code == 422
    names = {item["name"]: item for item in (await client.get("/v1/looks")).json()}
    assert names["Clear"] == again
    for item in names.values():
        await client.delete(f"/v1/looks/{item['id']}")


@pytest.mark.asyncio
async def test_looks_of_others_stay_private(client, TestSessionLocal):
    async with TestSessionLocal() as session:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        session.add(other)
        await session.flush()
        look = models.Look(user_id=other.id, name="Private", adjustments={})
        session.add(look)
        await session.commit()
    assert (await client.get("/v1/looks")).json() == []
    url = f"/v1/looks/{look.id}"
    assert (await client.patch(url, json={"name": "Mine"})).status_code == 404
    assert (await client.delete(url)).status_code == 404


def _shown(adjustments: dict, folder) -> np.ndarray:
    """The colors of a small picture with these edits, as an export shows them."""
    colors = np.random.default_rng(3).integers(0, 256, (40, 60, 3), dtype=np.uint8)
    source, target = BytesIO(), folder / "shown.png"
    Image.fromarray(colors).resize((240, 160)).save(source, "PNG")
    edits = schemas.QuickFixAdjustments.model_validate(adjustments)
    arciva_imaging.export_photo(
        source.getvalue(),
        target,
        "PNG",
        adjustments=lookup_tables.for_renderer(PosixStorage.from_env(), edits),
    )
    return np.asarray(Image.open(target).convert("RGB")).astype(int)


LIGHT = {"exposure": {"exposure": 0.4, "contrast": 1.1}}
COLORS = {"color": {"temperature": -0.3, "saturation": 0.2}}
CLEAR = {"clarity": {"amount": 0.3}}
EVENING = {
    "exposure": {"exposure": -0.5, "contrast": 1.2},
    "colorGrading": {"shadows": {"hue": 210, "saturation": 0.4}},
}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("own", "look", "strength", "most"),
    [
        (LIGHT, EVENING, 1.0, 1.0),
        (LIGHT, EVENING, 0.4, 1.0),
        ({**LIGHT, **COLORS}, EVENING, 0.7, 1.0),
        ({}, EVENING, 0.5, 1.0),
        (COLORS, {"blackWhite": {"enabled": True, "red": 0.4}}, 0.8, 1.0),
        # Without any other value, black and white still takes the colors away.
        (LIGHT, {"blackWhite": {"enabled": True}}, 0.6, 1.0),
        (COLORS, {"blackWhite": {"enabled": True}}, 1, 1.0),
        ({**LIGHT, "vignette": {"amount": -0.5}}, {"vignette": {"amount": 0.5}}, 1, 0),
        ({}, {"vignette": {"amount": -0.6}}, 0.5, 0.05),
        # Clarity cannot be in the table and comes earlier. Noise is its hardest case:
        # real photos differ by 2.5 at most.
        ({**LIGHT, "clarity": {"amount": 0.2}}, {**EVENING, **CLEAR}, 0.7, 6.0),
    ],
)
async def test_a_look_over_another_one_is_what_the_photo_shows(
    client, tmp_path, own, look, strength, most
):
    over = {"id": "evening", "strength": strength, "adjustments": look}
    body = {"name": "Both", "adjustments": own, "over": over}
    saved = await client.put("/v1/looks", json=body)
    assert saved.status_code == 200, saved.text
    saved = saved.json()
    assert set(saved["own"]) == set(own)
    before = _shown({**own, "look": over}, tmp_path)
    after = _shown({"look": {"adjustments": saved["adjustments"]}}, tmp_path)
    assert np.abs(before - after).mean() <= most
    # The values of the photo can still be told from those of the look.
    for name in set(own) - {"clarity"}:
        assert saved["adjustments"][name] == saved["own"][name]
    await client.delete(f"/v1/looks/{saved['id']}")


@pytest.mark.parametrize("name", sorted(looks.STEP_VALUES))
def test_only_values_without_an_effect_are_left_out(tmp_path, name):
    try:
        step = schemas.LookStepAdjustments.model_validate({name: {}})
    except ValidationError:
        pytest.skip("has no values of its own")
    used = {name: json.loads(step.model_dump_json(include={name}))[name]}
    if not looks.full(used):
        change = np.abs(_shown(used, tmp_path) - _shown({}, tmp_path))
        # One step is only rounding.
        assert change.max() <= 1


@pytest.mark.asyncio
async def test_the_table_of_a_look_belongs_to_its_user(
    client, second_account  # noqa: F811
):
    over = {"strength": 0.8, "adjustments": EVENING}
    body = {"name": "Mine", "adjustments": LIGHT, "over": over}
    look = (await client.put("/v1/looks", json=body)).json()
    lut = look["adjustments"]["lut"]
    assert lut["name"] == "Mine"
    content = f"/v1/lookup-tables/content/{lut['externalId']}"
    assert (await client.get(content)).status_code == 200
    # The list only has tables that somebody made on purpose.
    listed = (await client.get("/v1/lookup-tables")).json()
    assert lut["externalId"] not in {table["content"] for table in listed}
    with second_account():
        assert (await client.get(content)).status_code == 404

    # Changed with a photo whose own values and look follow each other anyway.
    url = f"/v1/looks/{look['id']}"
    over = {"strength": 1, "adjustments": {"colorGrading": EVENING["colorGrading"]}}
    changed = (
        await client.patch(url, json={"adjustments": LIGHT, "over": over})
    ).json()
    assert set(changed["adjustments"]) == {"exposure", "colorGrading"}
    # No strength, no look.
    over["strength"] = 0
    changed = (
        await client.patch(url, json={"adjustments": LIGHT, "over": over})
    ).json()
    assert set(changed["adjustments"]) == {"exposure"}
    # A table that is gone.
    lost = {"strength": 1, "adjustments": {"lut": {"externalId": "0" * 64}}}
    body = {"adjustments": {**LIGHT, "lut": lut}, "over": lost}
    failed = await client.patch(url, json=body)
    assert failed.status_code == 422 and "gone" in failed.json()["detail"]
    await client.delete(url)
