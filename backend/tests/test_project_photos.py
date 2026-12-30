import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio

from backend.app import models
from backend.app import photo_date_triggers  # noqa: F401 register before create_all
from backend.app.services.photo_index import index_photo

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


@pytest_asyncio.fixture
async def projects(TestSessionLocal):
    """Two projects with photos of the same names. All were added on different days."""
    ids = []
    async with TestSessionLocal() as db:
        for camera in ("Nikon Z 8", "Leica Q3"):
            project = models.Project(user_id=USER, title="Order")
            db.add(project)
            await db.flush()
            ids.append(str(project.id))
            for day, (name, taken_at) in enumerate(
                (
                    ("b.jpg", datetime(2021, 5, 1)),
                    ("A.jpg", datetime(2022, 5, 1)),
                    ("c.jpg", None),
                    ("a2.jpg", datetime(2022, 5, 1)),
                )
            ):
                photo = models.Asset(
                    user_id=USER,
                    original_filename=name,
                    mime="image/jpeg",
                    size_bytes=1,
                    format="JPEG",
                    status=models.AssetStatus.READY,
                    taken_at=taken_at,
                    metadata_json={"EXIF:Model": camera},
                )
                index_photo(photo)
                db.add(photo)
                await db.flush()
                db.add(
                    models.ProjectAsset(
                        user_id=USER,
                        project_id=project.id,
                        asset_id=photo.id,
                        added_at=datetime.now(timezone.utc) + timedelta(days=day),
                    )
                )
        await db.commit()
    return ids


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("sort", "names"),
    [
        (None, "a2 c A b"),
        ("added", "a2 c A b"),
        ("newest", "c a2 A b"),
        ("oldest", "b A a2 c"),
        ("name", "A a2 b c"),
    ],
)
async def test_order(client, projects, sort, names):
    params = {"sort": sort} if sort else {}
    url = f"/v1/projects/{projects[0]}/assets"
    for limit in (None, 3):
        if limit:
            params["limit"] = limit
        items = (await client.get(url, params=params)).json()
        found = [item["original_filename"][:-4] for item in items]
        assert found == names.split()[:limit]
        if not limit:
            ids = [item["id"] for item in items]
    if sort:
        order = await client.get(f"{url}/order", params={"sort": sort})
        assert order.json() == ids


@pytest.mark.asyncio
async def test_matches_and_facets_of_a_project(client, projects):
    items = (await client.get(f"/v1/projects/{projects[0]}/assets")).json()
    names = {item["id"]: item["original_filename"][:-4] for item in items}

    async def matches(**filters):
        params = {"project_id": projects[0], "filters": json.dumps(filters)}
        ids = (await client.get("/v1/image-hub/matches", params=params)).json()
        return sorted(names[id_] for id_ in ids)

    assert await matches(search="nikon may 2022") == ["A", "a2"]
    assert await matches(cameras=["Nikon Z 8"], search="c.jpg") == ["c"]
    assert await matches(cameras=["Leica Q3"]) == []

    facets = await client.get(
        "/v1/image-hub/facets", params={"project_id": projects[0]}
    )
    assert facets.json()["cameras"] == [{"name": "Nikon Z 8", "asset_count": 4}]

    # Without a capture date the import counts, for the order and for its label.
    undated = next(i for i in items if i["original_filename"] == "c.jpg")
    assert "taken_at" not in undated and undated["created_at"]
