"""Exports of photos that are chosen in the library instead of a project."""

from __future__ import annotations

import uuid
import zipfile
from io import BytesIO
from unittest.mock import MagicMock

import pytest
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from backend.app import models
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import export_jobs, print_pages
from backend.app.storage import PosixStorage
from backend.tests.test_image_pipeline import (  # noqa: F401  fixture
    USER_ID,
    _jpeg,
    add_photo,
)


async def _export(client, *asset_ids, **settings):
    response = await client.post(
        "/v1/export-jobs",
        json={"photo_ids": [str(id_) for id_ in asset_ids], "settings": settings},
    )
    assert response.status_code == 201, response.text
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    assert job["status"] == "completed", job["error_message"]
    return job, (await client.get(job["download_url"])).content


def _size(data: bytes) -> tuple[int, int]:
    with Image.open(BytesIO(data)) as image:
        return image.size


@pytest.mark.asyncio
async def test_edits_of_the_latest_project(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    square = {"crop": {"aspect_ratio": 1.0}}
    url = f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/quick-fix"
    assert (await client.patch(url, json=square)).status_code == 200

    job, data = await _export(client, asset.id)
    assert job["project_id"] is None
    assert _size(data) == (400, 400)
    _, data = await _export(client, asset.id, include_edits=False)
    assert _size(data) == (600, 400)

    # In the project it was added to last, the photo has no edits.
    second = (await client.post("/v1/projects", json={"title": "Second"})).json()["id"]
    linked = await client.post(
        f"/v1/projects/{second}/assets:link", json={"asset_ids": [str(asset.id)]}
    )
    assert linked.is_success, linked.text
    _, data = await _export(client, asset.id)
    assert _size(data) == (600, 400)


@pytest.mark.asyncio
async def test_photos_without_a_project(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    assets = [await add_photo(_jpeg(), name) for name in ("one.jpg", "two.jpg")]
    async with TestSessionLocal() as db:
        await db.execute(
            models.ProjectAsset.__table__.delete().where(
                models.ProjectAsset.asset_id == assets[0].id
            )
        )
        await db.commit()
    job, data = await _export(client, *(asset.id for asset in assets))
    assert job["artifact_filename"].startswith("library-")
    with zipfile.ZipFile(BytesIO(data)) as files:
        assert sorted(files.namelist()) == ["one.jpg", "two.jpg"]


@pytest.mark.asyncio
async def test_pair_whose_jpeg_was_deleted(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    raw, jpeg = [await add_photo(_jpeg(size)) for size in ((600, 400), (300, 200))]
    async with TestSessionLocal() as db:
        db.add(
            models.ProjectAssetPair(
                project_id=add_photo.project_id,
                basename=uuid.uuid4().hex,
                raw_asset_id=raw.id,
                jpeg_asset_id=jpeg.id,
            )
        )
        await db.commit()
    _, data = await _export(client, raw.id)
    assert _size(data) == (300, 200)

    trashed = await client.post("/v1/trash", json={"asset_ids": [str(jpeg.id)]})
    assert trashed.is_success, trashed.text
    _, data = await _export(client, raw.id)
    assert _size(data) == (600, 400)


@pytest.mark.asyncio
async def test_photo_of_somebody_else(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        stranger = models.User(
            email=f"{uuid.uuid4().hex}@example.com", password_hash="x"
        )
        db.add(stranger)
        await db.flush()
        (await db.get(models.Asset, asset.id)).user_id = stranger.id
        await db.commit()
    response = await client.post(
        "/v1/export-jobs", json={"photo_ids": [str(asset.id)], "settings": {}}
    )
    assert response.status_code == 400
    assert "library" in response.json()["detail"]


@pytest.mark.asyncio
async def test_exports_of_earlier_versions_are_kept(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    ids = {name: uuid.uuid4().hex for name in ("user", "project", "job")}
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            sql = await conn.scalar(
                text("SELECT sql FROM sqlite_master WHERE name = 'export_jobs'")
            )
            column = "project_id VARCHAR(32)"
            assert column in sql
            old = sql.replace(column, f"{column} NOT NULL")
            await conn.execute(text("DROP TABLE export_jobs"))
            await conn.execute(text(old))
            await conn.execute(
                models.User.__table__.insert().values(
                    id=uuid.UUID(ids["user"]),
                    email="a@example.com",
                    password_hash="x",
                )
            )
            await conn.execute(
                models.Project.__table__.insert().values(
                    id=uuid.UUID(ids["project"]),
                    user_id=uuid.UUID(ids["user"]),
                    title="Old",
                )
            )
            job = models.ExportJob.__table__.insert().values(
                id=uuid.UUID(ids["job"]),
                user_id=uuid.UUID(ids["user"]),
                project_id=uuid.UUID(ids["project"]),
                photo_ids=[],
                settings={},
            )
            await conn.execute(job)

        for _ in range(2):
            await ensure_base_schema(engine)
        async with engine.begin() as conn:
            table = models.ExportJob.__table__
            assert (await conn.execute(table.select())).one().id.hex == ids["job"]
            await conn.execute(
                table.insert().values(
                    id=uuid.uuid4(),
                    user_id=uuid.UUID(ids["user"]),
                    photo_ids=[],
                    settings={},
                )
            )
            indexes = await conn.execute(text("PRAGMA index_list('export_jobs')"))
            assert "ix_export_jobs_user_id" in [row[1] for row in indexes]
            left = await conn.scalar(
                text("SELECT count(*) FROM sqlite_master WHERE name LIKE '%_old'")
            )
            assert left == 0
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_a_damaged_photo_does_not_stop_the_others(
    client, add_photo  # noqa: F811
):
    good = [await add_photo(_jpeg(), name) for name in ("a.jpg", "b.jpg")]
    broken = await add_photo(b"damaged", "broken.jpg")
    job, data = await _export(client, good[0].id, broken.id, good[1].id)
    assert job["skipped"] == ["broken.jpg"]
    assert job["exported_files"] == 2
    with zipfile.ZipFile(BytesIO(data)) as archive:
        assert sorted(archive.namelist()) == ["a.jpg", "b.jpg"]


@pytest.mark.asyncio
async def test_a_missing_original_is_named(client, add_photo):  # noqa: F811
    good = await add_photo(_jpeg(), "a.jpg")
    gone = await add_photo(_jpeg(), "gone.jpg")
    PosixStorage.from_env().path_from_key(gone.storage_uri).unlink()
    job, data = await _export(client, gone.id, good.id)
    assert (job["skipped"], job["exported_files"]) == (["gone.jpg"], 1)
    assert _size(data) == (600, 400)


@pytest.mark.asyncio
async def test_a_page_keeps_the_captions_of_its_photos(
    client, add_photo, monkeypatch  # noqa: F811
):
    pages = []
    write = print_pages.write_pdf
    monkeypatch.setattr(
        print_pages,
        "write_pdf",
        lambda photos, *rest: (
            pages.extend(text for _, text in photos),
            write(photos, *rest),
        ),
    )
    broken = await add_photo(b"damaged", "broken.jpg")
    good = await add_photo(_jpeg(), "good.jpg")
    layout = {"paper": "A4", "per_page": 2, "caption": "name"}
    job, _ = await _export(client, broken.id, good.id, print_pages=layout)
    assert job["skipped"] == ["broken.jpg"]
    assert len(pages) == 1 and "good" in pages[0]


@pytest.mark.asyncio
async def test_a_full_disk_is_not_the_fault_of_a_photo(
    client, add_photo, monkeypatch  # noqa: F811
):
    broken = await add_photo(b"damaged", "broken.jpg")
    good = await add_photo(_jpeg(), "good.jpg")
    monkeypatch.setattr(export_jobs.shutil, "disk_usage", lambda _: MagicMock(free=0))
    response = await client.post(
        "/v1/export-jobs",
        json={"photo_ids": [str(broken.id), str(good.id)], "settings": {}},
    )
    job = (await client.get(f"/v1/export-jobs/{response.json()['id']}")).json()
    assert job["status"] == "failed"
    assert job["error_message"] == "The disk of the server is full."
