"""Correcting when photos were taken. The original files stay as they are."""

from __future__ import annotations

from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
from uuid import UUID

from sqlalchemy import or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..imaging import capture_date
from . import ai_consent
from .pairing import library_pairs, stacks_pairs

_CHUNK = 500


def _camera_time(value: datetime | None) -> datetime | None:
    """The time on the clock of the camera, which is stored as if it were UTC."""
    return value.replace(tzinfo=timezone.utc) if value else None


def corrected_date(asset: models.Asset) -> datetime | None:
    """The capture date, if it is not the one in the file."""
    date = _camera_time(asset.taken_at)
    return date if date != capture_date(asset.metadata_json or {}) else None


async def with_pairs(
    db: AsyncSession, asset_ids: set[UUID], user_id: UUID
) -> set[UUID]:
    """Adds the other file of each JPEG and RAW pair.

    A file can have another partner in each project, so theirs are added as well.
    """
    pair = models.ProjectAssetPair
    result = set(asset_ids)
    ids = list(asset_ids)
    while ids:
        found: set[UUID] = set()
        for start in range(0, len(ids), _CHUNK):
            chunk = ids[start : start + _CHUNK]
            rows = await db.execute(
                select(pair.jpeg_asset_id, pair.raw_asset_id).where(
                    or_(pair.jpeg_asset_id.in_(chunk), pair.raw_asset_id.in_(chunk))
                )
            )
            found.update(asset_id for row in rows for asset_id in row)
        ids = list(found - result)
        result |= found
    if await stacks_pairs(db, user_id):
        ids = list(asset_ids)
        for start in range(0, len(ids), _CHUNK):
            chunk = ids[start : start + _CHUNK]
            pairs = await library_pairs(db, user_id, chunk)
            chosen = {pairs.get(asset_id) for asset_id in chunk}
            result.update(photo for photo, pair in pairs.items() if pair in chosen)
    return result


async def change_dates(
    db: AsyncSession, change: schemas.PhotoDatesChange, *, user_id: UUID
) -> list[schemas.PhotoDate]:
    """Returns the photos that have another date now."""
    restored = {photo.asset_id: photo for photo in change.dates or ()}
    asset_ids: Sequence[UUID] = list(
        restored or await with_pairs(db, set(change.asset_ids or ()), user_id)
    )
    changed: list[schemas.PhotoDate] = []
    asset = models.Asset
    columns = [asset.id, asset.taken_at, asset.date_chosen]
    if change.from_file:
        columns.append(asset.metadata_json)
    for start in range(0, len(asset_ids), _CHUNK):
        rows = await db.execute(
            select(*columns).where(
                asset.id.in_(asset_ids[start : start + _CHUNK]),
                asset.user_id == user_id,
            )
        )
        for asset_id, before, before_chosen, *metadata in rows:
            before, before_chosen = _camera_time(before), bool(before_chosen)
            chosen = not change.from_file
            if restored:
                after = restored[asset_id].taken_at
                chosen = restored[asset_id].chosen
            elif change.from_file:
                # Without data of the file, there is nothing to return to.
                after = capture_date(metadata[0]) if metadata[0] else before
            elif change.shift_seconds is not None:
                after = before and _shifted(before, change.shift_seconds)
            else:
                after = change.taken_at
            after = _camera_time(after)
            if after != before or (restored and chosen != before_chosen):
                changed.append(
                    schemas.PhotoDate(
                        asset_id=asset_id,
                        taken_at=after,
                        chosen=chosen,
                        previous=before,
                        previous_chosen=before_chosen,
                    )
                )
    if changed:
        moved = [photo.asset_id for photo in changed if photo.previous]
        await ai_consent.remember(db, user_id, moved, gone=False)
        await db.execute(
            update(asset),
            [
                {
                    "id": photo.asset_id,
                    "taken_at": photo.taken_at,
                    "date_chosen": photo.chosen,
                }
                for photo in changed
            ],
        )
        await db.commit()
    return changed


def _shifted(date: datetime, seconds: int) -> datetime:
    try:
        shifted = date + timedelta(seconds=seconds)
    except OverflowError:
        return date
    # Years with four digits, which SQLite can compare and exiftool can write.
    return shifted if 1000 <= shifted.year <= 9998 else date
