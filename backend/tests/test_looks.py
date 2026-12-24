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
async def test_looks_of_others_stay_private(client, TestSessionLocal):
    async with TestSessionLocal() as session:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        session.add(other)
        await session.flush()
        look = models.Look(user_id=other.id, name="Private", adjustments={})
        session.add(look)
        await session.commit()
    assert (await client.get("/v1/looks")).json() == []
    assert (await client.delete(f"/v1/looks/{look.id}")).status_code == 404
