"""Whether imported photos are being processed."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import broken_photos, jobs
from ..services.assets import warnings_from_text
from ..storage import PosixStorage

router = APIRouter(prefix="/v1/processing", tags=["processing"])

# Uploads that broke off stay in the database, and nobody is sending them any more.
STILL_ARRIVING = timedelta(minutes=10)


async def processing_state(
    db: AsyncSession, current_user: models.User
) -> schemas.ProcessingState:
    waiting = await db.scalar(
        select(func.count(models.Asset.id)).where(
            models.Asset.user_id == current_user.id,
            models.Asset.status.in_(
                (models.AssetStatus.QUEUED, models.AssetStatus.PROCESSING)
            ),
        )
    )
    uploading = await db.scalar(
        select(func.count(models.Asset.id)).where(
            models.Asset.user_id == current_user.id,
            models.Asset.status == models.AssetStatus.UPLOADING,
            models.Asset.created_at > datetime.now(timezone.utc) - STILL_ARRIVING,
        )
    )
    broken = await broken_photos.recently_broken(db, current_user.id)
    projects = (
        await broken_photos.projects_of(db, current_user.id, broken) if broken else {}
    )
    return schemas.ProcessingState(
        running=await jobs.worker_is_running(),
        waiting=waiting or 0,
        uploading=uploading or 0,
        broken=[
            schemas.BrokenPhoto(
                asset_id=asset.id,
                name=asset.original_filename,
                warnings=warnings_from_text(asset.metadata_warnings),
                projects=projects.get(asset.id, []),
            )
            for asset in broken
        ],
        originals=PosixStorage.from_env().location.state(),
    )


@router.get("", response_model=schemas.ProcessingState)
async def get_processing_state(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ProcessingState:
    return await processing_state(db, current_user)


@router.get("/originals", response_model=schemas.OriginalsPlace)
async def get_originals_place(
    user: models.User = Depends(get_current_user),
) -> schemas.OriginalsPlace:
    location = PosixStorage.from_env().location
    return schemas.OriginalsPlace(
        chosen=location.chosen,
        state=location.state(),
        # Others have no use for the folders of the server.
        folder=str(location.folder) if location.chosen and user.is_owner else None,
    )
