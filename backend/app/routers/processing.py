"""Whether imported photos are being processed."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from .. import models, schemas
from ..security import get_current_user
from ..services import jobs

router = APIRouter(prefix="/v1/processing", tags=["processing"])


@router.get("", response_model=schemas.ProcessingState)
async def get_processing_state(
    _: models.User = Depends(get_current_user),
) -> schemas.ProcessingState:
    return schemas.ProcessingState(running=await jobs.worker_is_running())
