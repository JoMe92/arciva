"""Access from other devices to an Arciva that runs as a desktop application."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request

from .. import models, schemas
from ..security import get_current_user

router = APIRouter(prefix="/v1/network-access", tags=["network"])


def _state(access) -> schemas.NetworkAccess:
    if access is None:
        return schemas.NetworkAccess(available=False, enabled=False, urls=[])
    return schemas.NetworkAccess(
        available=True, enabled=access.enabled, urls=access.urls()
    )


@router.get("", response_model=schemas.NetworkAccess)
async def get_network_access(
    request: Request, _: models.User = Depends(get_current_user)
) -> schemas.NetworkAccess:
    return _state(getattr(request.app.state, "network_access", None))


@router.put("", response_model=schemas.NetworkAccess)
async def set_network_access(
    body: schemas.NetworkAccessChange,
    request: Request,
    # The account exists by then, so nobody in the network can create the first one.
    _: models.User = Depends(get_current_user),
) -> schemas.NetworkAccess:
    access = getattr(request.app.state, "network_access", None)
    if access is None:
        raise HTTPException(409, "This server is reachable as it was set up.")
    try:
        await access.set_enabled(body.enabled)
    except OSError as exc:
        raise HTTPException(
            409, f"Port {access.port} is used by another program."
        ) from exc
    return _state(access)
