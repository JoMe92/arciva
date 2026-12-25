import sys
import types
import uuid

import pytest
from sqlalchemy import select


class _FakeRedis:
    async def enqueue_job(self, *_args, **_kwargs):
        return None

    async def close(self):
        return None


async def _fake_create_pool(*_args, **_kwargs):
    return _FakeRedis()


class _FakeRedisSettings:
    @classmethod
    def from_dsn(cls, _dsn):
        return cls()


sys.modules.setdefault(
    "arq",
    types.SimpleNamespace(create_pool=_fake_create_pool, cron=lambda *a, **k: None),
)
sys.modules.setdefault(
    "arq.connections", types.SimpleNamespace(RedisSettings=_FakeRedisSettings)
)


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
