"""The folders photos had on the computer they were imported from."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable, Sequence
from pathlib import PurePath
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    Integer,
    Select,
    String,
    cast,
    delete,
    func,
    select,
    type_coerce,
)
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import RAW_EXTENSIONS

#: PostgreSQL cannot index much longer texts.
_MAX_LENGTH = 500
#: Words in the name of a folder with finished photos.
EXPORT_WORDS = {
    "export",
    "exports",
    "exported",
    "exporte",
    "exportiert",
    "exportierte",
    "delivery",
    "deliveries",
    "delivered",
    "lieferung",
    "lieferungen",
    "edited",
    "retouched",
    "bearbeitet",
    "bearbeitete",
}
#: Folders that only separate the files of a shot by their type.
_TYPE_FOLDERS = {
    "raw",
    "raws",
    "jpg",
    "jpgs",
    "jpeg",
    "jpegs",
    "original",
    "originals",
    "originale",
}
_LETTERS = re.compile(r"[^\W\d_]+")


def clean_folder(path: str | None) -> str | None:
    """The path with `/` between its folders, or None for a file without one."""
    text = unicodedata.normalize("NFC", (path or "").replace("\\", "/"))
    text = "".join(char for char in text if char.isprintable())
    parts = [part.strip() for part in text.split("/")]
    cleaned = "/".join(part for part in parts if part not in ("", ".", ".."))
    return cleaned[:_MAX_LENGTH].strip("/ ") or None


def is_export_folder(path: str) -> bool:
    words = _LETTERS.findall(path.casefold())
    return not EXPORT_WORDS.isdisjoint(words)


def remember_folder(
    asset: models.Asset, folder: str | None
) -> models.AssetFolder | None:
    path = clean_folder(folder)
    if not path:
        return None
    # No program exports RAW files, so one in such a folder is an original.
    is_raw = PurePath(asset.original_filename).suffix.lower() in RAW_EXTENSIONS
    return models.AssetFolder(
        asset_id=asset.id,
        user_id=asset.user_id,
        path=path,
        exported=not is_raw and is_export_folder(path),
    )


async def take_over_folders(db: AsyncSession, source: UUID, target: UUID) -> None:
    """The same file was found again, maybe in another folder."""
    folder = models.AssetFolder
    known = select(folder.path).where(folder.asset_id == target)
    found = (
        await db.scalars(
            select(folder).where(folder.asset_id == source, folder.path.not_in(known))
        )
    ).all()
    for entry in found:
        db.add(
            folder(
                asset_id=target,
                user_id=entry.user_id,
                path=entry.path,
                exported=entry.exported,
            )
        )
    await db.execute(delete(folder).where(folder.asset_id == source))


def is_exported() -> ColumnElement[int]:
    """1 for a photo that is only in folders for exports. For queries of photos."""
    folder = models.AssetFolder
    return (
        select(func.min(cast(folder.exported, Integer)))
        .where(folder.asset_id == models.Asset.id)
        .correlate(models.Asset)
        .scalar_subquery()
    )


def origin_condition(origin: str) -> ColumnElement[bool]:
    exported = func.coalesce(is_exported(), 0)
    return exported == (1 if origin == "export" else 0)


def in_folder(user_id: UUID, path: str) -> ColumnElement[bool]:
    """Photos in the folder and in all folders below it."""
    folder = models.AssetFolder
    # LIKE would ignore the case in SQLite.
    below = func.substr(folder.path, 1, len(path) + 1) == f"{path}/"
    return models.Asset.id.in_(
        select(folder.asset_id).where(
            folder.user_id == user_id, (folder.path == path) | below
        )
    )


class PhotoFolders(NamedTuple):
    paths: list[str]
    exported: bool


async def load_folders(
    db: AsyncSession, asset_ids: Sequence[UUID]
) -> dict[UUID, PhotoFolders]:
    folder = models.AssetFolder
    rows = await db.execute(
        select(folder.asset_id, folder.path, folder.exported)
        .where(folder.asset_id.in_(asset_ids))
        .order_by(folder.exported, folder.path)
    )
    found: dict[UUID, PhotoFolders] = {}
    for asset_id, path, exported in rows:
        # Originals come first, so the first folder decides.
        found.setdefault(asset_id, PhotoFolders([], exported)).paths.append(path)
    return found


class FolderCount(NamedTuple):
    path: str
    asset_count: int
    exported: bool


async def count_folders(
    db: AsyncSession, user_id: UUID, photos: Select
) -> list[FolderCount]:
    """All folders with the photos in and below them. A photo counts once in each."""
    folder = models.AssetFolder
    rows = await db.execute(
        # Thousands of ids stay the text that SQLite has.
        select(folder.path, type_coerce(folder.asset_id, String)).where(
            folder.user_id == user_id, folder.asset_id.in_(photos)
        )
    )
    direct: dict[str, set[str]] = {}
    for path, asset_id in rows:
        direct.setdefault(path, set()).add(asset_id)
    total: dict[str, set[str]] = {}
    for path, ids in direct.items():
        parts = path.split("/")
        for depth in range(1, len(parts) + 1):
            total.setdefault("/".join(parts[:depth]), set()).update(ids)
    return [
        FolderCount(path, len(ids), is_export_folder(path))
        for path, ids in sorted(
            total.items(), key=lambda item: item[0].casefold().split("/")
        )
    ]


async def folder_paths(db: AsyncSession, user_id: UUID) -> list[str]:
    folder = models.AssetFolder
    return list(
        await db.scalars(
            select(folder.path).where(folder.user_id == user_id).distinct()
        )
    )


def _shot_folder(path: str) -> str:
    """The same for `May/RAW` and `May/JPEG`, whose files belong together."""
    parts = path.casefold().split("/")
    while parts and parts[-1] in _TYPE_FOLDERS:
        parts.pop()
    return "/".join(parts)


async def shot_folders(
    db: AsyncSession, project_id: UUID, asset_ids: Iterable[UUID] | None = None
) -> dict[UUID, str | None]:
    """Where the shot of each photo of a project is, None for exported photos.

    With ids, only of these photos.
    """
    folder = models.AssetFolder
    query = (
        select(folder.asset_id, folder.path, folder.exported)
        .join(models.ProjectAsset, models.ProjectAsset.asset_id == folder.asset_id)
        .where(models.ProjectAsset.project_id == project_id)
        .order_by(folder.exported, folder.path)
    )
    if asset_ids is None:
        rows = list(await db.execute(query))
    else:
        rows = []
        ids = list(asset_ids)
        # SQLite limits the number of values in one statement.
        for start in range(0, len(ids), 500):
            batch = ids[start : start + 500]
            rows += await db.execute(query.where(folder.asset_id.in_(batch)))
    found: dict[UUID, str | None] = {}
    for asset_id, path, exported in rows:
        found.setdefault(asset_id, None if exported else _shot_folder(path))
    return found
