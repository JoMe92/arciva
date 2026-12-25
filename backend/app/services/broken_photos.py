"""Photos that arrived, but whose file is damaged."""

from __future__ import annotations

import mmap
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

from sqlalchemy import ColumnElement, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from .. import models

# Without a picture, the import still ends, because the file itself is kept.
NO_PICTURE = "DERIVATIVES_FAILED"
# A part of the picture is grey.
INCOMPLETE = "INCOMPLETE_FILE"
_FAILED = (models.AssetStatus.ERROR, models.AssetStatus.MISSING_SOURCE)
# Later, the memory card is empty and the news is of no use.
REPORTED_FOR = timedelta(days=7)
MOST_REPORTED = 100


def ends_too_early(path: Path) -> bool:
    """Whether a JPEG lacks its end, like after a faulty memory card.

    Decoders fill the missing part with grey and do not complain.
    """
    with path.open("rb") as file:
        if file.read(2) != b"\xff\xd8":
            return False
        with mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as data:
            at = 2
            # The thumbnail in the metadata has an end of its own, so skip to the pixels.
            while at + 4 <= len(data) and data[at] == 0xFF:
                marker = data[at + 1]
                if marker == 0xFF:
                    at += 1
                    continue
                if marker == 0xDA:
                    return data.find(b"\xff\xd9", at) < 0
                at += 2 + int.from_bytes(data[at + 2 : at + 4], "big")
            # Cut off before the pixels. Unknown structures get the benefit of the doubt.
            return at + 4 > len(data)


def is_broken(asset: models.Asset) -> bool:
    return asset.status in _FAILED or NO_PICTURE in (asset.metadata_warnings or "")


def without_picture() -> ColumnElement[bool]:
    """`is_broken` as a part of a query."""
    return or_(
        models.Asset.status.in_(_FAILED),
        models.Asset.metadata_warnings.contains(NO_PICTURE),
    )


async def recently_broken(db: AsyncSession, user_id: UUID) -> list[models.Asset]:
    """What the user should know before the memory card is erased, latest first."""
    asset = models.Asset
    query = (
        select(asset)
        .where(
            asset.user_id == user_id,
            asset.trashed_at.is_(None),
            asset.completed_at > datetime.now(timezone.utc) - REPORTED_FOR,
            text(models.BROKEN),
        )
        # Open pages ask all the time, and nearly all photos of an import are fine.
        .with_hint(asset, f"INDEXED BY {models.BROKEN_ASSETS}", "sqlite")
        .options(
            load_only(
                asset.original_filename,
                asset.metadata_warnings,
                asset.status,
                raiseload=True,
            )
        )
        .order_by(asset.created_at.desc(), asset.id)
        .limit(MOST_REPORTED)
    )
    return list((await db.scalars(query)).all())
