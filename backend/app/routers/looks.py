from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user

router = APIRouter(prefix="/v1/looks", tags=["looks"])


def _out(look: models.Look) -> schemas.LookOut:
    return schemas.LookOut(id=look.id, name=look.name, adjustments=look.adjustments)


@router.get("", response_model=list[schemas.LookOut])
async def list_looks(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.LookOut]:
    looks = await db.scalars(
        select(models.Look)
        .where(models.Look.user_id == user.id)
        .order_by(func.lower(models.Look.name))
    )
    return [_out(look) for look in looks]


@router.put("", response_model=schemas.LookOut)
async def save_look(
    body: schemas.LookIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.LookOut:
    """Create a look, or replace the one of the same name."""
    look = await db.scalar(
        select(models.Look).where(
            models.Look.user_id == user.id, models.Look.name == body.name
        )
    )
    if look is None:
        look = models.Look(user_id=user.id, name=body.name)
        db.add(look)
    look.adjustments = body.adjustments.model_dump(mode="json", exclude_none=True)
    await db.commit()
    return _out(look)


@router.delete("/{look_id}", status_code=204)
async def delete_look(
    look_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    look = await db.get(models.Look, look_id)
    if look is None or look.user_id != user.id:
        raise HTTPException(404, "Look not found")
    await db.delete(look)
    await db.commit()
