"""Remove photos from projects, move them to the trash, and delete them for good."""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable, Sequence
from uuid import UUID

from sqlalchemy import delete, exists, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import UPLOAD_TIME
from ..storage import PosixStorage
from . import ai_consent, photo_scan
from .annotations import sidecar_path
from .dedup import adopt_duplicate_asset
from .known_files import FileState, check_files, remember_files, retire_ids
from .pairing import match_again, pair_photos, places_of
from .unfinished_uploads import is_expected

logger = logging.getLogger("arciva.trash")

INCLUDE_DELETED = {"include_deleted": True}
# SQLite limits the number of values in one statement.
BATCH = 500


def _batches(ids: Iterable[UUID]) -> Iterable[list[UUID]]:
    unique = list(dict.fromkeys(ids))
    return (unique[i : i + BATCH] for i in range(0, len(unique), BATCH))


async def set_removed(
    db: AsyncSession,
    *,
    project_id: UUID,
    asset_ids: Iterable[UUID],
    user_id: UUID,
    removed: bool,
) -> int:
    """Remove photos from a project, or bring removed ones back."""
    changed = 0
    ids = list(asset_ids)
    for batch in _batches(ids):
        # Links of photos in the trash come back with the photo, not here.
        in_library = select(models.Asset.id).where(
            models.Asset.id.in_(batch),
            models.Asset.user_id == user_id,
            models.Asset.trashed_at.is_(None),
        )
        result = await db.execute(
            update(models.ProjectAsset)
            .where(
                models.ProjectAsset.project_id == project_id,
                models.ProjectAsset.user_id == user_id,
                models.ProjectAsset.asset_id.in_(in_library),
                models.ProjectAsset.removed_at.is_(None) == removed,
            )
            .values(removed_at=datetime.now(timezone.utc) if removed else None)
            .execution_options(synchronize_session=False)
        )
        changed += result.rowcount
    await db.commit()
    await pair_photos(db, ids, project_id)
    return changed


async def move_to_trash(
    db: AsyncSession, asset_ids: Iterable[UUID], user_id: UUID
) -> int:
    """Hide photos everywhere. Their links are marked with the same time."""
    now = datetime.now(timezone.utc)
    moved = 0
    own: list[UUID] = []
    for batch in _batches(asset_ids):
        ids = (
            await db.scalars(
                select(models.Asset.id).where(
                    models.Asset.id.in_(batch), models.Asset.user_id == user_id
                )
            )
        ).all()
        links = models.ProjectAsset.asset_id.in_(ids)
        await db.execute(
            update(models.ProjectAsset)
            .where(links, models.ProjectAsset.removed_at.is_(None))
            .values(removed_at=now)
            .execution_options(synchronize_session=False)
        )
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id.in_(ids))
            .values(trashed_at=now)
            .execution_options(synchronize_session=False)
        )
        moved += len(ids)
        own += ids
    await db.commit()
    await pair_photos(db, own)
    logger.info("move_to_trash: photos=%s", moved)
    return moved


async def _drop_filled_places(
    db: AsyncSession, storage: PosixStorage, user_id: UUID, asset_ids: Iterable[UUID]
) -> None:
    """Merge places without a file into the photos that have it.

    While such a place was in the trash, its file was imported as a photo of its own.
    """
    for batch in _batches(asset_ids):
        rows = (
            await db.execute(
                select(models.Upload, models.Asset)
                .join(models.Asset, models.Asset.id == models.Upload.asset_id)
                .where(
                    models.Asset.id.in_(batch),
                    models.Asset.user_id == user_id,
                    models.Asset.status == models.AssetStatus.UPLOADING,
                    # Without a checksum, nobody can tell whether it is the same file.
                    models.Upload.sha256.is_not(None),
                )
            )
        ).all()
        now = datetime.now(timezone.utc)
        # What is still being sent is merged when it is complete.
        places = [(up.sha256, a.id) for up, a in rows if not is_expected(up, a, now)]
        found = await check_files(db, storage, user_id, [sha for sha, _ in places])
        for (_, place_id), known in zip(places, found):
            if known.state != FileState.PRESENT or known.asset_id == place_id:
                continue
            place = await db.get(models.Asset, place_id)
            photo = await db.get(models.Asset, known.asset_id)
            if place and photo:
                await adopt_duplicate_asset(
                    db, duplicate_asset=place, existing_asset=photo, storage=storage
                )
                storage.remove_temp(place_id)


async def restore_from_trash(
    db: AsyncSession,
    asset_ids: Iterable[UUID],
    user_id: UUID,
    storage: PosixStorage,
) -> int:
    """Bring photos back to the projects they were in when they were deleted."""
    restored = 0
    own: list[UUID] = []
    for batch in _batches(asset_ids):
        rows = (
            await db.execute(
                select(models.Asset.id, models.Asset.trashed_at).where(
                    models.Asset.id.in_(batch),
                    models.Asset.user_id == user_id,
                    models.Asset.trashed_at.is_not(None),
                ),
                execution_options=INCLUDE_DELETED,
            )
        ).all()
        for asset_id, trashed_at in rows:
            links = (
                models.ProjectAsset.asset_id == asset_id,
                models.ProjectAsset.removed_at == trashed_at,
            )
            await db.execute(
                update(models.ProjectAsset)
                .where(*links)
                .values(removed_at=None)
                .execution_options(synchronize_session=False)
            )
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id.in_([row.id for row in rows]))
            .values(trashed_at=None)
            .execution_options(synchronize_session=False)
        )
        restored += len(rows)
        own += [row.id for row in rows]
    await db.commit()
    await _drop_filled_places(db, storage, user_id, own)
    await pair_photos(db, own)
    logger.info("restore_from_trash: photos=%s", restored)
    return restored


async def delete_for_good(
    db: AsyncSession, assets: Sequence[models.Asset], storage: PosixStorage
) -> None:
    # Otherwise the files would stay on the drive with nobody knowing them.
    if any(asset.storage_uri for asset in assets):
        await asyncio.to_thread(storage.location.check_now)
    sent: dict[UUID, list[str]] = {}
    for asset in assets:
        # A file that never arrived in full may be sent again.
        if asset.sha256 and asset.status != models.AssetStatus.UPLOADING:
            sent.setdefault(asset.user_id, []).append(asset.sha256)
    for user_id, keys in sent.items():
        await remember_files(db, user_id, keys, None)
    await photo_scan.hand_over(db, [asset.id for asset in assets])
    for user_id in {asset.user_id for asset in assets}:
        own = [asset.id for asset in assets if asset.user_id == user_id]
        await ai_consent.remember(db, user_id, own, gone=True)
    # Where the files are now. A photo may just have moved to another month.
    keys = {
        asset_id: key
        for asset_id, key in await db.execute(
            delete(models.Asset)
            .where(models.Asset.id.in_([asset.id for asset in assets]))
            .returning(models.Asset.id, models.Asset.storage_uri)
            .execution_options(synchronize_session=False)
        )
    }
    # A phone can begin a broken upload again with the same ID, as soon as the photo is
    # gone. What is removed after that would be its new file.
    unfinished = {
        asset.id for asset in assets if asset.status == models.AssetStatus.UPLOADING
    }
    await asyncio.to_thread(_remove_unfinished, storage, unfinished)
    await retire_ids(db, [a.id for a in assets if a.id not in unfinished])
    # Other files go last: a leftover file is harmless, a photo without its file is not.
    await db.commit()
    files = [
        (asset.id, asset.sha256, keys.get(asset.id))
        for asset in assets
        if asset.id not in unfinished
    ]
    await asyncio.to_thread(_remove_files, storage, files)


def _remove_unfinished(storage: PosixStorage, asset_ids: Iterable[UUID]) -> None:
    for asset_id in asset_ids:
        storage.remove_temp(asset_id)
        storage.remove_edit_images(asset_id)


def _remove_files(
    storage: PosixStorage, photos: Sequence[tuple[UUID, str | None, str | None]]
) -> None:
    """Several files and folders for each photo. A slow drive takes minutes for many."""
    for asset_id, sha256, key in photos:
        storage.remove_temp(asset_id)
        try:
            # Also if the file is only at home. It is put aside there, too.
            original = storage.place_of(key)
        except ValueError:
            original = None
        if original:
            sidecar_path(original).unlink(missing_ok=True)
        storage.remove_original(key)
        storage.remove_derivatives(sha256)
        storage.remove_edit_images(asset_id)


async def empty_trash(
    db: AsyncSession,
    storage: PosixStorage,
    *,
    user_id: UUID | None = None,
    asset_ids: Iterable[UUID] | None = None,
    before: datetime | None = None,
) -> int:
    """Delete photos in the trash for good: all, the given ones, or the old ones.

    Raises OriginalsUnavailable while the drive with the files is gone.
    """
    query = select(models.Asset).where(models.Asset.trashed_at.is_not(None))
    if user_id:
        query = query.where(models.Asset.user_id == user_id)
    if before:
        query = query.where(models.Asset.trashed_at < before)

    deleted = 0
    if asset_ids is not None:
        queries = [query.where(models.Asset.id.in_(ids)) for ids in _batches(asset_ids)]
    else:
        queries = None
    while queries is None or queries:
        batch = queries.pop() if queries else query.limit(BATCH)
        assets = (await db.scalars(batch, execution_options=INCLUDE_DELETED)).all()
        if assets:
            await delete_for_good(db, assets, storage)
            deleted += len(assets)
        elif queries is None:
            break
    logger.info("empty_trash: photos=%s", deleted)
    return deleted


def _is_arriving(part: Path, before: datetime) -> bool:
    """Whether a large file still grows, or did so until lately."""
    try:
        return part.stat().st_mtime >= before.timestamp()
    except FileNotFoundError:
        return False


async def tidy_unfinished_uploads(db: AsyncSession, storage: PosixStorage) -> list[str]:
    """Delete photos whose upload broke off, and return those that arrived after all."""
    before = datetime.now(timezone.utc) - UPLOAD_TIME
    unfinished = (
        await db.scalars(
            select(models.Asset).where(
                models.Asset.status == models.AssetStatus.UPLOADING,
                models.Asset.created_at < before,
                # The same file was announced again since then.
                ~exists().where(
                    models.Upload.asset_id == models.Asset.id,
                    models.Upload.arriving_until >= before,
                ),
            ),
            execution_options=INCLUDE_DELETED,
        )
    ).all()
    arrived, broken = [], []
    for asset in unfinished:
        if _is_arriving(storage.part_path_for(str(asset.id)), before):
            continue
        complete = asset.sha256 and storage.temp_path_for(str(asset.id)).is_file()
        (arrived if complete else broken).append(asset)
    arrived_ids = [str(asset.id) for asset in arrived]
    # Two files with the same name have no pair. One of them may go now.
    places = await places_of(db, [asset.id for asset in broken])
    for start in range(0, len(broken), BATCH):
        await delete_for_good(db, broken[start : start + BATCH], storage)
    await match_again(db, places)
    if unfinished:
        logger.info(
            "tidy_unfinished_uploads: deleted=%s arrived=%s",
            len(broken),
            len(arrived),
        )
    return arrived_ids


async def delete_expired(db: AsyncSession, storage: PosixStorage, days: int) -> int:
    """Delete photos that have been in the trash for the given number of days."""
    before = datetime.now(timezone.utc) - timedelta(days=days)
    return await empty_trash(db, storage, before=before)
