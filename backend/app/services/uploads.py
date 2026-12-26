"""Files on their way to the server. They go on after a break of the connection."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import logging
import secrets
from collections.abc import AsyncIterator, Mapping, Sequence
from pathlib import Path
from typing import Any, NamedTuple
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.requests import ClientDisconnect

from .. import models, schemas
from ..imaging import sha256_file
from ..files import replace_patiently
from ..storage import PosixStorage
from ..utils.assets import detect_asset_format
from .dedup import adopt_duplicate_asset, find_content_key
from .folders import remember_folder
from .pairing import pair_photos
from .known_files import FileState, check_files
from .metadata_states import new_state
from .storage_space import room_for

logger = logging.getLogger("arciva.uploads")

INCLUDE_DELETED = {"include_deleted": True}


class UploadError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class OpenUpload(NamedTuple):
    upload: models.Upload
    asset: models.Asset


# The request that writes a file. After a break, the old one may not have noticed yet
# that its connection is gone, and must not write between the parts of the new one.
_writers: dict[UUID, object] = {}


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def is_token(upload: models.Upload, token: str) -> bool:
    return hmac.compare_digest(upload.token_hash, _hash_token(token))


class Begun(NamedTuple):
    token: str
    upload: models.Upload
    asset: models.Asset


async def _refuse_too_much(
    db: AsyncSession,
    user_id: UUID,
    files: Sequence[schemas.UploadInitIn],
    existing: Mapping[str, UUID | None],
) -> dict[int, HTTPException]:
    """Why files do not fit, by their place in the list.

    What is announced takes its space at once. If all files were announced although only
    some fit, each of them would find the space of the others taken, and none arrived.
    """
    new = [at for at, info in enumerate(files) if info.sha256 not in existing]
    if not new:
        return {}
    try:
        room = await room_for(db, user_id)
    except HTTPException as exc:
        return dict.fromkeys(new, exc)
    refused = {}
    for at in new:
        try:
            room.check(files[at].size_bytes)
            room.take(files[at].size_bytes)
        except HTTPException as exc:
            refused[at] = exc
    return refused


async def begin(
    db: AsyncSession,
    storage: PosixStorage,
    user_id: UUID,
    files: Sequence[schemas.UploadInitIn],
    *,
    project_id: UUID | None = None,
) -> list[Begun | HTTPException]:
    """Announce files, in one transaction. The answer has the same order.

    Files without space get an error in it. It is raised if that is so for all of them.
    """
    checksums = [info.sha256 for info in files if info.sha256]
    existing = {
        known.sha256: known.asset_id
        for known in await check_files(db, storage, user_id, checksums)
        # Somebody who imports a photo from the trash wants it back.
        if known.state in (FileState.PRESENT, FileState.TRASHED)
    }
    refused = await _refuse_too_much(db, user_id, files, existing)
    if len(refused) == len(files):
        raise refused[0]
    accepted = [info for at, info in enumerate(files) if at not in refused]

    assets = [
        models.Asset(
            user_id=user_id,
            original_filename=info.filename,
            mime=info.mime,
            size_bytes=info.size_bytes,
            status=models.AssetStatus.UPLOADING,
            format=detect_asset_format(info.filename, info.mime) or "UNKNOWN",
            # If the account has the file already, that photo stays and keeps its own.
            source=info.source,
        )
        for info in accepted
    ]
    db.add_all(assets)
    await db.flush()
    if project_id:
        links = [
            models.ProjectAsset(
                project_id=project_id, asset_id=asset.id, user_id=user_id
            )
            for asset in assets
        ]
        db.add_all(links)
        await db.flush()
        db.add_all(new_state(link) for link in links)

    begun = []
    for info, asset in zip(accepted, assets, strict=True):
        if folder := remember_folder(asset, info.folder):
            db.add(folder)
        token = secrets.token_urlsafe(24)
        upload = models.Upload(
            asset_id=asset.id,
            token_hash=_hash_token(token),
            sha256=info.sha256,
            duplicate_id=existing.get(info.sha256) if info.sha256 else None,
        )
        db.add(upload)
        begun.append(Begun(token, upload, asset))
    await db.commit()
    if project_id:
        try:
            await pair_photos(db, [asset.id for asset in assets], project_id)
        except SQLAlchemyError:
            # The worker does it again when the files are there.
            logger.exception("upload begin: project=%s not matched", project_id)
    for _, upload, asset in begun:
        logger.info(
            "upload begin: asset=%s project=%s size=%s mime=%s known=%s",
            asset.id,
            project_id,
            asset.size_bytes,
            asset.mime,
            upload.duplicate_id,
        )
    answers = iter(begun)
    return [refused.get(at) or next(answers) for at in range(len(files))]


async def find(db: AsyncSession, asset_id: UUID, user_id: UUID) -> OpenUpload | None:
    row = (
        await db.execute(
            select(models.Upload, models.Asset)
            .join(models.Asset, models.Asset.id == models.Upload.asset_id)
            .where(models.Upload.asset_id == asset_id, models.Asset.user_id == user_id)
        )
    ).one_or_none()
    return OpenUpload(*row) if row else None


def _size(path: Path) -> int:
    return path.stat().st_size if path.is_file() else 0


def state(storage: PosixStorage, found: OpenUpload) -> dict[str, Any]:
    sid = str(found.asset.id)
    whole = storage.temp_path_for(sid)
    if found.upload.duplicate_id or whole.is_file():
        return {"received": found.asset.size_bytes, "complete": True}
    return {"received": _size(storage.part_path_for(sid)), "complete": False}


async def receive(
    db: AsyncSession,
    storage: PosixStorage,
    found: OpenUpload,
    chunks: AsyncIterator[bytes],
    *,
    offset: int | None,
    max_bytes: int,
) -> dict[str, Any]:
    """Write what arrives behind what is there.

    Without an offset, the request has the whole file. Otherwise it may have any part,
    and the file is whole once it has the announced size.
    """
    upload, asset = found
    if upload.duplicate_id:
        return _received(asset.size_bytes, complete=True, duplicate=True)
    # Only the answer got lost.
    if offset == asset.size_bytes and state(storage, found)["complete"]:
        return _received(asset.size_bytes, complete=True, duplicate=False)
    sid = str(asset.id)
    part = storage.part_path_for(sid)
    start = offset or 0
    if offset is not None:
        max_bytes = min(max_bytes, asset.size_bytes)
    user_id = asset.user_id
    room = await room_for(db, user_id, without=asset.id)
    # A slow connection takes minutes, in which others need the database.
    await db.close()

    me = _writers[asset.id] = object()
    try:
        if offset is not None and start and start != _size(part):
            raise UploadError(409, "The upload goes on from another place.")
        hasher = hashlib.sha256() if start == 0 else None
        total = start
        room.take(start)
        # Without a buffer: its rest would be written after another request took over.
        with part.open("ab" if start else "wb", buffering=0) as file:
            try:
                async for chunk in chunks:
                    if _writers.get(asset.id) is not me:
                        raise UploadError(409, "The upload goes on in another request.")
                    total += len(chunk)
                    if total > max_bytes:
                        raise UploadError(413, "file too large")
                    room.take(len(chunk))
                    if hasher:
                        hasher.update(chunk)
                    file.write(chunk)
            except ClientDisconnect as exc:
                # What arrived stays, so that the next request goes on from there.
                raise UploadError(400, "The connection broke.") from exc
    except UploadError as exc:
        if exc.status == 413:
            part.unlink(missing_ok=True)
        raise
    except HTTPException:
        # Without space, what arrived must not take the rest of it.
        part.unlink(missing_ok=True)
        raise
    finally:
        if _writers.get(asset.id) is me:
            del _writers[asset.id]

    if offset is not None and total < asset.size_bytes:
        return _received(total, complete=False)
    sha = hasher.hexdigest() if hasher else await asyncio.to_thread(sha256_file, part)
    if upload.sha256 and upload.sha256 != sha:
        part.unlink(missing_ok=True)
        raise UploadError(422, "The file changed on the way. Please send it again.")
    # The user may have deleted it in the meantime.
    current = await find(db, asset.id, user_id)
    if current is None:
        part.unlink(missing_ok=True)
        raise UploadError(404, "asset not found")
    await _claim_space(db, current.asset, total, part)
    whole = storage.temp_path_for(sid)
    replace_patiently(part, whole)
    duplicate = await _store_key(db, storage, current, sha, whole, total)
    logger.info("upload received: asset=%s bytes=%s", sid, total)
    return _received(total, complete=True, sha256=sha, duplicate=duplicate)


def _received(total: int, *, complete: bool, **more: Any) -> dict[str, Any]:
    return {"ok": True, "bytes": total, "complete": complete, **more}


async def _claim_space(
    db: AsyncSession, asset: models.Asset, size: int, received: Path
) -> None:
    """For a file larger than announced: other uploads did not know of its size.

    The size is stored first and the sum is looked at afterwards. So of several files
    that end at the same moment, none can miss the others.
    """
    announced = asset.size_bytes or 0
    if size <= announced:
        return
    asset.size_bytes = size
    await db.commit()
    try:
        await room_for(db, asset.user_id)
    except HTTPException:
        received.unlink(missing_ok=True)
        asset.size_bytes = announced
        await db.commit()
        raise


async def _store_key(
    db: AsyncSession,
    storage: PosixStorage,
    found: OpenUpload,
    sha256: str,
    received: Path,
    size: int,
) -> bool:
    """Returns whether the account already has this file."""
    upload, asset = found
    for attempt in range(2):
        # What the browser announced may be wrong.
        asset.size_bytes = size
        key, duplicate = await find_content_key(db, asset, sha256)
        if duplicate:
            _hand_over(storage, received, duplicate)
            upload.duplicate_id = duplicate.id
            await db.commit()
            return True
        asset.sha256 = key
        try:
            await db.commit()
            return False
        except IntegrityError:
            # The same photo arrived twice at the same time.
            await db.rollback()
            await db.refresh(asset)
            await db.refresh(upload)
            if attempt:
                raise
    return False


def _hand_over(storage: PosixStorage, received: Path, existing: models.Asset) -> None:
    """Drop the second file of a photo, unless the first one never arrived in full."""
    if storage.has_original(existing.storage_uri):
        received.unlink(missing_ok=True)
    else:
        replace_patiently(received, storage.temp_path_for(str(existing.id)))


async def finish(
    db: AsyncSession, storage: PosixStorage, found: OpenUpload
) -> models.Asset | None:
    """End the upload. Returns the photo that has the file already, if there is one."""
    upload, asset = found
    existing = None
    if upload.duplicate_id:
        existing = await db.get(
            models.Asset, upload.duplicate_id, execution_options=INCLUDE_DELETED
        )
    if existing:
        await adopt_duplicate_asset(
            db, duplicate_asset=asset, existing_asset=existing, storage=storage
        )
        logger.info("upload finished: asset=%s existing=%s", asset.id, existing.id)
        return existing
    # The photo is processed in the same transaction.
    await db.execute(delete(models.Upload).where(models.Upload.asset_id == asset.id))
    return None
