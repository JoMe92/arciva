"""Moving to Arciva from another program."""

from __future__ import annotations

import asyncio
import logging
from pathlib import PurePosixPath
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..middleware import STREAMED
from ..deps import get_settings
from ..security import get_current_user
from ..services.moving.catalogs import (
    catalog_path,
    delete_lost_files,
    find_photos,
    is_reading,
    start_reading,
)
from ..services.moving.google import read_google
from ..services.moving.record import PhotoRecord
from ..services.moving.xmp import read_xmp
from ..services.storage_space import room_for
from ..storage import PosixStorage

logger = logging.getLogger("arciva.moving")

router = APIRouter(prefix="/v1/moves", tags=["moves"])

_LISTED = 10


async def _own_move(db: AsyncSession, move_id: UUID, user: models.User) -> models.Move:
    move = await db.scalar(
        select(models.Move).where(
            models.Move.id == move_id, models.Move.user_id == user.id
        )
    )
    if move is None:
        raise HTTPException(404, "catalog not found")
    return move


async def _move_out(db: AsyncSession, move: models.Move) -> schemas.MoveOut:
    state, problem = move.state, move.problem
    if state == models.MoveState.READING.value and not is_reading(move.id):
        # It may have finished since the row was loaded.
        await db.refresh(move)
        state, problem = move.state, move.problem
        if state == models.MoveState.READING.value:
            state = models.MoveState.FAILED.value
            problem = "The server was started again. Choose the catalog once more."
    arrived = await db.scalar(
        select(func.count())
        .select_from(models.MovePhoto)
        .where(
            models.MovePhoto.move_id == move.id, models.MovePhoto.asset_id.is_not(None)
        )
    )
    return schemas.MoveOut(
        id=move.id,
        name=move.name,
        app=move.app,
        state=state,
        problem=problem,
        summary=move.summary,
        arrived=arrived or 0,
        created_at=move.created_at,
    )


@router.post(
    "/catalogs",
    response_model=schemas.MoveOut,
    status_code=202,
    max_body_size=STREAMED,
)
async def add_catalog(
    request: Request,
    name: str = Query(min_length=1, max_length=255),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Receive a catalog as the body of the request. It is read in the background."""
    storage = PosixStorage.from_env()
    delete_lost_files(storage)
    limit = get_settings().max_catalog_mb * 1024 * 1024
    room = await room_for(db, current_user.id)
    # A large catalog takes minutes, in which others need the database.
    await db.close()
    move = models.Move(
        id=uuid4(),
        user_id=current_user.id,
        name=PurePosixPath(name.replace("\\", "/")).name or "Catalog",
        state=models.MoveState.READING.value,
    )
    path = catalog_path(storage, move.id)
    part = path.with_suffix(".part")
    size = 0
    try:
        with part.open("wb") as file:
            async for chunk in request.stream():
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, "The catalog is too large.")
                room.take(len(chunk))
                await asyncio.to_thread(file.write, chunk)
        db.add(move)
        await db.commit()
        part.replace(path)
        start_reading(move.id, path)
    finally:
        part.unlink(missing_ok=True)
    logger.info("add_catalog: move=%s bytes=%s", move.id, size)
    return await _move_out(db, move)


@router.get("", response_model=list[schemas.MoveOut])
async def list_moves(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """The catalogs that were read last, to go on with one of them."""
    moves = await db.scalars(
        select(models.Move)
        .where(models.Move.user_id == current_user.id)
        .order_by(models.Move.created_at.desc())
        .limit(_LISTED)
    )
    return [await _move_out(db, move) for move in moves.all()]


@router.get("/{move_id}", response_model=schemas.MoveOut)
async def get_move(
    move_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    return await _move_out(db, await _own_move(db, move_id, current_user))


@router.delete("/{move_id}", status_code=204)
async def delete_move(
    move_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Forget a catalog. Photos that arrived stay."""
    move = await _own_move(db, move_id, current_user)
    if is_reading(move.id):
        raise HTTPException(409, "The catalog is still being read.")
    await db.delete(move)
    await db.commit()


@router.post("/{move_id}/match", response_model=list[schemas.MoveMatch])
async def match_photos(
    move_id: UUID,
    body: schemas.MovePaths,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """The photos of the catalog that belong to these files, in the same order."""
    move = await _own_move(db, move_id, current_user)
    if move.state != models.MoveState.READY.value:
        raise HTTPException(409, "The catalog is not read yet.")
    return await find_photos(db, move.id, body.paths)


# The files next to a photo belong to its request.
@router.put("/uploads/{asset_id}", status_code=204, max_body_size=40 * 1024 * 1024)
async def describe_upload(
    asset_id: UUID,
    body: schemas.MovedUpload,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Say what another program knows about a photo, before its upload is completed."""
    asset = await db.scalar(
        select(models.Asset).where(
            models.Asset.id == asset_id,
            models.Asset.user_id == current_user.id,
            models.Asset.status == models.AssetStatus.UPLOADING,
        )
    )
    if asset is None:
        raise HTTPException(404, "no upload in progress")

    if body.photo_id:
        photo = await db.scalar(
            select(models.MovePhoto)
            .join(models.Move, models.Move.id == models.MovePhoto.move_id)
            .where(
                models.MovePhoto.id == body.photo_id,
                models.Move.user_id == current_user.id,
            )
        )
        if photo is None:
            raise HTTPException(404, "photo not found in the catalog")
        record = PhotoRecord.from_json(photo.record)
    else:
        record = await asyncio.to_thread(_read_sidecars, body.sidecars)
        if body.folder and (folder := body.folder.strip("/ ")):
            record.albums = [folder]

    # After an interruption, the same upload may describe itself again.
    await db.execute(
        delete(models.ArrivingRecord).where(models.ArrivingRecord.asset_id == asset_id)
    )
    db.add(
        models.ArrivingRecord(
            asset_id=asset_id,
            move_photo_id=body.photo_id,
            app=body.app,
            record=record.to_json(),
        )
    )
    await db.commit()


def _read_sidecars(sidecars: list[schemas.MoveSidecar]) -> PhotoRecord:
    record = PhotoRecord()
    for sidecar in sidecars:
        read = read_google if sidecar.name.lower().endswith(".json") else read_xmp
        try:
            record.add(read(sidecar.text))
        except ValueError:
            # The photo is worth more than what belongs to it.
            logger.info("describe_upload: sidecar not readable")
    return record
