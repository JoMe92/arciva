"""The folder of the database, which the desktop application can move to another disk."""

from __future__ import annotations

import asyncio
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request

from .. import schemas
from ..security import require_owner

router = APIRouter(
    prefix="/v1/database-place",
    tags=["database"],
    dependencies=[Depends(require_owner)],
)


def _state(place: Any) -> schemas.DatabasePlace:
    if place is None:
        return schemas.DatabasePlace(available=False)
    return schemas.DatabasePlace(available=True, **place.state())


@router.get("", response_model=schemas.DatabasePlace)
async def get_database_place(request: Request) -> schemas.DatabasePlace:
    return _state(getattr(request.app.state, "database_place", None))


@router.put("", response_model=schemas.DatabasePlace)
async def choose_database_place(
    body: schemas.DatabasePlaceChange, request: Request
) -> schemas.DatabasePlace:
    """What manages it is in `backend/desktop/database.py`."""
    place = getattr(request.app.state, "database_place", None)
    if place is None:
        raise HTTPException(409, "Only the desktop application can do that.")
    # Only there: a server in Docker does not need it.
    from backend.desktop.database import PlaceError

    try:
        # A drive that is gone can take long to answer.
        await asyncio.to_thread(place.choose, body.folder)
    except PlaceError as exc:
        raise HTTPException(422, str(exc)) from exc
    except OSError as exc:
        raise HTTPException(422, "Arciva cannot write to this folder.") from exc
    return _state(place)
