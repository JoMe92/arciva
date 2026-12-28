import logging
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import looks as saved_looks

logger = logging.getLogger("arciva.looks")

router = APIRouter(prefix="/v1/looks", tags=["looks"])


def _out(look: models.Look) -> schemas.LookOut:
    return schemas.LookOut(
        id=look.id,
        name=look.name,
        category=look.category or "",
        adjustments=look.adjustments,
        own=look.own,
    )


async def _set_values(
    db: AsyncSession, look: models.Look, body: schemas.LookIn | schemas.LookPatch
) -> None:
    try:
        look.adjustments, look.own = await saved_looks.values_to_save(
            db, look.user_id, look.name, body
        )
    except (OSError, ValueError) as exc:
        logger.warning("look %s: %s", look.id, exc)
        raise HTTPException(
            422, "The look of this photo needs a lookup table that is gone."
        ) from None


async def _own(
    look_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.Look:
    look = await db.get(models.Look, look_id)
    if look is None or look.user_id != user.id:
        raise HTTPException(404, "Look not found")
    return look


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
    """Create a look, or replace the one of the same name. With `over`, the present look
    of the photo becomes part of it."""
    look = await db.scalar(
        select(models.Look).where(
            models.Look.user_id == user.id, models.Look.name == body.name
        )
    )
    is_new = look is None
    look = look or models.Look(user_id=user.id, name=body.name)
    await _set_values(db, look, body)
    if is_new:
        db.add(look)
    if body.category is not None:
        look.category = body.category
    await db.commit()
    return _out(look)


@router.patch("/{look_id}", response_model=schemas.LookOut)
async def change_look(
    body: schemas.LookPatch,
    look: models.Look = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.LookOut:
    """Photos that have the look stay as they are."""
    if body.name is not None:
        look.name = body.name
    if body.category is not None:
        look.category = body.category
    if body.adjustments is not None:
        await _set_values(db, look, body)
    try:
        await db.commit()
    except IntegrityError as exc:
        raise HTTPException(409, "There is a look with this name already.") from exc
    return _out(look)


@router.delete("/{look_id}", status_code=204)
async def delete_look(
    look: models.Look = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    await db.delete(look)
    await db.commit()
