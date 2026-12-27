from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import creations
from ..services.export_jobs import cleanup_export_jobs, process_export_job
from ..services.watermark import FONT_FILE
from ..storage import PosixStorage
from ..utils.projects import ensure_project_access
from .export_jobs import check_turn

router = APIRouter(prefix="/v1/creations", tags=["creations"])


@router.get("/font.ttf")
async def text_font() -> FileResponse:
    """The font of texts, so that the editor shows them as they are printed."""
    return FileResponse(
        FONT_FILE,
        media_type="font/ttf",
        headers={"Cache-Control": "public, max-age=604800"},
    )


async def _own(
    creation_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.Creation:
    creation = await creations.find(db, creation_id, user.id)
    if creation is None:
        raise HTTPException(404, "Draft not found")
    return creation


@router.get("", response_model=list[schemas.CreationSummary])
async def list_creations(
    project_id: UUID | None = None,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.CreationSummary]:
    """All drafts of the user, or those that were started in a project."""
    return await creations.overview(db, PosixStorage.from_env(), user.id, project_id)


@router.post("", response_model=schemas.CreationOut, status_code=201)
async def create(
    body: schemas.CreationIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.CreationOut:
    if body.project_id:
        await ensure_project_access(db, project_id=body.project_id, user_id=user.id)
    creation = models.Creation(
        user_id=user.id,
        kind=body.kind,
        title=body.title,
        project_id=body.project_id,
        document=body.document.model_dump(mode="json"),
    )
    db.add(creation)
    await db.commit()
    return await creations.details(db, PosixStorage.from_env(), creation)


@router.get("/{creation_id}", response_model=schemas.CreationOut)
async def show(
    creation: models.Creation = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.CreationOut:
    return await creations.details(db, PosixStorage.from_env(), creation)


@router.put("/{creation_id}", response_model=schemas.CreationOut)
async def change(
    body: schemas.CreationChange,
    creation: models.Creation = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.CreationOut:
    if not await creations.save(db, creation, body):
        raise HTTPException(409, "The draft was changed on another device.")
    return await creations.details(db, PosixStorage.from_env(), creation)


@router.delete("/{creation_id}", status_code=204)
async def move_to_trash(
    creation: models.Creation = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    creation.trashed_at = datetime.now(timezone.utc)
    await db.commit()


@router.post("/{creation_id}/restore", status_code=204)
async def restore(
    creation_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    creation = await creations.find(db, creation_id, user.id, trashed=True)
    if creation is None:
        raise HTTPException(404, "Draft not found")
    creation.trashed_at = None
    await db.commit()


@router.post(
    "/{creation_id}/exports", response_model=schemas.CreationJob, status_code=201
)
async def export(
    body: schemas.CreationExportIn,
    background_tasks: BackgroundTasks,
    creation: models.Creation = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.CreationJob:
    """Makes the finished files. The job is one of `/v1/export-jobs`."""
    check_turn(creation.user_id)
    try:
        job = await creations.new_export(
            db, creation, body.format, body.page, body.bleed
        )
    except creations.CreationError as exc:
        raise HTTPException(409, str(exc)) from exc
    db.add(job)
    await db.commit()
    background_tasks.add_task(process_export_job, job.id)
    background_tasks.add_task(cleanup_export_jobs)
    return schemas.CreationJob(job_id=job.id)
