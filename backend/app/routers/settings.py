import asyncio

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user, require_owner
from ..services import private_folders, updates
from ..services.app_settings import get_app_setting, set_app_setting
from ..services.pairing import set_stacks_pairs, stacks_pairs

router = APIRouter(
    prefix="/v1/settings",
    tags=["settings"],
    dependencies=[Depends(get_current_user)],
)

_IMAGE_HUB_SETTINGS_KEY = "image_hub"


def _coerce_mode(value: str | None) -> schemas.MetadataInheritanceMode:
    if not value:
        return schemas.MetadataInheritanceMode.ASK
    try:
        return schemas.MetadataInheritanceMode(value)
    except ValueError:
        return schemas.MetadataInheritanceMode.ASK


@router.get("/pairs", response_model=schemas.PairSettings)
async def get_pair_settings(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.PairSettings:
    return schemas.PairSettings(stack_pairs=await stacks_pairs(db, current_user.id))


@router.put("/pairs", response_model=schemas.PairSettings)
async def update_pair_settings(
    body: schemas.PairSettings,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.PairSettings:
    await set_stacks_pairs(db, current_user.id, body.stack_pairs)
    await db.commit()
    return body


@router.get("/image-hub", response_model=schemas.ImageHubSettings)
async def get_image_hub_settings(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubSettings:
    default = {"metadata_inheritance": schemas.MetadataInheritanceMode.ASK.value}
    # Earlier versions had one setting for all accounts.
    shared = await get_app_setting(db, _IMAGE_HUB_SETTINGS_KEY, default)
    record = await get_app_setting(
        db, f"{_IMAGE_HUB_SETTINGS_KEY}:{current_user.id}", shared
    )
    mode = _coerce_mode(
        record.get("metadata_inheritance") if isinstance(record, dict) else None
    )
    return schemas.ImageHubSettings(metadata_inheritance=mode)


@router.put("/image-hub", response_model=schemas.ImageHubSettings)
async def update_image_hub_settings(
    body: schemas.ImageHubSettings,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubSettings:
    await set_app_setting(
        db,
        f"{_IMAGE_HUB_SETTINGS_KEY}:{current_user.id}",
        {"metadata_inheritance": body.metadata_inheritance.value},
    )
    await db.commit()
    return body


@router.get(
    "/questions",
    response_model=schemas.OwnerQuestions,
    dependencies=[Depends(require_owner)],
)
async def get_owner_questions(
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.OwnerQuestions:
    """What the owner should decide or know about the server. Nothing is sent to others
    before the owner has agreed."""
    return schemas.OwnerQuestions(
        updates=await updates.is_undecided(db),
        open_folders=await asyncio.to_thread(private_folders.open_folders),
    )


async def _update_check(request: Request, enabled: bool) -> schemas.UpdateCheck:
    version = await updates.newer_than(request.app.version) if enabled else None
    return schemas.UpdateCheck(
        enabled=enabled,
        version=version,
        url=f"{updates.RELEASES}/tag/v{version}" if version else None,
    )


@router.get(
    "/updates",
    response_model=schemas.UpdateCheck,
    dependencies=[Depends(require_owner)],
)
async def get_update_check(
    request: Request, db: AsyncSession = Depends(get_db, scope="function")
) -> schemas.UpdateCheck:
    enabled = await updates.is_enabled(db)
    # The answer of GitHub may take a while, and others need the connection.
    await db.close()
    return await _update_check(request, enabled)


@router.put(
    "/updates",
    response_model=schemas.UpdateCheck,
    dependencies=[Depends(require_owner)],
)
async def change_update_check(
    body: schemas.UpdateCheckIn,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.UpdateCheck:
    await updates.enable(db, body.enabled)
    await db.close()
    return await _update_check(request, body.enabled)
