"""Files on their way to the server. They go on after a break of the connection."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import logging
import secrets
from collections.abc import AsyncIterator, Collection, Mapping, Sequence
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, NamedTuple
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError
from starlette.requests import ClientDisconnect

from .. import models, schemas
from ..imaging import sha256_file
from ..files import replace_patiently
from ..storage import PosixStorage
from ..utils.assets import detect_asset_format
from . import device_changes, photo_source
from .dedup import adopt_duplicate_asset, find_content_key
from .folders import clean_folder, load_folders, remember_folder
from .links import link_asset_to_project
from .pairing import pair_photos
from .known_files import FileState, check_files
from .metadata_states import new_state
from .storage_space import room_for
from .unfinished_uploads import STILL_ARRIVING, is_expected, not_uploaded, writers

logger = logging.getLogger("arciva.uploads")

INCLUDE_DELETED = {"include_deleted": True}
#: To begin uploads, if several requests want the same IDs.
ATTEMPTS = 3


class UploadError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


class OpenUpload(NamedTuple):
    upload: models.Upload
    asset: models.Asset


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
    going_on: Collection[int],
) -> dict[int, HTTPException]:
    """Why files do not fit, by their place in the list.

    What is announced takes its space at once. If all files were announced although only
    some fit, each of them would find the space of the others taken, and none arrived.
    """
    new = [
        at
        for at, info in enumerate(files)
        if info.sha256 not in existing and at not in going_on
    ]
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


class _Wishes(NamedTuple):
    """What becomes of the IDs that a phone gave its photos, by place in the list."""

    # Nobody has them, so the photos get them.
    free: dict[int, UUID]
    # The same photo was announced before, and its upload goes on.
    going_on: dict[int, OpenUpload]


async def _look_at_wishes(
    db: AsyncSession, user_id: UUID, files: Sequence[schemas.UploadInitIn]
) -> _Wishes:
    """All other wishes get a new ID, and nobody learns why."""
    places: dict[UUID, int] = {}
    for at, info in enumerate(files):
        if info.asset_id:
            places.setdefault(info.asset_id, at)
    if not places:
        return _Wishes({}, {})
    # Of all accounts. Nothing but the ID is read, and the answer never has it.
    taken = set(
        await db.scalars(
            select(models.Asset.id).where(models.Asset.id.in_(places)),
            execution_options=INCLUDE_DELETED,
        )
    )
    taken |= set(
        await db.scalars(
            select(models.DeletedPhoto.id).where(models.DeletedPhoto.id.in_(places))
        )
    )
    going_on = {}
    if taken:
        rows = await db.execute(
            select(models.Upload, models.Asset)
            .join(models.Asset, models.Asset.id == models.Upload.asset_id)
            .where(
                models.Asset.id.in_(taken),
                models.Asset.user_id == user_id,
                models.Asset.status == models.AssetStatus.UPLOADING,
            )
            # It may end at this moment.
            .with_for_update(of=models.Upload)
        )
        for upload, asset in rows:
            at = places[asset.id]
            same = upload.sha256 and upload.sha256 == files[at].sha256
            if same and asset.size_bytes == files[at].size_bytes:
                going_on[at] = OpenUpload(upload, asset)
    free = {at: id_ for id_, at in places.items() if id_ not in taken}
    return _Wishes(free, going_on)


async def _find_unfinished(
    db: AsyncSession,
    storage: PosixStorage,
    user_id: UUID,
    files: Sequence[schemas.UploadInitIn],
) -> dict[int, OpenUpload]:
    """Photos that wait for these files, because an earlier import was left.

    What another page or device still sends is no such photo: both would take it from
    each other. Phones know their photos by the ID, see `_look_at_wishes`.
    """
    places: dict[object, list[int]] = {}
    for at, info in enumerate(files):
        if info.asset_id is None:
            same = info.sha256 or (info.filename, info.size_bytes)
            places.setdefault(same, []).append(at)
    given_up = await not_uploaded(db, user_id) if places else set()
    if not given_up:
        return {}
    upload, asset = models.Upload, models.Asset
    rows = (
        await db.execute(
            select(upload, asset)
            .join(asset, asset.id == upload.asset_id)
            .where(
                asset.id.in_(given_up),
                asset.user_id == user_id,
                asset.status == models.AssetStatus.UPLOADING,
            )
            .order_by(asset.created_at, asset.id)
            # It may go on at this moment.
            .with_for_update(of=upload)
        )
    ).all()
    folders = await load_folders(db, [found.id for _, found in rows])
    now = datetime.now(timezone.utc)
    going_on: dict[int, OpenUpload] = {}
    for open_, found in rows:
        # Another request was faster.
        if is_expected(open_, found, now):
            continue
        key = open_.sha256 or (found.original_filename, found.size_bytes)
        known = folders.get(found.id)
        for at in places.get(key, ()):
            if at in going_on or files[at].size_bytes != found.size_bytes:
                continue
            if not open_.sha256:
                # Cameras give their names again, so it could be another photo.
                folder = clean_folder(files[at].folder)
                if found.sha256 or folder not in (known.paths if known else [None]):
                    continue
                storage.part_path_for(str(found.id)).unlink(missing_ok=True)
            going_on[at] = OpenUpload(open_, found)
            break
    return going_on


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
    for attempt in range(ATTEMPTS):
        try:
            return await _begin(db, storage, user_id, files, project_id)
        except (IntegrityError, StaleDataError):
            # Another request took the same ID at the same time, or ended the upload.
            await db.rollback()
            if attempt == ATTEMPTS - 1:
                raise
    raise AssertionError("unreachable")


async def _begin(
    db: AsyncSession,
    storage: PosixStorage,
    user_id: UUID,
    files: Sequence[schemas.UploadInitIn],
    project_id: UUID | None,
) -> list[Begun | HTTPException]:
    # First: an upload that ends right afterwards is then found by its checksum.
    wishes = await _look_at_wishes(db, user_id, files)
    wishes.going_on.update(await _find_unfinished(db, storage, user_id, files))
    checksums = [info.sha256 for info in files if info.sha256]
    checked = await check_files(db, storage, user_id, checksums)
    existing = {
        known.sha256: known.asset_id
        for known in checked
        # Somebody who imports a photo from the trash wants it back.
        if known.state in (FileState.PRESENT, FileState.TRASHED)
    }
    new = {known.sha256 for known in checked if known.state == FileState.NEW}
    refused = await _refuse_too_much(db, user_id, files, existing, wishes.going_on)
    if len(refused) == len(files):
        raise refused[0]

    fresh: dict[int, models.Asset] = {}
    for at, info in enumerate(files):
        if at in refused or at in wishes.going_on:
            continue
        # If the account has the file, this photo only stands in for it until the
        # upload is complete, and must not take the ID. Without a checksum, nobody can
        # tell. IDs of deleted photos are not free either, see `DeletedPhoto`.
        wish = wishes.free.get(at) if info.sha256 in new else None
        fresh[at] = models.Asset(
            id=wish or uuid4(),
            user_id=user_id,
            original_filename=info.filename,
            mime=info.mime,
            size_bytes=info.size_bytes,
            status=models.AssetStatus.UPLOADING,
            format=detect_asset_format(info.filename, info.mime) or "UNKNOWN",
            # If the account has the file already, that photo stays and keeps its own.
            source=info.source,
            edits_pending=info.edits_follow or None,
        )
    db.add_all(fresh.values())
    await db.flush()
    for asset in fresh.values():
        if asset.id in wishes.free.values():
            # A photo that was deleted for good may have left files, even of another
            # account.
            storage.remove_temp(asset.id)
            storage.remove_edit_images(asset.id)
    if project_id:
        links = [
            models.ProjectAsset(
                project_id=project_id, asset_id=asset.id, user_id=user_id
            )
            for asset in fresh.values()
        ]
        db.add_all(links)
        await db.flush()
        db.add_all(new_state(link) for link in links)

    begun: dict[int, Begun] = {}
    for at, info in enumerate(files):
        if at in refused:
            continue
        token = secrets.token_urlsafe(24)
        known = existing.get(info.sha256) if info.sha256 else None
        if at in wishes.going_on:
            upload, asset = wishes.going_on[at]
            upload.token_hash = _hash_token(token)
            # Meanwhile, the file may have come from another device.
            upload.duplicate_id = known or upload.duplicate_id
            now = datetime.now(timezone.utc)
            upload.arriving_until = now + STILL_ARRIVING
            # Open pages show that it is on its way again.
            asset.changed_at = now
            if asset.source in (None, photo_source.UNKNOWN):
                asset.source = info.source or asset.source
            if info.edits_follow:
                asset.edits_pending = True
            if project_id:
                await link_asset_to_project(
                    db, project_id=project_id, asset=asset, user_id=user_id
                )
        else:
            asset = fresh[at]
            upload = models.Upload(
                asset_id=asset.id,
                token_hash=_hash_token(token),
                sha256=info.sha256,
                duplicate_id=known,
            )
            db.add(upload)
        if folder := remember_folder(asset, info.folder):
            await db.merge(folder)
        begun[at] = Begun(token, upload, asset)
    await db.commit()
    if project_id:
        await _merge_marks(
            db,
            user_id,
            project_id,
            [
                (files[at], one.asset.id, one.upload.duplicate_id)
                for at, one in begun.items()
            ],
        )
        try:
            await pair_photos(db, [one.asset.id for one in begun.values()], project_id)
        except SQLAlchemyError:
            # The worker does it again when the files are there.
            logger.exception("upload begin: project=%s not matched", project_id)
    for _, upload, asset in begun.values():
        logger.info(
            "upload begin: asset=%s project=%s size=%s mime=%s known=%s",
            asset.id,
            project_id,
            asset.size_bytes,
            asset.mime,
            upload.duplicate_id,
        )
    return [refused.get(at) or begun[at] for at in range(len(files))]


async def _merge_marks(
    db: AsyncSession,
    user_id: UUID,
    project_id: UUID,
    photos: Sequence[tuple[schemas.UploadInitIn, UUID, UUID | None]],
) -> None:
    """Store the marks of the phone, unless the server got later ones meanwhile.

    A photo stands in for the one that the account has, if there is one. Their marks are
    merged when the upload is complete. Only if the phone knows that photo by its ID, it
    repeats what it said before, and the time alone decides.
    """
    marked = [photo for photo in photos if photo[0].marks]
    direct = {
        existing: info.marks
        for info, _, existing in marked
        if existing and existing == info.asset_id
    }
    done = await _send_marks(db, user_id, project_id, direct)
    others = {
        asset_id: info.marks
        for info, asset_id, existing in marked
        # The request may have the same file twice, with different IDs and marks.
        if not (existing in done and existing == info.asset_id)
    }
    await _send_marks(db, user_id, project_id, others)


async def _send_marks(
    db: AsyncSession,
    user_id: UUID,
    project_id: UUID,
    marks: Mapping[UUID, schemas.UploadMarks],
) -> set[UUID]:
    """Returns the photos that are in the project."""
    if not marks:
        return set()
    merged = await device_changes.merge(
        db,
        user_id,
        schemas.DeviceChanges(
            device="Phone",
            sent_at=datetime.now(timezone.utc),
            photos=[
                schemas.PhotoChange(
                    project_id=project_id,
                    asset_id=asset_id,
                    marks=schemas.MarksChange(
                        changed_at=one.at,
                        # Says nothing about what the server had, so an earlier change
                        # never replaces a later one.
                        base=schemas.PhotoMarks(),
                        now=schemas.PhotoMarks(
                            rating=one.rating,
                            color_label=one.color_label,
                            flag=one.flag,
                        ),
                    ),
                )
                for asset_id, one in marks.items()
            ],
        ),
    )
    return {photo.asset_id for photo in merged if photo.result == "saved"}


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
    now = datetime.now(timezone.utc)
    if not is_expected(upload, asset, now + STILL_ARRIVING / 2):
        # Between the parts of a large file, nobody writes it.
        upload.arriving_until = now + STILL_ARRIVING
        await db.commit()
    # A slow connection takes minutes, in which others need the database.
    await db.close()

    me = writers[asset.id] = object()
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
                    if writers.get(asset.id) is not me:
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
        if writers.get(asset.id) is me:
            del writers[asset.id]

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
    asset_id = asset.id
    existing = None
    if upload.duplicate_id:
        existing = await db.get(
            models.Asset, upload.duplicate_id, execution_options=INCLUDE_DELETED
        )
    if existing:
        await adopt_duplicate_asset(
            db, duplicate_asset=asset, existing_asset=existing, storage=storage
        )
        # What arrived before another device sent the same file.
        storage.remove_temp(asset_id)
        logger.info("upload finished: asset=%s existing=%s", asset_id, existing.id)
        return existing
    # The photo is processed in the same transaction.
    await db.execute(delete(models.Upload).where(models.Upload.asset_id == asset.id))
    return None
