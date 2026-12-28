"""The connection to the small server in the internet that shows galleries."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import SessionContext, get_current_user, require_owner
from ..services import fly_setup, galleries, gallery_host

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
        fly_setup.start(
            body.token.get_secret_value(), body.name, body.organisation, body.existing
        )
    except gallery_host.HostProblem as exc:
        raise HTTPException(422, str(exc)) from exc
    return await _state(db)


@router.get("/image", response_model=schemas.GalleryHostImage)
async def image(
    _: SessionContext = Depends(require_owner),
) -> schemas.GalleryHostImage:
    """Asked before the form, so that nobody creates a token in vain."""
    return schemas.GalleryHostImage(state=await fly_setup.image_state())


@router.get("/space", response_model=schemas.GalleryHostSpace)
async def space(
    db: AsyncSession = Depends(get_db, scope="function"),
    _: models.User = Depends(get_current_user),
) -> schemas.GalleryHostSpace:
    """For everybody who may publish there."""
    try:
        found = await gallery_host.space(db)
    except gallery_host.HostProblem as exc:
        raise HTTPException(502, str(exc)) from exc
    return schemas.GalleryHostSpace(**found.model_dump())


@router.post("/need", response_model=schemas.GalleryNeed)
async def need(
    body: schemas.GalleryNeedIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.GalleryNeed:
    """What a gallery of these photos would need there."""
    sizes = await db.execute(
        select(models.Asset.width, models.Asset.height).where(
            models.Asset.id.in_(body.photo_ids), models.Asset.user_id == user.id
        )
    )
    stored, downloads = galleries.estimate(
        [(width, height) for width, height in sizes], body.full_size
    )
    return schemas.GalleryNeed(stored_bytes=stored, download_bytes=downloads)


@router.put("/limit", status_code=204)
async def limit_day(
    body: schemas.GalleryHostLimit,
    db: AsyncSession = Depends(get_db, scope="function"),
    _: SessionContext = Depends(require_owner),
) -> None:
    """After so much on one day, downloads pause until the next one."""
    try:
        await gallery_host.limit_day(db, body.gb_a_day)
    except gallery_host.HostProblem as exc:
        raise HTTPException(502, str(exc)) from exc


@router.post("/fly/storage", status_code=204)
async def enlarge(
    body: schemas.GalleryHostStorage,
    db: AsyncSession = Depends(get_db, scope="function"),
    _: SessionContext = Depends(require_owner),
) -> None:
    """Enlarge the volume at Fly.io, which costs more from then on."""
    name = fly_setup.name_in(await gallery_host.address(db))
    await db.commit()
    if name is None:
        raise HTTPException(409, "The gallery host does not run at Fly.io.")
    try:
        await fly_setup.enlarge(body.token.get_secret_value(), name, body.size_gb)
    except gallery_host.HostProblem as exc:
        raise HTTPException(422, str(exc)) from exc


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
