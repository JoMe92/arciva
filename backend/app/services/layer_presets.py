"""Templates for layers that users save. They contain nothing of a single photo."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..schemas_edits import plain_name

MAX_PRESETS = 200


class NameTaken(Exception):
    pass


class TooMany(Exception):
    pass


async def all_of(db: AsyncSession, user_id: UUID) -> list[models.LayerPreset]:
    row = models.LayerPreset
    query = select(row).where(row.user_id == user_id).order_by(row.position, row.id)
    return list(await db.scalars(query))


def _check_name(name: str, others: list[models.LayerPreset]) -> None:
    """Two that differ only in capital letters are one for whoever looks for them."""
    if name.casefold() in {plain_name(other.name).casefold() for other in others}:
        raise NameTaken()


def _put_in_order(presets: list[models.LayerPreset]) -> None:
    for position, preset in enumerate(presets):
        preset.position = position


async def _commit(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise NameTaken() from exc


async def add(
    db: AsyncSession, user_id: UUID, new: schemas.LayerPresetIn
) -> models.LayerPreset:
    """At the end of the list."""
    known = await all_of(db, user_id)
    if len(known) >= MAX_PRESETS:
        raise TooMany()
    _check_name(new.name, known)
    settings = new.model_dump(mode="json", exclude_none=True, exclude={"name"})
    preset = models.LayerPreset(
        user_id=user_id, name=new.name, settings=settings, position=len(known)
    )
    db.add(preset)
    _put_in_order([*known, preset])
    await _commit(db)
    return preset


async def change(
    db: AsyncSession, preset: models.LayerPreset, wanted: schemas.LayerPresetPatch
) -> None:
    given = wanted.model_dump(mode="json", exclude_unset=True, exclude_none=True)
    name, position = given.pop("name", None), given.pop("position", None)
    others = [x for x in await all_of(db, preset.user_id) if x is not preset]
    if name is not None:
        _check_name(name, others)
        preset.name = name
    settings = {**preset.settings, **given}
    if "brush" in wanted.model_fields_set and wanted.brush is None:
        settings.pop("brush", None)
    settings = schemas.LayerPresetSettings.model_validate(settings)
    preset.settings = settings.model_dump(mode="json", exclude_none=True)
    if position is not None:
        others.insert(position, preset)
        _put_in_order(others)
    await _commit(db)


async def remove(db: AsyncSession, preset: models.LayerPreset) -> None:
    await db.delete(preset)
    await db.commit()
