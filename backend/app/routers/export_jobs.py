from __future__ import annotations

import asyncio
import logging
import mimetypes
import time
from typing import List, Optional
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services.export_jobs import process_export_job, cleanup_export_jobs
from ..services import home_storage, print_pages, render_slots, videos
from ..services.watermark import missing_letters
from ..sql import one_of
from ..storage import PosixStorage
from ..utils.projects import ensure_project_access

logger = logging.getLogger("arciva.export_jobs")

router = APIRouter(prefix="/v1/export-jobs", tags=["exports"])

_ACTIVE = {models.ExportJobStatus.QUEUED, models.ExportJobStatus.RUNNING}
# Shorter than any proxy waits.
WAIT_SECONDS = 10
_LOOK_SECONDS = 0.03
#: Nobody who asks for a job needs them, and there can be 100,000.
_WITHOUT_IDS = defer(models.ExportJob.photo_ids, raiseload=True)


def check_turn(user_id: UUID) -> None:
    if render_slots.is_full(user_id):
        raise HTTPException(
            409, "Many exports are still running. Wait until some are finished."
        )


def _download_url(job: models.ExportJob) -> Optional[str]:
    if job.status != models.ExportJobStatus.COMPLETED:
        return None
    if not job.artifact_path:
        return None
    storage = PosixStorage.from_env()
    try:
        path = storage.path_from_key(job.artifact_path)
    except ValueError:
        return None
    if not path.is_file():
        return None
    return f"/v1/export-jobs/{job.id}/download"


def _serialize_job(job: models.ExportJob) -> schemas.ExportJobOut:
    settings = schemas.ExportJobSettings(**job.settings)
    status = schemas.ExportJobStatus(job.status.value)
    return schemas.ExportJobOut(
        id=job.id,
        project_id=job.project_id,
        status=status,
        progress=job.progress,
        total_photos=job.total_photos,
        exported_files=job.exported_files,
        download_url=_download_url(job),
        artifact_filename=job.artifact_filename,
        error_message=job.error_message,
        skipped=job.skipped or [],
        home_state=job.home_state,
        created_at=job.created_at,
        started_at=job.started_at,
        finished_at=job.finished_at,
        settings=settings,
    )


@router.post("", response_model=schemas.ExportJobOut, status_code=201)
async def start_export_job(
    body: schemas.ExportJobCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    if body.settings.creation:
        raise HTTPException(422, "Drafts are exported with /v1/creations.")
    check_turn(current_user.id)
    if body.settings.to_home and not await home_storage.is_connected(db):
        raise HTTPException(409, "No storage at home is connected.")
    photo_ids = list(dict.fromkeys(body.photo_ids))
    if body.project_id:
        await ensure_project_access(
            db, project_id=body.project_id, user_id=current_user.id
        )
        known = select(models.ProjectAsset.asset_id).where(
            models.ProjectAsset.project_id == body.project_id,
            one_of(models.ProjectAsset.asset_id, photo_ids),
            models.ProjectAsset.user_id == current_user.id,
        )
    else:
        known = select(models.Asset.id).where(
            one_of(models.Asset.id, photo_ids), models.Asset.user_id == current_user.id
        )
    found = set(await db.scalars(known))
    missing = [str(pid) for pid in photo_ids if pid not in found]
    if missing:
        place = "project" if body.project_id else "library"
        raise HTTPException(
            status_code=400, detail=f"Photo(s) not part of {place}: {missing}"
        )
    mark = body.settings.watermark
    if mark and (missing := missing_letters(mark.text)):
        raise HTTPException(
            status_code=422,
            detail=f"The watermark cannot show these characters: {missing}",
        )
    layout = body.settings.print_pages
    if layout and not print_pages.has_room(layout):
        raise HTTPException(
            status_code=422,
            detail="There is no room for the photos. Choose fewer photos per page, "
            "a smaller margin or larger paper.",
        )
    if layout and await videos.are_among(db, photo_ids):
        raise HTTPException(422, "Videos cannot be printed. Take them out first.")
    job = models.ExportJob(
        user_id=current_user.id,
        project_id=body.project_id,
        photo_ids=[str(pid) for pid in photo_ids],
        settings=body.settings.model_dump(),
        status=models.ExportJobStatus.QUEUED,
        progress=0,
        total_photos=len(photo_ids),
    )
    db.add(job)
    await db.commit()
    await db.refresh(job)
    background_tasks.add_task(process_export_job, job.id)
    background_tasks.add_task(cleanup_export_jobs)
    logger.info(
        "start_export_job: job=%s project=%s photos=%d",
        job.id,
        job.project_id,
        len(photo_ids),
    )
    return _serialize_job(job)


@router.get("", response_model=List[schemas.ExportJobOut])
async def list_export_jobs(
    project_id: Optional[UUID] = None,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    stmt = (
        select(models.ExportJob)
        .where(models.ExportJob.user_id == current_user.id)
        .options(_WITHOUT_IDS)
        .order_by(models.ExportJob.created_at.desc())
        .limit(200)
    )
    if project_id:
        await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
        stmt = stmt.where(models.ExportJob.project_id == project_id)
    rows = (await db.execute(stmt)).scalars().all()
    return [_serialize_job(job) for job in rows]


@router.get("/{job_id}", response_model=schemas.ExportJobOut)
async def get_export_job(
    job_id: UUID,
    known_files: Optional[int] = Query(
        None,
        ge=0,
        description="Answer only when more files than these are finished, the job has "
        "ended, or some seconds have passed.",
    ),
    known_progress: int = Query(
        100,
        ge=0,
        le=100,
        description="Answer also when the progress is more than this. A film goes on "
        "after its photos are finished.",
    ),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    own = (models.ExportJob.id == job_id, models.ExportJob.user_id == current_user.id)
    # Only what changes. The job itself has the ids of all its photos.
    look = select(
        models.ExportJob.status,
        models.ExportJob.exported_files,
        models.ExportJob.progress,
    ).where(*own)
    end = time.monotonic() + WAIT_SECONDS
    while known_files is not None and time.monotonic() < end:
        now = (await db.execute(look)).one_or_none()
        if (
            now is None
            or now.status not in _ACTIVE
            or now.exported_files > known_files
            or now.progress > known_progress
        ):
            break
        # Gives the connection back, and lets the next look see the changes.
        await db.commit()
        await asyncio.sleep(_LOOK_SECONDS)
    job = await db.scalar(select(models.ExportJob).where(*own).options(_WITHOUT_IDS))
    if not job:
        raise HTTPException(status_code=404, detail="Export job not found")
    return _serialize_job(job)


@router.post("/{job_id}:cancel", response_model=schemas.ExportJobOut)
async def cancel_export_job(
    job_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Stops an export after the photos that are being rendered."""
    job = (
        await db.execute(
            select(models.ExportJob).where(
                models.ExportJob.id == job_id,
                models.ExportJob.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Export job not found")
    await db.execute(
        update(models.ExportJob)
        .where(
            models.ExportJob.id == job_id,
            models.ExportJob.status.in_(
                [models.ExportJobStatus.QUEUED, models.ExportJobStatus.RUNNING]
            ),
        )
        .values(status=models.ExportJobStatus.CANCELLED)
    )
    await db.commit()
    await db.refresh(job)
    return _serialize_job(job)


@router.get("/{job_id}/download")
async def download_export_job(
    job_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    job = (
        await db.execute(
            select(models.ExportJob).where(
                models.ExportJob.id == job_id,
                models.ExportJob.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not job:
        raise HTTPException(status_code=404, detail="Export job not found")
    if job.status != models.ExportJobStatus.COMPLETED:
        raise HTTPException(status_code=409, detail="Export job not completed")
    if not job.artifact_path:
        raise HTTPException(status_code=410, detail="Export artifact unavailable")
    storage = PosixStorage.from_env()
    try:
        path = storage.path_from_key(job.artifact_path)
    except ValueError:
        raise HTTPException(status_code=410, detail="Export artifact unavailable")
    if not path.is_file():
        raise HTTPException(status_code=410, detail="Export artifact missing")
    filename = job.artifact_filename or f"arciva-export-{job.id.hex[:8]}.zip"
    return FileResponse(
        path,
        media_type=mimetypes.guess_type(filename)[0] or "application/octet-stream",
        filename=filename,
    )
