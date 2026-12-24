"""Whether imported photos are being processed."""

from __future__ import annotations

import asyncio
import logging
import shutil

from fastapi import APIRouter, Depends

from .. import models, schemas
from ..security import get_current_user
from ..originals import LocationState
from ..services import jobs
from ..storage import PosixStorage

logger = logging.getLogger("arciva.processing")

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
    state = location.state()
    disk = None
    if location.chosen and state == LocationState.CONNECTED:
        try:
            disk = await asyncio.to_thread(shutil.disk_usage, location.folder)
        except OSError as exc:
            logger.warning("get_originals_place: %s", exc)
            state = LocationState.NOT_CONNECTED
    return schemas.OriginalsPlace(
        chosen=location.chosen,
        state=state,
        folder=str(location.folder) if location.chosen else None,
        free_bytes=disk.free if disk else None,
        total_bytes=disk.total if disk else None,
    )
