"""Videos are kept as they are. A picture of them stands for them among the photos."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import VIDEO_EXTENSIONS, VIDEO_FORMATS

#: Many videos begin with a black or blurred picture.
_SKIPPED_SECONDS = 1
_JPEG_QUALITY = 90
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
        models.Asset.id.in_(asset_ids), models.Asset.format.in_(VIDEO_FORMATS)
    )
    return await db.scalar(found.limit(1)) is not None


def media_type(name: str | Path) -> str:
    return _MEDIA_TYPES.get(Path(name).suffix.lower(), "video/mp4")


def picture(path: Path) -> bytes:
    """An upright picture of the video. Raises ValueError if it cannot be read."""
    # Takes a while to load, and most processes never need it.
    import av

    try:
        with av.open(str(path)) as video:
            stream = video.streams.video[0]
            length = (video.duration or 0) / av.time_base
            if length > 2 * _SKIPPED_SECONDS:
                video.seek(_SKIPPED_SECONDS * av.time_base)
            frame = next(video.decode(stream))
            image = frame.to_image()
            # Phones film on their side and note how to turn the video.
            if frame.rotation:
                image = image.rotate(frame.rotation, expand=True)
    # Damaged files raise nearly anything.
    except Exception as exc:
        raise ValueError(f"cannot read the video: {exc}") from exc
    buffer = BytesIO()
    image.convert("RGB").save(buffer, "JPEG", quality=_JPEG_QUALITY)
    return buffer.getvalue()
