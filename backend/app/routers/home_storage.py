"""The storage at home, for the owner, and what everybody sees of it."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import SessionContext, check_password, get_current_user, require_owner
from ..services import home_orders, home_storage, security_events

router = APIRouter(prefix="/v1/home-storage", tags=["storage at home"])


@router.get("", response_model=schemas.HomeStorageOut)
async def get_overview(
    _: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HomeStorageOut:
    return await home_storage.overview(db)


@router.get("/waiting", response_model=schemas.HomeWaiting)
async def get_waiting(
    current_user: models.User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HomeWaiting:
    """Which photos of this account are not at home yet."""
    return await home_storage.waiting_of(db, current_user.id)


@router.post("/code", response_model=schemas.HelperCode, status_code=201)
async def create_code(
    body: schemas.HomeCodeIn,
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HelperCode:
    """Asks for the password: the storage gets the originals of all accounts."""
    await check_password(db, owner.user, body.own_password)
    if body.replaces and await db.get(models.StorageAgent, body.replaces) is None:
        raise HTTPException(404, "This storage is not connected any more.")
    code, until = await home_storage.new_code(db, body.replaces)
    return schemas.HelperCode(code=code, expires_at=until)


@router.put("/settings", response_model=schemas.HomeStorageChange)
async def change_settings(
    body: schemas.HomeStorageChange,
    request: Request,
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.HomeStorageChange:
    main = await home_storage.main_agent(db)
    if body.only_at_home and (main is None or main.confirmed_at is None):
        raise HTTPException(409, "Connect a storage at home first.")
    security_events.record(
        db,
        "storage_only_home" if body.only_at_home else "storage_also_here",
        user=owner.user,
        request=request,
    )
    await home_storage.set_only_at_home(db, body.only_at_home)
    home_orders.book.quiet.clear()
    return body


async def _find(
    agent_id: UUID,
    _: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> models.StorageAgent:
    agent = await db.get(models.StorageAgent, agent_id)
    if agent is None:
        raise HTTPException(404, "This storage is not connected any more.")
    return agent


@router.post("/{agent_id}/confirm", status_code=204)
async def confirm(
    agent: models.StorageAgent = Depends(_find),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """The words are the same on both sides."""
    try:
        await home_storage.confirm(db, agent)
    except home_storage.Refused as exc:
        raise HTTPException(409, str(exc)) from exc


@router.patch("/{agent_id}", status_code=204)
async def rename(
    body: schemas.StorageAgentChange,
    agent: models.StorageAgent = Depends(_find),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    agent.name = " ".join(body.name.split()) or agent.name
    await db.commit()


@router.post("/{agent_id}/check", status_code=202)
async def check_all(
    agent: models.StorageAgent = Depends(_find),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """All files there are read again, one after the other."""
    await db.execute(
        update(models.HomeCopy)
        .where(models.HomeCopy.agent_id == agent.id)
        .values(checked_at=datetime(2000, 1, 1, tzinfo=timezone.utc))
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    home_orders.book.quiet.clear()


@router.delete("/{agent_id}", status_code=204)
async def remove(
    request: Request,
    agent: models.StorageAgent = Depends(_find),
    owner: SessionContext = Depends(require_owner),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    name, agent_id = agent.name, agent.id
    try:
        await home_storage.remove(db, agent)
    except home_storage.Refused as exc:
        await db.rollback()
        raise HTTPException(409, str(exc)) from exc
    security_events.record(
        db, "storage_removed", user=owner.user, request=request, detail=name
    )
    await db.commit()
    home_orders.book.forget(agent_id)
    await home_orders.main_has_changed(db)
