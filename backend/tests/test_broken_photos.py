"""Users learn which photos could not be read, before they erase the memory card."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from io import BytesIO

import numpy as np
import pytest
from PIL import Image

from backend.app import models
from backend.app.services.broken_photos import (
    ends_too_early,
    projects_of,
    why_unreadable,
)
from backend.tests.test_image_pipeline import USER_ID, add_photo  # noqa: F401  fixture


def _asset(name: str, user_id: uuid.UUID = USER_ID, **values) -> models.Asset:
    return models.Asset(
        user_id=user_id,
        original_filename=name,
        format="JPEG",
        mime="image/jpeg",
        size_bytes=1,
        **{
            "status": models.AssetStatus.READY,
            "completed_at": datetime.now(timezone.utc),
            "metadata_warnings": "EXIF_UNAVAILABLE\nDERIVATIVES_FAILED",
            **values,
        },
    )


@pytest.mark.asyncio
async def test_only_own_photos_of_the_last_days(client, TestSessionLocal):
    now = datetime.now(timezone.utc)
    async with TestSessionLocal() as db:
        stranger = models.User(
            email=f"{uuid.uuid4().hex}@example.com", password_hash="x"
        )
        db.add(stranger)
        await db.flush()
        db.add_all(
            [
                _asset("no-picture.jpg"),
                _asset(
                    "failed.jpg",
                    status=models.AssetStatus.ERROR,
                    metadata_warnings=None,
                ),
                _asset("half.jpg", metadata_warnings="INCOMPLETE_FILE"),
                _asset("good.jpg", metadata_warnings="EXIF_UNAVAILABLE"),
                _asset("old.jpg", completed_at=now - timedelta(days=30)),
                _asset("trashed.jpg", trashed_at=now),
                _asset("somebody-else.jpg", stranger.id),
            ]
        )
        await db.commit()
    broken = (await client.get("/v1/processing")).json()["broken"]
    names = {photo["name"] for photo in broken}
    assert {"no-picture.jpg", "failed.jpg", "half.jpg"} <= names
    assert not names & {"good.jpg", "old.jpg", "trashed.jpg", "somebody-else.jpg"}


@pytest.mark.asyncio
async def test_the_news_say_why_and_where(client, TestSessionLocal):
    async with TestSessionLocal() as db:
        photo = _asset("empty.jpg", metadata_warnings="DERIVATIVES_FAILED\nEMPTY_FILE")
        project = models.Project(user_id=USER_ID, title="Trip")
        db.add_all([photo, project])
        await db.flush()
        db.add(
            models.ProjectAsset(
                project_id=project.id, asset_id=photo.id, user_id=USER_ID
            )
        )
        await db.commit()
        wanted = {
            "asset_id": str(photo.id),
            "name": "empty.jpg",
            "warnings": ["DERIVATIVES_FAILED", "EMPTY_FILE"],
            "projects": [str(project.id)],
        }
    assert wanted in (await client.get("/v1/processing")).json()["broken"]


@pytest.mark.asyncio
async def test_projects_of_others_stay_unknown(TestSessionLocal):
    async with TestSessionLocal() as db:
        stranger = models.User(
            email=f"{uuid.uuid4().hex}@example.com", password_hash="x"
        )
        db.add(stranger)
        await db.flush()
        photo = _asset("theirs.jpg", stranger.id)
        project = models.Project(user_id=stranger.id, title="Theirs")
        db.add_all([photo, project])
        await db.flush()
        db.add(
            models.ProjectAsset(
                project_id=project.id, asset_id=photo.id, user_id=stranger.id
            )
        )
        await db.flush()
        assert await projects_of(db, stranger.id, [photo]) == {photo.id: [project.id]}
        assert await projects_of(db, USER_ID, [photo]) == {}


@pytest.mark.parametrize(
    ("data", "why"),
    [
        ("Einkaufsliste: Brot, Käse, Äpfel\n".encode("latin-1"), "NOT_A_PHOTO"),
        ("Список покупок: хлеб\n".encode() * 200, "NOT_A_PHOTO"),
        (b"%PDF-1.7\n\x00\x01", "NOT_A_PHOTO"),
        # What a faulty memory card returns is no text, but a damaged photo.
        (b"\xff" * 5000, None),
        (b"\x00" * 5000, None),
        (b"U" * 5000, None),
        (b"\xff\xfe" * 2500, None),
        (bytes(range(128, 256)) * 40, None),
    ],
)
def test_only_real_text_is_no_photo(tmp_path, data, why):
    path = tmp_path / "photo.jpg"
    path.write_bytes(data)
    assert why_unreadable(path, ValueError("no picture")) == why


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("data", "name", "why"),
    [
        (b"", "empty.jpg", "EMPTY_FILE"),
        (b"Shopping list: bread", "list.png", "NOT_A_PHOTO"),
        (b"\x00\x05\x16\x07\x00\x02\x00\x00Mac OS X", "._a.jpg", "MAC_FILE"),
        (b"\xff\xd8\xff\xe0\x00\x01\x02", "half.jpg", None),
    ],
)
async def test_import_says_why_there_is_no_picture(
    add_photo, TestSessionLocal, data, name, why  # noqa: F811
):
    from backend.worker import worker

    photo = await add_photo(data, name, imported=False)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        codes = asset.metadata_warnings.splitlines()
    assert "DERIVATIVES_FAILED" in codes
    known = {"EMPTY_FILE", "NOT_A_PHOTO", "MAC_FILE", "TOO_LARGE"} & set(codes)
    assert known == ({why} if why else set())


def test_too_large_is_not_damaged(tmp_path):
    import arciva_imaging

    path = tmp_path / "huge.png"
    Image.new("L", (3000, 1000)).save(path)
    arciva_imaging.limit_pixels(1_000_000)
    try:
        with pytest.raises(ValueError) as refused:
            arciva_imaging.process_photo(path.read_bytes(), [], 0)
    finally:
        arciva_imaging.limit_pixels(210_000_000)
    assert why_unreadable(path, refused.value) == "TOO_LARGE"


def _jpeg(**options) -> bytes:
    noise = np.random.default_rng(1).integers(0, 255, (200, 300, 3), "uint8")
    with BytesIO() as buffer:
        Image.fromarray(noise).save(buffer, "JPEG", **options)
        return buffer.getvalue()


def test_files_that_end_too_early(tmp_path):
    # A thumbnail in the metadata must not be taken for the end of the photo.
    exif = b"Exif\x00\x00" + _jpeg()[-200:]
    path = tmp_path / "photo.jpg"
    for photo in (_jpeg(), _jpeg(exif=exif), _jpeg(progressive=True, exif=exif)):
        for data, damaged in (
            (photo, False),
            (photo + b"more of the camera", False),
            (photo[: len(photo) // 2], True),
            (photo[:100], True),
        ):
            path.write_bytes(data)
            assert ends_too_early(path) is damaged
    path.write_bytes(b"no photo at all")
    assert not ends_too_early(path)
