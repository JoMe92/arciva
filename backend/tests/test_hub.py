import pytest
import pytest_asyncio
from sqlalchemy import select, update
import time
import uuid
import json
from datetime import datetime
from backend.app import models
from backend.app.services.pairing import pair_photos


@pytest.mark.asyncio
async def test_list_hub_assets_basic(client, TestSessionLocal):
    # Setup: Create User, Project, Asset, Link
    async with TestSessionLocal() as session:
        user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
        project = models.Project(
            id=uuid.uuid4(),
            user_id=user_id,
            title="Hub Test Project",
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow(),
        )
        session.add(project)
        asset = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename="test_hub.jpg",
            mime="image/jpeg",
            size_bytes=1000,
            status=models.AssetStatus.READY,
            created_at=datetime.utcnow(),
            width=800,
            height=600,
        )
        session.add(asset)

        link = models.ProjectAsset(
            id=uuid.uuid4(),
            user_id=user_id,
            project_id=project.id,
            asset_id=asset.id,
            added_at=datetime.utcnow(),
        )
        session.add(link)
        await session.commit()
    # Test - Filter by project to ensure isolation
    response = await client.get(f"/v1/image-hub/assets?project_id={project.id}")
    assert response.status_code == 200
    data = response.json()
    assert len(data["assets"]) >= 1
    # Check if our asset is in the list
    asset_ids = [a["asset_id"] for a in data["assets"]]
    assert str(asset.id) in asset_ids
    # Check schema field presence
    assert data["assets"][0]["projects"][0]["title"] == "Hub Test Project"


@pytest.mark.asyncio
async def test_list_hub_assets_filtering(client, TestSessionLocal):
    async with TestSessionLocal() as session:
        user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
        project1 = models.Project(id=uuid.uuid4(), user_id=user_id, title="P1")
        project2 = models.Project(id=uuid.uuid4(), user_id=user_id, title="P2")
        session.add_all([project1, project2])

        asset1 = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename="a1.jpg",
            status=models.AssetStatus.READY,
            mime="image/jpeg",
            size_bytes=100,
        )
        asset2 = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename="a2.jpg",
            status=models.AssetStatus.READY,
            mime="image/jpeg",
            size_bytes=100,
        )
        session.add_all([asset1, asset2])

        link1 = models.ProjectAsset(
            project_id=project1.id, asset_id=asset1.id, user_id=user_id
        )
        link2 = models.ProjectAsset(
            project_id=project2.id, asset_id=asset2.id, user_id=user_id
        )
        session.add_all([link1, link2])
        await session.flush()

        # Add metadata for filtering
        meta1 = models.MetadataState(link_id=link1.id, rating=5, color_label="Red")
        session.add(meta1)

        await session.commit()
        p1_id = str(project1.id)

    # Filter by Project
    r = await client.get(f"/v1/image-hub/assets?project_id={p1_id}")
    assert r.status_code == 200
    data = r.json()
    # Should have at least our asset
    asset_ids = [a["asset_id"] for a in data["assets"]]
    assert str(asset1.id) in asset_ids

    # Filter by Rating
    filter_bad = json.dumps({"ratings": [5]})
    r = await client.get(f"/v1/image-hub/assets?filters={filter_bad}")
    data = r.json()
    # Photos of other tests may have five suggested stars.
    ratings = {a["asset_id"]: a["rating"] for a in data["assets"]}
    assert ratings[str(asset1.id)] == 5
    assert str(asset2.id) not in ratings

    # Both should match if logic was >= 1? No, asset2 has no rating (0)
    filter_none = json.dumps({"ratings": [1]})
    r = await client.get(f"/v1/image-hub/assets?filters={filter_none}")
    data = r.json()
    # Only asset1 (rating 5) >= 1. Asset2 is 0.
    asset_ids = [a["asset_id"] for a in data["assets"]]
    assert str(asset1.id) in asset_ids
    assert str(asset2.id) not in asset_ids

    # Filter by Label
    filter_label = json.dumps({"labels": ["Red"]})
    r = await client.get(f"/v1/image-hub/assets?filters={filter_label}")
    data = r.json()
    labels = {a["asset_id"]: a["label"] for a in data["assets"]}
    assert labels[str(asset1.id)] == "Red"
    assert set(labels.values()) == {"Red"}


@pytest.mark.asyncio
async def test_list_hub_date_buckets(client, TestSessionLocal):
    # Setup test data with different dates
    async with TestSessionLocal() as session:
        user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
        proj = models.Project(id=uuid.uuid4(), user_id=user_id, title="Date Proj")
        session.add(proj)

        # Year 2023
        d1 = datetime(2023, 5, 10)
        a1 = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename="2023.jpg",
            status=models.AssetStatus.READY,
            taken_at=d1,
            created_at=d1,
            mime="image/jpeg",
            size_bytes=100,
        )
        l1 = models.ProjectAsset(project_id=proj.id, asset_id=a1.id, user_id=user_id)

        # Year 2024
        d2 = datetime(2024, 1, 15)
        a2 = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename="2024.jpg",
            status=models.AssetStatus.READY,
            taken_at=d2,
            created_at=d2,
            mime="image/jpeg",
            size_bytes=100,
        )
        l2 = models.ProjectAsset(project_id=proj.id, asset_id=a2.id, user_id=user_id)

        session.add_all([proj, a1, a2, l1, l2])
        await session.commit()

    # Query Buckets (Year level)
    r = await client.get("/v1/image-hub/assets?mode=date&limit=0")
    assert r.status_code == 200
    data = r.json()
    buckets = data["buckets"]
    years = [b["year"] for b in buckets]
    assert 2023 in years
    assert 2024 in years

    # Drill down to 2024 (Month level)
    r = await client.get("/v1/image-hub/assets?mode=date&year=2024&limit=0")
    data = r.json()
    buckets = data["buckets"]
    months = [b["month"] for b in buckets]
    assert 1 in months  # January


@pytest.mark.asyncio
async def test_hub_pagination_distinct_ids(client, TestSessionLocal):
    """Test that pagination works on distinct Asset IDs, avoiding duplicates
    when assets belong to multiple projects."""
    unique_marker = str(uuid.uuid4())

    async with TestSessionLocal() as session:
        user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")

        # Create 2 projects
        p1 = models.Project(id=uuid.uuid4(), user_id=user_id, title="P1")
        p2 = models.Project(id=uuid.uuid4(), user_id=user_id, title="P2")
        session.add_all([p1, p2])
        await session.flush()

        # Create 5 assets, link all to BOTH projects
        assets = []
        for i in range(5):
            a = models.Asset(
                id=uuid.uuid4(),
                user_id=user_id,
                # Use unique name for isolation
                original_filename=f"pagetest_{unique_marker}_{i}.jpg",
                status=models.AssetStatus.READY,
                mime="image/jpeg",
                size_bytes=100,
            )
            assets.append(a)
            session.add(a)
            await session.flush()

            # Link to P1 and P2
            l1 = models.ProjectAsset(project_id=p1.id, asset_id=a.id, user_id=user_id)
            l2 = models.ProjectAsset(project_id=p2.id, asset_id=a.id, user_id=user_id)
            session.add_all([l1, l2])

        await session.commit()

    # Request with search filter to isolate our assets
    filters = json.dumps({"search": f"pagetest_{unique_marker}"})

    # Page size 3
    r = await client.get(f"/v1/image-hub/assets?limit=3&filters={filters}")
    assert r.status_code == 200
    data = r.json()

    assert len(data["assets"]) == 3
    ids = [a["asset_id"] for a in data["assets"]]
    assert len(set(ids)) == 3

    # Next page
    cursor = data["next_cursor"]
    assert cursor is not None

    r2 = await client.get(
        f"/v1/image-hub/assets?limit=3&cursor={cursor}&filters={filters}"
    )
    data2 = r2.json()

    # Should get remaining 2
    assert len(data2["assets"]) == 2
    ids2 = [a["asset_id"] for a in data2["assets"]]

    assert set(ids).isdisjoint(set(ids2))


@pytest.mark.asyncio
async def test_hub_bucket_filtering(client, TestSessionLocal):
    """Test that filters are correctly applied to date buckets."""
    unique_marker = str(uuid.uuid4())

    async with TestSessionLocal() as session:
        user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
        p1 = models.Project(id=uuid.uuid4(), user_id=user_id, title="P1")
        session.add(p1)

        # Asset 1: 2025-01-01, Rating 5
        a1 = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename=f"bucktest_{unique_marker}_1.jpg",
            status=models.AssetStatus.READY,
            mime="image/jpeg",
            size_bytes=100,
            taken_at=datetime(2025, 1, 1),
        )
        l1 = models.ProjectAsset(project_id=p1.id, asset_id=a1.id, user_id=user_id)
        session.add_all([a1, l1])
        await session.flush()

        m1 = models.MetadataState(link_id=l1.id, rating=5)
        session.add(m1)

        # Asset 2: 2025-01-01, Rating 1
        a2 = models.Asset(
            id=uuid.uuid4(),
            user_id=user_id,
            original_filename=f"bucktest_{unique_marker}_2.jpg",
            status=models.AssetStatus.READY,
            mime="image/jpeg",
            size_bytes=100,
            taken_at=datetime(2025, 1, 1),
        )
        l2 = models.ProjectAsset(project_id=p1.id, asset_id=a2.id, user_id=user_id)
        session.add_all([a2, l2])
        await session.flush()

        m2 = models.MetadataState(link_id=l2.id, rating=1)
        session.add(m2)

        await session.commit()

    import json

    # 1. Filter by Rating >= 5 AND Search unique name
    filters = json.dumps({"ratings": [5], "search": f"bucktest_{unique_marker}"})

    r = await client.get(f"/v1/image-hub/assets?mode=date&limit=0&filters={filters}")
    data = r.json()
    buckets = data["buckets"]

    # Should see 1 asset in 2025 bucket
    b2025 = next((b for b in buckets if b["year"] == 2025), None)
    assert b2025 is not None
    assert b2025["asset_count"] == 1

    # 2. Filter Search only (Rating ignored/all). Should see 2 assets.
    filters2 = json.dumps({"search": f"bucktest_{unique_marker}"})
    r2 = await client.get(f"/v1/image-hub/assets?mode=date&limit=0&filters={filters2}")
    data2 = r2.json()
    buckets2 = data2["buckets"]

    b2025_2 = next((b for b in buckets2 if b["year"] == 2025), None)
    assert b2025_2 is not None
    assert b2025_2["asset_count"] == 2


@pytest.mark.asyncio
async def test_list_hub_projects(client, app, TestSessionLocal):
    # Setup: Create UNIQUE User for this test to avoid collision with
    # other tests in session DB
    from backend.app.security import get_current_user

    unique_user_id = uuid.uuid4()

    # Override the dependency for this test
    async def override_get_current_user():
        return models.User(
            id=unique_user_id,
            email=f"test_{unique_user_id}@example.com",
            password_hash="mock",
        )

    app.dependency_overrides[get_current_user] = override_get_current_user

    try:
        async with TestSessionLocal() as session:
            # Create user in DB (optional if not enforcing FK strictly,
            # but good practice)
            # Models usually enforce FK to users table
            u = models.User(
                id=unique_user_id,
                email=f"test_{unique_user_id}@example.com",
                password_hash="mock",
            )
            session.add(u)
            await session.flush()

            # Proj 1: 2 assets
            p1 = models.Project(
                id=uuid.uuid4(), user_id=unique_user_id, title="Hub Project 1"
            )
            session.add(p1)

            # Proj 2: 1 asset, updated later
            p2 = models.Project(
                id=uuid.uuid4(), user_id=unique_user_id, title="Hub Project 2"
            )
            session.add(p2)

            # Proj 3: 0 assets (should not show up)
            p3 = models.Project(
                id=uuid.uuid4(), user_id=unique_user_id, title="Empty Project"
            )
            session.add(p3)

            # Assets
            a1 = models.Asset(
                id=uuid.uuid4(),
                user_id=unique_user_id,
                mime="image/jpeg",
                status=models.AssetStatus.READY,
                size_bytes=100,
                original_filename="a1",
            )
            a2 = models.Asset(
                id=uuid.uuid4(),
                user_id=unique_user_id,
                mime="image/jpeg",
                status=models.AssetStatus.READY,
                size_bytes=100,
                original_filename="a2",
            )
            a3 = models.Asset(
                id=uuid.uuid4(),
                user_id=unique_user_id,
                mime="image/jpeg",
                status=models.AssetStatus.READY,
                size_bytes=100,
                original_filename="a3",
            )

            session.add_all([a1, a2, a3])
            await session.flush()

            # Links
            # P1 linked at T-100 and T-50
            t1 = datetime(2025, 1, 1, 10, 0, 0)  # P1 link 1
            t2 = datetime(2025, 1, 1, 12, 0, 0)  # P1 link 2

            # P2 linked at T-10 (Most recent)
            t3 = datetime(2025, 1, 2, 10, 0, 0)  # P2 link 1

            l1 = models.ProjectAsset(
                project_id=p1.id,
                asset_id=a1.id,
                user_id=unique_user_id,
                added_at=t1,
            )
            l2 = models.ProjectAsset(
                project_id=p1.id,
                asset_id=a2.id,
                user_id=unique_user_id,
                added_at=t2,
            )
            l3 = models.ProjectAsset(
                project_id=p2.id,
                asset_id=a3.id,
                user_id=unique_user_id,
                added_at=t3,
            )

            session.add_all([l1, l2, l3])
            await session.commit()

            p1_id = str(p1.id)
            p2_id = str(p2.id)

        # Test
        response = await client.get("/v1/image-hub/projects")
        assert response.status_code == 200, response.text
        data = response.json()
        projects = data["projects"]

        # Needs to match frontend schema
        # expect P2 first (latest), then P1. P3 should not be there.
        # Check lengths strictly now that we have isolation
        assert len(projects) == 2
        assert projects[0]["project_id"] == p2_id
        assert projects[0]["asset_count"] == 1

        assert projects[1]["project_id"] == p1_id
        assert projects[1]["asset_count"] == 2

        # Test Search
        response = await client.get("/v1/image-hub/projects?query=Project 1")
        data = response.json()
        assert len(data["projects"]) == 1
        assert data["projects"][0]["project_id"] == p1_id
    finally:
        # Restore dependency
        # Removing the key restores the original dependency if it was in the
        # map, or we assume clean slate. But app is session scoped, so we
        # must clean up.
        if get_current_user in app.dependency_overrides:
            del app.dependency_overrides[get_current_user]


@pytest_asyncio.fixture
async def library(app, TestSessionLocal):
    """A user with their own photos, so other tests do not affect counts."""
    from backend.app.security import get_current_user

    user_id = uuid.uuid4()
    async with TestSessionLocal() as session:
        user = models.User(
            id=user_id, email=f"{user_id}@example.com", password_hash="mock"
        )
        session.add(user)
        await session.commit()
    app.dependency_overrides[get_current_user] = lambda: user

    async def add(name, taken_at, projects=(), fmt="JPEG"):
        async with TestSessionLocal() as session:
            asset = models.Asset(
                id=uuid.uuid4(),
                user_id=user_id,
                original_filename=name,
                format=fmt,
                mime="image/jpeg",
                size_bytes=1,
                status=models.AssetStatus.READY,
                taken_at=taken_at,
            )
            session.add(asset)
            for project_id in projects:
                session.add(
                    models.ProjectAsset(
                        project_id=uuid.UUID(project_id),
                        asset_id=asset.id,
                        user_id=user_id,
                    )
                )
            await session.commit()
            await pair_photos(session, [asset.id])
            return asset.id

    yield add
    del app.dependency_overrides[get_current_user]


async def _names(client, **params):
    if "filters" in params:
        params["filters"] = json.dumps(params["filters"])
    response = await client.get("/v1/image-hub/assets", params=params)
    assert response.status_code == 200, response.text
    page = response.json()
    names = [asset["original_filename"] for asset in page["assets"]]
    return names, page["total"]


@pytest.mark.asyncio
async def test_library_shows_all_photos(client, library):
    async def project(title):
        response = await client.post("/v1/projects", json={"title": title})
        return response.json()["id"]

    wedding, best = await project("Wedding 100%"), await project("Best")
    await library("old.jpg", datetime(2023, 5, 10), [wedding])
    await library("both.jpg", datetime(2024, 6, 1), [wedding, best])
    await library("single.arw", datetime(2024, 8, 31, 18), fmt="RAW")
    await client.patch(f"/v1/projects/{wedding}", json={"archived": True})

    everything = ["single.arw", "both.jpg", "old.jpg"]
    assert await _names(client, mode="all") == (everything, 3)
    assert await _names(client, mode="all", limit=2) == (everything[:2], 3)
    assert await _names(client, mode="all", limit=2, cursor="2") == (["old.jpg"], 3)
    assert await _names(client, mode="date", year=2024) == (everything[:2], 2)
    assert await _names(client, project_id=best) == (["both.jpg"], 1)

    for filters, expected in (
        ({"types": ["RAW"]}, ["single.arw"]),
        ({"types": ["JPEG"]}, ["both.jpg", "old.jpg"]),
        ({"search": "wedding"}, ["both.jpg", "old.jpg"]),
        ({"search": "100%"}, ["both.jpg", "old.jpg"]),
        ({"search": "%"}, ["both.jpg", "old.jpg"]),
        ({"search": "single"}, ["single.arw"]),
        ({"dateFrom": "2024-06-01", "dateTo": "2024-08-31"}, everything[:2]),
    ):
        names, total = await _names(client, mode="all", filters=filters)
        assert (names, total) == (expected, len(expected)), filters


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "filters",
    [
        "{",
        "[]",
        "[" * 20_000,
        '{"dateTo": "soon"}',
        '{"dateTo": "9999-12-31"}',
        '{"dateFrom": 5}',
        '{"cameras": 5}',
        '{"lenses": [{}]}',
        '{"cameras": ["a\\u0000"]}',
        '{"search": "a\\u0000"}',
        '{"search": {"a": 1}}',
        '{"types": [[]]}',
        '{"things": [5]}',
        '{"subjects": "me"}',
        '{"ids": [1]}',
        '{"ratings": "many"}',
        '{"ratings": [99999999999999999999]}',
        '{"labels": ["Pink"]}',
        '{"only": ["picked"]}',
        '{"origin": {}}',
        '{"area": 5}',
    ],
)
async def test_invalid_filters_are_rejected(client, filters):
    response = await client.get("/v1/image-hub/assets", params={"filters": filters})
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_library_reports_pairs(client, library, TestSessionLocal):
    response = await client.post("/v1/projects", json={"title": "Pairs"})
    project_id = response.json()["id"]
    day = datetime(2024, 6, 1)
    jpeg = await library("shot.jpg", day, [project_id])
    raw = await library("shot.arw", day, [project_id], fmt="RAW")
    await library("other.jpg", day, [project_id])
    async with TestSessionLocal() as session:
        pair = await session.scalar(
            select(models.ProjectAssetPair).where(
                models.ProjectAssetPair.project_id == uuid.UUID(project_id)
            )
        )
        assert (pair.jpeg_asset_id, pair.raw_asset_id) == (jpeg, raw)
    await client.put("/v1/settings/pairs", json={"stack_pairs": True})

    for params in ({"mode": "all"}, {"project_id": project_id}):
        response = await client.get("/v1/image-hub/assets", params=params)
        pairs = {
            asset["original_filename"]: (asset["is_paired"], asset.get("pair_id"))
            for asset in response.json()["assets"]
        }
        assert pairs == {
            "shot.jpg": (True, str(pair.id)),
            "shot.arw": (True, str(pair.id)),
            "other.jpg": (False, None),
        }


async def _pairs(client) -> dict[str, str | None]:
    response = await client.get("/v1/image-hub/assets", params={"mode": "all"})
    return {
        asset["original_filename"]: asset.get("pair_id")
        for asset in response.json()["assets"]
    }


@pytest.mark.asyncio
async def test_pairs_without_a_project(client, library):
    day, later = datetime(2025, 7, 1, 12), datetime(2025, 8, 1, 12)
    await library("DSCF0001.JPG", day)
    raw = await library("DSCF0001.RAF", day, fmt="RAW")
    # The camera started to count again.
    await library("DSCF0002.JPG", day)
    await library("DSCF0002.RAF", later, fmt="RAW")
    # Nobody knows which of the two belongs to the RAW file.
    await library("DSCF0003.JPG", day)
    await library("dscf0003.jpeg", day)
    await library("DSCF0003.RAF", day, fmt="RAW")
    await library("DSCF0004.JPG", None)
    await library("DSCF0004.RAF", None, fmt="RAW")

    assert set((await _pairs(client)).values()) == {None}
    await client.put("/v1/settings/pairs", json={"stack_pairs": True})
    pairs = {name: pair for name, pair in (await _pairs(client)).items() if pair}
    assert pairs == {"DSCF0001.JPG": str(raw), "DSCF0001.RAF": str(raw)}


@pytest.mark.asyncio
async def test_changes_apply_to_both_files_without_a_project(client, library):
    day = datetime(2025, 7, 1, 12)
    jpeg = await library("a.jpg", day)
    raw = await library("a.raf", day, fmt="RAW")
    await library("b.jpg", day)
    await client.put("/v1/settings/pairs", json={"stack_pairs": True})
    response = await client.post(
        "/v1/image-hub/assets:date",
        json={"asset_ids": [str(jpeg)], "taken_at": "2024-01-02T03:04:05"},
    )
    assert {photo["asset_id"] for photo in response.json()} == {str(jpeg), str(raw)}
    assert (await _pairs(client))["a.jpg"] == str(raw)


@pytest.mark.asyncio
async def test_pairs_across_pages(client, library):
    day = datetime(2025, 7, 1, 12)
    await library("a.jpg", day)
    raw = await library("a.raf", day, fmt="RAW")
    await client.put("/v1/settings/pairs", json={"stack_pairs": True})
    for cursor in ("0", "1"):
        response = await client.get(
            "/v1/image-hub/assets",
            params={"mode": "all", "limit": 1, "cursor": cursor},
        )
        (asset,) = response.json()["assets"]
        assert asset["pair_id"] == str(raw)


@pytest.mark.asyncio
async def test_stacking_belongs_to_the_account(app, client, library, TestSessionLocal):
    from backend.app.security import get_current_user

    day = datetime(2025, 7, 1, 12)
    await library("a.jpg", day)
    await client.put("/v1/settings/pairs", json={"stack_pairs": True})
    async with TestSessionLocal() as session:
        other = models.User(
            email=f"{uuid.uuid4().hex}@example.com", password_hash="mock"
        )
        session.add(other)
        await session.flush()
        session.add(
            models.Asset(
                user_id=other.id,
                original_filename="a.raf",
                format="RAW",
                mime="image/x-raw",
                size_bytes=1,
                status=models.AssetStatus.READY,
                taken_at=day,
            )
        )
        session.add(
            models.Asset(
                user_id=other.id,
                original_filename="b.raf",
                format="RAW",
                mime="image/x-raw",
                size_bytes=1,
                status=models.AssetStatus.QUEUED,
            )
        )
        await session.commit()

    assert await _pairs(client) == {"a.jpg": None}
    assert (await client.get("/v1/processing")).json()["waiting"] == 0
    mine = app.dependency_overrides[get_current_user]
    app.dependency_overrides[get_current_user] = lambda: other
    settings = await client.get("/v1/settings/pairs")
    assert settings.json() == {"stack_pairs": False}
    assert (await client.get("/v1/processing")).json()["waiting"] == 1
    app.dependency_overrides[get_current_user] = mine


@pytest.mark.asyncio
async def test_stacking_of_a_project_from_before_counts_everywhere(
    client, library, TestSessionLocal
):
    projects = [
        (await client.post("/v1/projects", json={"title": title})).json()["id"]
        for title in ("Old", "New")
    ]
    assert (await client.get("/v1/settings/pairs")).json() == {"stack_pairs": False}
    async with TestSessionLocal() as session:
        project = await session.get(models.Project, uuid.UUID(projects[0]))
        project.stack_pairs_enabled = True
        await session.commit()
    assert (await client.get("/v1/settings/pairs")).json() == {"stack_pairs": True}

    path = f"/v1/projects/{projects[1]}"
    await client.patch(path, json={"stack_pairs_enabled": False})
    assert (await client.get("/v1/settings/pairs")).json() == {"stack_pairs": False}
    listed = (await client.get("/v1/projects")).json()
    assert [project["stack_pairs_enabled"] for project in listed] == [False, False]


@pytest.mark.skipif(not hasattr(time, "tzset"), reason="Needs another time zone")
@pytest.mark.asyncio
async def test_import_day_is_in_the_time_zone_of_the_server(
    client, TestSessionLocal, monkeypatch
):
    monkeypatch.setenv("TZ", "Europe/Berlin")
    time.tzset()
    # Connections to PostgreSQL learn the zone when they are made.
    engine = TestSessionLocal.kw["bind"]
    await engine.dispose()
    try:
        async with TestSessionLocal() as db:
            db.add(
                models.Asset(
                    id=uuid.uuid4(),
                    user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
                    original_filename="late.jpg",
                    mime="image/jpeg",
                    format="JPEG",
                    status=models.AssetStatus.READY,
                    size_bytes=1,
                    # 1 January 1999, 00:00 in Berlin
                    created_at=datetime(1998, 12, 31, 23, 0),
                )
            )
            await db.commit()
        url = "/v1/image-hub/assets?mode=date"
        body = (await client.get(url)).json()
        assert body["buckets"][-1]["year"] == 1999
        for day, count in ((1, 1), (2, 0)):
            page = await client.get(f"{url}&year=1999&month=1&day={day}")
            assert page.json()["total"] == count
        filters = '{"dateFrom": "1999-01-01", "dateTo": "1999-01-01"}'
        page = await client.get(url, params={"mode": "all", "filters": filters})
        assert page.json()["total"] == 1
    finally:
        monkeypatch.undo()
        time.tzset()
        await engine.dispose()


@pytest.mark.asyncio
async def test_fast_list_is_the_same_as_the_complete_one(
    client, library, TestSessionLocal
):
    """Rust makes long lists, and Python the few photos of all others."""
    from backend.app import schemas
    from backend.app.services import library as service
    from backend.app.storage import PosixStorage

    projects = []
    for title in ("First", "Second"):
        response = await client.post("/v1/projects", json={"title": title})
        projects.append(response.json()["id"])
    day = datetime(2024, 6, 1, 12, 30, 1)
    ids = [
        await library("a.jpg", day, projects),
        await library("b.arw", None, projects[1:], fmt="RAW"),
        await library("ümlaut.heic", day),
    ]
    async with TestSessionLocal() as db:
        photos = [await db.get_one(models.Asset, id_) for id_ in ids]
        user_id = photos[0].user_id
        photos[0].sha256, photos[0].turn = uuid.uuid4().hex * 2, 1
        photos[0].width, photos[0].height = 60, 40
        photos[1].sha256, photos[1].developed = uuid.uuid4().hex * 2, False
        photos[2].metadata_warnings = "DERIVATIVES_FAILED"
        storage = PosixStorage.from_env()
        for photo, mark in ((photos[0], ".r1"), (photos[1], ".camera")):
            for name in ("thumb_256", "preview_2048"):
                path = storage.derivative_path(photo.sha256, f"{name}{mark}", "jpg")
                path.write_bytes(b"jpeg")
        for photo, score in ((photos[0], 95), (photos[1], 20)):
            analysis = models.PhotoAnalysis(asset_id=photo.id, user_id=user_id)
            analysis.score = score
            db.add(analysis)
        links = await db.scalars(
            select(models.ProjectAsset).where(models.ProjectAsset.asset_id == ids[0])
        )
        edits = {"quick_fix": {"exposure": {"exposure": 0.5}}}
        for rating, link in enumerate(links.all(), start=3):
            db.add(
                models.MetadataState(
                    link_id=link.id,
                    rating=rating,
                    color_label=models.ColorLabel.GREEN,
                    picked=True,
                    edits=edits,
                )
            )
        await db.commit()

        refs = await service.project_refs(db, ids, user_id)
        for first in (None, *map(uuid.UUID, projects)):
            fast = await service.library_json(db, ids, user_id=user_id, first=first)
            listed = [schemas.HubAsset.model_validate(p) for p in json.loads(fast)]
            assert [(p.ai_rating, p.ai_pick) for p in listed] == [
                (5, True),
                (1, False),
                (None, False),
            ]
            for photo in listed:
                photo.ai_rating, photo.ai_pick = None, False
            complete = []
            for photo in photos:
                shown = sorted(
                    refs.get(photo.id, []), key=lambda ref: ref.project_id != first
                )
                complete.append(service.hub_asset(photo, storage, shown))
            assert [p.model_dump(mode="json") for p in listed] == [
                p.model_dump(mode="json") for p in complete
            ]
        assert ".camera" in listed[1].thumb_url and ".r1" in listed[0].preview_url


@pytest.mark.asyncio
async def test_photo_in_two_projects_is_listed_once(client, library):
    projects = [
        (await client.post("/v1/projects", json={"title": title})).json()["id"]
        for title in ("One", "Two")
    ]
    await library("both.jpg", datetime(2024, 6, 2), projects)
    await library("none.jpg", datetime(2024, 6, 1))
    # With and without the tables of the projects.
    for params in ({"mode": "all"}, {"mode": "project"}, {"mode": "date"}):
        assert await _names(client, **params) == (["both.jpg", "none.jpg"], 2)
    unrated = {"only": "unrated"}
    assert await _names(client, mode="all", filters=unrated) == (
        ["both.jpg", "none.jpg"],
        2,
    )


async def _changes(client, since=None):
    params = {"since": since} if since else {}
    response = await client.get("/v1/image-hub/changes", params=params)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_changes_name_only_photos_that_changed(
    client, library, TestSessionLocal, monkeypatch
):
    from backend.app.services import library as service

    project = (await client.post("/v1/projects", json={"title": "New"})).json()["id"]
    old = await library("old.jpg", datetime(2024, 6, 1), [project])
    other = await library("other.jpg", datetime(2024, 6, 1))
    async with TestSessionLocal() as db:
        past = datetime(2024, 1, 1)
        for model in (models.Asset, models.ProjectAsset):
            column = "changed_at" if model is models.Asset else "updated_at"
            await db.execute(update(model).values({column: past}))
        await db.commit()

    first = await _changes(client)
    assert (first["ids"], first["complete"]) == ([], True)
    assert (await _changes(client, first["until"]))["ids"] == []

    body = {"asset_ids": [str(old)], "rating": 4}
    rated = await client.post(
        f"/v1/projects/{project}/assets/interactions:apply", json=body
    )
    assert rated.is_success
    assert (await _changes(client, first["until"]))["ids"] == [str(old)]

    await client.post("/v1/trash", json={"asset_ids": [str(other)]})
    async with TestSessionLocal() as db:
        (await db.get_one(models.Asset, old)).developed = False
        db.add(
            models.Asset(
                user_id=(await db.get_one(models.Asset, old)).user_id,
                original_filename="next.jpg",
                mime="image/jpeg",
                size_bytes=1,
                status=models.AssetStatus.QUEUED,
            )
        )
        await db.commit()
    later = await _changes(client, first["until"])
    assert {str(old), str(other)} < set(later["ids"]) and len(later["ids"]) == 3
    assert (later["processing"], later["developing"]) == (1, 1)

    monkeypatch.setattr(service, "MAX_CHANGES", 2)
    many = await _changes(client, first["until"])
    assert (many["ids"], many["complete"]) == ([], False)


@pytest.mark.asyncio
async def test_changes_name_the_other_file_of_a_pair(client, library, TestSessionLocal):
    day = datetime(2025, 7, 1, 12)
    jpeg = await library("a.jpg", day)
    async with TestSessionLocal() as db:
        past = datetime(2024, 1, 1)
        await db.execute(update(models.Asset).values(changed_at=past))
        await db.commit()
    since = (await _changes(client))["until"]
    raw = await library("a.raf", day, fmt="RAW")
    assert (await _changes(client, since))["ids"] == [str(raw)]
    await client.put("/v1/settings/pairs", json={"stack_pairs": True})
    assert set((await _changes(client, since))["ids"]) == {str(jpeg), str(raw)}


@pytest.mark.asyncio
async def test_changes_of_other_accounts_stay_unknown(client, library, app):
    from backend.app.security import get_current_user

    project = (await client.post("/v1/projects", json={"title": "Mine"})).json()["id"]
    await library("mine.jpg", datetime(2024, 6, 1), [project])
    since = "2020-01-01T00:00:00Z"
    assert len((await _changes(client, since))["ids"]) == 1
    url = f"/v1/projects/{project}/assets/changes"
    assert len((await client.get(url, params={"since": since})).json()["items"]) == 1

    app.dependency_overrides[get_current_user] = lambda: models.User(
        id=uuid.uuid4(), email="other@example.com", password_hash="mock"
    )
    theirs = await _changes(client, since)
    assert (theirs["ids"], theirs["processing"], theirs["developing"]) == ([], 0, 0)
    assert (await client.get(url, params={"since": since})).status_code in (403, 404)


@pytest.mark.asyncio
async def test_changes_of_a_project(client, library, TestSessionLocal):
    project = (await client.post("/v1/projects", json={"title": "Event"})).json()["id"]
    url = f"/v1/projects/{project}/assets/changes"
    jpeg = await library("shot.jpg", datetime(2024, 6, 1), [project])
    await library("elsewhere.jpg", datetime(2024, 6, 1))
    async with TestSessionLocal() as db:
        await db.execute(update(models.Asset).values(changed_at=datetime(2024, 1, 1)))
        await db.execute(
            update(models.ProjectAsset).values(updated_at=datetime(2024, 1, 1))
        )
        await db.commit()
    first = (await client.get(url)).json()
    assert (first["items"], first["total"]) == ([], 1)

    raw = await library("shot.arw", datetime(2024, 6, 1), [project], fmt="RAW")
    params = {"since": first["until"], "sort": "name"}
    changes = (await client.get(url, params=params)).json()
    # The JPEG got a partner, so it is a change as well.
    assert [item["id"] for item in changes["items"]] == [str(raw), str(jpeg)]
    assert {item["pair_role"] for item in changes["items"]} == {"RAW", "JPEG"}
    assert changes["total"] == 2
    listed = (await client.get(f"/v1/projects/{project}/assets?sort=name")).json()
    assert changes["items"] == listed
