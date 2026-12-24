"""The disk with the photos."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services.storage_space import measure_space

logger = logging.getLogger("arciva.storage")

router = APIRouter(prefix="/v1/storage-space", tags=["storage"])


@router.get("", response_model=schemas.StorageSpace)
async def get_storage_space(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.StorageSpace:
    try:
        return await measure_space(db, current_user.id)
    except OSError as exc:
        logger.warning("get_storage_space: %s", exc)
        raise HTTPException(503, "The disk with the photos cannot be read.") from exc
