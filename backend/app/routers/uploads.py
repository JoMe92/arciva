import asyncio
from collections.abc import AsyncIterator, Iterable
from datetime import datetime, timezone
import logging
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Header, Request
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..middleware import STREAMED
from ..security import get_current_user
from ..deps import get_settings
from ..storage import PosixStorage
from ..services import jobs, photo_source, unfinished_uploads, uploads, window_folders
from ..services.known_files import check_files
from ..utils.projects import ensure_project_access

logger = logging.getLogger("arciva.uploads")

router = APIRouter(prefix="/v1", tags=["uploads"])


def _too_large(size_bytes: int) -> str | None:
    limit = get_settings().max_upload_mb
    if size_bytes > limit * 1024 * 1024:
        return f"The file is larger than {limit} MB."
    return None


def _check_size(size_bytes: int) -> None:
    """Refuse a file before it is sent. Videos can take minutes."""
    if message := _too_large(size_bytes):
        raise HTTPException(413, message)


def _begun(begun: uploads.Begun) -> schemas.UploadInitOut:
    return schemas.UploadInitOut(
        asset_id=begun.asset.id,
        upload_token=begun.token,
        max_bytes=begun.asset.size_bytes,
        known=begun.upload.duplicate_id is not None,
    )


async def _process(db: AsyncSession, asset: models.Asset) -> None:
    """Leave the photo to the worker."""
    asset.status = models.AssetStatus.QUEUED
    asset.queued_at = datetime.now(timezone.utc)
    asset.processing_started_at = None
    asset.completed_at = None
    asset.last_error = None
    await db.commit()

    try:
        await jobs.enqueue("ingest_asset", str(asset.id))
    except Exception:
        asset.status = models.AssetStatus.ERROR
        asset.last_error = "enqueue_failed"
        await db.commit()
        logger.exception("upload_complete: enqueue failed asset=%s", asset.id)
        raise HTTPException(503, "failed to enqueue ingest job")
    logger.info("upload_complete: enqueue success asset=%s", asset.id)


async def _finish(
    db: AsyncSession, storage: PosixStorage, found: uploads.OpenUpload
) -> dict[str, Any]:
    """End an upload whose file is there, and hand the photo to the worker."""
    existing = await uploads.finish(db, storage, found)
    if existing is None:
        await _process(db, found.asset)
        return {"status": models.AssetStatus.QUEUED.value}
    if not storage.has_original(existing.storage_uri):
        await _process(db, existing)
        return {"status": models.AssetStatus.QUEUED.value, "asset_id": existing.id}
    return {"status": models.AssetStatus.DUPLICATE.value, "asset_id": existing.id}


@router.post("/uploads/check", response_model=schemas.FilesCheckOut)
async def check_uploads(
    body: schemas.FilesCheckIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """What the account already has, so that a device sends only the rest."""
    storage = PosixStorage.from_env()
    files = await check_files(db, storage, current_user.id, body.checksums)
    return {"files": files}


@router.post("/uploads/from-phone", response_model=schemas.PhonePhotosOut)
async def mark_phone_photos(
    body: schemas.PhonePhotosIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.PhonePhotosOut:
    """Mark what the app backed up before uploads had a `source`.

    Photos of others, wrong checksums and photos that a user unmarked are left out.
    """
    files = {file.asset_id: file.sha256 for file in body.files}
    marked = await photo_source.mark_from_phone(db, current_user.id, files)
    if body.seen:
        marked += await photo_source.mark_seen(db, current_user.id, body.seen)
    return schemas.PhonePhotosOut(marked=marked)


def _say_source(request: Request, files: Iterable[schemas.UploadInitIn]) -> None:
    """Without this, files of an older app would count as photos of a camera."""
    headers = request.headers
    client, agent = headers.get("sec-arciva-client"), headers.get("user-agent")
    for info in files:
        info.source = photo_source.of_upload(info.source, client, agent)


@router.post(
    "/projects/{project_id}/uploads/init",
    response_model=schemas.UploadInitOut,
    status_code=201,
)
async def upload_init(
    project_id: UUID,
    body: schemas.UploadInitIn,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    _say_source(request, [body])
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    _check_size(body.size_bytes)
    [begun] = await uploads.begin(
        db, PosixStorage.from_env(), current_user.id, [body], project_id=project_id
    )
    return _begun(begun)


@router.post(
    "/uploads/init",
    response_model=schemas.UploadInitOut,
    status_code=201,
)
async def upload_init_direct(
    body: schemas.UploadInitIn,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    _say_source(request, [body])
    _check_size(body.size_bytes)
    [begun] = await uploads.begin(db, PosixStorage.from_env(), current_user.id, [body])
    return _begun(begun)


@router.post("/uploads/begin", response_model=schemas.UploadsBeginOut, status_code=201)
async def begin_uploads(
    body: schemas.UploadsBeginIn,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Announce many files at once. Those that the account has are finished with it.

    For a large import, asking for each file costs more time than sending it.
    """
    _say_source(request, body.files)
    if body.project_id:
        await ensure_project_access(
            db, project_id=body.project_id, user_id=current_user.id
        )
    storage = PosixStorage.from_env()
    errors = [_too_large(info.size_bytes) for info in body.files]
    accepted = [
        info for info, error in zip(body.files, errors, strict=True) if not error
    ]
    begun = iter(
        await uploads.begin(
            db, storage, current_user.id, accepted, project_id=body.project_id
        )
        if accepted
        else []
    )
    answer = []
    for error in errors:
        if error:
            answer.append(schemas.BegunUploadOut(error=error, status=413))
            continue
        one = next(begun)
        if isinstance(one, HTTPException):
            answer.append(
                schemas.BegunUploadOut(error=one.detail, status=one.status_code)
            )
        elif one.upload.duplicate_id:
            done = await _finish(db, storage, uploads.OpenUpload(one.upload, one.asset))
            answer.append(
                schemas.BegunUploadOut(existing_id=done.get("asset_id", one.asset.id))
            )
        else:
            answer.append(schemas.BegunUploadOut(upload=_begun(one)))
    return schemas.UploadsBeginOut(files=answer)


@router.post("/uploads/left", status_code=204)
async def leave_uploads(
    body: schemas.UploadsLeft,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """The page that announced these files is closed, and sends them no more."""
    await unfinished_uploads.give_up(db, current_user.id, body.asset_ids)


async def open_upload(
    asset_id: UUID,
    x_upload_token: str = Header(...),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> uploads.OpenUpload:
    found = await uploads.find(db, asset_id, current_user.id)
    if not found or not uploads.is_token(found.upload, x_upload_token):
        raise HTTPException(403, "invalid upload token")
    return found


@router.get("/uploads/{asset_id}", response_model=schemas.UploadStateOut)
async def upload_state(found: uploads.OpenUpload = Depends(open_upload)):
    """How much of the file arrived, to go on after a break."""
    return uploads.state(PosixStorage.from_env(), found)


@router.put("/uploads/{asset_id}", max_body_size=STREAMED)
async def upload_file(
    request: Request,
    upload_offset: int | None = Header(default=None, ge=0),
    upload_finish: bool = Header(default=False),
    found: uploads.OpenUpload = Depends(open_upload),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """Receive the file, or the part of it from `Upload-Offset` on.

    With `Upload-Finish`, a file that is there in full is processed at once, without
    another request.
    """
    return await _receive(
        db, found, request.stream(), offset=upload_offset, end=upload_finish
    )


@router.post("/uploads/{asset_id}/from-window")
async def upload_from_window(
    body: schemas.WindowUpload,
    folders: window_folders.WindowFolders = Depends(window_folders.folders_of_window),
    found: uploads.OpenUpload = Depends(open_upload),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """The same for a file of a folder that the window of this computer has opened.

    The server takes it from there itself, so that it does not travel through the page.
    """
    try:
        path = await asyncio.to_thread(
            folders.file, found.asset.user_id, body.folder, body.path
        )
        chunks = window_folders.read(path, body.offset or 0, body.length)
        return await _receive(db, found, chunks, offset=body.offset, end=body.finish)
    except window_folders.FolderError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


async def _receive(
    db: AsyncSession,
    found: uploads.OpenUpload,
    chunks: AsyncIterator[bytes],
    *,
    offset: int | None,
    end: bool,
) -> dict[str, Any]:
    storage = PosixStorage.from_env()
    asset_id, user_id = found.asset.id, found.asset.user_id
    try:
        received = await uploads.receive(
            db,
            storage,
            found,
            chunks,
            offset=offset,
            max_bytes=get_settings().max_upload_mb * 1024 * 1024,
        )
    except uploads.UploadError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
    if not end or not received["complete"]:
        return received
    whole = await uploads.find(db, asset_id, user_id)
    if not whole:
        raise HTTPException(404, "asset not found")
    return {**received, **await _finish(db, storage, whole)}


@router.post("/uploads/complete")
async def upload_complete(
    body: schemas.UploadCompleteIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    storage = PosixStorage.from_env()
    found = await uploads.find(db, body.asset_id, current_user.id)
    if not found:
        raise HTTPException(400, "no upload in progress")
    if not uploads.state(storage, found)["complete"]:
        raise HTTPException(409, "The file has not arrived in full.")

    return await _finish(db, storage, found)
