from __future__ import annotations

import logging
import os
from typing import Dict, List, NamedTuple, Tuple
from uuid import UUID

from sqlalchemy import String, select, type_coerce, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import JPEG_EXTENSIONS, RAW_EXTENSIONS
from .folders import shot_folders

logger = logging.getLogger("arciva.pairing")


def _split(filename: str | None) -> tuple[str | None, str | None]:
    """The name without folder and extension, and whether it is a JPEG or a RAW file."""
    stem, extension = os.path.splitext(os.path.basename(filename or ""))
    extension = extension.lower()
    kind = None
    if extension in JPEG_EXTENSIONS:
        kind = "jpeg"
    elif extension in RAW_EXTENSIONS:
        kind = "raw"
    return stem.strip() or None, kind


class _Link(NamedTuple):
    id: UUID
    pair_id: UUID | None


class _Photo(NamedTuple):
    id: UUID
    original_filename: str


# A project can have thousands of photos and this runs whenever it is opened, so ids
# stay the text that SQLite has until they are needed.
_COLUMNS = (
    type_coerce(models.ProjectAsset.id, String).label("link_id"),
    type_coerce(models.ProjectAsset.pair_id, String).label("pair_id"),
    type_coerce(models.Asset.id, String).label("photo_id"),
    models.Asset.original_filename,
)


async def _set_pairs(db: AsyncSession, pairs: Dict[UUID, UUID | None]) -> None:
    if pairs:
        await db.execute(
            update(models.ProjectAsset),
            [{"id": link_id, "pair_id": pair_id} for link_id, pair_id in pairs.items()],
        )


async def sync_project_pairs(db: AsyncSession, project_id: UUID) -> None:
    raw_rows = (
        await db.execute(
            select(*_COLUMNS)
            .select_from(models.ProjectAsset)
            .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
            .where(models.ProjectAsset.project_id == project_id)
        )
    ).all()

    files = [_split(row.original_filename) for row in raw_rows]
    # Without a RAW file there are no pairs, only links to pairs that were.
    has_raw = any(kind == "raw" for _, kind in files)
    rows = [
        (
            _Link(UUID(row.link_id), UUID(row.pair_id) if row.pair_id else None),
            _Photo(UUID(row.photo_id), row.original_filename),
            *file,
        )
        for row, file in zip(raw_rows, files)
        if has_raw or row.pair_id
    ]

    # Cameras give the same names again, and exports keep those of their originals.
    folders = await shot_folders(db, project_id) if rows else {}

    buckets: Dict[str, Dict[str, List[Tuple[_Link, _Photo]]]] = {}
    display_names: Dict[str, str] = {}

    for link, asset, base, kind in rows:
        if not kind or not base:
            continue
        folder = folders.get(asset.id, "")
        if folder is None:
            continue
        if folder:
            base = f"{folder}/{base}"
        key = base.lower()
        bucket = buckets.setdefault(key, {"jpeg": [], "raw": []})
        bucket[kind].append((link, asset))
        display_names.setdefault(key, base)

    targets: Dict[
        str,
        Tuple[
            Tuple[_Link, _Photo],
            Tuple[_Link, _Photo],
        ],
    ] = {}
    for key, bucket in buckets.items():
        jpeg_items = bucket["jpeg"]
        raw_items = bucket["raw"]
        if len(jpeg_items) == 1 and len(raw_items) == 1:
            targets[key] = (jpeg_items[0], raw_items[0])
        elif len(jpeg_items) > 1 or len(raw_items) > 1:
            logger.warning(
                "pairing: skipped basename=%s project=%s jpeg_count=%s " "raw_count=%s",
                display_names.get(key, key),
                project_id,
                len(jpeg_items),
                len(raw_items),
            )

    if not targets:
        # Clear stale pair references if necessary.
        existing_pairs = (
            (
                await db.execute(
                    select(models.ProjectAssetPair).where(
                        models.ProjectAssetPair.project_id == project_id
                    )
                )
            )
            .scalars()
            .all()
        )
        if not existing_pairs:
            return
        await _set_pairs(db, {link.id: None for link, *_ in rows if link.pair_id})
        for pair in existing_pairs:
            await db.delete(pair)
        await db.commit()
        return

    existing_pairs = (
        (
            await db.execute(
                select(models.ProjectAssetPair).where(
                    models.ProjectAssetPair.project_id == project_id
                )
            )
        )
        .scalars()
        .all()
    )
    existing_by_key = {pair.basename.lower(): pair for pair in existing_pairs}
    existing_by_asset: Dict[UUID, models.ProjectAssetPair] = {}
    for pair in existing_pairs:
        existing_by_asset[pair.jpeg_asset_id] = pair
        existing_by_asset[pair.raw_asset_id] = pair

    asset_pair_map: Dict[UUID, UUID] = {}
    seen_pair_ids: set[UUID] = set()
    changed = False
    links: Dict[UUID, UUID | None] = {}

    for key, (
        (jpeg_link, jpeg_asset),
        (raw_link, raw_asset),
    ) in targets.items():
        pair = (
            existing_by_key.get(key)
            or existing_by_asset.get(jpeg_asset.id)
            or existing_by_asset.get(raw_asset.id)
        )
        if pair and key not in existing_by_key:
            existing_by_key[key] = pair
        basename = display_names.get(
            key,
            jpeg_asset.original_filename or raw_asset.original_filename or key,
        )
        if pair is None:
            pair = models.ProjectAssetPair(
                project_id=project_id,
                basename=basename,
                jpeg_asset_id=jpeg_asset.id,
                raw_asset_id=raw_asset.id,
            )
            db.add(pair)
            await db.flush()
            existing_by_key[key] = pair
            existing_by_asset[jpeg_asset.id] = pair
            existing_by_asset[raw_asset.id] = pair
            changed = True
        else:
            if pair.jpeg_asset_id != jpeg_asset.id:
                old_jpeg = pair.jpeg_asset_id
                pair.jpeg_asset_id = jpeg_asset.id
                if old_jpeg in existing_by_asset:
                    existing_by_asset.pop(old_jpeg, None)
                existing_by_asset[jpeg_asset.id] = pair
                changed = True
            if pair.raw_asset_id != raw_asset.id:
                old_raw = pair.raw_asset_id
                pair.raw_asset_id = raw_asset.id
                if old_raw in existing_by_asset:
                    existing_by_asset.pop(old_raw, None)
                existing_by_asset[raw_asset.id] = pair
                changed = True
            if pair.basename != basename:
                old_key = pair.basename.lower()
                pair.basename = basename
                existing_by_key.pop(old_key, None)
                existing_by_key[key] = pair
                changed = True
        asset_pair_map[jpeg_asset.id] = pair.id
        asset_pair_map[raw_asset.id] = pair.id
        seen_pair_ids.add(pair.id)

        if jpeg_link.pair_id != pair.id:
            links[jpeg_link.id] = pair.id
        if raw_link.pair_id != pair.id:
            links[raw_link.id] = pair.id

    for link, asset, *_ in rows:
        if asset.id not in asset_pair_map and link.pair_id is not None:
            links[link.id] = None

    if links:
        await _set_pairs(db, links)
        changed = True

    for pair in existing_pairs:
        if pair.id not in seen_pair_ids:
            await db.delete(pair)
            changed = True

    if changed:
        await db.commit()
