import asyncio
import json
import logging
from pathlib import Path
from typing import Any, Literal, Sequence
from uuid import UUID

import arciva_imaging
from sqlalchemy import ColumnElement, Select, case, exists, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Bundle

from .. import models, photo_owner, schemas
from ..originals import OriginalsUnavailable
from ..sql import as_stored, by_bytes
from ..storage import PosixStorage, has_content
from ..imaging import capture_date, read_exif
from .photo_index import (
    index_photo,
    keep_description,
    photo_copyright,
    photo_description,
    photo_keywords,
    photo_title,
)
from .photo_suggestions import load_suggestions
from . import photo_discard
from .derivatives import derivative_urls, listed_images
from .folders import is_exported, load_folders
from .unfinished_uploads import NOT_UPLOADED, not_uploaded

logger = logging.getLogger("arciva.assets")


def warnings_from_text(data: str | None) -> list[str]:
    if not data:
        return []
    return [entry for entry in data.split("\n") if entry]


async def collect_derivatives(
    asset: models.Asset,
    db: AsyncSession,
) -> list[schemas.AssetDerivativeOut]:
    rows = (
        (
            await db.execute(
                select(models.Derivative).where(models.Derivative.asset_id == asset.id)
            )
        )
        .scalars()
        .all()
    )
    derivatives: list[schemas.AssetDerivativeOut] = []
    for row in rows:
        derivatives.append(
            schemas.AssetDerivativeOut(
                variant=row.variant,
                width=row.width,
                height=row.height,
                url=f"/v1/assets/{asset.id}/derivatives/{row.variant}",
            )
        )
    return derivatives


def basename_from_filename(name: str | None) -> str | None:
    if not name:
        return None
    stem = Path(name).stem
    return stem.strip() or None


def color_label_to_schema(
    value: models.ColorLabel | str | None,
) -> schemas.ColorLabel:
    if isinstance(value, models.ColorLabel):
        return schemas.ColorLabel(value.value)
    if isinstance(value, str):
        try:
            return schemas.ColorLabel(value)
        except ValueError:
            return schemas.ColorLabel.NONE
    return schemas.ColorLabel.NONE


def serialize_asset_item(
    asset: models.Asset,
    project_asset: models.ProjectAsset,
    pair: models.ProjectAssetPair | None,
    storage: PosixStorage,
    metadata: models.MetadataState | None,
    exported: bool = False,
) -> schemas.AssetListItem:
    urls = derivative_urls(asset, storage)
    pair_role: schemas.ImgType | None = None
    paired_asset_id: UUID | None = None
    paired_asset_type: schemas.ImgType | None = None
    basename = (
        # The name of the pair begins with its folder.
        pair.basename.rsplit("/", 1)[-1]
        if pair
        else basename_from_filename(asset.original_filename)
    )
    stack_primary_id = pair.raw_asset_id if pair else asset.id
    if pair:
        if asset.id == pair.jpeg_asset_id:
            pair_role = schemas.ImgType.JPEG
            paired_asset_id = pair.raw_asset_id
            paired_asset_type = schemas.ImgType.RAW
        elif asset.id == pair.raw_asset_id:
            pair_role = schemas.ImgType.RAW
            paired_asset_id = pair.jpeg_asset_id
            paired_asset_type = schemas.ImgType.JPEG
    rating = int(metadata.rating) if metadata else 0
    color_label = color_label_to_schema(metadata.color_label if metadata else None)
    picked = bool(metadata.picked) if metadata else False
    rejected = bool(metadata.rejected) if metadata else False
    metadata_source_project_id = metadata.source_project_id if metadata else None
    edits = metadata.edits if metadata else None

    return schemas.AssetListItem(
        id=asset.id,
        status=schemas.AssetStatus(asset.status.value),
        taken_at=asset.taken_at,
        **urls._asdict(),
        original_filename=asset.original_filename,
        metadata_warnings=warnings_from_text(asset.metadata_warnings),
        created_at=asset.created_at,
        width=asset.width,
        height=asset.height,
        is_preview=bool(project_asset.is_preview),
        preview_order=project_asset.preview_order,
        basename=basename,
        pair_id=pair.id if pair else None,
        pair_role=pair_role,
        paired_asset_id=paired_asset_id,
        paired_asset_type=paired_asset_type,
        stack_primary_asset_id=stack_primary_id,
        rating=rating,
        color_label=color_label,
        picked=picked,
        rejected=rejected,
        metadata_source_project_id=metadata_source_project_id,
        metadata_state=schemas.PhotoEdits(edits=edits) if edits else None,
        exported=exported,
        turn=asset.turn or 0,
        source=asset.source,
        kind=asset.kind,
        placeholder=asset.placeholder,
    )


def _bundle(name: str, model: type, columns: str) -> Bundle:
    return Bundle(name, *(getattr(model, column) for column in columns.split()))


# Only what the list shows. The metadata of a photo alone can be larger than all of it.
_LIST_COLUMNS = (
    _bundle(
        "asset",
        models.Asset,
        "id sha256 status taken_at original_filename metadata_warnings created_at"
        " width height turn developed source kind placeholder",
    ),
    _bundle(
        "link", models.ProjectAsset, "id project_id asset_id is_preview preview_order"
    ),
    _bundle("pair", models.ProjectAssetPair, "id basename jpeg_asset_id raw_asset_id"),
    _bundle(
        "state",
        models.MetadataState,
        "id rating color_label picked rejected edits source_project_id",
    ),
    is_exported(),
)


# The first request from the workspace, see FIRST_PHOTOS in shared/api/assets.ts.
_FIRST_PHOTOS = 200
PhotoOrder = Literal["newest", "oldest", "added", "name"]
_ORDERS = {
    # Photos of a burst have the same second, so their names decide.
    "newest": (
        models.ProjectAsset.photo_date.desc(),
        by_bytes(models.Asset.original_filename).desc(),
    ),
    "oldest": (
        models.ProjectAsset.photo_date,
        by_bytes(models.Asset.original_filename),
    ),
    "added": (models.ProjectAsset.added_at.desc(),),
    "name": (by_bytes(func.lower(models.Asset.original_filename)), models.Asset.id),
}


def _ordered_photo_ids(project_id: UUID, user_id: UUID, sort: PhotoOrder) -> Select:
    query = (
        select(models.ProjectAsset.asset_id)
        .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
        .where(
            models.ProjectAsset.project_id == project_id,
            models.ProjectAsset.user_id == user_id,
        )
        .order_by(*_ORDERS[sort])
    )
    return _from_indexes(query)


async def photo_ids_in_order(
    db: AsyncSession, project_id: UUID, *, user_id: UUID, sort: PhotoOrder
) -> list[UUID]:
    query = _ordered_photo_ids(project_id, user_id, sort)
    return list((await db.scalars(query)).all())


def _from_indexes(query: Select, *, whole: bool = True) -> Select:
    """Lets SQLite read rows of photos from the index that has all their columns.

    By itself it only does so with statistics, and reads six times as much without them.
    The start of a list comes from the index of its order instead.
    """
    query = query.with_hint(
        models.Asset, f"INDEXED BY {models.LISTED_ASSETS}", "sqlite"
    )
    if whole:
        query = query.with_hint(
            models.ProjectAsset, f"INDEXED BY {models.LISTED_LINKS}", "sqlite"
        )
    return query


def raw_columns(model: type, columns: str) -> list:
    """Columns without a Python object for every value."""
    return [
        as_stored(getattr(model, name)).label(f"{model.__tablename__}_{name}")
        for name in columns.split()
    ]


# The fields of `Row` in native/src/list.rs, in the same order.
_RAW_COLUMNS = (
    *raw_columns(
        models.Asset,
        "id sha256 status taken_at original_filename metadata_warnings created_at"
        " width height turn",
    ),
    *raw_columns(models.ProjectAsset, "is_preview preview_order"),
    *raw_columns(models.ProjectAssetPair, "id basename jpeg_asset_id raw_asset_id"),
    *raw_columns(
        models.MetadataState,
        "rating color_label picked rejected edits source_project_id",
    ),
    is_exported().label("exported"),
    *raw_columns(models.Asset, "developed source kind placeholder"),
)


def not_a_stand_in(asset_id: Any) -> ColumnElement[bool]:
    """Leaves out photos that only stand in for one the account already has.

    They are gone as soon as their upload ends. Shown meanwhile, the project would have
    a photo too many, which cannot be opened.
    """
    return ~exists().where(
        models.Upload.asset_id == asset_id, models.Upload.duplicate_id.is_not(None)
    )


async def photo_list_json(
    db: AsyncSession,
    project_id: UUID,
    *,
    user_id: UUID,
    limit: int | None = None,
    sort: PhotoOrder,
    asset_ids: Sequence[UUID] | None = None,
) -> bytes:
    """What `load_asset_items` returns, as JSON and fast enough for thousands."""
    columns = _RAW_COLUMNS
    if waiting := await not_uploaded(db, user_id):
        warnings = case(
            (models.Asset.id.in_(waiting), NOT_UPLOADED),
            else_=models.Asset.metadata_warnings,
        ).label("assets_metadata_warnings")
        columns = [warnings if c.name == warnings.name else c for c in columns]
    visible = not_a_stand_in(models.ProjectAsset.asset_id)
    if (
        sort == "name"
        and limit is not None
        and limit <= _FIRST_PHOTOS
        and asset_ids is None
        and db.get_bind().dialect.name == "sqlite"
    ):
        # Unlike the date orders, SQLite must compare names across the project.
        # Pick the first IDs before joining pairs and edits, then order that page.
        first = _ordered_photo_ids(project_id, user_id, sort)
        first = first.where(visible).limit(limit).correlate(None)
        visible = models.ProjectAsset.asset_id.in_(first)
        limit = None  # The limit is inside the subquery. Seek its IDs by index.
    query = _photos_query(
        columns, project_id, user_id, sort, whole=limit is None
    ).limit(limit)
    query = query.where(visible)
    if asset_ids is not None:
        query = query.where(models.ProjectAsset.asset_id.in_(asset_ids))
    rows = (await db.execute(query)).all()
    images = listed_images(PosixStorage.from_env())
    return await asyncio.to_thread(arciva_imaging.photo_list, rows, images)


def _photos_query(
    columns: Sequence,
    project_id: UUID,
    user_id: UUID,
    sort: PhotoOrder,
    *,
    whole: bool = True,
) -> Select:
    query = (
        select(*columns)
        .select_from(models.ProjectAsset)
        .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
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
            models.ProjectAsset.user_id == user_id,
        )
        .order_by(*_ORDERS[sort])
    )
    return _from_indexes(query, whole=whole)


async def load_asset_items(
    db: AsyncSession,
    project_id: UUID,
    asset_ids: Sequence[UUID] | None = None,
    *,
    user_id: UUID,
    sort: PhotoOrder = "added",
) -> list[schemas.AssetListItem]:
    query = _photos_query(_LIST_COLUMNS, project_id, user_id, sort)
    if asset_ids:
        query = query.where(models.ProjectAsset.asset_id.in_(asset_ids))
    rows = (await db.execute(query)).all()
    storage = PosixStorage.from_env()
    items = [
        serialize_asset_item(
            asset,
            link,
            pair if pair.id else None,
            storage,
            state if state.id else None,
            bool(exported),
        )
        for asset, link, pair, state, exported in rows
    ]
    waiting = await not_uploaded(db, user_id)
    for item in items:
        if item.id in waiting:
            item.metadata_warnings = [NOT_UPLOADED]
    if asset_ids:
        order_map = {asset_id: idx for idx, asset_id in enumerate(asset_ids)}
        items.sort(key=lambda item: order_map.get(item.id, len(order_map)))
    return items


# Where and how the file is stored is nobody's business outside the server.
_INTERNAL_METADATA = {
    "SourceFile",
    "File:Directory",
    "File:FileName",
    "File:FilePermissions",
    "File:FileAccessDate",
    "File:FileInodeChangeDate",
    "File:FileModifyDate",
}


def public_metadata(metadata: dict | None) -> dict | None:
    if not isinstance(metadata, dict):
        return metadata
    return {
        key: value
        for key, value in metadata.items()
        if key not in _INTERNAL_METADATA and not key.startswith("ExifTool:")
    }


async def asset_detail(
    asset: models.Asset,
    db: AsyncSession,
    storage: PosixStorage,
    link: models.ProjectAsset | None = None,
    metadata: models.MetadataState | None = None,
) -> schemas.AssetDetail:
    urls = derivative_urls(asset, storage)
    derivatives = await collect_derivatives(asset, db)
    rating = int(metadata.rating) if metadata else 0
    color_label = color_label_to_schema(metadata.color_label if metadata else None)
    picked = bool(metadata.picked) if metadata else False
    rejected = bool(metadata.rejected) if metadata else False

    suggestion = (await load_suggestions(db, asset.user_id, [asset.id])).get(asset.id)
    folders = (await load_folders(db, [asset.id])).get(asset.id)
    waiting = await not_uploaded(db, asset.user_id)
    metadata_state_out: schemas.MetadataStateOut | None = None
    if metadata and link:
        metadata_state_out = schemas.MetadataStateOut(
            id=metadata.id,
            link_id=link.id,
            project_id=link.project_id,
            rating=rating,
            color_label=color_label,
            picked=picked,
            rejected=rejected,
            rating_basis=metadata.rating_basis,
            edits=metadata.edits,
            source_project_id=metadata.source_project_id,
            created_at=metadata.created_at,
            updated_at=metadata.updated_at,
        )
    return schemas.AssetDetail(
        id=asset.id,
        status=schemas.AssetStatus(asset.status.value),
        original_filename=asset.original_filename,
        mime=asset.mime,
        size_bytes=asset.size_bytes,
        width=asset.width,
        height=asset.height,
        taken_at=asset.taken_at,
        storage_uri=asset.storage_uri,
        sha256=asset.sha256,
        reference_count=asset.reference_count,
        queued_at=asset.queued_at,
        processing_started_at=asset.processing_started_at,
        completed_at=asset.completed_at,
        last_error=asset.last_error,
        metadata_warnings=(
            [NOT_UPLOADED]
            if asset.id in waiting
            else warnings_from_text(asset.metadata_warnings)
        ),
        thumb_url=urls.thumb_url,
        preview_url=urls.preview_url,
        derivatives=derivatives,
        metadata=public_metadata(asset.metadata_json),
        title=photo_title(asset.metadata_json, asset.texts),
        description=photo_description(asset.metadata_json, asset.texts),
        keywords=photo_keywords(asset.metadata_json, asset.keywords, asset.texts),
        copyright=photo_copyright(asset.metadata_json, asset.texts),
        film=asset.film,
        latitude=asset.latitude,
        longitude=asset.longitude,
        ai_rating=suggestion.rating if suggestion else None,
        ai_pick=bool(suggestion and suggestion.pick),
        ai_discard=await photo_discard.is_suggested(db, asset),
        rating=rating,
        color_label=color_label,
        picked=picked,
        rejected=rejected,
        metadata_state=metadata_state_out,
        format=asset.format,
        pixel_format=asset.pixel_format,
        pixel_hash=asset.pixel_hash,
        folders=folders.paths if folders else [],
        exported=bool(folders and folders.exported),
        source=asset.source,
        kind=asset.kind,
        keep=bool(asset.keep),
        placeholder=asset.placeholder,
    )


def metadata_cache_path(
    storage: PosixStorage, asset: models.Asset, *, ensure: bool = False
) -> Path | None:
    key = asset.sha256 or (str(asset.id) if asset.id else None)
    if not key:
        return None
    root = storage.derivatives / key
    if ensure:
        root.mkdir(parents=True, exist_ok=True)
    return root / "metadata.json"


def load_metadata_cache(
    storage: PosixStorage, asset: models.Asset
) -> dict[str, Any] | None:
    path = metadata_cache_path(storage, asset)
    if not path or not path.exists():
        return None
    try:
        with path.open("r", encoding="utf-8") as fh:
            payload = json.load(fh)
        if isinstance(payload, dict):
            return payload
    except Exception:
        path.unlink(missing_ok=True)
    return None


def write_metadata_cache(
    storage: PosixStorage, asset: models.Asset, payload: dict[str, Any]
) -> None:
    path = metadata_cache_path(storage, asset, ensure=True)
    if not path:
        return
    try:
        serialized = json.dumps(payload, ensure_ascii=False)
        path.write_text(serialized, encoding="utf-8")
    except Exception:
        logger.warning("metadata_cache_write_failed asset=%s", asset.id, exc_info=True)


#: Earlier versions could note both while a photo was imported, although it is fine.
_FROM_A_RESERVED_NAME = frozenset({"EXIFTOOL_ERROR", "EXIF_PIL_LOAD_FAILED"})


def _without_false_warnings(warnings: list[str]) -> list[str]:
    """For a photo that exiftool has read. One of the two alone may be true."""
    if not _FROM_A_RESERVED_NAME.issubset(warnings):
        return warnings
    return [w for w in warnings if w not in _FROM_A_RESERVED_NAME]


def _drop_false_warnings(asset: models.Asset) -> bool:
    """Whether there were any. exiftool has read the photo if its own tags are there."""
    warnings = warnings_from_text(asset.metadata_warnings)
    right = _without_false_warnings(warnings)
    if len(right) == len(warnings) or not any(
        tag.startswith("ExifTool:") for tag in asset.metadata_json or {}
    ):
        return False
    asset.metadata_warnings = "\n".join(right) or None
    return True


async def ensure_asset_metadata_populated(
    asset: models.Asset,
    db: AsyncSession,
    storage: PosixStorage,
) -> None:
    cache_payload = load_metadata_cache(storage, asset)
    changed = False
    if cache_payload:
        cached_metadata = cache_payload.get("metadata")
        if cached_metadata and not asset.metadata_json:
            asset.metadata_json = cached_metadata
            # Only now: later, a missing date may be the wish of the user.
            asset.taken_at = asset.taken_at or capture_date(cached_metadata)
            index_photo(asset)
            changed = True
        cached_width = cache_payload.get("width")
        cached_height = cache_payload.get("height")
        if isinstance(cached_width, int) and not asset.width:
            asset.width = cached_width
            changed = True
        if isinstance(cached_height, int) and not asset.height:
            asset.height = cached_height
            changed = True
        cached_warnings = cache_payload.get("warnings")
        if isinstance(cached_warnings, list) and not asset.metadata_warnings:
            # Most photos have none. Saving that would make each look at a photo wait
            # for whoever writes to the database.
            if warnings := "\n".join(str(w) for w in cached_warnings if w):
                asset.metadata_warnings = warnings
                changed = True
    if changed:
        await db.commit()
        await db.refresh(asset)

    # Many photos have no capture date, so a missing one is no reason to look again.
    if asset.metadata_json and asset.width and asset.height:
        is_corrected = _drop_false_warnings(asset)
        if is_corrected:
            await db.commit()
            await db.refresh(asset)
        if is_corrected or not cache_payload:
            write_metadata_cache(
                storage,
                asset,
                {
                    "metadata": asset.metadata_json,
                    "width": asset.width,
                    "height": asset.height,
                    "warnings": warnings_from_text(asset.metadata_warnings),
                },
            )
        return

    source_path: Path | None = None
    if asset.storage_uri:
        try:
            candidate = storage.path_from_key(asset.storage_uri)
        except ValueError:
            candidate = None
        except OriginalsUnavailable:
            return
        # While a photo is imported, there may only be an empty file with its name.
        if candidate and has_content(candidate):
            source_path = candidate

    if source_path is None and asset.sha256:
        ext = Path(asset.original_filename or "").suffix
        if not ext and asset.mime:
            if asset.mime == "image/jpeg":
                ext = ".jpg"
            elif asset.mime == "image/png":
                ext = ".png"
            elif asset.mime == "image/heic":
                ext = ".heic"
            else:
                ext = ""
        if ext and not ext.startswith("."):
            ext = f".{ext}"
        if asset.sha256:
            candidate = storage.originals / f"{asset.sha256}{ext or ''}"
            if has_content(candidate):
                source_path = candidate

    if source_path is None or not source_path.exists():
        return

    try:
        with photo_owner.photos_of(asset.user_id):
            taken_at, (width, height), metadata, warnings = await asyncio.to_thread(
                read_exif, source_path
            )
    except Exception:
        logger.exception(
            "ensure_asset_metadata_populated: read_exif failed asset=%s",
            asset.id,
        )
        return

    changed = False
    existing = warnings_from_text(asset.metadata_warnings)

    metadata = keep_description(metadata, asset.metadata_json)
    if metadata and metadata != getattr(asset, "metadata_json", None):
        asset.metadata_json = metadata
        index_photo(asset)
        changed = True

    if taken_at and not asset.taken_at:
        asset.taken_at = taken_at
        changed = True

    if width and not asset.width:
        asset.width = width
        changed = True
    if height and not asset.height:
        asset.height = height
        changed = True

    if metadata:
        existing = [
            w
            for w in _without_false_warnings(existing)
            if w not in {"EXIFTOOL_NOT_INSTALLED", "EXIF_ERROR"}
        ]

    combined = list(existing)
    for warning in warnings:
        if warning and warning not in combined:
            combined.append(warning)

    combined_text = "\n".join(combined) if combined else None
    if (asset.metadata_warnings or None) != combined_text:
        asset.metadata_warnings = combined_text
        changed = True

    if changed:
        await db.commit()
        await db.refresh(asset)
        write_metadata_cache(
            storage,
            asset,
            {
                "metadata": asset.metadata_json,
                "width": asset.width,
                "height": asset.height,
                "warnings": combined,
            },
        )
