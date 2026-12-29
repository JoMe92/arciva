import asyncio
import base64
from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..leaving import unless_left
from ..middleware import STREAMED
from ..security import get_current_user
from ..services import (
    derivatives,
    edit_images,
    edit_models,
    object_tools,
    portrait_masks,
    selections,
)
from ..services.storage_space import room_for
from ..storage import PosixStorage

router = APIRouter(
    prefix="/v1", tags=["edit-tools"], dependencies=[Depends(get_current_user)]
)

_NOT_LOADED = "The model could not be loaded. The server needs the internet once."


@router.get("/edit-models/{name}", response_class=FileResponse)
async def get_edit_model(name: str):
    """A model for devices that find and remove objects on their own."""
    if name not in edit_models.FILES:
        raise HTTPException(404, "This model does not exist.")
    try:
        path = await asyncio.to_thread(edit_models.path_of, name)
    except edit_models.ModelUnavailable:
        raise HTTPException(503, _NOT_LOADED) from None
    return FileResponse(
        path,
        media_type="application/octet-stream",
        headers={"Cache-Control": "private, no-cache"},
    )


async def _preview_of(
    db: AsyncSession, asset_id: UUID, user: models.User
) -> tuple[str, Path]:
    """The preview of a photo, and a name for its content."""
    asset = await db.scalar(
        select(models.Asset).where(
            models.Asset.id == asset_id, models.Asset.user_id == user.id
        )
    )
    file = (
        asset
        and asset.sha256
        and derivatives.find_preview(asset, PosixStorage.from_env())
    )
    if not asset or not file:
        raise HTTPException(404, "The photo is not available.")
    key = f"{asset.sha256}/{file[0]}"
    # What follows takes a while and needs no connection to the database.
    await db.close()
    return key, file[1]


@router.post(
    "/assets/{asset_id}/selections",
    response_model=schemas.SelectionOut,
    status_code=201,
)
async def select_part(
    asset_id: UUID,
    body: schemas.SelectionIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.SelectionOut:
    """Makes an exact mask of the sky, an object or what was drawn roughly, and keeps it
    for the edits of the photo. For somebody who cannot paint, such as the assistant."""
    room = await room_for(db, user.id)
    key, preview = await _preview_of(db, asset_id, user)
    try:
        selection = await selections.select(key, preview, body)
        room.check(len(selection.png))
        name = await asyncio.to_thread(
            edit_images.store, PosixStorage.from_env(), asset_id, selection.png
        )
    except edit_models.ModelUnavailable:
        raise HTTPException(503, _NOT_LOADED) from None
    except selections.NothingFound as exc:
        raise HTTPException(422, str(exc)) from None
    return schemas.SelectionOut(image=name, covered=round(selection.covered, 4))


@router.post(
    "/assets/{asset_id}/mask-view",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
)
async def view_mask(
    asset_id: UUID,
    body: schemas.MaskViewIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> Response:
    """The photo with a mask in red and a grid of places, for checking the mask."""
    _, preview = await _preview_of(db, asset_id, user)
    folder = PosixStorage.from_env().edit_images(asset_id)
    try:
        jpeg, covered = await selections.show(preview, body, folder)
    except (ValueError, OSError):
        raise HTTPException(422, "This mask cannot be shown.") from None
    headers = {"Cache-Control": "no-store", "X-Covered": f"{covered:.4f}"}
    return Response(jpeg, media_type="image/jpeg", headers=headers)


@router.post(
    "/assets/{asset_id}/portrait-masks", response_model=schemas.PortraitMasksOut
)
async def find_portrait_masks(
    asset_id: UUID,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PortraitMasksOut:
    """Suggests masks for each person without saving any of them."""
    _, preview = await _preview_of(db, asset_id, user)
    try:
        people = await unless_left(request, portrait_masks.find(preview))
    except edit_models.ModelUnavailable:
        raise HTTPException(503, _NOT_LOADED) from None
    except (ValueError, OSError):
        raise HTTPException(422, "This photo cannot be read.") from None
    response.headers["Cache-Control"] = "no-store"
    return schemas.PortraitMasksOut(
        people=[
            schemas.PortraitPerson(
                box=person.box,
                parts=[
                    schemas.PortraitPart(kind=kind, png=base64.b64encode(png).decode())
                    for kind, png in person.parts.items()
                ],
            )
            for person in people
        ]
    )


@router.post("/assets/{asset_id}/objects", response_model=schemas.FoundObjectOut)
async def find_object(
    asset_id: UUID,
    body: schemas.FindObjectIn,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
):
    """The object at some points of a photo, for devices that cannot find it."""
    key, preview = await _preview_of(db, asset_id, user)
    points = [(point.x, point.y, point.keep) for point in body.points]
    try:
        scores, masks = await unless_left(
            request, object_tools.find_object(key, preview, points)
        )
    except edit_models.ModelUnavailable:
        raise HTTPException(503, _NOT_LOADED) from None
    return schemas.FoundObjectOut(
        scores=scores, masks=[base64.b64encode(mask).decode() for mask in masks]
    )


@router.post("/assets/{asset_id}/objects/prepare", status_code=204)
async def prepare_objects(
    asset_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    """Looks at a photo as soon as somebody wants to choose an object in it, so that the
    first one is found as fast as the next ones."""
    key, preview = await _preview_of(db, asset_id, user)
    try:
        await unless_left(request, object_tools.look_at(key, preview))
    except edit_models.ModelUnavailable:
        raise HTTPException(503, _NOT_LOADED) from None


@router.post(
    "/edit-tools/fill",
    max_body_size=STREAMED,
    response_class=Response,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"image/png": {"schema": {"type": "string"}}},
        }
    },
)
async def fill(request: Request):
    """Fills the transparent places of a PNG, for devices that cannot do it."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > object_tools.MAX_FILL_BYTES:
            raise HTTPException(413, "The image is too large.")
    try:
        png = await unless_left(request, object_tools.fill(bytes(data)))
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    except edit_models.ModelUnavailable:
        raise HTTPException(503, _NOT_LOADED) from None
    return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})
