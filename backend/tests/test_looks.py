import uuid

import pytest

from backend.app import models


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
