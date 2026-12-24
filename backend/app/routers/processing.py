"""Whether imported photos are being processed."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from .. import models, schemas
from ..security import get_current_user
from ..services import jobs
from ..storage import PosixStorage

router = APIRouter(prefix="/v1/processing", tags=["processing"])


@router.get("", response_model=schemas.ProcessingState)
async def get_processing_state(
    _: models.User = Depends(get_current_user),
) -> schemas.ProcessingState:
    location = PosixStorage.from_env().location
    return schemas.ProcessingState(
        running=await jobs.worker_is_running(), originals=location.state()
    )


@router.get("/originals", response_model=schemas.OriginalsPlace)
async def get_originals_place(
    _: models.User = Depends(get_current_user),
) -> schemas.OriginalsPlace:
    location = PosixStorage.from_env().location
    return schemas.OriginalsPlace(
        chosen=location.chosen,
        state=location.state(),
        folder=str(location.folder) if location.chosen else None,
    )
