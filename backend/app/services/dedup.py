from __future__ import annotations

import logging
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import func, select, delete, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..storage import PosixStorage
from . import ai_consent, annotations, device_changes, photo_stacks
from .folders import take_over_folders
from .known_files import content_keys, hand_over_files, retire_ids
from .links import link_asset_to_project
from .moving.arrival import bring_over
from .pairing import match_again, pair_photos, places_of

logger = logging.getLogger("arciva.dedup")


async def find_content_key(
    db: AsyncSession, asset: models.Asset, sha256: str
) -> tuple[str, models.Asset | None]:
    """The key for the files of an asset, and the same photo in its account, if any."""
    keys = content_keys(sha256, asset.user_id)
    others = (
        (
            await db.execute(
                select(models.Asset).where(
                    models.Asset.sha256.in_(keys), models.Asset.id != asset.id
                ),
                execution_options={"include_deleted": True},
            )
        )
        .scalars()
        .all()
    )
    for other in others:
        if other.user_id == asset.user_id:
            return other.sha256, other
    if asset.sha256 in keys:
        return asset.sha256, None
    # Always the one of the account. With the plain checksum for the first account and
    # this one for the next, everybody could find out whether others have a file.
    return keys[1], None


async def adopt_duplicate_asset(
    db: AsyncSession,
    *,
    duplicate_asset: models.Asset,
    existing_asset: models.Asset,
    storage: PosixStorage,
    temp_path: Path | None = None,
    cleanup_temp: bool = True,
    timestamp: datetime | None = None,
) -> None:
    """
    Merge a duplicate asset into an existing Asset entry while preserving
    per-project state.
    """

    if existing_asset.user_id != duplicate_asset.user_id:
        logger.warning(
            "dedup: skipping merge for asset=%s existing=%s due to " "mismatched users",
            duplicate_asset.id,
            existing_asset.id,
        )
        return

    ts = timestamp or datetime.now(timezone.utc)
    places = await places_of(db, [duplicate_asset.id])
    # First, as whoever saves edits also changes these before the photo.
    await db.execute(
        select(models.MetadataState.id)
        .join(models.ProjectAsset)
        .where(models.ProjectAsset.asset_id == existing_asset.id)
        .order_by(models.MetadataState.id)
        .with_for_update(of=models.MetadataState),
        execution_options={"include_deleted": True},
    )
    # Two copies of a file can arrive at the same moment. The second one waits here until
    # the first one is merged, and then finds its links and folders. Without the change,
    # SQLite would not wait. Importing a photo again takes it out of the trash.
    await db.execute(
        update(models.Asset)
        .where(models.Asset.id == existing_asset.id)
        .values(trashed_at=None),
        execution_options={"include_deleted": True, "synchronize_session": False},
    )
    await db.refresh(existing_asset)
    if duplicate_asset.edits_pending:
        existing_asset.edits_pending = True
    await ai_consent.demand(
        db, existing_asset, ai_consent.as_needs(duplicate_asset.needs_consent)
    )
    link_rows = (
        await db.execute(
            select(models.ProjectAsset, models.MetadataState)
            .outerjoin(
                models.MetadataState,
                models.MetadataState.link_id == models.ProjectAsset.id,
            )
            .where(
                models.ProjectAsset.asset_id == duplicate_asset.id,
                models.ProjectAsset.user_id == duplicate_asset.user_id,
            )
        )
    ).all()

    linked = 0
    marked: list[device_changes.Marked] = []
    taken_over: list[schemas.PhotoChange] = []
    for link, metadata in link_rows:
        new_link, created = await link_asset_to_project(
            db,
            project_id=link.project_id,
            asset=existing_asset,
            user_id=existing_asset.user_id,
            metadata_template=metadata,
        )
        if metadata:
            marks, changed = await device_changes.take_over_marks(
                db, existing_asset, new_link, metadata
            )
            taken_over += [marks] if marks else []
            marked += [changed] if changed else []
        await photo_stacks.replace_photo(db, link, new_link)
        if created:
            linked += 1

    await take_over_folders(db, duplicate_asset.id, existing_asset.id)
    await hand_over_files(db, duplicate_asset, existing_asset)
    await db.execute(
        delete(models.ProjectAsset).where(
            models.ProjectAsset.asset_id == duplicate_asset.id
        )
    )
    await db.execute(
        update(models.ArrivingRecord)
        .where(models.ArrivingRecord.asset_id == duplicate_asset.id)
        .values(asset_id=existing_asset.id)
    )
    await retire_ids(db, [duplicate_asset.id])
    await db.execute(delete(models.Asset).where(models.Asset.id == duplicate_asset.id))

    count = (
        await db.execute(
            select(func.count())
            .select_from(models.ProjectAsset)
            .where(
                models.ProjectAsset.asset_id == existing_asset.id,
                models.ProjectAsset.user_id == existing_asset.user_id,
            )
        )
    ).scalar_one()
    existing_asset.reference_count = max(int(count), 1)
    # Without its file, the photo is still to be processed.
    if storage.has_original(existing_asset.storage_uri):
        existing_asset.completed_at = existing_asset.completed_at or ts
        existing_asset.status = models.AssetStatus.READY

    if cleanup_temp and temp_path is not None:
        storage.remove_temp(duplicate_asset.id)
    if duplicate_asset.storage_uri:
        storage.remove_original(duplicate_asset.storage_uri)
    if duplicate_asset.sha256:
        storage.remove_derivatives(duplicate_asset.sha256)

    await db.commit()
    logger.info(
        "dedup: merged asset=%s into existing=%s new_links=%s " "total_refs=%s",
        duplicate_asset.id,
        existing_asset.id,
        linked,
        existing_asset.reference_count,
    )
    if existing_asset.status == models.AssetStatus.READY:
        await bring_over(db, existing_asset, storage, is_new=False)
    annotations.write_later(marked)
    await match_again(db, places)
    await pair_photos(db, [existing_asset.id])
    await device_changes.share_marks(db, existing_asset.user_id, taken_over)
