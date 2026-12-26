"""Photos that the backup of a phone sent."""

import uuid

import pytest
import pytest_asyncio

from backend.app import models

# The account of `mock_user` in conftest.py.
USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


@pytest_asyncio.fixture
async def photo(TestSessionLocal):
    """A photo of a phone in a project, with everything that a list says about it."""
    async with TestSessionLocal() as db:
        project = models.Project(user_id=USER, title="Phone photos")
        asset = models.Asset(
            user_id=USER,
            original_filename="Screenshot_1.png",
            mime="image/png",
            size_bytes=1,
            format="PNG",
            status=models.AssetStatus.READY,
            sha256=uuid.uuid4().hex * 2,
            source="phone",
            kind="screenshot",
            kind_by="rule",
            placeholder="1QcSHQRnh493V4dIh4eXh1h4kJUI",
        )
        db.add_all([project, asset])
        await db.flush()
        db.add(
            models.ProjectAsset(project_id=project.id, asset_id=asset.id, user_id=USER)
        )
        await db.commit()
        yield asset, project
        await db.delete(asset)
        await db.delete(project)
        await db.commit()


@pytest.mark.asyncio
async def test_lists_say_where_a_photo_comes_from(client, photo):
    asset, project = photo
    listed = (await client.get(f"/v1/projects/{project.id}/assets")).json()
    params = {"project_id": str(project.id)}
    library = (await client.get("/v1/image-hub/assets", params=params)).json()
    for [shown] in (listed, library["assets"]):
        assert shown["source"] == "phone"
        assert shown["kind"] == "screenshot"
        assert shown["placeholder"] == asset.placeholder


@pytest.mark.asyncio
async def test_server_says_what_it_can_do(client):
    answer = await client.get("/v1/features")
    assert answer.status_code == 200
    assert isinstance(answer.json()["features"], list)
