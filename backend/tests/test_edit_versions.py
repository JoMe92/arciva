"""Versions: edits of a photo that are kept under a name."""

import os
import uuid

import pytest
from PIL import Image

from backend.app import models
from backend.app.services import edit_images
from backend.app.storage import PosixStorage

from test_image_pipeline import add_photo  # noqa: F401
from test_layers import _layer, _photo, _png, _upload

MONO = {"color": {"saturation": -1}, "crop": {"rotation": 5}}


def _url(add_photo, asset):  # noqa: F811
    return f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/versions"


async def _save(client, url, name, adjustments):
    return await client.put(url, json={"name": name, "adjustments": adjustments})


@pytest.mark.asyncio
async def test_versions_are_saved_replaced_and_deleted(
    client, add_photo, monkeypatch  # noqa: F811
):
    asset = await add_photo(_photo())
    url = _url(add_photo, asset)
    saved = await _save(client, url, " Mono ", MONO)
    assert saved.status_code == 200, saved.text
    version = saved.json()
    assert version["name"] == "Mono"
    assert version["adjustments"]["color"]["saturation"] == -1
    assert version["adjustments"]["crop"]["rotation"] == 5
    # The photo without edits is a version as well.
    assert (await _save(client, url, "Plain", {})).json()["adjustments"] == {}

    more = {"exposure": {"exposure": 0.5}}
    again = (await _save(client, url, "Mono", more)).json()
    assert again["id"] == version["id"] and "color" not in again["adjustments"]
    listed = (await client.get(url)).json()
    assert {item["name"] for item in listed} == {"Mono", "Plain"}

    # Imported earlier, the router would not know the user of the tests.
    from backend.app.routers import edit_versions

    monkeypatch.setattr(edit_versions, "MAX_VERSIONS", 2)
    assert (await _save(client, url, "Third", MONO)).status_code == 409
    assert (await _save(client, url, "Mono", MONO)).status_code == 200
    assert (await _save(client, url, " ", MONO)).status_code == 422

    assert (await client.delete(f"{url}/{version['id']}")).status_code == 204
    assert (await client.delete(f"{url}/{version['id']}")).status_code == 404
    assert [item["name"] for item in (await client.get(url)).json()] == ["Plain"]


@pytest.mark.asyncio
async def test_versions_turn_with_the_photo(client, add_photo):  # noqa: F811
    asset = await add_photo(_photo())
    url = _url(add_photo, asset)
    rect = {"x": 0.1, "y": 0.2, "width": 0.5, "height": 0.25}
    await _save(client, url, "Cut", {"crop": {"rotation": 0, "rect": rect}})
    turned = await client.post(
        f"/v1/projects/{add_photo.project_id}/assets:turn",
        json={"asset_ids": [str(asset.id)], "quarters": 1},
    )
    assert turned.status_code == 200, turned.text
    [version] = (await client.get(url)).json()
    assert version["adjustments"]["crop"]["rect"] == pytest.approx(
        {"x": 0.55, "y": 0.1, "width": 0.25, "height": 0.5}
    )


@pytest.mark.asyncio
async def test_images_of_versions_are_kept(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_photo())
    url = _url(add_photo, asset)
    storage = PosixStorage.from_env()
    data = _png(Image.new("L", (8, 8), 200))
    image = (await _upload(client, asset, data)).json()["name"]
    layers = [_layer({"type": "image", "image": image})]
    version = (await _save(client, url, "Sky", {"layers": layers})).json()
    os.utime(storage.edit_images(asset.id) / f"{image}.png", (0, 0))
    async with TestSessionLocal() as db:
        assert await edit_images.delete_unused(db, storage) == 0
    await client.delete(f"{url}/{version['id']}")
    async with TestSessionLocal() as db:
        assert await edit_images.delete_unused(db, storage) == 1

    lost = [_layer({"type": "image", "image": "0" * 64})]
    assert (await _save(client, url, "Lost", {"layers": lost})).status_code == 422


@pytest.mark.asyncio
async def test_versions_of_others_stay_private(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset, own = await add_photo(_photo()), await add_photo(_photo())
    url = _url(add_photo, asset)
    version = (await _save(client, url, "Mono", MONO)).json()
    # A version is only reachable through its own photo.
    assert (
        await client.delete(f"{_url(add_photo, own)}/{version['id']}")
    ).status_code == 404

    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Asset, asset.id)).user_id = other.id
        link = await db.scalar(
            models.ProjectAsset.__table__.update()
            .where(models.ProjectAsset.asset_id == asset.id)
            .values(user_id=other.id)
            .returning(models.ProjectAsset.id)
        )
        assert link
        await db.commit()
    assert (await client.get(url)).status_code == 404
    assert (await _save(client, url, "Mine", MONO)).status_code == 404
    assert (await client.delete(f"{url}/{version['id']}")).status_code == 404
