"""This computer as a helper of another server, in the desktop application."""

from __future__ import annotations

import platform
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request

from .. import schemas
from ..security import require_owner
from ..version import VERSION

router = APIRouter(
    prefix="/v1/helping", tags=["helping"], dependencies=[Depends(require_owner)]
)


def _find(request: Request) -> Any:
    """What manages it, see `backend/desktop/helping.py`."""
    helping = getattr(request.app.state, "helping", None)
    if helping is None:
        raise HTTPException(409, "Only the desktop application can do that.")
    return helping


async def _state(helping: Any) -> schemas.Helping:
    if helping is None:
        return schemas.Helping(available=False)
    known = {"name": platform.node().split(".")[0], **await helping.state()}
    return schemas.Helping(available=True, version=VERSION, **known)


@router.get("", response_model=schemas.Helping)
async def get_helping(request: Request) -> schemas.Helping:
    return await _state(getattr(request.app.state, "helping", None))


@router.post("", response_model=schemas.Helping, status_code=201)
async def connect(
    body: schemas.HelpingConnect, helping: Any = Depends(_find)
) -> schemas.Helping:
    # Only there: a server in Docker does not need it.
    from backend.helper.login import ConnectError

    try:
        await helping.connect(body.server, body.code, body.name, body.with_computer)
    except ConnectError as exc:
        raise HTTPException(400, str(exc)) from exc
    return await _state(helping)


@router.patch("", response_model=schemas.Helping)
async def change(
    body: schemas.HelpingChange, helping: Any = Depends(_find)
) -> schemas.Helping:
    await helping.change(body.active, body.with_computer, body.graphics)
    return await _state(helping)


@router.delete("", response_model=schemas.HelpingEnded)
async def disconnect(helping: Any = Depends(_find)) -> schemas.HelpingEnded:
    return schemas.HelpingEnded(server_knows=await helping.disconnect())
