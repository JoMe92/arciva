"""Color charts, calibrations of cameras, profiles of films, and lookup tables."""

import asyncio
import logging
import re
from typing import Literal
from urllib.parse import quote
from uuid import UUID

import arciva_imaging
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..adapters.raw_py import RawPyAdapterError
from ..db import get_db
from ..middleware import STREAMED
from ..security import get_current_user
from ..services import color_profiles, derivatives, lookup_tables
from ..services.raw_reader import raw_file
from ..services.storage_space import room_for
from ..storage import PosixStorage

logger = logging.getLogger("arciva.color_profiles")

router = APIRouter(prefix="/v1/color-profiles", tags=["color profiles"])
tables_router = APIRouter(prefix="/v1/lookup-tables", tags=["color profiles"])
photos_router = APIRouter(prefix="/v1", tags=["color profiles"])

#: Finding charts reads whole photos, one at a time.
_reading = asyncio.Semaphore(1)
#: A HaldCLUT can need 400 MB while it is read.
_importing = asyncio.Semaphore(1)


# Charts in photos


@photos_router.post(
    "/assets/{asset_id}/color-chart", response_model=schemas.ColorChartOut
)
async def read_color_chart(
    asset_id: UUID,
    body: schemas.ColorChartIn,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ColorChartOut:
    """Finds a ColorChecker in a photo and reads its patches. Nothing is changed."""
    asset = await db.get(models.Asset, asset_id)
    if asset is None or asset.user_id != user.id:
        raise HTTPException(404, "asset not found")
    storage = PosixStorage.from_env()
    # Reading a photo takes a while and needs no connection to the database.
    await db.close()
    path = await raw_file(asset, storage)
    source = path or await derivatives.bring_full_size(asset, storage)
    if source is None:
        raise HTTPException(404, "The original is not available.")
    wanted = color_profiles.Source(
        source, path is not None, asset.turn or 0, asset.camera
    )
    try:
        async with _reading:
            # Every move of a corner asks again, and only the last answer is wanted.
            if await request.is_disconnected():
                raise HTTPException(499, "The request was cancelled.")
            return await asyncio.to_thread(color_profiles.read_chart, wanted, body)
    except (RawPyAdapterError, ValueError, OSError) as exc:
        logger.warning("read_color_chart: asset=%s failed: %s", asset_id, exc)
        raise HTTPException(422, "This photo cannot be read.") from None


# Profiles


def _out(profile: models.ColorProfile) -> schemas.ColorProfileOut:
    is_film = profile.kind == "film"
    return schemas.ColorProfileOut(
        id=profile.id,
        name=profile.name,
        kind="film" if is_film else "calibration",
        camera=profile.camera,
        calibration=None if is_film else profile.document,
        film=profile.document if is_film else None,
        created_at=profile.created_at,
    )


async def _profile(
    profile_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.ColorProfile:
    profile = await db.get(models.ColorProfile, profile_id)
    if profile is None or profile.user_id != user.id:
        raise HTTPException(404, "This profile does not exist.")
    return profile


@router.get("", response_model=list[schemas.ColorProfileOut])
async def list_color_profiles(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.ColorProfileOut]:
    profiles = await db.scalars(
        select(models.ColorProfile)
        .where(models.ColorProfile.user_id == user.id)
        .order_by(func.lower(models.ColorProfile.name), models.ColorProfile.id)
    )
    return [_out(profile) for profile in profiles]


@router.post("", response_model=schemas.ColorProfileOut, status_code=201)
async def add_color_profile(
    body: schemas.ColorProfileIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ColorProfileOut:
    document = body.calibration or body.film
    assert document is not None  # checked by the schema
    profile = models.ColorProfile(
        user_id=user.id,
        kind=body.kind,
        name=body.name,
        camera=body.camera if body.kind == "calibration" else None,
        document=document.model_dump(mode="json", exclude_none=True),
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return _out(profile)


@router.patch("/{profile_id}", response_model=schemas.ColorProfileOut)
async def change_color_profile(
    body: schemas.ColorProfilePatch,
    profile: models.ColorProfile = Depends(_profile),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> schemas.ColorProfileOut:
    """Photos that have the profile keep the values they were edited with."""
    document = body.film if profile.kind == "film" else body.calibration
    if document is None and (body.film or body.calibration):
        raise HTTPException(422, "This is another kind of profile.")
    if body.name:
        profile.name = body.name
    if document:
        profile.document = document.model_dump(mode="json", exclude_none=True)
    await db.commit()
    return _out(profile)


@router.delete("/{profile_id}", status_code=204)
async def delete_color_profile(
    profile: models.ColorProfile = Depends(_profile),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Photos that have the profile stay as they are."""
    await db.delete(profile)
    await db.commit()


@router.post("/film:fit", response_model=schemas.FilmFitOut)
async def fit_film(
    body: schemas.FilmFitIn,
    _: models.User = Depends(get_current_user),
) -> schemas.FilmFitOut:
    """Calculates the profile of a film from pairs of charts. Saves nothing."""
    try:
        return await asyncio.to_thread(color_profiles.fit_film, body)
    except ValueError as exc:
        logger.info("fit_film: %s", exc)
        raise HTTPException(422, "These charts say too little about the film.")


def _download(
    content: str | bytes, media_type: str, name: str, ending: str
) -> Response:
    plain = re.sub(r"[^\w .()+-]+", "_", name).strip(" .") or "profile"
    header = f"attachment; filename*=UTF-8''{quote(plain + ending)}"
    return Response(
        content, media_type=media_type, headers={"Content-Disposition": header}
    )


@router.get("/{profile_id}/file", response_class=Response)
async def get_profile_file(
    kind: Literal["cube", "footage", "dcp"] = Query(alias="format"),
    profile: models.ColorProfile = Depends(_profile),
) -> Response:
    """A film profile as a lookup table for finished pictures (`cube`) or for ACEScct
    footage (`footage`), or a calibration as a camera profile (`dcp`)."""
    if (profile.kind == "calibration") != (kind == "dcp"):
        raise HTTPException(422, "This profile has no such file.")
    try:
        if kind == "dcp":
            file = color_profiles.camera_file(profile)
            return _download(file, "application/octet-stream", profile.name, ".dcp")
        film = schemas.FilmDocument.model_validate(profile.document)
        footage = kind == "footage"
        if footage and film.source == "picture":
            raise ValueError("This profile was not made from RAW photos.")
        side = lookup_tables.SIDE
        table = await asyncio.to_thread(color_profiles.film_table, film, side, footage)
        text = arciva_imaging.cube_file(table, profile.name)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    return _download(text, "text/plain", profile.name, ".cube")


async def _keep(
    db: AsyncSession, user_id: UUID, name: str, table: bytes, source: str
) -> models.LookupTable:
    (await room_for(db, user_id)).check(len(table))
    content = await asyncio.to_thread(
        lookup_tables.store, PosixStorage.from_env(), table
    )
    return await lookup_tables.add(db, user_id, name, content, source)


@router.post(
    "/{profile_id}/lookup-table",
    response_model=schemas.LookupTableOut,
    status_code=201,
)
async def add_table_of_film(
    body: schemas.LookupTableName,
    profile: models.ColorProfile = Depends(_profile),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> models.LookupTable:
    """Makes a lookup table of a film profile, for photos that are no RAW files."""
    if profile.kind != "film":
        raise HTTPException(422, "Only film profiles become lookup tables.")
    film = schemas.FilmDocument.model_validate(profile.document)
    try:
        table = await asyncio.to_thread(
            color_profiles.film_table, film, lookup_tables.SIDE
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    return await _keep(db, profile.user_id, body.name, table, "film")


# Lookup tables


async def _table(
    table_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.LookupTable:
    table = await db.get(models.LookupTable, table_id)
    if table is None or table.user_id != user.id or table.removed_at:
        raise HTTPException(404, "This lookup table does not exist.")
    return table


@tables_router.get("", response_model=list[schemas.LookupTableOut])
async def list_lookup_tables(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[models.LookupTable]:
    tables = await db.scalars(
        select(models.LookupTable)
        .where(
            models.LookupTable.user_id == user.id,
            models.LookupTable.removed_at.is_(None),
        )
        .order_by(func.lower(models.LookupTable.name), models.LookupTable.id)
    )
    return list(tables)


_FAULTS = {
    "unknown kind of file": (
        "This is no lookup table that Arciva knows. Use a .cube or .3dl file, or a "
        "HaldCLUT picture."
    ),
    "wrong number of colors": "The file is not complete.",
    "unreadable numbers": "The file has numbers that cannot be read.",
    "too many colors": "The lookup table is too large.",
}


@tables_router.post(
    "",
    response_model=schemas.LookupTableOut,
    max_body_size=STREAMED,
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/octet-stream": {"schema": {"type": "string"}}},
        }
    },
)
async def add_lookup_table(
    request: Request,
    name: schemas.ProfileName,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.LookupTable:
    """Imports a .cube or .3dl file, or a HaldCLUT picture."""
    user_id = user.id
    await db.close()
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > lookup_tables.MAX_FILE_BYTES:
            raise HTTPException(413, "The file is too large.")
    try:
        async with _importing:
            table = await asyncio.to_thread(arciva_imaging.read_table, bytes(data))
    except ValueError as exc:
        # Everything else is a picture that cannot be read.
        message = _FAULTS.get(str(exc), _FAULTS["unknown kind of file"])
        raise HTTPException(422, message) from None
    return await _keep(db, user_id, name, table, "file")


@tables_router.post("/of-edits", response_model=schemas.LookupTableOut, status_code=201)
async def add_table_of_edits(
    body: schemas.LookupTableOfEdits,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> models.LookupTable:
    """Makes a lookup table of the tones and colors of edits. What depends on the place
    in the photo cannot be part of it: crop, layers, sharpness, vignette and so on."""
    storage = PosixStorage.from_env()
    edits = lookup_tables.for_renderer(storage, body.adjustments)
    try:
        table = await asyncio.to_thread(arciva_imaging.edits_table, edits)
    except ValueError as exc:
        logger.warning("add_table_of_edits: %s", exc)
        raise HTTPException(422, "These edits cannot become a lookup table.") from None
    if table == await asyncio.to_thread(arciva_imaging.edits_table, "{}"):
        raise HTTPException(422, "These edits do not change any colors.")
    return await _keep(db, user.id, body.name, table, "edits")


@tables_router.patch("/{table_id}", response_model=schemas.LookupTableOut)
async def rename_lookup_table(
    body: schemas.LookupTableName,
    table: models.LookupTable = Depends(_table),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> models.LookupTable:
    table.name = body.name
    await db.commit()
    return table


@tables_router.delete("/{table_id}", status_code=204)
async def delete_lookup_table(
    table: models.LookupTable = Depends(_table),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> None:
    """Photos that have the table stay as they are."""
    await lookup_tables.remove(db, table)


@tables_router.get("/{table_id}/file", response_class=Response)
async def get_lookup_table_file(
    table: models.LookupTable = Depends(_table),
) -> Response:
    """The table as a .cube file for other programs."""
    storage = PosixStorage.from_env()
    try:
        text = await asyncio.to_thread(
            lookup_tables.cube, storage, table.content, table.name
        )
    except OSError:
        raise HTTPException(404, "This lookup table does not exist.") from None
    return _download(text, "text/plain", table.name, ".cube")


@tables_router.get("/content/{content}", response_class=Response)
async def get_lookup_table_content(
    content: schemas.EditImageName,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> Response:
    """The numbers for the editor: 32 bit floats, red changing fastest."""
    known = await db.scalar(
        select(models.LookupTable.id).where(
            models.LookupTable.user_id == user.id,
            models.LookupTable.content == content,
        )
    )
    path = PosixStorage.from_env().lookup_table(content)
    if known is None or not path.is_file():
        raise HTTPException(404, "This lookup table does not exist.")
    await db.close()
    data = await asyncio.to_thread(path.read_bytes)
    # The name stands for the content.
    headers = {"Cache-Control": "private, max-age=31536000, immutable"}
    return Response(data, media_type="application/octet-stream", headers=headers)
