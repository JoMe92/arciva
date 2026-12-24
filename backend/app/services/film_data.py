"""What a user knows about photos on film: the film, the camera, the frame and so on.

A scan only knows the scanner. The original files stay as they are.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from .photo_dates import with_pairs
from .photo_index import index_photo

_CHUNK = 500
#: These are worth suggesting for other photos.
_REPEATED = ("stock", "format", "camera", "lens", "roll", "process", "lab", "scanner")
_MOST_SUGGESTIONS = 50


async def _frames(
    db: AsyncSession, asset_ids: Sequence[UUID], first: int, user_id: UUID
) -> dict[UUID, int]:
    """Counts the photos. Both files of a JPEG and RAW pair show the same frame."""
    frames: dict[UUID, int] = {}
    for asset_id in dict.fromkeys(asset_ids):
        if asset_id in frames:
            continue
        number = first
        first += 1
        for id_ in await with_pairs(db, {asset_id}, user_id):
            frames.setdefault(id_, number)
    return frames


async def change_film_data(
    db: AsyncSession, change: schemas.FilmDataChange, *, user_id: UUID
) -> list[schemas.FilmDataChanged]:
    """Returns the photos for which something else is known now."""
    restored = {photo.asset_id: photo.film.known() for photo in change.photos or ()}
    asset_ids: Sequence[UUID] = list(
        restored or await with_pairs(db, set(change.asset_ids or ()), user_id)
    )
    frames = (
        await _frames(db, change.asset_ids or (), change.first_frame, user_id)
        if change.first_frame is not None
        else {}
    )
    known = change.film.known() if change.film else {}
    given = change.film.model_fields_set if change.film else set()
    changed: list[schemas.FilmDataChanged] = []
    for start in range(0, len(asset_ids), _CHUNK):
        assets = await db.scalars(
            select(models.Asset).where(
                models.Asset.id.in_(asset_ids[start : start + _CHUNK]),
                models.Asset.user_id == user_id,
            )
        )
        for asset in assets:
            before: dict[str, Any] = asset.film or {}
            if restored:
                after = restored[asset.id]
            else:
                after = {k: v for k, v in before.items() if k not in given} | known
                if asset.id in frames:
                    after["frame"] = frames[asset.id]
            if after == before:
                continue
            asset.film = after or None
            index_photo(asset)
            changed.append(
                schemas.FilmDataChanged(
                    asset_id=asset.id,
                    film=schemas.FilmData(**after),
                    previous=schemas.FilmData(**before),
                )
            )
    if changed:
        await db.commit()
    return changed


async def known_film_data(db: AsyncSession, *, user_id: UUID) -> dict[str, list[str]]:
    """What was entered for other photos, the most frequent first."""
    rows = await db.scalars(
        select(models.Asset.film).where(
            models.Asset.user_id == user_id, models.Asset.film.is_not(None)
        )
    )
    counts: dict[str, Counter[str]] = {name: Counter() for name in _REPEATED}
    for film in rows:
        for name, count in counts.items():
            if value := (film or {}).get(name):
                count[value] += 1
    return {
        name: [value for value, _ in count.most_common(_MOST_SUGGESTIONS)]
        for name, count in counts.items()
    }
