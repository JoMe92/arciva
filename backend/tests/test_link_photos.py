import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app import models

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


@pytest.fixture
def make(TestSessionLocal):
    """A photo in projects with these ratings, added in this order, and a new project."""

    async def _make(*ratings):
        async with TestSessionLocal() as db:
            asset = models.Asset(
                user_id=USER,
                original_filename="photo.jpg",
                mime="image/jpeg",
                size_bytes=5,
                status=models.AssetStatus.READY,
            )
            projects = [models.Project(user_id=USER, title="Link") for _ in ratings]
            target = models.Project(user_id=USER, title="Target")
            db.add_all([asset, target, *projects])
            await db.flush()
            start = datetime.now(timezone.utc) - timedelta(days=9)
            for day, (project, rating) in enumerate(zip(projects, ratings)):
                link = models.ProjectAsset(
                    user_id=USER,
                    project_id=project.id,
                    asset_id=asset.id,
                    added_at=start + timedelta(days=day),
                )
                db.add(link)
                await db.flush()
                db.add(models.MetadataState(link_id=link.id, rating=rating))
            await db.commit()
        return str(asset.id), str(target.id), [str(p.id) for p in projects]

    return _make


async def _link(client, project, *ids, **body):
    response = await client.post(
        f"/v1/projects/{project}/assets:link", json={"asset_ids": ids, **body}
    )
    assert response.status_code == 200, response.text
    data = response.json()
    return data["linked"], data["duplicates"], [i["rating"] for i in data["items"]]


@pytest.mark.asyncio
async def test_new_links_start_clean(client, make, TestSessionLocal):
    photo, target, _ = await make(3, 5)
    other, _, _ = await make()

    assert await _link(client, target, photo, other) == (2, 0, [0, 0])
    assert await _link(client, target, photo, other) == (0, 2, [0, 0])
    async with TestSessionLocal() as db:
        counts = select(models.Asset.id, models.Asset.reference_count)
        rows = {str(id_): count for id_, count in await db.execute(counts)}
    assert (rows[photo], rows[other]) == (3, 1)


@pytest.mark.asyncio
async def test_takes_over_the_latest_project(client, make):
    photo, target, (_, latest) = await make(3, 5)
    other, _, _ = await make()

    linked = await _link(client, target, photo, other, inherit_latest=True)

    assert linked == (2, 0, [5, 0])
    items = (await client.get(f"/v1/projects/{target}/assets")).json()
    sources = {i["id"]: i.get("metadata_source_project_id") for i in items}
    assert sources == {photo: latest, other: None}


@pytest.mark.asyncio
async def test_named_project_comes_first(client, make):
    photo, target, (named, _) = await make(3, 5)
    body = {"inheritance": {photo: named}, "inherit_latest": True}
    assert await _link(client, target, photo, **body) == (1, 0, [3])

    # Also when the photo was in the project before.
    await client.post(
        f"/v1/projects/{target}/assets:remove", json={"asset_ids": [photo]}
    )
    body["inheritance"][photo] = str((await make(1))[2][0])
    assert await _link(client, target, photo, **body) == (1, 0, [0])


@pytest.mark.asyncio
async def test_removed_photo_keeps_its_own_edits(client, make):
    photo, _, (project, _) = await make(3, 5)
    await client.post(
        f"/v1/projects/{project}/assets:remove", json={"asset_ids": [photo]}
    )
    assert await _link(client, project, photo, inherit_latest=True) == (1, 0, [3])
