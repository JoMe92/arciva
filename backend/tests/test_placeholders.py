from __future__ import annotations

import base64
import uuid
from datetime import datetime, timezone
from io import BytesIO
from unittest.mock import AsyncMock

import numpy as np
import pytest
from PIL import Image
from sqlalchemy import select, update

from backend.app import models
from backend.app.services import derivatives, placeholders, turning
from backend.app.storage import PosixStorage
from test_image_pipeline import USER_ID, _jpeg, add_photo  # noqa: F401


def _halves() -> Image.Image:
    """Red on the left, blue on the right."""
    picture = Image.new("RGB", (300, 200), (220, 30, 30))
    picture.paste((30, 30, 220), (150, 0, 300, 200))
    return picture


def _bytes(picture: Image.Image) -> bytes:
    with BytesIO() as buffer:
        picture.save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


def test_is_what_the_code_of_its_author_makes():
    points = np.random.default_rng(1).integers(0, 256, (48, 64, 3), np.uint8)
    # Written by rgbaToThumbHash of thumbhash 0.1.1 for the same points.
    assert (
        placeholders.of_picture(Image.fromarray(points))
        == "IPgBBYJemgihVpykWGaWyPp1MR0M"
    )


def test_fits_into_its_column_in_every_shape():
    room = models.Asset.__table__.c.placeholder.type.length
    for size in [(1, 1), (400, 1), (1, 400), (100, 100), (256, 171), (171, 256)]:
        text = placeholders.of_picture(Image.effect_noise(size, 90))
        assert len(text) <= room
        # The side that is longer, which gives the tile its form.
        assert bool(base64.b64decode(text)[4] & 0x80) == (size[0] > size[1])


def test_a_damaged_file_has_none(tmp_path):
    assert placeholders.of_file(b"damaged") is None
    assert placeholders.of_file(tmp_path / "missing.jpg") is None


async def _of(session, photo) -> str | None:
    async with session() as db:
        return await db.scalar(
            select(models.Asset.placeholder)
            .where(models.Asset.id == photo.id)
            .execution_options(include_deleted=True)
        )


@pytest.mark.asyncio
async def test_new_photos_have_one_and_turning_changes_it(
    app, client, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    from backend.app.security import get_current_user
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    photo = await add_photo(_bytes(_halves()), imported=False)
    await worker.ingest_asset({"redis": AsyncMock()}, str(photo.id))
    first = await _of(TestSessionLocal, photo)
    assert first
    listed = (await client.get("/v1/image-hub/assets")).json()["assets"]
    # Photos of other tests may have none, and the answer then leaves it out.
    assert first in [item.get("placeholder") for item in listed]
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.commit()
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: other)
    assert (await client.get("/v1/image-hub/assets")).json()["assets"] == []

    async def turn(quarters: int) -> str | None:
        async with TestSessionLocal() as db:
            await turning.turn_photos(db, [photo.id], quarters, user_id=USER_ID)
        return await _of(TestSessionLocal, photo)

    turned = await turn(1)
    assert turned and turned != first
    # Its files are there already, so nothing is made again.
    assert await turn(3) == first


@pytest.mark.asyncio
async def test_photos_from_before_get_one(
    add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(worker, "IMPORTS", worker._Imports())
    monkeypatch.setattr(worker, "PLACEHOLDER_BATCH", 2)
    storage = PosixStorage.from_env()
    photos = [await add_photo(_jpeg()) for _ in range(5)]
    without_file, in_trash, *_ = photos
    async with TestSessionLocal() as db:
        for photo in photos[1:]:
            asset = await db.get(models.Asset, photo.id)
            await derivatives.create_missing_derivatives(
                db, asset, storage, (derivatives.THUMB_VARIANT,)
            )
        await db.flush()
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id == in_trash.id)
            .values(trashed_at=datetime.now(timezone.utc))
        )
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id.in_([photo.id for photo in photos]))
            .values(placeholder=None)
        )
        # Photos of other tests would have their turn in these steps as well.
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id.not_in([photo.id for photo in photos]))
            .values(placeholder="other")
        )
        await db.commit()
        ids = [photo.id for photo in photos]
        seen = select(models.Asset.id, models.Asset.changed_at).where(
            models.Asset.id.in_(ids)
        )
        before = set((await db.execute(seen)).all())

    redis = AsyncMock()
    with worker.IMPORTS.one():
        await worker.create_missing_placeholders({"redis": redis})
    assert not await _of(TestSessionLocal, photos[-1])
    redis.enqueue_job.assert_awaited_once_with(
        "create_missing_placeholders", None, _defer_by=worker.IMPORT_PAUSE_SECONDS
    )

    monkeypatch.setattr(worker, "IMPORTS", worker._Imports())
    # In steps, so that other work has its turn between them.
    monkeypatch.setattr(worker, "PLACEHOLDERS_AT_ONCE", 4)
    redis.reset_mock()
    await worker.create_missing_placeholders({"redis": redis}, str(uuid.UUID(int=0)))
    redis.enqueue_job.assert_awaited_once()
    _, after = redis.enqueue_job.await_args.args
    left = [photo for photo in photos if str(photo.id) > after]
    assert len(left) == 1
    assert not await _of(TestSessionLocal, left[0])
    # After a restart, it begins anew with those that have none.
    await worker.create_missing_placeholders({"redis": redis})
    redis.enqueue_job.assert_awaited_once()
    assert not await _of(TestSessionLocal, without_file)
    for photo in photos[1:]:
        assert await _of(TestSessionLocal, photo)
    # Devices do not read the whole library again.
    async with TestSessionLocal() as db:
        assert set((await db.execute(seen)).all()) == before
