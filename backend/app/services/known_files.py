"""Which files an account already sent, so that a device does not send them again.

Photos know their own file. What they cannot know is kept in `known_files`: files that
were merged into another photo, and files whose photo was deleted for good.
"""

from __future__ import annotations

import asyncio
import hashlib
from collections.abc import Sequence
from enum import Enum
from typing import NamedTuple
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..storage import PosixStorage

# Each checksum has two keys, and SQLite limits the values in one statement.
BATCH = 250


class FileState(str, Enum):
    NEW = "new"
    PRESENT = "present"
    TRASHED = "trashed"
    DELETED = "deleted"


class CheckedFile(NamedTuple):
    sha256: str
    state: FileState
    asset_id: UUID | None = None


def content_keys(sha256: str, user_id: UUID) -> tuple[str, str]:
    """The keys that a file can have in an account.

    The key is the checksum. Only if another account already uses it, the account
    becomes part of the key, so that no files are shared between accounts.
    """
    own_key = hashlib.sha256(f"{sha256}:{user_id}".encode()).hexdigest()
    return sha256, own_key


async def remember_files(
    db: AsyncSession, user_id: UUID, keys: Sequence[str], asset_id: UUID | None
) -> None:
    """Note which photo has these files now, or that their photos are deleted."""
    if not keys:
        return
    insert = (
        postgresql.insert if db.bind.dialect.name == "postgresql" else sqlite.insert
    )
    rows = [{"user_id": user_id, "key": key, "asset_id": asset_id} for key in keys]
    await db.execute(
        insert(models.KnownFile)
        .values(rows)
        .on_conflict_do_update(
            index_elements=["user_id", "key"], set_={"asset_id": asset_id}
        )
    )


async def retire_ids(db: AsyncSession, asset_ids: Sequence[UUID]) -> None:
    """No photo gets these IDs again, as their files may still be on their way out."""
    if not asset_ids:
        return
    insert = (
        postgresql.insert if db.bind.dialect.name == "postgresql" else sqlite.insert
    )
    await db.execute(
        insert(models.DeletedPhoto)
        .values([{"id": id_} for id_ in asset_ids])
        .on_conflict_do_nothing()
    )


async def hand_over_files(
    db: AsyncSession, merged: models.Asset, existing: models.Asset
) -> None:
    """Remember the files of a photo that is merged into another one."""
    await db.execute(
        update(models.KnownFile)
        .where(models.KnownFile.asset_id == merged.id)
        .values(asset_id=existing.id)
        .execution_options(synchronize_session=False)
    )
    if merged.sha256:
        await remember_files(db, merged.user_id, [merged.sha256], existing.id)


def _has_file(asset: models.Asset, storage: PosixStorage) -> bool:
    if asset.status == models.AssetStatus.UPLOADING:
        return False
    return (
        storage.has_original(asset.storage_uri)
        or storage.temp_path_for(str(asset.id)).is_file()
    )


async def _check_batch(
    db: AsyncSession, storage: PosixStorage, user_id: UUID, checksums: Sequence[str]
) -> dict[str, CheckedFile]:
    known = models.KnownFile
    keys = {sha: content_keys(sha, user_id) for sha in checksums}
    wanted = [key for pair in keys.values() for key in pair]
    remembered = {
        row.key: row.asset_id
        for row in await db.execute(
            select(known.key, known.asset_id).where(
                known.user_id == user_id, known.key.in_(wanted)
            )
        )
    }
    merged = {asset_id for asset_id in remembered.values() if asset_id}

    include_deleted = {"include_deleted": True}
    own = select(models.Asset).where(models.Asset.user_id == user_id)
    by_key = {
        asset.sha256: asset
        for asset in await db.scalars(
            own.where(models.Asset.sha256.in_(wanted)),
            execution_options=include_deleted,
        )
    }
    by_id = {
        asset.id: asset
        for asset in await db.scalars(
            own.where(models.Asset.id.in_(merged)), execution_options=include_deleted
        )
    }

    def check(sha: str) -> CheckedFile:
        asset = next((by_key[key] for key in keys[sha] if key in by_key), None)
        notes = [key for key in keys[sha] if key in remembered]
        if asset is None:
            asset = next(
                (by_id[remembered[key]] for key in notes if remembered[key] in by_id),
                None,
            )
        if asset is None:
            return CheckedFile(sha, FileState.DELETED if notes else FileState.NEW)
        if asset.trashed_at is not None:
            return CheckedFile(sha, FileState.TRASHED, asset.id)
        # Its upload broke off, or the file got lost: sending it again repairs it.
        if not _has_file(asset, storage):
            return CheckedFile(sha, FileState.NEW)
        return CheckedFile(sha, FileState.PRESENT, asset.id)

    # The originals can be on a slow network drive.
    return await asyncio.to_thread(lambda: {sha: check(sha) for sha in checksums})


async def check_files(
    db: AsyncSession, storage: PosixStorage, user_id: UUID, checksums: Sequence[str]
) -> list[CheckedFile]:
    """What the account has of these files, in the same order."""
    unique = list(dict.fromkeys(checksums))
    found: dict[str, CheckedFile] = {}
    for start in range(0, len(unique), BATCH):
        batch = unique[start : start + BATCH]
        found.update(await _check_batch(db, storage, user_id, batch))
    return [found[sha] for sha in checksums]
