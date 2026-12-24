import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import jobs, photo_merges
from ..utils.projects import ensure_project_access

logger = logging.getLogger("arciva.merges")

router = APIRouter(prefix="/v1/projects/{project_id}/merges", tags=["photo merges"])


async def _sources(
    project_id: UUID, body: schemas.PhotoMergeIn, db: AsyncSession, user_id: UUID
) -> list[models.Asset]:
    await ensure_project_access(db, project_id=project_id, user_id=user_id)
    try:
        return await photo_merges.find_sources(db, project_id, body, user_id=user_id)
    except LookupError as exc:
        raise HTTPException(404, str(exc)) from None
    except photo_merges.MergeError as exc:
        raise HTTPException(422, str(exc)) from None


@router.post(":preview", response_class=Response)
async def preview_merge(
    project_id: UUID,
    body: schemas.PhotoMergeIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> Response:
    """A small picture of the result, which takes seconds. Nothing is saved."""
    sources = await _sources(project_id, body, db, user.id)
    db.expunge_all()
    # Nothing else is needed from the database meanwhile.
    await db.close()
    try:
        picture = await photo_merges.preview(sources, body)
    except photo_merges.MergeError as exc:
        raise HTTPException(422, str(exc)) from None
    return Response(
        picture, media_type="image/jpeg", headers={"Cache-Control": "no-store"}
    )


@router.post("", response_model=schemas.PhotoMergeOut, status_code=201)
async def merge_photos(
    project_id: UUID,
    body: schemas.PhotoMergeCreate,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PhotoMergeOut:
    """Adds a photo made from others to the project. The worker makes its file."""
    sources = await _sources(project_id, body, db, user.id)
    asset = await photo_merges.create(db, project_id, sources, body, user_id=user.id)
    try:
        await jobs.enqueue("ingest_asset", str(asset.id), first=True)
    except Exception:
        # It waits for the next start of the worker, like uploads.
        logger.exception("merge: asset=%s not queued", asset.id)
    return schemas.PhotoMergeOut(asset_id=asset.id)
