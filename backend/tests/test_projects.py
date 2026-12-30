import uuid

import pytest
from sqlalchemy import select


@pytest.mark.asyncio
async def test_create_and_fetch_project(client):
    # Create
    payload = {"title": "Demo Project", "client": "ACME", "note": "test note"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    created = r.json()
    assert created["title"] == payload["title"]
    assert created["client"] == payload["client"]
    assert created["note"] == payload["note"]
    assert created["asset_count"] == 0
    assert created["stack_pairs_enabled"] is False

    proj_id = created["id"]

    # List
    r = await client.get("/v1/projects")
    assert r.status_code == 200
    lst = r.json()
    assert any(p["id"] == proj_id for p in lst)

    # Get by id
    r = await client.get(f"/v1/projects/{proj_id}")
    assert r.status_code == 200
    got = r.json()
    assert got["id"] == proj_id
    assert got["asset_count"] == 0
    assert got["stack_pairs_enabled"] is False


@pytest.mark.asyncio
async def test_projects_created_in_one_second_keep_their_order(
    client, test_engine, monkeypatch
):
    from datetime import datetime, timedelta, timezone
    from unittest.mock import Mock

    from sqlalchemy import event

    from backend.app.routers import projects

    start = datetime(2026, 6, 10, tzinfo=timezone.utc)
    times = [start + timedelta(milliseconds=i) for i in (1, 2, 3)]
    clock = Mock()
    clock.now.side_effect = times
    monkeypatch.setattr(projects, "datetime", clock)
    first, second = [str(uuid.UUID(int=i)) for i in (1, 2)]
    reads = []

    def note(_conn, _cursor, statement, *_):
        if statement.startswith("SELECT") and "projects.title" in statement:
            reads.append(statement)

    event.listen(test_engine.sync_engine, "before_cursor_execute", note)
    try:
        for i, project in enumerate((first, second)):
            response = await client.post(
                "/v1/projects", json={"id": project, "title": f"Trip {i}"}
            )
            assert response.status_code == 201
            assert datetime.fromisoformat(response.json()["created_at"]) == times[i]
        changed = await client.patch(f"/v1/projects/{first}", json={"title": "New"})
        assert datetime.fromisoformat(changed.json()["updated_at"]) == times[2]
    finally:
        event.remove(test_engine.sync_engine, "before_cursor_execute", note)

    # Count full rows, excluding the separate ID-only check for the pair setting.
    # One ID check per create and one lookup for the edit. No reread after writing.
    assert len(reads) == 3
    cards = (await client.get("/v1/projects")).json()
    found = [card for card in cards if card["id"] in (first, second)]
    assert [card["id"] for card in found] == [second, first]
    assert found[1]["updated_at"] == changed.json()["updated_at"]


@pytest.mark.asyncio
async def test_update_project_fields(client):
    payload = {"title": "Original", "client": "ACME", "note": "something"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj_id = r.json()["id"]

    update_payload = {"title": "Renamed", "client": "Globex", "note": " "}
    r = await client.patch(f"/v1/projects/{proj_id}", json=update_payload)
    assert r.status_code == 200
    updated = r.json()
    assert updated["title"] == "Renamed"
    assert updated["client"] == "Globex"
    assert updated["note"] is None
    assert updated["stack_pairs_enabled"] is False

    r = await client.get(f"/v1/projects/{proj_id}")
    assert r.status_code == 200
    fetched = r.json()
    assert fetched["title"] == "Renamed"
    assert fetched["client"] == "Globex"
    assert fetched["stack_pairs_enabled"] is False


@pytest.mark.asyncio
async def test_update_stack_pairs_toggle(client):
    payload = {"title": "Toggle Stack", "client": "ACME", "note": "stack"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj_id = r.json()["id"]

    r = await client.patch(
        f"/v1/projects/{proj_id}", json={"stack_pairs_enabled": True}
    )
    assert r.status_code == 200
    updated = r.json()
    assert updated["stack_pairs_enabled"] is True

    r = await client.get(f"/v1/projects/{proj_id}")
    assert r.status_code == 200
    fetched = r.json()
    assert fetched["stack_pairs_enabled"] is True


@pytest.mark.asyncio
async def test_projects_list_includes_picked_previews(client, TestSessionLocal):
    from backend.app import models
    from backend.app.storage import PosixStorage

    payload = {"title": "Picked Previews", "client": "ACME", "note": "pick"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj_id = r.json()["id"]

    storage = PosixStorage.from_env()
    sha = uuid.uuid4().hex
    original_path = storage.original_path_for(sha, ".jpg")
    original_path.write_bytes(b"original")
    thumb_path = storage.derivative_path(sha, "thumb_256", "jpg")
    thumb_path.write_bytes(b"thumb")

    async with TestSessionLocal() as session:
        asset = models.Asset(
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            original_filename="picked.jpg",
            mime="image/jpeg",
            size_bytes=111,
            status=models.AssetStatus.READY,
            storage_uri=storage.storage_key_for(original_path),
            sha256=sha,
            reference_count=1,
            width=4000,
            height=2667,
        )
        session.add(asset)
        await session.flush()
        link = models.ProjectAsset(
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            project_id=uuid.UUID(proj_id),
            asset_id=asset.id,
            is_preview=False,
            preview_order=None,
        )
        session.add(link)
        await session.flush()
        session.add(models.MetadataState(link_id=link.id, picked=True))
        await session.commit()
        asset_id = str(asset.id)

    r = await client.get("/v1/projects")
    assert r.status_code == 200
    listing = r.json()
    entry = next(item for item in listing if item["id"] == proj_id)
    assert entry["preview_images"]
    # Cards show one photo, and only the settings of a project the others.
    assert [image["asset_id"] for image in entry["preview_images"]] == [asset_id]

    r = await client.get(f"/v1/projects/{proj_id}")
    assert r.status_code == 200
    detail = r.json()
    assert detail["preview_images"]
    assert detail["preview_images"][0]["asset_id"] == asset_id


@pytest.mark.asyncio
async def test_project_previews_fall_back_to_unpicked_photos(client, TestSessionLocal):
    from datetime import datetime, timedelta, timezone

    from backend.app import models

    user_id = uuid.UUID("12345678-1234-5678-1234-567812345678")
    r = await client.post("/v1/projects", json={"title": "No picks yet"})
    proj_id = r.json()["id"]

    ids: dict[str, str] = {}
    added = datetime(2026, 1, 1, tzinfo=timezone.utc)
    specs = [
        ("old", {}, models.AssetStatus.READY),
        ("picked", {"picked": True}, models.AssetStatus.READY),
        ("new", None, models.AssetStatus.READY),
        ("rejected", {"rejected": True}, models.AssetStatus.READY),
        ("processing", {}, models.AssetStatus.PROCESSING),
    ]
    async with TestSessionLocal() as session:
        for index, (name, state, status) in enumerate(specs):
            asset = models.Asset(
                user_id=user_id,
                original_filename=f"{name}.jpg",
                mime="image/jpeg",
                size_bytes=1,
                status=status,
                sha256=uuid.uuid4().hex,
                reference_count=1,
            )
            session.add(asset)
            await session.flush()
            link = models.ProjectAsset(
                user_id=user_id,
                project_id=uuid.UUID(proj_id),
                asset_id=asset.id,
                added_at=added + timedelta(minutes=index),
            )
            session.add(link)
            await session.flush()
            if state is not None:
                session.add(models.MetadataState(link_id=link.id, **state))
            ids[name] = str(asset.id)
        await session.commit()

    r = await client.get(f"/v1/projects/{proj_id}")
    assert r.status_code == 200
    previews = [image["asset_id"] for image in r.json()["preview_images"]]
    assert previews == [ids["picked"], ids["new"], ids["old"]]


@pytest.mark.asyncio
async def test_delete_project_requires_confirmation(client):
    payload = {"title": "Delete Me", "client": "ACME", "note": "test note"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj_id = r.json()["id"]

    r = await client.request(
        "DELETE",
        f"/v1/projects/{proj_id}",
        json={"confirm_title": "wrong name", "delete_assets": False},
    )
    assert r.status_code == 400

    # project still exists
    r = await client.get(f"/v1/projects/{proj_id}")
    assert r.status_code == 200


@pytest.mark.asyncio
async def test_delete_project_keep_assets(client, TestSessionLocal):
    from backend.app import models
    from backend.app.storage import PosixStorage

    payload = {"title": "Keep Assets", "client": "ACME", "note": "d"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj = r.json()
    proj_id = proj["id"]

    storage = PosixStorage.from_env()
    sha = uuid.uuid4().hex
    original_path = storage.original_path_for(sha, ".jpg")
    original_path.write_bytes(b"mock-data")
    thumb_path = storage.derivative_path(sha, "thumb_256", "jpg")
    thumb_path.write_bytes(b"thumb")

    async with TestSessionLocal() as session:
        asset = models.Asset(
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            original_filename="keep.jpg",
            mime="image/jpeg",
            size_bytes=123,
            status=models.AssetStatus.READY,
            storage_uri=storage.storage_key_for(original_path),
            sha256=sha,
            reference_count=1,
        )
        session.add(asset)
        await session.flush()
        link = models.ProjectAsset(
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            project_id=uuid.UUID(proj_id),
            asset_id=asset.id,
            is_preview=True,
            preview_order=0,
        )
        session.add(link)
        await session.flush()
        session.add(models.MetadataState(link_id=link.id))
        await session.commit()
        asset_id = asset.id

    r = await client.request(
        "DELETE",
        f"/v1/projects/{proj_id}",
        json={"confirm_title": payload["title"], "delete_assets": False},
    )
    assert r.status_code == 204

    # project gone
    r = await client.get(f"/v1/projects/{proj_id}")
    assert r.status_code == 404

    async with TestSessionLocal() as session:
        result = await session.execute(
            select(models.Asset).where(models.Asset.id == asset_id)
        )
        asset_row = result.scalar_one_or_none()
        assert asset_row is not None
        links = await session.scalars(
            select(models.ProjectAsset).where(models.ProjectAsset.asset_id == asset_id)
        )
        assert links.all() == []

    # files remain on disk
    assert original_path.exists()
    assert thumb_path.exists()


@pytest.mark.asyncio
async def test_delete_project_remove_assets(client, TestSessionLocal):
    from backend.app import models
    from backend.app.storage import PosixStorage

    payload = {"title": "Remove Assets", "client": "ACME", "note": "d"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj = r.json()
    proj_id = proj["id"]

    storage = PosixStorage.from_env()
    sha = uuid.uuid4().hex
    original_path = storage.original_path_for(sha, ".jpg")
    original_path.write_bytes(b"mock-data")
    thumb_path = storage.derivative_path(sha, "thumb_256", "jpg")
    thumb_path.write_bytes(b"thumb")

    async with TestSessionLocal() as session:
        asset = models.Asset(
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            original_filename="remove.jpg",
            mime="image/jpeg",
            size_bytes=321,
            status=models.AssetStatus.READY,
            storage_uri=storage.storage_key_for(original_path),
            sha256=sha,
            reference_count=1,
        )
        session.add(asset)
        await session.flush()
        link = models.ProjectAsset(
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            project_id=uuid.UUID(proj_id),
            asset_id=asset.id,
            is_preview=False,
            preview_order=None,
        )
        session.add(link)
        await session.flush()
        session.add(models.MetadataState(link_id=link.id))
        await session.commit()
        asset_id = asset.id

    r = await client.request(
        "DELETE",
        f"/v1/projects/{proj_id}",
        json={"confirm_title": payload["title"], "delete_assets": True},
    )
    assert r.status_code == 204

    async with TestSessionLocal() as session:
        result = await session.execute(
            select(models.Asset).where(models.Asset.id == asset_id)
        )
        assert result.scalar_one_or_none() is None

    # The photo is in the trash, so its files are still there.
    assert original_path.exists()
    assert thumb_path.exists()


@pytest.mark.asyncio
async def test_project_cards_share_cover_queries(client, TestSessionLocal, test_engine):
    from datetime import datetime, timedelta, timezone

    from sqlalchemy import event

    from backend.app import models

    owner = uuid.UUID("12345678-1234-5678-1234-567812345678")
    other = uuid.uuid4()
    added = datetime(2026, 1, 1, tzinfo=timezone.utc)
    projects = [uuid.uuid4() for _ in range(12)]
    photos = [uuid.uuid4() for _ in range(8)]
    async with TestSessionLocal() as db:
        db.add(models.User(id=other, email=f"{other}@example.com", password_hash="-"))
        await db.flush()
        for i, project in enumerate(projects):
            db.add(
                models.Project(
                    id=project, user_id=other if i == 11 else owner, title=str(i)
                )
            )
        for j, photo in enumerate(photos):
            db.add(
                models.Asset(
                    id=photo,
                    user_id=other if j == 7 else owner,
                    original_filename=f"{j}.jpg",
                    mime="image/jpeg",
                    size_bytes=1,
                    status=(
                        models.AssetStatus.PROCESSING
                        if j == 4
                        else models.AssetStatus.READY
                    ),
                    trashed_at=added if j == 5 else None,
                )
            )
        await db.flush()
        states = []
        for i, project in enumerate(projects):
            for j, photo in enumerate(photos):
                if (i == 11) != (j == 7) or i == 10:
                    continue
                link = uuid.uuid4()
                db.add(
                    models.ProjectAsset(
                        id=link,
                        asset_id=photo,
                        project_id=project,
                        user_id=other if i == 11 else owner,
                        added_at=added + timedelta(minutes=j),
                        is_preview=i == 0 and j == 0,
                        removed_at=added if j == 6 else None,
                    )
                )
                # The newest usable photo has no metadata. Some projects
                # only have picks that are rejected, unavailable or removed.
                if j != 2:
                    states.append(
                        models.MetadataState(
                            link_id=link, picked=i % 2 == 0 or j > 2, rejected=j == 3
                        )
                    )
        await db.flush()
        db.add_all(states)
        await db.commit()

    queries = []

    def note(_conn, _cursor, statement, *_):
        if "asset_metadata_states" in statement:
            queries.append(statement)

    event.listen(test_engine.sync_engine, "before_cursor_execute", note)
    try:
        response = await client.get("/v1/projects")
    finally:
        event.remove(test_engine.sync_engine, "before_cursor_execute", note)

    assert response.status_code == 200
    cards = {
        row["id"]: [img["asset_id"] for img in row["preview_images"]]
        for row in response.json()
    }
    assert str(projects[11]) not in cards
    assert not cards[str(projects[10])]
    for i, project in enumerate(projects[:10]):
        chosen = 0 if i == 0 else 1 if i % 2 == 0 else 2
        assert cards[str(project)] == [str(photos[chosen])]
    assert len(queries) <= 2
