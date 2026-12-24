"""Where photos were taken, by hand or from a GPS track. The original files stay as they
are."""

from __future__ import annotations

from bisect import bisect_left
from collections.abc import Sequence
from datetime import datetime, timezone
from math import asin, cos, radians, sin, sqrt
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from .photo_dates import with_pairs
from .photo_index import photo_place

_CHUNK = 500
#: Seconds. Further away from the next point, the place would be a guess.
_NEAR = 15 * 60
#: Metres. Many devices write no points while they stay at a place.
_SAME_SPOT = 200

_Point = tuple[float, float, float]


def _metres(a: _Point, b: _Point) -> float:
    south, north = radians(a[1]), radians(b[1])
    height = sin((north - south) / 2) ** 2
    width = sin(radians(b[2] - a[2]) / 2) ** 2
    return 2 * 6_371_000 * asin(sqrt(min(1, height + cos(south) * cos(north) * width)))


class Track:
    def __init__(self, track: schemas.GpsTrack) -> None:
        self._points: list[_Point] = sorted(track.points)
        self._times = [point[0] for point in self._points]
        self._ahead = track.utc_offset_minutes * 60

    def place_at(self, taken_at: datetime) -> schemas.ChosenPlace | None:
        """`taken_at` is the time on the clock of the camera, stored as UTC."""
        time = taken_at.replace(tzinfo=timezone.utc).timestamp() - self._ahead
        at = bisect_left(self._times, time)
        before = self._points[at - 1] if at else None
        after = self._points[at] if at < len(self._points) else None
        near = [
            point
            for point in (before, after)
            if point and abs(point[0] - time) <= _NEAR
        ]
        if before and after:
            across_date_line = abs(after[2] - before[2]) > 180
            if (len(near) == 2 or _metres(before, after) <= _SAME_SPOT) and (
                not across_date_line
            ):
                part = (time - before[0]) / (after[0] - before[0])
                return _place(
                    before[1] + part * (after[1] - before[1]),
                    before[2] + part * (after[2] - before[2]),
                )
        if not near:
            return None
        nearest = min(near, key=lambda point: abs(point[0] - time))
        return _place(nearest[1], nearest[2])


def _place(latitude: float, longitude: float) -> schemas.ChosenPlace:
    # Less than a metre.
    return schemas.ChosenPlace(
        latitude=round(latitude, 6), longitude=round(longitude, 6)
    )


async def change_places(
    db: AsyncSession, change: schemas.PhotoPlacesChange, *, user_id: UUID
) -> list[schemas.PhotoPlaceChanged]:
    """Returns the photos that have another place now."""
    restored = {photo.asset_id: photo.place for photo in change.photos or ()}
    asset_ids: Sequence[UUID] = list(
        restored or await with_pairs(db, set(change.asset_ids or ()), user_id)
    )
    track = Track(change.track) if change.track else None
    changed: list[schemas.PhotoPlaceChanged] = []
    for start in range(0, len(asset_ids), _CHUNK):
        assets = await db.scalars(
            select(models.Asset).where(
                models.Asset.id.in_(asset_ids[start : start + _CHUNK]),
                models.Asset.user_id == user_id,
            )
        )
        for asset in assets:
            before = schemas.ChosenPlace(**asset.place) if asset.place else None
            after = change.place
            if restored:
                after = restored[asset.id]
            elif track and change.track:
                has_place = asset.latitude is not None
                found = asset.taken_at and track.place_at(asset.taken_at)
                if not found or (has_place and not change.track.replace):
                    continue
                after = found
            if after == before:
                continue
            asset.place = after.model_dump() if after else None
            asset.latitude, asset.longitude = photo_place(
                asset.metadata_json, asset.place
            )
            changed.append(
                schemas.PhotoPlaceChanged(
                    asset_id=asset.id, place=after, previous=before
                )
            )
    if changed:
        await db.commit()
    return changed
