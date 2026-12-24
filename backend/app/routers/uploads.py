from datetime import datetime, timezone
import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Header, Request
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..middleware import STREAMED
from ..security import get_current_user
from ..deps import get_settings
from ..storage import PosixStorage
from ..services import jobs, uploads
from ..services.known_files import check_files
from ..utils.projects import ensure_project_access

logger = logging.getLogger("arciva.uploads")

router = APIRouter(prefix="/v1", tags=["uploads"])


def _check_size(size_bytes: int) -> None:
    """Refuse a file before it is sent. Videos can take minutes."""
    limit = get_settings().max_upload_mb
    if size_bytes > limit * 1024 * 1024:
        raise HTTPException(413, f"The file is larger than {limit} MB.")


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


@router.post(
    "/projects/{project_id}/uploads/init",
    response_model=schemas.UploadInitOut,
    status_code=201,
)
async def upload_init(
    project_id: UUID,
    body: schemas.UploadInitIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    _check_size(body.size_bytes)
    return await uploads.begin(
        db, PosixStorage.from_env(), current_user.id, body, project_id=project_id
    )


@router.post(
    "/uploads/init",
    response_model=schemas.UploadInitOut,
    status_code=201,
)
async def upload_init_direct(
    body: schemas.UploadInitIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    _check_size(body.size_bytes)
    return await uploads.begin(db, PosixStorage.from_env(), current_user.id, body)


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
    found: uploads.OpenUpload = Depends(open_upload),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """Receive the file, or the part of it from `Upload-Offset` on."""
    try:
        return await uploads.receive(
            db,
            PosixStorage.from_env(),
            found,
            request.stream(),
            offset=upload_offset,
            max_bytes=get_settings().max_upload_mb * 1024 * 1024,
        )
    except uploads.UploadError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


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

    existing = await uploads.finish(db, storage, found)
    if existing is None:
        await _process(db, found.asset)
        return {"status": models.AssetStatus.QUEUED.value}
    if not storage.has_original(existing.storage_uri):
        await _process(db, existing)
        return {"status": models.AssetStatus.QUEUED.value, "asset_id": existing.id}
    return {"status": models.AssetStatus.DUPLICATE.value, "asset_id": existing.id}
