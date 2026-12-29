import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import create_async_engine

from backend.app import models, schema_utils
from backend.app.db import configure_sqlite
from backend.app.services import trash
from backend.app.services.pairing import set_stacks_pairs
from backend.app.storage import PosixStorage

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


@pytest.fixture
def make(TestSessionLocal):
    """Create a photo with files, linked to new projects."""

    async def _make(*titles, name="photo.jpg", user_id=USER):
        storage = PosixStorage.from_env()
        sha = uuid.uuid4().hex * 2
        original = storage.original_path_for(sha, ".jpg")
        original.write_bytes(b"photo")
        storage.derivative_path(sha, "thumb_256", "jpg").write_bytes(b"thumb")
        async with TestSessionLocal() as db:
            asset = models.Asset(
                user_id=user_id,
                original_filename=name,
                mime="image/jpeg",
                size_bytes=5,
                status=models.AssetStatus.READY,
                sha256=sha,
                storage_uri=storage.storage_key_for(original),
            )
            projects = [models.Project(user_id=USER, title=t) for t in titles]
            db.add_all([asset, *projects])
            await db.flush()
            for project in projects:
                link = models.ProjectAsset(
                    user_id=USER, project_id=project.id, asset_id=asset.id
                )
                db.add(link)
                await db.flush()
                db.add(
                    models.MetadataState(
                        link_id=link.id,
                        rating=4,
                        edits={"quick_fix": {"exposure": {"exposure": 0.5}}},
                    )
                )
            await db.commit()
        return asset, [str(project.id) for project in projects], original

    return _make


async def _post(client, path, *asset_ids, **body):
    response = await client.post(
        f"/v1/{path}", json={"asset_ids": [str(i) for i in asset_ids], **body}
    )
    assert response.status_code == 200, response.text
    return response.json()["changed"]


async def _photos(client, project_id):
    items = (await client.get(f"/v1/projects/{project_id}/assets")).json()
    return {item["id"]: item for item in items}


async def _trash(client):
    page = (await client.get("/v1/trash", params={"limit": 500})).json()
    return {item["asset_id"] for item in page["assets"]}


@pytest.mark.asyncio
async def test_remove_from_project_and_undo(client, make):
    asset, (first, second), _ = await make("Remove 1", "Remove 2")

    assert await _post(client, f"projects/{first}/assets:remove", asset.id) == 1

    assert not await _photos(client, first)
    assert str(asset.id) in await _photos(client, second)
    assert (await client.get(f"/v1/projects/{first}")).json()["asset_count"] == 0
    detail = await client.get(f"/v1/assets/{asset.id}?project_id={first}")
    assert detail.status_code == 404
    hub = await client.get("/v1/image-hub/assets", params={"limit": 500})
    entry = next(a for a in hub.json()["assets"] if a["asset_id"] == str(asset.id))
    assert [p["project_id"] for p in entry["projects"]] == [second]

    assert await _post(client, f"projects/{first}/assets:restore", asset.id) == 1
    assert (await _photos(client, first))[str(asset.id)]["rating"] == 4


@pytest.mark.asyncio
async def test_added_again_with_earlier_edits(client, make):
    asset, (project,), _ = await make("Add again")
    await _post(client, f"projects/{project}/assets:remove", asset.id)

    response = await client.post(
        f"/v1/projects/{project}/assets:link", json={"asset_ids": [str(asset.id)]}
    )

    assert response.json()["linked"] == 1
    state = (await _photos(client, project))[str(asset.id)]["metadata_state"]
    assert state["edits"]["quick_fix"]["exposure"]["exposure"] == 0.5


@pytest.mark.asyncio
async def test_trash_hides_photo_everywhere_and_restores(client, make):
    asset, projects, _ = await make("Trash 1", "Trash 2", "Trash 3")
    # Removed on purpose, so restoring must not bring it back here.
    await _post(client, f"projects/{projects[2]}/assets:remove", asset.id)

    assert await _post(client, "trash", asset.id) == 1

    assert str(asset.id) in await _trash(client)
    listed = {p["id"]: p for p in (await client.get("/v1/projects")).json()}
    for project in projects:
        assert not await _photos(client, project)
        assert listed[project]["asset_count"] == 0
        assert not listed[project]["preview_images"]
    hub = await client.get("/v1/image-hub/assets", params={"limit": 500})
    assert str(asset.id) not in {a["asset_id"] for a in hub.json()["assets"]}
    assert (await client.get(f"/v1/assets/{asset.id}")).status_code == 404
    link = await client.post(
        f"/v1/projects/{projects[0]}/assets:link", json={"asset_ids": [str(asset.id)]}
    )
    assert link.status_code == 404
    # The trash still shows it.
    thumb = await client.get(f"/v1/assets/{asset.id}/thumbs/256")
    assert thumb.status_code == 200

    assert await _post(client, "trash/restore", asset.id) == 1

    assert str(asset.id) not in await _trash(client)
    for project in projects[:2]:
        assert (await _photos(client, project))[str(asset.id)]["rating"] == 4
    assert not await _photos(client, projects[2])


@pytest.mark.asyncio
async def test_pair_follows_its_photos(client, make, TestSessionLocal):
    async with TestSessionLocal() as db:
        await set_stacks_pairs(db, USER, True)
        await db.commit()
    jpeg, (project,), _ = await make("Pair", name="IMG_1.jpg")
    raw, _, _ = await make(name="IMG_1.cr2")
    await client.post(
        f"/v1/projects/{project}/assets:link", json={"asset_ids": [str(raw.id)]}
    )
    assert (await _photos(client, project))[str(raw.id)]["pair_id"]

    await _post(client, "trash", raw.id)
    hub = await client.get("/v1/image-hub/assets", params={"project_id": project})
    assert [a["is_paired"] for a in hub.json()["assets"]] == [False]

    await _post(client, "trash/restore", raw.id)
    hub = await client.get("/v1/image-hub/assets", params={"project_id": project})
    assert [a["is_paired"] for a in hub.json()["assets"]] == [True, True]


@pytest.mark.asyncio
async def test_delete_for_good(client, make, TestSessionLocal):
    asset, (project,), original = await make("For good")
    kept, _, kept_file = await make()

    # Only photos in the trash can be deleted.
    assert await _post(client, "trash/delete", asset.id) == 0
    assert original.exists()

    await _post(client, "trash", asset.id, kept.id)
    assert await _post(client, "trash/delete", asset.id) == 1

    storage = PosixStorage.from_env()
    assert not original.exists()
    assert not storage.find_derivative(asset.sha256, "thumb_256", "jpg")
    assert kept_file.exists()
    assert str(kept.id) in await _trash(client)

    bad = await client.post("/v1/trash/delete", json={})
    assert bad.status_code == 422
    assert await _post(client, "trash/delete", all=True) >= 1
    assert not await _trash(client)
    assert not kept_file.exists()


@pytest.mark.asyncio
async def test_photo_of_another_account(client, make, TestSessionLocal):
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.commit()
    asset, _, original = await make(user_id=other.id)

    assert await _post(client, "trash", asset.id) == 0
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [asset.id], other.id)
    assert await _post(client, "trash/restore", asset.id) == 0
    assert await _post(client, "trash/delete", asset.id) == 0
    await _post(client, "trash/delete", all=True)
    assert original.exists()


@pytest.mark.asyncio
async def test_expired_photos(make, TestSessionLocal):
    old, _, old_file = await make()
    new, _, new_file = await make()
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [old.id, new.id], USER)
        asset = await db.get(
            models.Asset, old.id, execution_options=trash.INCLUDE_DELETED
        )
        asset.trashed_at = datetime.now(timezone.utc) - timedelta(days=31)
        await db.commit()

        assert await trash.delete_expired(db, PosixStorage.from_env(), 30) == 1

    assert not old_file.exists()
    assert new_file.exists()


@pytest.mark.asyncio
async def test_import_again_leaves_the_trash(client, make, TestSessionLocal):
    from backend.app.services.dedup import adopt_duplicate_asset, find_content_key

    asset, (project,), original = await make("Import again")
    await _post(client, "trash", asset.id)
    async with TestSessionLocal() as db:
        upload = models.Asset(
            user_id=USER,
            original_filename="again.jpg",
            mime="image/jpeg",
            size_bytes=5,
        )
        db.add(upload)
        await db.flush()
        db.add(
            models.ProjectAsset(
                user_id=USER, project_id=uuid.UUID(project), asset_id=upload.id
            )
        )
        await db.commit()

        _, existing = await find_content_key(db, upload, asset.sha256)
        assert existing.id == asset.id
        await adopt_duplicate_asset(
            db,
            duplicate_asset=upload,
            existing_asset=existing,
            storage=PosixStorage.from_env(),
        )

    assert original.exists()
    assert str(asset.id) not in await _trash(client)
    assert (await _photos(client, project))[str(asset.id)]["rating"] == 4


@pytest.mark.asyncio
async def test_deleting_a_project_moves_its_photos_to_the_trash(client, make):
    alone, (project,), original = await make("Delete with photos")
    shared, (other,), _ = await make("Other project")
    await client.post(
        f"/v1/projects/{project}/assets:link", json={"asset_ids": [str(shared.id)]}
    )

    response = await client.request(
        "DELETE",
        f"/v1/projects/{project}",
        json={"confirm_title": "Delete with photos", "delete_assets": True},
    )

    assert response.status_code == 204
    trashed = await _trash(client)
    assert str(alone.id) in trashed and str(shared.id) not in trashed
    assert original.exists()
    assert str(shared.id) in await _photos(client, other)


@pytest.mark.asyncio
async def test_earlier_database(tmp_path):
    """Columns are added, and rows that deleted projects left behind disappear."""
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'old.db'}")
    async with engine.begin() as conn:
        # This version preceded the revision table and the triggers that read
        # trashed_at. The upgrade must install them after restoring the column.
        tables = [
            t
            for t in models.Base.metadata.tables.values()
            if t
            not in (models.LibraryRevision.__table__, models.ScoreRevision.__table__)
        ]
        await conn.run_sync(models.Base.metadata.create_all, tables=tables)
        names = (
            "listed_source row_source search_source dated_source camera_source "
            "lens_source places_source trashed changed developed undeveloped"
        )
        for index in names.split():
            await conn.execute(text(f"DROP INDEX ix_assets_{index}"))
        await conn.execute(text("CREATE INDEX ix_assets_user_id ON assets (user_id)"))
        for column in ("trashed_at", "changed_at", "developed"):
            await conn.execute(text(f"ALTER TABLE assets DROP COLUMN {column}"))
        for index in ("shown", "dated", "listed"):
            await conn.execute(text(f"DROP INDEX ix_project_assets_{index}"))
        await conn.execute(text("ALTER TABLE project_assets DROP COLUMN removed_at"))
        await conn.execute(text("ALTER TABLE project_assets DROP COLUMN stack_id"))
        await conn.execute(
            text(
                "INSERT INTO project_assets (link_id, user_id, project_id, asset_id) "
                "VALUES ('1', '2', '3', '4')"
            )
        )
        await conn.execute(
            text(
                "INSERT INTO asset_metadata_states "
                "(id, link_id, rating, color_label, picked, rejected) "
                "VALUES ('5', '1', 0, 'NONE', 0, 0)"
            )
        )
    await engine.dispose()

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'old.db'}")
    configure_sqlite(engine)
    await schema_utils.ensure_base_schema(engine)
    async with engine.connect() as conn:
        for model in (models.ProjectAsset, models.MetadataState):
            assert (
                await conn.scalar(select(func.count()).select_from(model.__table__))
            ) == 0
        await conn.execute(select(models.Asset.__table__))
        await conn.execute(select(models.LibraryRevision.__table__))
        await conn.execute(select(models.ScoreRevision.__table__))
        triggers = set(
            await conn.scalars(
                text("SELECT name FROM sqlite_master WHERE type='trigger'")
            )
        )
        assert {"library_insert", "library_update", "library_delete"} <= triggers
        assert {"score_insert", "score_update", "score_delete"} <= triggers
        indexes = "SELECT name FROM sqlite_master WHERE type = 'index'"
        known = set(await conn.scalars(text(indexes)))
        assert "ix_assets_listed_source" in known
        # Others contain it.
        assert "ix_assets_user_id" not in known
        assert (await conn.execute(text("PRAGMA foreign_key_check"))).all() == []
    await engine.dispose()


@pytest.mark.asyncio
async def test_pictures_of_a_photo(client, make, TestSessionLocal):
    asset, _, _ = await make("Trip")
    storage = PosixStorage.from_env()
    for name in ("thumb_256.camera.r90", "preview_2048.r90", "preview_2048.camera.r90"):
        storage.derivative_path(asset.sha256, name, "jpg").write_bytes(name.encode())

    async def picture(path, photo=asset):
        response = await client.get(f"/v1/assets/{photo.id}/{path}")
        return response.content if response.status_code == 200 else response.status_code

    assert await picture("thumbs/256") == b"thumb"
    async with TestSessionLocal() as db:
        saved = await db.get_one(models.Asset, asset.id)
        saved.turn = 90
        await db.commit()
    assert await picture("thumbs/256") == 404
    assert await picture("derivatives/preview_2048") == b"preview_2048.r90"
    async with TestSessionLocal() as db:
        saved = await db.get_one(models.Asset, asset.id)
        saved.developed = False
        await db.commit()
    assert await picture("thumbs/256") == b"thumb_256.camera.r90"
    assert await picture("preview") == b"preview_2048.camera.r90"

    async with TestSessionLocal() as db:
        stranger = models.User(
            email=f"{uuid.uuid4().hex}@example.com", password_hash="x"
        )
        db.add(stranger)
        await db.commit()
    other, _, _ = await make(user_id=stranger.id)
    for path in ("thumbs/256", "derivatives/thumb_256", "preview"):
        assert await picture(path, other) == 404


@pytest.mark.asyncio
async def test_window_upgrade_replaces_the_original_update_trigger(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'old-trigger.db'}")
    configure_sqlite(engine)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(models.Base.metadata.create_all)
            await conn.execute(text("DROP TRIGGER library_update"))
            await conn.execute(
                text(
                    "CREATE TRIGGER library_update AFTER UPDATE OF taken_at ON assets "
                    "BEGIN DELETE FROM library_revisions; END"
                )
            )
        await schema_utils.ensure_base_schema(engine)
        async with engine.connect() as conn:
            sql = await conn.scalar(
                text("SELECT sql FROM sqlite_master WHERE name='library_update'")
            )
            assert "OLD.taken_at" in sql and "NEW.taken_at" in sql
    finally:
        await engine.dispose()
