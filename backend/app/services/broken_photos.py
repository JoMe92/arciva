"""Photos that arrived, but whose file is damaged."""

from __future__ import annotations

import mmap
from codecs import getincrementaldecoder
from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import UUID

from sqlalchemy import ColumnElement, or_, select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from .. import models
from ..db import belongs_to

# Without a picture, the import still ends, because the file itself is kept.
NO_PICTURE = "DERIVATIVES_FAILED"
# A part of the picture is grey.
INCOMPLETE = "INCOMPLETE_FILE"
# Why there is no picture. Without one of them, nobody knows.
EMPTY = "EMPTY_FILE"
MAC_NOTES = "MAC_FILE"
NOT_A_PHOTO = "NOT_A_PHOTO"
TOO_LARGE = "TOO_LARGE"
# "._photo.jpg", which macOS puts next to a photo on memory cards and other drives.
_MAC_MAGIC = b"\x00\x05\x16\x07"
# Documents and archives, as those of offices are ZIP files.
_OTHER_FILES = (b"%PDF-", b"PK\x03\x04")
_ASCII_TEXT = bytes([9, 10, 12, 13, *range(32, 127)])
_BEYOND_ASCII = bytes(range(128, 256))
# From `native/src/photo.rs`, `decoding/pictures.py`, `decoding/films.py` and Pillow.
_WORDS_FOR_TOO_LARGE = ("megapixels", "too much memory", "too large", "exceeds limit")
_FAILED = (models.AssetStatus.ERROR, models.AssetStatus.MISSING_SOURCE)
# Later, the memory card is empty and the news is of no use.
REPORTED_FOR = timedelta(days=7)
MOST_REPORTED = 100


def _is_text(head: bytes) -> bool:
    """Whether a file begins with words, and not with what a faulty memory returns."""
    others = head.translate(None, _ASCII_TEXT)
    if len(set(head)) < 2 or others.translate(None, _BEYOND_ASCII):
        return False
    if len(others) * 5 < len(head):
        return True
    # Words of other scripts. Random bytes are hardly ever valid.
    try:
        getincrementaldecoder("utf-8")().decode(head)
    except UnicodeDecodeError:
        return False
    return True


def why_unreadable(path: Path, error: Exception) -> str | None:
    """The code of what is wrong with a file that could not be decoded."""
    if any(words in str(error) for words in _WORDS_FOR_TOO_LARGE):
        return TOO_LARGE
    with path.open("rb") as file:
        head = file.read(4096)
    if not head:
        return EMPTY
    if head.startswith(_MAC_MAGIC):
        return MAC_NOTES
    # Only what is certain: other files may be photos with a damaged beginning.
    if head.startswith(_OTHER_FILES) or _is_text(head):
        return NOT_A_PHOTO
    return None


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


async def projects_of(
    db: AsyncSession, user_id: UUID, photos: list[models.Asset]
) -> dict[UUID, list[UUID]]:
    """The projects of the account that each of the photos is in."""
    links = await db.execute(
        select(models.ProjectAsset.asset_id, models.ProjectAsset.project_id).where(
            models.ProjectAsset.asset_id.in_([photo.id for photo in photos]),
            belongs_to(models.ProjectAsset.user_id, user_id),
        )
    )
    projects: dict[UUID, list[UUID]] = {}
    for asset_id, project_id in links:
        projects.setdefault(asset_id, []).append(project_id)
    return projects
