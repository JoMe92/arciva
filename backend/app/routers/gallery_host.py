"""The connection to the small server in the internet that shows galleries."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import SessionContext, get_current_user, require_owner
from ..services import fly_setup, gallery_host

router = APIRouter(prefix="/v1/gallery-host", tags=["gallery host"])


async def _state(db: AsyncSession) -> schemas.GalleryHostOut:
    address = await gallery_host.address(db)
    return schemas.GalleryHostOut(
        connected=address is not None,
        address=address,
        problem=gallery_host.state.problem if address else None,
        reached_at=gallery_host.state.reached_at,
        setting_up=fly_setup.progress.running,
        step=fly_setup.progress.step,
        setup_error=fly_setup.progress.error,
    )


@router.get("", response_model=schemas.GalleryHostOut)
async def gallery_host_state(
    db: AsyncSession = Depends(get_db, scope="function"),
    _: models.User = Depends(get_current_user),
) -> schemas.GalleryHostOut:
    return await _state(db)


@router.put("", response_model=schemas.GalleryHostOut)
async def connect(
    body: schemas.GalleryHostIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    _: SessionContext = Depends(require_owner),
) -> schemas.GalleryHostOut:
    """Use a gallery host that runs already."""
    try:
        await gallery_host.connect(db, body.address, body.key.get_secret_value())
    except gallery_host.HostProblem as exc:
        raise HTTPException(422, str(exc)) from exc
    return await _state(db)


@router.post("/fly", response_model=schemas.GalleryHostOut, status_code=202)
async def set_up_at_fly(
    body: schemas.FlySetupIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    _: SessionContext = Depends(require_owner),
) -> schemas.GalleryHostOut:
    """Set one up in the account of the user at Fly.io, and connect to it."""
    try:
        fly_setup.start(body.token.get_secret_value(), body.name, body.organisation)
    except gallery_host.HostProblem as exc:
        raise HTTPException(422, str(exc)) from exc
    return await _state(db)


@router.delete("", status_code=204)
async def disconnect(
    force: bool = False,
    db: AsyncSession = Depends(get_db, scope="function"),
    _: SessionContext = Depends(require_owner),
) -> None:
    """Takes all galleries of this server offline first. `force` forgets it anyway."""
    try:
        await gallery_host.disconnect(db, force)
    except gallery_host.HostProblem as exc:
        raise HTTPException(502, str(exc)) from exc
