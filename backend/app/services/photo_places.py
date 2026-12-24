"""Where photos were taken, for the map."""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable
from typing import Any

from pydantic import ValidationError
from sqlalchemy import ColumnElement, and_, or_

from .. import models, schemas
from ..deps import get_settings

#: Decimals of a degree, about 11 m. One spot is one place, although GPS wavers.
_DECIMALS = 4


def area_condition(value: Any) -> ColumnElement[bool]:
    """Photos in a part of the map. Raises ``ValueError``."""
    try:
        area = schemas.MapArea.model_validate(value)
    except ValidationError as exc:
        raise ValueError("area needs south, west, north and east in degrees") from exc
    longitude = models.Asset.longitude
    joined = and_ if area.west <= area.east else or_
    return and_(
        models.Asset.latitude.between(area.south, area.north),
        joined(longitude >= area.west, longitude <= area.east),
    )


def count_places(points: Iterable[tuple[float, float]]) -> list[schemas.PhotoPlace]:
    counts = Counter(
        (round(latitude, _DECIMALS), round(longitude, _DECIMALS))
        for latitude, longitude in points
    )
    return [
        schemas.PhotoPlace(latitude=latitude, longitude=longitude, asset_count=count)
        for (latitude, longitude), count in counts.items()
    ]


def map_tiles() -> schemas.MapTiles | None:
    settings = get_settings()
    if not settings.map_tiles_url:
        return None
    return schemas.MapTiles(
        url=settings.map_tiles_url, attribution=settings.map_tiles_attribution
    )
