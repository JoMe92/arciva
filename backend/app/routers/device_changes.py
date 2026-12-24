from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import device_changes

router = APIRouter(prefix="/v1/device-changes", tags=["device changes"])


@router.post("", response_model=list[schemas.MergedPhoto])
async def merge_changes(
    body: schemas.DeviceChanges,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.MergedPhoto]:
    """Takes over what a device changed without a connection.

    The same changes can be sent again, for example if the answer got lost."""
    return await device_changes.merge(db, user.id, body)
