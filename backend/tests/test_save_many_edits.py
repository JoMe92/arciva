"""Saving the edits of many photos with one request."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, update

from backend.app import models

from test_image_pipeline import add_photo  # noqa: F401
from test_layers import _photo

BRIGHT = {"exposure": {"exposure": 0.8}}


def _url(project_id):
    return f"/v1/projects/{project_id}/assets/quick-fix:batch"


async def _project_of(TestSessionLocal, asset):
    async with TestSessionLocal() as db:
        return await db.scalar(
            select(models.ProjectAsset.project_id).where(
                models.ProjectAsset.asset_id == asset.id
            )
        )


@pytest.mark.asyncio
async def test_one_bad_photo_does_not_hold_up_the_others(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_photo())
    project_id = await _project_of(TestSessionLocal, asset)
    gone = str(uuid.uuid4())
    response = await client.post(
        _url(project_id),
        json={
            "items": [
                {"asset_id": gone, "adjustments": BRIGHT},
                {"asset_id": str(asset.id), "adjustments": BRIGHT},
            ]
        },
    )
    assert response.status_code == 200, response.text
    answer = response.json()
    assert [entry["asset_id"] for entry in answer["refused"]] == [gone]
    [item] = answer["items"]
    saved = item["metadata_state"]["edits"]["quick_fix"]
    assert saved["exposure"]["exposure"] == 0.8

    # Nothing saved is not the same as the whole project.
    response = await client.post(
        _url(project_id), json={"items": [{"asset_id": gone, "adjustments": BRIGHT}]}
    )
    assert response.json()["items"] == []


@pytest.mark.asyncio
async def test_late_edits_do_not_replace_newer_ones(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_photo())
    project_id = await _project_of(TestSessionLocal, asset)

    async def send(value, age):
        item = {
            "asset_id": str(asset.id),
            "adjustments": {"exposure": {"exposure": value}},
            "age_seconds": age,
        }
        return (await client.post(_url(project_id), json={"items": [item]})).json()

    assert len((await send(0.5, None))["items"]) == 1
    # Sent twice, because the first answer got lost.
    assert len((await send(0.5, 3600))["items"]) == 1
    assert (await send(0.1, 3600))["refused"][0]["asset_id"] == str(asset.id)
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.MetadataState).values(
                updated_at=datetime.now(timezone.utc) - timedelta(hours=2)
            )
        )
        await db.commit()
    assert len((await send(0.1, 3600))["items"]) == 1


@pytest.mark.asyncio
async def test_other_accounts(client, add_photo, TestSessionLocal):  # noqa: F811
    asset = await add_photo(_photo())
    project_id = await _project_of(TestSessionLocal, asset)
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Project, project_id)).user_id = other.id
        await db.commit()
    body = {"items": [{"asset_id": str(asset.id), "adjustments": BRIGHT}]}
    assert (await client.post(_url(project_id), json=body)).status_code == 404


@pytest.mark.asyncio
async def test_page_from_before_an_update_keeps_the_film(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_photo())
    project_id = await _project_of(TestSessionLocal, asset)
    film = {"kind": "color", "black": [0.8, 0.5, 0.3], "white": [0.1, 0.1, 0.1]}

    async def send(adjustments):
        body = {"items": [{"asset_id": str(asset.id), "adjustments": adjustments}]}
        response = await client.post(_url(project_id), json=body)
        assert response.status_code == 200, response.text
        [item] = response.json()["items"]
        return item["metadata_state"]["edits"]["quick_fix"]

    assert (await send({"film": film}))["film"]["kind"] == "color"
    assert (await send(BRIGHT))["film"]["kind"] == "color"
    assert "film" not in await send({**BRIGHT, "film": None})
