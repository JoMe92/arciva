"""The devices around this server, for its owner."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import SessionContext, check_password, require_owner
from ..services import devices_overview, helpers, leases, photo_scan, security_events
from ..services import waking

router = APIRouter(prefix="/v1/helpers", tags=["helpers"])


@router.get("", response_model=schemas.DevicesOut)
async def get_devices(
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.DevicesOut:
    return await devices_overview.overview(db, owner.user.id)


@router.post("/code", response_model=schemas.HelperCode, status_code=201)
async def create_code(
    body: schemas.OwnPassword,
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HelperCode:
    """Asks for the password: a helper sees photos of all accounts."""
    await check_password(db, owner.user, body.own_password)
    code, until = await helpers.new_code(db)
    return schemas.HelperCode(code=code, expires_at=until)


@router.put("/settings", response_model=schemas.ServerHelps)
async def change_settings(
    body: schemas.ServerHelps,
    _: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.ServerHelps:
    await helpers.let_server_help_along(db, body.server_helps)
    return body


@router.post("/try-again", status_code=204)
async def try_again(
    body: schemas.TryAgain,
    _: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    if body.kind == helpers.RECOGNIZE:
        await photo_scan.try_again(db)
    await leases.try_again(db, body.kind)


async def _find(
    helper_id: UUID,
    _: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> models.Helper:
    helper = await db.get(models.Helper, helper_id)
    if helper is None:
        raise HTTPException(404, "This computer is not connected any more.")
    return helper


@router.patch("/{helper_id}", status_code=204)
async def change_helper(
    body: schemas.HelperChange,
    helper: models.Helper = Depends(_find),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    if body.name is not None:
        helper.name = body.name
    if body.paused is not None:
        helper.paused = body.paused
    if body.wakes is not None:
        helper.wakes = body.wakes
    for kind, enabled in body.kinds.items():
        # A new choice is also a new chance.
        await db.execute(
            update(models.HelperWork)
            .where(
                models.HelperWork.helper_id == helper.id,
                models.HelperWork.kind == kind,
            )
            .values(enabled=enabled, failures=0, rests_until=None, problem=None)
            .execution_options(synchronize_session=False)
        )
    await db.commit()


@router.post("/{helper_id}/wake", status_code=202)
async def wake_helper(
    helper: models.Helper = Depends(_find),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Nobody answers. If it worked, the helper is there a little later."""
    if not helper.hardware_address:
        raise HTTPException(409, "The network card of this computer is not known.")
    try:
        await waking.wake(db, helper)
    except OSError as exc:
        raise HTTPException(503, "The server cannot reach its network.") from exc


@router.delete("/{helper_id}", status_code=204)
async def remove_helper(
    request: Request,
    helper: models.Helper = Depends(_find),
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    security_events.record(
        db, "helper_removed", user=owner.user, request=request, detail=helper.name
    )
    await helpers.remove(db, helper)
    await db.commit()
