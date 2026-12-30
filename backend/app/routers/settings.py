import asyncio
from typing import Any

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..deps import get_settings
from ..security import get_current_user, require_owner
from ..services import private_folders, updates
from ..services.app_settings import get_app_setting, set_app_setting
from ..services.pairing import set_stacks_pairs, stacks_pairs
from ..services.window_folders import folders_of_window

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


async def _update_check(
    request: Request, db: AsyncSession, *, refresh: bool = False
) -> schemas.UpdateCheck:
    if not await updates.is_enabled(db):
        return schemas.UpdateCheck(enabled=False)
    release = await updates.latest(db, refresh=refresh)
    if not release or not release.newer_than(request.app.version):
        return schemas.UpdateCheck(enabled=True, failed=release is None)
    result = schemas.UpdateCheck(
        enabled=True,
        version=release.version,
        url=f"{updates.RELEASES}/tag/v{release.version}",
    )
    updater = getattr(request.app.state, "desktop_update", None)
    if updater and updater.close:
        result.target = "windows" if updater.windows else "linux"
        result.size = release.sizes.get(updater.name)
        if not result.size:
            # Publication starts the builds. Do not offer a missing package.
            return schemas.UpdateCheck(enabled=True, pending=True)
    elif get_settings().app_env == "desktop":
        result.target = "desktop"
    return result


@router.get(
    "/updates",
    response_model=schemas.UpdateCheck,
    dependencies=[Depends(require_owner)],
)
async def get_update_check(
    request: Request, db: AsyncSession = Depends(get_db, scope="function")
) -> schemas.UpdateCheck:
    return await _update_check(request, db)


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
    return await _update_check(request, db)


@router.post("/updates/check", dependencies=[Depends(require_owner)])
async def check_now(
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.UpdateCheck:
    return await _update_check(request, db, refresh=True)


@router.get("/updates/android")
async def android_update(
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.UpdateVersion | None:
    """Any signed-in phone can learn the public APK version, even on a newer server."""
    release = await updates.latest(db)
    if release and "arciva-android.apk" in release.sizes:
        return schemas.UpdateVersion(version=release.version)
    return None


def _window_update(request: Request, x_arciva_window: str = Header(default="")) -> Any:
    folders = folders_of_window(request)
    if not folders.is_key(x_arciva_window):
        raise HTTPException(403, "Only the window on this computer can do that.")
    updater = getattr(request.app.state, "desktop_update", None)
    if not updater or not updater.close:
        raise HTTPException(409, "Only the desktop application can do that.")
    return updater


async def _offered_update(
    request: Request,
    body: schemas.UpdateVersion,
    updater: Any = Depends(_window_update),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> Any:
    offer = await _update_check(request, db)
    await db.close()
    if offer.version != body.version:
        raise HTTPException(409, "This update is no longer available.")
    return updater


@router.get("/updates/progress", dependencies=[Depends(require_owner)])
async def update_progress(updater: Any = Depends(_window_update)) -> int:
    return updater.received


@router.post(
    "/updates/download", status_code=204, dependencies=[Depends(require_owner)]
)
async def download_update(
    request: Request,
    body: schemas.UpdateVersion,
    updater: Any = Depends(_offered_update),
) -> None:
    try:
        await updater.download(body.version, request.is_disconnected)
    except updates.DownloadError as exc:
        raise HTTPException(
            502, "Arciva could not download and check this update."
        ) from exc


@router.post("/updates/install", status_code=204, dependencies=[Depends(require_owner)])
async def install_update(
    body: schemas.UpdateVersion,
    background: BackgroundTasks,
    updater: Any = Depends(_offered_update),
) -> None:
    try:
        close = updater.confirm(body.version)
    except ValueError as exc:
        raise HTTPException(409, "Download the update first.") from exc
    # Finish the answer before the window stops this server.
    background.add_task(close)
