import asyncio
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import Select, bindparam, select
from sqlalchemy.orm import load_only
from sqlalchemy.orm.exc import StaleDataError
from sqlalchemy.sql.base import ExecutableOption
from uuid import UUID
from fastapi.responses import FileResponse
from ..constants import VIDEO_FORMATS
from ..db import get_db
from ..leaving import unless_left
from ..middleware import STREAMED
from .. import models, schemas
from ..security import get_current_user
from ..storage import PosixStorage
from ..services.pairing import pair_photos
from ..services.full_photo import FullPhotos, NobodyWaits, PhotoKey
from ..services.annotations import write_later
from ..services.metadata_states import ensure_state_for_link, new_state
from ..services.photo_suggestions import rating_basis
from ..services.links import link_assets_to_project
from ..services.turning import turn_photos
from ..services import (
    assets as assets_service,
    camera_profiles,
    derivatives,
    developing,
    dust,
    edit_images,
    home_files,
    jobs,
    library,
    lookup_tables,
    photo_analysis,
    photo_discard,
    photo_kinds,
    photo_source,
    recognition_settings,
    quick_fixes,
    suggestions,
    videos,
)
from ..services.raw_reader import raw_file
from ..services.storage_space import room_for
from ..adapters.raw_py import RawPyAdapterError
from ..utils.projects import ensure_project_access

router = APIRouter(prefix="/v1", tags=["assets"])
logger = logging.getLogger("arciva.assets")
full_photos = FullPhotos()
developer = developing.Developer()


@router.get("/projects/{project_id}/assets", response_model=list[schemas.AssetListItem])
async def list_assets(
    project_id: UUID,
    limit: int | None = Query(None, ge=1, le=schemas.MAX_ROWS),
    sort: assets_service.PhotoOrder = Query("added"),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    photos = await assets_service.photo_list_json(
        db, project_id, user_id=current_user.id, limit=limit, sort=sort
    )
    return Response(photos, media_type="application/json")


@router.get(
    "/projects/{project_id}/assets/changes", response_model=schemas.ProjectChanges
)
async def list_changes(
    project_id: UUID,
    since: schemas.Moment | None = Query(
        None, description="`until` of the last answer. Without it, no photo is listed"
    ),
    sort: assets_service.PhotoOrder = Query("added"),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Photos that are new or changed, for lists that are loaded already."""
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    user_id = current_user.id
    changes = await library.find_changes(
        db, user_id=user_id, since=since, project_id=project_id
    )
    total = await library.project_total(db, user_id, project_id)
    items = b"[]"
    if changes.ids:
        items = await assets_service.photo_list_json(
            db, project_id, user_id=user_id, sort=sort, asset_ids=changes.ids
        )
    answer = schemas.ProjectChanges(
        items=[],
        total=total,
        **{name: getattr(changes, name) for name in schemas.PhotoChanges.model_fields},
    )
    body = answer.model_dump_json().encode().replace(b"[]", items, 1)
    return Response(body, media_type="application/json")


@router.get("/projects/{project_id}/assets/order", response_model=list[UUID])
async def photo_order(
    project_id: UUID,
    sort: assets_service.PhotoOrder = Query(),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Another order of photos the browser already knows."""
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    return await assets_service.photo_ids_in_order(
        db, project_id, user_id=current_user.id, sort=sort
    )


@router.put("/assets/source", response_model=schemas.SourceChanged)
async def change_source(
    body: schemas.SourceChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.SourceChanged:
    """Say by hand whether photos come from a phone. Photos of others are left out."""
    before = await photo_source.set_source(
        db, current_user.id, body.asset_ids, body.source
    )
    if body.source == photo_source.PHONE:
        await photo_kinds.sort_photos(db, current_user.id, before)
        await db.commit()
    # Only these photos have waited for the answer since they arrived.
    if body.source != photo_source.UNKNOWN:
        unknown = [id_ for id_, old in before.items() if old == photo_source.UNKNOWN]
        await photo_analysis.queue_answered(db, current_user.id, unknown)
    return schemas.SourceChanged(before=before)


async def _kinds_state(db: AsyncSession, user: models.User) -> schemas.KindsState:
    settings = await recognition_settings.load_settings(db, user.id)
    return schemas.KindsState(
        unsorted=await photo_kinds.count_unsorted(db, user.id),
        finds_documents=settings.things,
    )


@router.get("/assets/kinds", response_model=schemas.KindsState)
async def kinds_state(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.KindsState:
    return await _kinds_state(db, current_user)


@router.post("/assets/kinds", response_model=schemas.KindsState, status_code=202)
async def sort_kinds(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.KindsState:
    """Find the kind of phone photos from before there were kinds."""
    state = await _kinds_state(db, current_user)
    if state.unsorted:
        await jobs.enqueue("sort_phone_photos", str(current_user.id))
    return state


@router.put("/assets/kinds", response_model=schemas.KindChanged)
async def change_kind(
    body: schemas.KindChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.KindChanged:
    """Say by hand what phone photos show. Photos of others are left out."""
    before = await photo_kinds.set_kind(
        db, current_user.id, body.asset_ids, body.kind, body.by
    )
    return schemas.KindChanged(
        before={
            id_: schemas.KindBefore(kind=was.kind, by=was.by)
            for id_, was in before.items()
        }
    )


@router.get("/assets/sort-out", response_model=schemas.SortOut)
async def sort_out(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.SortOut:
    """How many photos of a phone could go, and what there is of each kind."""
    return await photo_discard.count_groups(db, current_user.id)


@router.put("/assets/keep", response_model=schemas.KeepChanged)
async def keep_photos(
    body: schemas.KeepChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.KeepChanged:
    """The user wants to keep these phone photos, so nothing suggests to delete them."""
    changed = await photo_discard.keep(db, current_user.id, body.asset_ids, body.keep)
    await db.commit()
    return schemas.KeepChanged(changed=changed)


@router.get("/assets/{asset_id}", response_model=schemas.AssetDetail)
async def get_asset(
    asset_id: UUID,
    project_id: UUID | None = None,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    asset = (
        await db.execute(
            select(models.Asset).where(
                models.Asset.id == asset_id,
                models.Asset.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not asset:
        raise HTTPException(404, "asset not found")
    link = None
    metadata = None
    if project_id:
        link = (
            await db.execute(
                select(models.ProjectAsset).where(
                    models.ProjectAsset.project_id == project_id,
                    models.ProjectAsset.asset_id == asset.id,
                    models.ProjectAsset.user_id == current_user.id,
                )
            )
        ).scalar_one_or_none()
        if not link:
            raise HTTPException(404, "asset not linked to project")
        metadata = (
            await db.execute(
                select(models.MetadataState).where(
                    models.MetadataState.link_id == link.id
                )
            )
        ).scalar_one_or_none()
        if metadata is None:
            # Not stored: reading must not wait for whoever writes to the database.
            metadata = new_state(link)
            metadata.id = link.id
            metadata.created_at, metadata.updated_at = link.added_at, link.updated_at
    storage = PosixStorage.from_env()
    await assets_service.ensure_asset_metadata_populated(asset, db, storage)
    return await assets_service.asset_detail(
        asset, db, storage, link=link, metadata=metadata
    )


@router.get(
    "/assets/{asset_id}/projects",
    response_model=list[schemas.AssetProjectUsage],
)
async def asset_project_usage(
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    asset = await db.get(models.Asset, asset_id)
    if not asset:
        raise HTTPException(status_code=404, detail="asset not found")
    if asset.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="asset not found")

    rows = (
        await db.execute(
            select(models.Project, models.ProjectAsset.updated_at)
            .join(
                models.ProjectAsset,
                models.ProjectAsset.project_id == models.Project.id,
            )
            .where(
                models.ProjectAsset.asset_id == asset_id,
                models.ProjectAsset.user_id == current_user.id,
                models.Project.user_id == current_user.id,
            )
            .order_by(models.ProjectAsset.updated_at.desc())
        )
    ).all()

    usages: list[schemas.AssetProjectUsage] = []
    for project, updated_at in rows:
        last_modified = updated_at or project.updated_at
        usages.append(
            schemas.AssetProjectUsage(
                project_id=project.id,
                name=project.title,
                cover_thumb=None,
                last_modified=(last_modified.isoformat() if last_modified else None),
            )
        )
    return usages


@router.post("/assets/{asset_id}/reprocess", response_model=schemas.AssetDetail)
async def reprocess_asset(
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    asset = (
        await db.execute(
            select(models.Asset).where(
                models.Asset.id == asset_id,
                models.Asset.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not asset:
        raise HTTPException(404, "asset not found")

    now = datetime.now(timezone.utc)
    asset.status = models.AssetStatus.QUEUED
    asset.queued_at = now
    asset.processing_started_at = None
    asset.completed_at = None
    asset.last_error = None
    await db.commit()

    try:
        await jobs.enqueue("ingest_asset", str(asset.id), first=True)
    except Exception:  # pragma: no cover
        asset.status = models.AssetStatus.ERROR
        asset.last_error = "enqueue_failed"
        await db.commit()
        raise HTTPException(503, "failed to enqueue ingest job")

    storage = PosixStorage.from_env()
    return await assets_service.asset_detail(asset, db, storage)


def _photo_query(*options: ExecutableOption) -> Select[tuple[models.Asset]]:
    return (
        select(models.Asset)
        .where(
            models.Asset.id == bindparam("asset_id"),
            models.Asset.user_id == bindparam("user_id"),
        )
        .options(*options)
        # The trash shows its photos too.
        .execution_options(include_deleted=True)
    )


_WHOLE_PHOTO = _photo_query()
#: All that is needed to find the images of a photo. The other columns have kilobytes of
#: metadata, which would be read again for each thumbnail.
_PHOTO_FOR_IMAGES = _photo_query(
    load_only(
        models.Asset.sha256, models.Asset.turn, models.Asset.developed, raiseload=True
    )
)


async def _ready_asset(
    db: AsyncSession,
    asset_id: UUID,
    user: models.User,
    query: Select[tuple[models.Asset]] = _WHOLE_PHOTO,
) -> models.Asset:
    asset = await db.scalar(query, {"asset_id": asset_id, "user_id": user.id})
    if not asset or not asset.sha256:
        raise HTTPException(404, "asset not ready")
    return asset


SMALL_IMAGE_BYTES = 256 * 1024


def _image_response(
    request: Request, sha256: str, variant: str, path: Path
) -> Response:
    """Serve an image; URLs that name exactly this content never expire."""
    return _versioned_image(request, f"{sha256[:16]}-{variant}", path)


def _versioned_image(
    request: Request, version: str, path: Path, media_type: str = "image/jpeg"
) -> Response:
    stat = path.stat()
    etag = f'"{version}-{stat.st_mtime_ns:x}-{stat.st_size:x}"'
    fixed = request.query_params.get("v") == version
    headers = {
        "ETag": etag,
        "Cache-Control": (
            "private, max-age=31536000, immutable" if fixed else "private, no-cache"
        ),
    }
    known = request.headers.get("if-none-match", "")
    if etag in (tag.strip().removeprefix("W/") for tag in known.split(",")):
        return Response(status_code=304, headers=headers)
    if stat.st_size <= SMALL_IMAGE_BYTES:
        # Reading at once takes less time than handing the file to a thread.
        return Response(path.read_bytes(), media_type=media_type, headers=headers)
    return FileResponse(path, media_type=media_type, headers=headers)


@router.get("/assets/{asset_id}/thumbs/256")
async def get_thumb(
    request: Request,
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    return await get_derivative(
        request, asset_id, derivatives.THUMB_VARIANT, db, current_user
    )


@router.get("/assets/{asset_id}/preview")
async def get_preview(
    request: Request,
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    asset = await _ready_asset(db, asset_id, current_user, _PHOTO_FOR_IMAGES)
    preview = derivatives.find_preview(asset, PosixStorage.from_env())
    if not preview:
        raise HTTPException(404, "derivative not found")
    return _image_response(request, asset.sha256, *preview)


@router.get("/assets/{asset_id}/derivatives/{variant}")
async def get_derivative(
    request: Request,
    asset_id: UUID,
    variant: str,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    if variant not in {*derivatives.DERIVATIVE_SIZES, *derivatives.PREVIEW_VARIANTS}:
        raise HTTPException(404, "derivative not found")
    asset = await _ready_asset(db, asset_id, current_user, _PHOTO_FOR_IMAGES)
    file = derivatives.find_file(asset, variant, PosixStorage.from_env())
    if not file:
        raise HTTPException(404, "derivative not found")
    return _image_response(request, asset.sha256, *file)


@router.get("/assets/{asset_id}/video", response_class=FileResponse)
async def get_video(
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """The original of a video. Players ask for the parts they need."""
    asset = await _ready_asset(db, asset_id, current_user)
    if not videos.supports(asset.original_filename):
        raise HTTPException(404, "This is no video.")
    # Playing takes a while and needs no connection to the database.
    await db.close()
    path = await home_files.bring(PosixStorage.from_env(), asset.storage_uri)
    if not path or not path.exists():
        raise HTTPException(404, "The original is not available.")
    return FileResponse(
        path,
        media_type=videos.media_type(asset.original_filename),
        filename=asset.original_filename,
        content_disposition_type="inline",
        headers={"Cache-Control": "private, no-cache"},
    )


async def _all_pixels(
    asset: models.Asset, storage: PosixStorage, profile: str | None
) -> tuple[Path | None, str | None]:
    """A file with all pixels, and the profile if it is a RAW file to develop.

    It may have to come from home, so the database must be closed."""
    source = await derivatives.bring_full_size(asset, storage)
    if source is None and profile is None:
        # Read at home, which does not send the large picture of a RAW photo.
        profile = camera_profiles.STANDARD
    sensor = await raw_file(asset, storage) if profile else None
    return (sensor, profile) if sensor else (source, None)


@router.get("/assets/{asset_id}/profiles", response_model=schemas.PhotoProfilesOut)
async def list_profiles(
    asset_id: UUID,
    check: bool = Query(default=True),
    selected: str | None = Query(default=None, max_length=80),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """The camera profiles for a RAW photo, those of its camera first.

    `check=false` answers at once. Whether the file can be developed, and whether its
    colors are known, then counts as true: this takes as long as reading the file.
    `selected` also includes a profile copied from another maker, if known."""
    asset = await _ready_asset(db, asset_id, current_user)
    await db.close()
    readable, colors_known = True, True
    if check or asset.format != "RAW":
        source = await raw_file(asset, PosixStorage.from_env())
        if not source:
            return schemas.PhotoProfilesOut(available=False, profiles=[])
        photo = await developer.read(source)
        readable = photo is not None
        colors_known = photo is None or photo.colors_known
    return schemas.PhotoProfilesOut(
        available=readable,
        colors_known=colors_known,
        camera=asset.camera,
        used=camera_profiles.used_look(asset.metadata_json),
        automatic=camera_profiles.chose_itself(asset.metadata_json),
        profiles=[
            schemas.CameraProfileOut(
                id=profile.id,
                name=profile.name,
                description=profile.description,
                measured=profile.measured,
                in_camera=in_camera,
                previous=(
                    schemas.CameraProfileVersionOut.model_validate(
                        previous, from_attributes=True
                    )
                    if previous
                    else None
                ),
            )
            for profile, in_camera, previous in camera_profiles.offered(
                asset.metadata_json, selected
            )
        ],
    )


@router.get("/assets/{asset_id}/developed/{profile}/{size}")
async def get_developed(
    request: Request,
    asset_id: UUID,
    profile: str,
    size: Literal["preview", "thumb"],
    values: str | None = Query(default=None, max_length=6000),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """A RAW photo with a camera profile, without its other edits. `values` is JSON with
    what else belongs to the development: a profile of the user, a calibration, and what
    is gray."""
    if profile not in camera_profiles.PROFILES:
        raise HTTPException(404, "This profile does not exist.")
    if values:
        try:
            wanted = schemas.Development.model_validate_json(values)
        except ValidationError:
            raise HTTPException(422, "These values cannot be used.") from None
        wanted.profile = profile
        profile = camera_profiles.development(wanted) or profile
    asset = await _ready_asset(db, asset_id, current_user)
    # Reading a RAW file takes a while and needs no connection to the database.
    await db.close()
    source = await raw_file(asset, PosixStorage.from_env())
    if not source:
        raise HTTPException(404, "This photo has no RAW file.")
    try:
        name, path = await developer.image(asset, source, profile, size)
    except (RawPyAdapterError, OSError, ValueError) as exc:
        logger.warning("get_developed: asset=%s failed: %s", asset_id, exc)
        raise HTTPException(422, "This RAW file cannot be developed.") from None
    version = f"{asset.sha256[:16]}-{name}"
    return _versioned_image(request, version, path)


@router.post("/assets/{asset_id}/region", response_class=Response)
async def get_region(
    request: Request,
    asset_id: UUID,
    body: schemas.PhotoRegionIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """A part of the photo with all its pixels, for looking closely."""
    asset = await _ready_asset(db, asset_id, current_user)
    storage = PosixStorage.from_env()
    # Rendering takes a while and needs no connection to the database.
    await db.close()
    # The standard is what the photo was imported with.
    profile = camera_profiles.development(body.adjustments)
    is_film = bool(body.adjustments and body.adjustments.film)
    if is_film:
        # The file from the import has 8 bits only, too few for a negative.
        profile = profile or camera_profiles.STANDARD
    source, developed_with = await _all_pixels(asset, storage, profile)
    if not source:
        raise HTTPException(404, "The original is not available.")
    adjustments = (
        lookup_tables.for_renderer(storage, body.adjustments)
        if body.adjustments
        else None
    )
    key = PhotoKey(
        source,
        adjustments,
        asset.turn or 0,
        developed_with,
        storage.edit_images(asset.id),
        is_film,
        owner=current_user.id,
        version=asset.sha256,
        pixels=(asset.width or 0) * (asset.height or 0),
        jpeg_width=asset.width if asset.format == "JPEG" else None,
    )
    try:
        jpeg = await full_photos.region(
            key,
            (body.x, body.y, body.width, body.height),
            body.photo_width,
            request.is_disconnected,
        )
    except NobodyWaits:
        raise HTTPException(499, "The request was cancelled.") from None
    except (RawPyAdapterError, ValueError, OSError) as exc:
        logger.warning("get_region: asset=%s failed: %s", asset_id, exc)
        raise HTTPException(422, "This part cannot be shown.") from None
    return Response(
        jpeg, media_type="image/jpeg", headers={"Cache-Control": "no-store"}
    )


@router.post(
    "/assets/{asset_id}/dust",
    response_model=schemas.FoundDustOut,
    response_model_exclude_none=True,
)
async def find_dust(
    asset_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.FoundDustOut:
    """The dust on the sensor that is seen in a photo, as repairs that cover it."""
    asset = await _ready_asset(db, asset_id, current_user)
    storage = PosixStorage.from_env()
    # Looking takes a while and needs no connection to the database.
    await db.close()
    source, profile = await _all_pixels(asset, storage, None)
    if not source:
        raise HTTPException(404, "The original is not available.")
    key = PhotoKey(
        source,
        None,
        asset.turn or 0,
        profile,
        owner=current_user.id,
        version=asset.sha256,
        pixels=(asset.width or 0) * (asset.height or 0),
    )
    try:
        photo = await unless_left(request, full_photos.whole(key, dust.LONG_EDGE))
        found = await unless_left(request, dust.find(photo))
    except (RawPyAdapterError, ValueError, OSError) as exc:
        logger.warning("find_dust: asset=%s failed: %s", asset_id, exc)
        raise HTTPException(422, "This photo cannot be searched.") from None
    return schemas.FoundDustOut(
        spots=[
            schemas.DustSpot(
                confidence=round(repair.confidence, 3),
                repair=schemas.Repair(
                    type="heal",
                    strokes=[
                        schemas.BrushStroke(
                            points=repair.points, radius=repair.radius, hardness=0.7
                        )
                    ],
                    offset=repair.offset,
                    dust=True,
                ),
            )
            for repair in found
        ]
    )


@router.post(
    "/assets/{asset_id}/edit-images",
    response_model=schemas.EditImageOut,
    max_body_size=STREAMED,
    status_code=201,
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"image/png": {"schema": {"type": "string"}}},
        }
    },
)
async def add_edit_image(
    asset_id: UUID,
    request: Request,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Keeps a PNG for the edits of a photo: a mask, or a part without an object."""
    asset = await _ready_asset(db, asset_id, current_user)
    room = await room_for(db, current_user.id)
    await db.close()
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > edit_images.MAX_BYTES:
            raise HTTPException(413, "The image is too large.")
    room.check(len(data))
    storage = PosixStorage.from_env()
    try:
        name = await asyncio.to_thread(
            edit_images.store, storage, asset.id, bytes(data)
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from None
    return schemas.EditImageOut(name=name)


@router.get("/assets/{asset_id}/edit-images/{name}", response_class=Response)
async def get_edit_image(
    request: Request,
    asset_id: UUID,
    name: schemas.EditImageName,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    asset = await _ready_asset(db, asset_id, current_user)
    path = PosixStorage.from_env().edit_images(asset.id) / f"{name}.png"
    if not path.is_file():
        raise HTTPException(404, "This image does not exist.")
    await db.close()
    png = await asyncio.to_thread(edit_images.for_screen, path)
    # The name stands for the content.
    headers = {"Cache-Control": "private, max-age=31536000, immutable"}
    return Response(png, media_type="image/png", headers=headers)


@router.post(
    "/projects/{project_id}/assets:link",
    response_model=schemas.ProjectAssetsLinkOut,
)
async def link_existing_assets(
    project_id: UUID,
    body: schemas.ProjectAssetsLinkIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)

    # dedupe ids
    want_ids: list[UUID] = list(dict.fromkeys(body.asset_ids))
    if not want_ids:
        return schemas.ProjectAssetsLinkOut(linked=0, duplicates=0, items=[])

    logger.info(
        "link_existing_assets: project=%s requested=%s",
        project_id,
        len(want_ids),
    )

    found_ids = set(
        await db.scalars(
            select(models.Asset.id).where(
                models.Asset.id.in_(want_ids),
                models.Asset.user_id == current_user.id,
            )
        )
    )
    missing = [aid for aid in want_ids if aid not in found_ids]
    if missing:
        logger.warning(
            "link_existing_assets: project=%s missing_assets=%s",
            project_id,
            missing,
        )
        raise HTTPException(404, f"assets not found: {missing}")

    for source_id in {source for source in body.inheritance.values() if source}:
        await ensure_project_access(db, project_id=source_id, user_id=current_user.id)
    linked = await link_assets_to_project(
        db,
        project_id=project_id,
        asset_ids=want_ids,
        user_id=current_user.id,
        inheritance=body.inheritance,
        inherit_latest=body.inherit_latest,
    )
    duplicates = len(want_ids) - linked
    await db.commit()

    logger.info(
        "link_existing_assets: project=%s linked=%s duplicates=%s",
        project_id,
        linked,
        duplicates,
    )

    await pair_photos(db, want_ids, project_id)
    ordered_items = await assets_service.load_asset_items(
        db, project_id, want_ids, user_id=current_user.id
    )
    return schemas.ProjectAssetsLinkOut(
        linked=linked, duplicates=duplicates, items=ordered_items
    )


@router.post(
    "/projects/{project_id}/assets:turn",
    response_model=schemas.AssetInteractionUpdateOut,
)
async def turn_project_photos(
    project_id: UUID,
    body: schemas.PhotosTurn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Turn photos in all projects. The answer lacks those that cannot be turned."""
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    user_id = current_user.id
    linked = await db.scalars(
        select(models.ProjectAsset.asset_id).where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.asset_id.in_(body.asset_ids),
        )
    )
    turned = await turn_photos(db, list(linked.all()), body.quarters, user_id=user_id)
    items = []
    if turned:
        items = await assets_service.load_asset_items(
            db, project_id, turned, user_id=user_id
        )
    return schemas.AssetInteractionUpdateOut(items=items)


@router.post(
    "/projects/{project_id}/assets/interactions:apply",
    response_model=schemas.AssetInteractionUpdateOut,
)
async def apply_asset_interactions(
    project_id: UUID,
    body: schemas.AssetInteractionUpdate,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    if not body.asset_ids:
        raise HTTPException(400, "asset_ids required")

    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)

    base_ids = list(dict.fromkeys(body.asset_ids))
    query = (
        select(
            models.Asset,
            models.ProjectAsset,
            models.ProjectAssetPair,
            models.MetadataState,
        )
        .join(
            models.ProjectAsset,
            models.ProjectAsset.asset_id == models.Asset.id,
        )
        .outerjoin(
            models.ProjectAssetPair,
            models.ProjectAssetPair.id == models.ProjectAsset.pair_id,
        )
        .outerjoin(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        .where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.asset_id.in_(base_ids),
            models.ProjectAsset.user_id == current_user.id,
        )
    )
    rows = (await db.execute(query)).all()
    found_ids = {asset.id for asset, _, _, _ in rows}
    missing = [str(aid) for aid in base_ids if aid not in found_ids]
    if missing:
        raise HTTPException(404, f"assets not linked to project: {missing}")

    assets_map: dict[
        UUID,
        tuple[
            models.Asset,
            models.ProjectAsset,
            models.ProjectAssetPair | None,
            models.MetadataState | None,
        ],
    ] = {
        asset.id: (asset, project_asset, pair, metadata)
        for asset, project_asset, pair, metadata in rows
    }
    for asset, _, pair, _ in rows:
        if pair:
            counterpart_id = (
                pair.raw_asset_id
                if asset.id == pair.jpeg_asset_id
                else pair.jpeg_asset_id
            )
            assets_map.setdefault(counterpart_id, tuple())

    missing_pairs = [aid for aid, data in assets_map.items() if not data]
    if missing_pairs:
        extra_rows = (
            await db.execute(
                select(
                    models.Asset,
                    models.ProjectAsset,
                    models.ProjectAssetPair,
                    models.MetadataState,
                )
                .join(
                    models.ProjectAsset,
                    models.ProjectAsset.asset_id == models.Asset.id,
                )
                .outerjoin(
                    models.ProjectAssetPair,
                    models.ProjectAssetPair.id == models.ProjectAsset.pair_id,
                )
                .outerjoin(
                    models.MetadataState,
                    models.MetadataState.link_id == models.ProjectAsset.id,
                )
                .where(
                    models.ProjectAsset.project_id == project_id,
                    models.ProjectAsset.asset_id.in_(missing_pairs),
                    models.ProjectAsset.user_id == current_user.id,
                )
            )
        ).all()
        for asset, project_asset, pair, metadata in extra_rows:
            assets_map[asset.id] = (asset, project_asset, pair, metadata)

    rating_value = None if body.rating is None else max(0, min(body.rating, 5))
    color_value = None
    if body.color_label is not None:
        color_value = models.ColorLabel(
            body.color_label.value
            if isinstance(body.color_label, schemas.ColorLabel)
            else body.color_label
        )
    picked_value = body.picked
    rejected_value = body.rejected
    if rejected_value:
        picked_value = False
    elif picked_value:
        rejected_value = False

    if (
        rating_value is None
        and color_value is None
        and picked_value is None
        and rejected_value is None
    ):
        return schemas.AssetInteractionUpdateOut(items=[])

    touched_pairs: list[tuple[models.Asset, models.MetadataState]] = []
    for asset_id, data in assets_map.items():
        if not data:
            continue
        asset, link, _, metadata = data
        state = metadata or await ensure_state_for_link(db, link)
        if rating_value is not None:
            state.rating = rating_value
            # Whatever it was based on before, this is a new decision.
            state.rating_basis = (
                rating_basis("assistant", rating_value, body.rating_reason)
                if rating_value and body.rating_reason
                else None
            )
        if color_value is not None:
            state.color_label = color_value
        if picked_value is not None:
            state.picked = bool(picked_value)
        if rejected_value is not None:
            state.rejected = bool(rejected_value)
        touched_pairs.append((asset, state))

    try:
        await db.commit()
    except StaleDataError as exc:
        # The import has just found out that the library already has the photo.
        await db.rollback()
        raise HTTPException(409, "The photo was changed meanwhile") from exc
    write_later(touched_pairs)

    ordered_ids: list[UUID] = []
    seen: set[UUID] = set()
    for aid in base_ids:
        if aid in assets_map and aid not in seen:
            ordered_ids.append(aid)
            seen.add(aid)
    for aid in assets_map.keys():
        if aid not in seen:
            ordered_ids.append(aid)
            seen.add(aid)

    items = await assets_service.load_asset_items(
        db, project_id, ordered_ids, user_id=current_user.id
    )
    return schemas.AssetInteractionUpdateOut(items=items)


@router.put(
    "/projects/{project_id}/assets/{asset_id}/preview",
    response_model=schemas.AssetListItem,
)
async def update_preview_flag(
    project_id: UUID,
    asset_id: UUID,
    body: schemas.ProjectAssetPreviewUpdate,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    link = (
        await db.execute(
            select(models.ProjectAsset).where(
                models.ProjectAsset.project_id == project_id,
                models.ProjectAsset.asset_id == asset_id,
                models.ProjectAsset.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not link:
        raise HTTPException(404, "asset not linked to project")

    asset = (
        await db.execute(
            select(models.Asset).where(
                models.Asset.id == asset_id,
                models.Asset.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()
    if not asset:
        raise HTTPException(404, "asset not found")

    preview_rows = (
        (
            await db.execute(
                select(models.ProjectAsset)
                .where(
                    models.ProjectAsset.project_id == project_id,
                    models.ProjectAsset.is_preview.is_(True),
                    models.ProjectAsset.user_id == current_user.id,
                )
                .order_by(
                    models.ProjectAsset.preview_order.asc().nulls_last(),
                    models.ProjectAsset.added_at.desc(),
                )
            )
        )
        .scalars()
        .all()
    )

    # normalise current ordering
    preview_ordered: list[models.ProjectAsset] = []
    for row in preview_rows:
        if row.asset_id == asset_id:
            continue
        preview_ordered.append(row)

    max_previews = 36

    if body.is_preview:
        if link not in preview_rows:
            if len(preview_ordered) >= max_previews:
                raise HTTPException(400, f"preview limit ({max_previews}) reached")
            preview_ordered.append(link)
        elif body.make_primary:
            preview_ordered.insert(0, link)
        else:
            # re-insert at original position
            index = next(
                (i for i, row in enumerate(preview_rows) if row.asset_id == asset_id),
                None,
            )
            if index is not None:
                preview_ordered.insert(min(index, len(preview_ordered)), link)
        if body.make_primary and link in preview_ordered:
            preview_ordered = [link] + [
                row for row in preview_ordered if row is not link
            ]
        link.is_preview = True
    else:
        link.is_preview = False
        link.preview_order = None

    # Deduplicate while preserving order
    seen_assets: set[UUID] = set()
    deduped: list[models.ProjectAsset] = []
    for row in preview_ordered:
        if row.asset_id in seen_assets:
            continue
        if row is link and not body.is_preview:
            continue
        seen_assets.add(row.asset_id)
        deduped.append(row)

    if body.is_preview and link not in deduped:
        if body.make_primary:
            deduped = [link] + deduped
        else:
            deduped.append(link)

    for index, row in enumerate(deduped):
        row.is_preview = True
        row.preview_order = index

    if not body.is_preview:
        link.is_preview = False
        link.preview_order = None

    await db.commit()

    pair = None
    if link.pair_id:
        pair = (
            await db.execute(
                select(models.ProjectAssetPair).where(
                    models.ProjectAssetPair.id == link.pair_id
                )
            )
        ).scalar_one_or_none()

    metadata = (
        await db.execute(
            select(models.MetadataState).where(models.MetadataState.link_id == link.id)
        )
    ).scalar_one_or_none()
    if metadata is None:
        metadata = await ensure_state_for_link(db, link)
    storage = PosixStorage.from_env()
    return assets_service.serialize_asset_item(asset, link, pair, storage, metadata)


@router.patch(
    "/projects/{project_id}/assets/{asset_id}/quick-fix",
    response_model=schemas.AssetDetail,
)
async def save_quick_fix(
    project_id: UUID,
    asset_id: UUID,
    body: schemas.QuickFixAdjustments,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)

    # Find the link
    link = (
        await db.execute(
            select(models.ProjectAsset).where(
                models.ProjectAsset.project_id == project_id,
                models.ProjectAsset.asset_id == asset_id,
                models.ProjectAsset.user_id == current_user.id,
            )
        )
    ).scalar_one_or_none()

    if not link:
        raise HTTPException(404, "asset not linked to project")

    # Get or create metadata state
    metadata = (
        await db.execute(
            select(models.MetadataState).where(models.MetadataState.link_id == link.id)
        )
    ).scalar_one_or_none()

    if metadata is None:
        metadata = await ensure_state_for_link(db, link)

    if edit_images.missing(PosixStorage.from_env(), asset_id, body):
        raise HTTPException(422, "A file of these edits is missing.")

    try:
        metadata.edits = quick_fixes.merged_edits(metadata.edits, body)
        await quick_fixes.edits_arrived(db, [asset_id])
        await db.commit()
        await db.refresh(metadata)
    except HTTPException:
        raise
    except Exception:
        logger.exception(
            "save_quick_fix failed: project=%s asset=%s user=%s",
            project_id,
            asset_id,
            current_user.id,
        )
        await db.rollback()
        raise HTTPException(500, "failed to save quick fix adjustments")

    asset = await db.get(models.Asset, asset_id)
    if not asset or asset.user_id != current_user.id:
        raise HTTPException(404, "asset not found")
    storage = PosixStorage.from_env()
    return await assets_service.asset_detail(
        asset, db, storage, link=link, metadata=metadata
    )


@router.post(
    "/projects/{project_id}/assets/quick-fix:batch",
    response_model=schemas.QuickFixBatchOut,
)
async def save_quick_fixes(
    project_id: UUID,
    body: schemas.QuickFixBatch,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Saves the edits of many photos at once.

    Photos that cannot take their edits are named, and do not hold up the others.
    """
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    saved, refused = await quick_fixes.save_many(
        db, project_id, current_user.id, body.items
    )
    # Without ids, this would be the whole project.
    items = (
        await assets_service.load_asset_items(
            db, project_id, saved, user_id=current_user.id
        )
        if saved
        else []
    )
    return schemas.QuickFixBatchOut(items=items, refused=refused)


@router.post(
    "/projects/{project_id}/assets/suggested-adjustments",
    response_model=dict[UUID, dict[str, Any]],
)
async def suggest_adjustments(
    project_id: UUID,
    body: schemas.SuggestedAdjustmentsRequest,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Exposure, color and crop that suit each photo. Nothing is saved.

    Photos without a preview are missing in the answer.
    """
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    query = (
        select(models.Asset)
        .join(models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id)
        .where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.user_id == current_user.id,
            models.Asset.id.in_(set(body.asset_ids)),
        )
    )
    assets = (await db.scalars(query)).all()
    states = await db.execute(
        select(models.ProjectAsset.asset_id, models.MetadataState.edits)
        .join(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        .where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.user_id == current_user.id,
            models.ProjectAsset.asset_id.in_([asset.id for asset in assets]),
        )
    )
    films = {
        asset_id: film
        for asset_id, edits in states
        if (film := ((edits or {}).get("quick_fix") or {}).get("film"))
    }
    # Looking at them takes a while and needs no connection to the database.
    await db.close()
    return await suggestions.suggest(assets, PosixStorage.from_env(), films)


@router.post(
    "/projects/{project_id}/assets/film-analysis",
    response_model=dict[UUID, schemas.FilmAnalysis],
)
async def analyse_film(
    project_id: UUID,
    body: schemas.FilmAnalysisRequest,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Values that develop scans of film, and where the picture is. Nothing is saved.

    Photos without a preview are missing in the answer.
    """
    await ensure_project_access(db, project_id=project_id, user_id=current_user.id)
    query = (
        select(models.Asset)
        .join(models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id)
        .where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.user_id == current_user.id,
            models.Asset.id.in_(set(body.asset_ids)),
            models.Asset.format.not_in(VIDEO_FORMATS),
        )
    )
    assets = (await db.scalars(query)).all()
    # Looking at them takes a while and needs no connection to the database.
    await db.close()
    return await suggestions.analyse_film(assets, PosixStorage.from_env(), body.kind)
