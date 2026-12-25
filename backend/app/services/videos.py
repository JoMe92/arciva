"""Videos are kept as they are. A picture of them stands for them among the photos."""

from __future__ import annotations

from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import VIDEO_EXTENSIONS, VIDEO_FORMATS
from ..decoding import pool
from ..sql import one_of

#: What browsers are told. They play QuickTime files only as MP4, which are alike.
_MEDIA_TYPES = {
    ".webm": "video/webm",
    ".mkv": "video/x-matroska",
    ".avi": "video/x-msvideo",
    ".wmv": "video/x-ms-wmv",
    ".mpg": "video/mpeg",
    ".mpeg": "video/mpeg",
    ".mts": "video/mp2t",
    ".m2ts": "video/mp2t",
}


def supports(name: str | Path) -> bool:
    return Path(name).suffix.lower() in VIDEO_EXTENSIONS


async def are_among(db: AsyncSession, asset_ids: list[UUID]) -> bool:
    found = select(models.Asset.id).where(
        one_of(models.Asset.id, asset_ids), models.Asset.format.in_(VIDEO_FORMATS)
    )
    return await db.scalar(found.limit(1)) is not None


def media_type(name: str | Path) -> str:
    return _MEDIA_TYPES.get(Path(name).suffix.lower(), "video/mp4")


def picture(path: Path) -> bytes:
    """An upright picture of the video. Raises ValueError if it cannot be read."""
    try:
        return pool.ask("films", path, {"operation": "picture"})[1]
    except pool.DecodingError as exc:
        raise ValueError(f"cannot read the video: {exc}") from exc
