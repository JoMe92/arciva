from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..middleware import STREAMED
from ..security import get_current_user
from ..services import sounds
from ..services.storage_space import room_for
from ..storage import PosixStorage

router = APIRouter(prefix="/v1/sounds", tags=["creations"])


async def _own(
    sound_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.Sound:
    sound = await sounds.find(db, sound_id, user.id)
    if sound is None:
        raise HTTPException(404, "Music not found")
    return sound


@router.get("", response_model=list[schemas.SoundOut])
async def list_sounds(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[models.Sound]:
    return await sounds.all_of(db, user.id)


@router.post(
    "", response_model=schemas.SoundOut, status_code=201, max_body_size=STREAMED
)
async def add_sound(
    request: Request,
    name: str = Query(min_length=1, max_length=255),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.Sound:
    """Receive music as the body of the request."""
    if len(await sounds.all_of(db, user.id)) >= sounds.MOST_SOUNDS:
        raise HTTPException(409, "Delete some music first, there is a lot already.")
    room = await room_for(db, user.id)
    user_id = user.id
    # A slow connection takes minutes, in which others need the database.
    await db.close()
    try:
        return await sounds.add(
            db, PosixStorage.from_env(), room, user_id, name, request.stream()
        )
    except sounds.SoundError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


@router.get("/{sound_id}/file", response_class=FileResponse)
async def play_sound(
    sound: models.Sound = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> FileResponse:
    path = sounds.path_of(PosixStorage.from_env(), sound)
    media_type = sounds.MEDIA_TYPES[sound.suffix]
    # Playing takes a while and needs no connection to the database.
    await db.close()
    if not path.exists():
        raise HTTPException(404, "The file is not available.")
    return FileResponse(
        path, media_type=media_type, headers={"Cache-Control": "private, no-cache"}
    )


@router.delete("/{sound_id}", status_code=204)
async def delete_sound(
    sound: models.Sound = Depends(_own),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Films that use it keep their pages, but have no music any more."""
    await sounds.delete(db, PosixStorage.from_env(), sound)
