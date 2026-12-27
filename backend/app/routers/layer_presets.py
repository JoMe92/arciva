from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import layer_presets

router = APIRouter(prefix="/v1/layer-presets", tags=["layer presets"])

_NAME_TAKEN = "There is a template with this name already."


def _out(preset: models.LayerPreset) -> schemas.LayerPresetOut:
    return schemas.LayerPresetOut(
        **preset.settings, id=preset.id, name=preset.name, position=preset.position
    )


async def _own(
    preset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.LayerPreset:
    preset = await db.get(models.LayerPreset, preset_id)
    if preset is None or preset.user_id != user.id:
        raise HTTPException(404, "Template not found")
    return preset


@router.get(
    "", response_model=list[schemas.LayerPresetOut], response_model_exclude_none=True
)
async def list_presets(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.LayerPresetOut]:
    return [_out(preset) for preset in await layer_presets.all_of(db, user.id)]


@router.post(
    "",
    response_model=schemas.LayerPresetOut,
    response_model_exclude_none=True,
    status_code=201,
)
async def add_preset(
    body: schemas.LayerPresetIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.LayerPresetOut:
    """Saves the settings of a layer for other photos, without what was painted."""
    try:
        return _out(await layer_presets.add(db, user.id, body))
    except layer_presets.NameTaken as exc:
        raise HTTPException(409, _NAME_TAKEN) from exc
    except layer_presets.TooMany as exc:
        most = layer_presets.MAX_PRESETS
        raise HTTPException(
            409, f"You can have {most} templates. Delete one first."
        ) from exc


@router.patch(
    "/{preset_id}",
    response_model=schemas.LayerPresetOut,
    response_model_exclude_none=True,
)
async def change_preset(
    body: schemas.LayerPresetPatch,
    preset: models.LayerPreset = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.LayerPresetOut:
    """Layers that were made from it stay as they are."""
    try:
        await layer_presets.change(db, preset, body)
    except layer_presets.NameTaken as exc:
        raise HTTPException(409, _NAME_TAKEN) from exc
    return _out(preset)


@router.delete("/{preset_id}", status_code=204)
async def delete_preset(
    preset: models.LayerPreset = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    await layer_presets.remove(db, preset)
