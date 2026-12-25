"""The backups of this server, for its owner."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from .. import schemas
from ..security import SessionContext, require_owner
from ..services import backups

router = APIRouter(prefix="/v1/backup", tags=["backup"])


@router.get("", response_model=schemas.BackupOut)
async def get_backup(_: SessionContext = Depends(require_owner)) -> schemas.BackupOut:
    return await backups.overview()


@router.post("", response_model=schemas.BackupOut, status_code=202)
async def back_up_now(_: SessionContext = Depends(require_owner)) -> schemas.BackupOut:
    """The worker makes it. How it went is in the answers to later questions."""
    await backups.ask_for_one()
    return await backups.overview()
