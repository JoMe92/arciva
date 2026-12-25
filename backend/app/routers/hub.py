from __future__ import annotations

import asyncio
import calendar
import json
import logging
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from pydantic import ValidationError
from sqlalchemy import ColumnElement, Select, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..constants import VIDEO_FORMATS
from ..db import belongs_to, get_db
from ..security import get_current_user
from ..services import (
    library,
    library_lists,
    originals_archive,
    similar,
    subjects,
    upright,
)
from ..services.broken_photos import is_broken
from ..services.derivatives import derivative_urls
from ..services.folders import (
    count_folders,
    folder_paths,
    in_folder,
    load_folders,
    origin_condition,
)
from ..services.library import as_utc
from ..services.library_lists import in_calendar, in_period
from ..services.pairing import library_pairs, stacks_pairs
from ..services.photo_dates import change_dates
from ..services.film_data import change_film_data, known_film_data
from ..services.photo_texts import change_texts
from ..services.place_changes import change_places
from ..services.photo_index import PHOTO_DATE, search_condition
from ..services.photo_places import area_condition, count_places, map_tiles
from ..services.photo_suggestions import (
    Suggestion,
    load_suggestions,
    pick_condition,
    stars_condition,
)
from ..services.turning import turn_photos
from ..storage import PosixStorage
from ..utils.archive_response import send_archive
from .ai import working_state
from .processing import processing_state
from .projects import load_preview_map

logger = logging.getLogger("arciva.image_hub")

router = APIRouter(prefix="/v1/image-hub", tags=["image-hub"])

MAX_FACETS = 200
#: Longer lists are loaded with `/assets/compact`.
MAX_PAGE = 5000


def _color_label_to_schema(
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


@router.get("/projects", response_model=schemas.ImageHubProjectListResponse)
async def list_hub_projects(
    query: str | None = Query(None),
    sort: str | None = Query("-updated_at"),
    cursor: str | None = Query(None),
    limit: int = Query(100, ge=1, le=200),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubProjectListResponse:
    # Query Projects that have at least one asset linked by this user
    # We join ProjectAsset to check user ownership of the link
    # Group by Project to count assets

    # Base query for aggregation
    # We want: project_id, title, max(added_at), count(asset_id)
    # Filter by user_id in ProjectAsset

    q = (
        select(
            models.Project.id,
            models.Project.title,
            func.max(models.ProjectAsset.added_at).label("last_linked"),
            func.count(models.ProjectAsset.asset_id).label("asset_count"),
        )
        .join(
            models.ProjectAsset,
            models.ProjectAsset.project_id == models.Project.id,
        )
        .where(
            models.ProjectAsset.user_id == current_user.id,
        )
        .group_by(models.Project.id)
    )

    if query:
        term = f"%{query}%"
        q = q.where(models.Project.title.ilike(term))

    # Apply sorting
    # Default is recently updated (linked) first
    q = q.order_by(func.max(models.ProjectAsset.added_at).desc())

    # Pagination relies on offset here since cursor logic for grouped agg
    # is complex
    offset = 0
    if cursor and cursor.isdigit():
        offset = int(cursor)

    paged_q = q.limit(limit + 1).offset(offset)
    result = await db.execute(paged_q)
    rows = result.all()

    projects = []
    has_more = False

    if len(rows) > limit:
        has_more = True
        rows = rows[:limit]

    # The same cover as on the project card.
    covers = await load_preview_map(
        db, [row.id for row in rows], user_id=current_user.id, count=1
    )
    for pid, title, last_linked, count in rows:
        previews = covers.get(pid)
        projects.append(
            schemas.ImageHubProject(
                project_id=pid,
                name=title,
                cover_thumb=previews[0].thumb_url if previews else None,
                asset_count=count,
                updated_at=last_linked,
            )
        )

    next_cursor = str(offset + limit) if has_more else None

    return schemas.ImageHubProjectListResponse(
        projects=projects, next_cursor=next_cursor
    )


def _parse_day(value: str) -> datetime:
    try:
        day = datetime.fromisoformat(value)
        day + timedelta(days=1)  # A period ends on the next day.
        return day
    except (ValueError, OverflowError) as exc:
        raise HTTPException(422, f"invalid date: {value}") from exc


def _uuids(values: list[str] | None, name: str) -> list[UUID]:
    try:
        return [UUID(value) for value in values or []]
    except (TypeError, ValueError, AttributeError) as exc:
        raise HTTPException(422, f"{name} must be a list of ids") from exc


def _listed_ids(data: dict) -> list[UUID] | None:
    ids = data.get("ids")
    return None if ids is None else _uuids(ids, "ids")


_ONLY = {
    "picked": models.MetadataState.picked.is_(True),
    "rejected": models.MetadataState.rejected.is_(True),
    "unrated": func.coalesce(models.MetadataState.rating, 0) == 0,
    "without_project": models.ProjectAsset.id.is_(None),
}


#: Filters that ask for the project of a photo or its rating there.
_LINK_FILTERS = ("ratings", "only", "labels")


def _needs_links(filters: dict) -> bool:
    return any(filters.get(key) for key in _LINK_FILTERS)


def _filter_values(filters: str | None) -> dict:
    try:
        data = json.loads(filters) if filters else {}
    # A number with thousands of digits is a ValueError, deep lists a RecursionError.
    except (ValueError, RecursionError) as exc:
        raise HTTPException(422, "filters must be valid JSON") from exc
    if not isinstance(data, dict):
        raise HTTPException(422, "filters must be a JSON object")
    try:
        schemas.LibraryFilters.model_validate(data)
    except ValidationError as exc:
        name = exc.errors()[0]["loc"][0]
        raise HTTPException(422, f"filters: {name} has a wrong value") from exc
    return data


async def _filter_conditions(
    db: AsyncSession, data: dict, user_id: UUID, project_id: UUID | None
) -> list[ColumnElement[bool]]:
    """Translate the filters of the client into conditions."""
    conditions: list[ColumnElement[bool]] = []
    if search := data.get("search"):
        rows = await db.execute(
            select(models.Project.id, models.Project.title, models.Project.tags).where(
                models.Project.user_id == user_id
            )
        )
        conditions.extend(
            search_condition(
                str(search),
                PHOTO_DATE,
                [tuple(row) for row in rows],
                await folder_paths(db, user_id),
                await subjects.search_words(db, user_id, str(search)),
            )
        )
    if cameras := data.get("cameras"):
        conditions.append(models.Asset.camera.in_(cameras))
    if lenses := data.get("lenses"):
        conditions.append(models.Asset.lens.in_(lenses))
    conditions += subjects.filter_conditions(
        user_id, data.get("things") or [], _uuids(data.get("subjects"), "subjects")
    )

    types = set(data.get("types") or [])
    asset_format = func.upper(models.Asset.format)
    kinds = {
        "RAW": asset_format == "RAW",
        "VIDEO": asset_format.in_(VIDEO_FORMATS),
        # Every other format is shown as JPEG.
        "JPEG": asset_format.not_in({"RAW", *VIDEO_FORMATS}),
    }
    if types and not types.issuperset(kinds):
        conditions.append(or_(*(kinds[t] for t in kinds if t in types)))
    if origin := data.get("origin"):
        if origin not in ("original", "export"):
            raise HTTPException(422, "origin must be original or export")
        conditions.append(origin_condition(origin))

    if ratings := data.get("ratings"):
        conditions.append(stars_condition(user_id, min(ratings), project_id))
    if data.get("aiPicks"):
        conditions.append(await pick_condition(db, user_id))
    if only := data.get("only"):
        if only not in _ONLY:
            raise HTTPException(422, f"only must be one of {', '.join(_ONLY)}")
        conditions.append(_ONLY[only])
    if area := data.get("area"):
        try:
            conditions.append(area_condition(area))
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    # What a search by meaning found.
    if (ids := _listed_ids(data)) is not None:
        conditions.append(models.Asset.id.in_(ids))
    if labels := data.get("labels"):
        matches = models.MetadataState.color_label.in_(labels)
        if "None" in labels:
            matches = or_(matches, models.MetadataState.color_label.is_(None))
        conditions.append(matches)

    date_from, date_to = data.get("dateFrom"), data.get("dateTo")
    if date_from or date_to:
        conditions.append(
            in_period(
                _parse_day(date_from) if date_from else None,
                # The chosen day is included.
                _parse_day(date_to) + timedelta(days=1) if date_to else None,
            )
        )
    return conditions


async def _date_buckets(
    db: AsyncSession, photos: Select, year: int | None, month: int | None
) -> list[schemas.ImageHubDateBucket]:
    """Count photos per year, per month of a year, or per day of a month."""
    level = "day" if month else "month" if year else "year"
    part = func.extract(level, PHOTO_DATE)
    rows = await db.execute(
        photos.with_only_columns(part, func.count(models.Asset.id.distinct()))
        .group_by(part)
        .order_by(part.desc())
    )
    buckets = []
    for value, count in rows:
        value = int(value)
        if level == "year":
            bucket = {"key": str(value), "year": value, "label": str(value)}
        elif level == "month":
            bucket = {
                "key": f"{year}-{value:02d}",
                "year": year,
                "month": value,
                "label": f"{calendar.month_name[value]} {year}",
            }
        else:
            bucket = {
                "key": f"{year}-{month:02d}-{value:02d}",
                "year": year,
                "month": month,
                "day": value,
                "label": datetime(year, month, value).strftime("%b %d, %Y"),
            }
        buckets.append(schemas.ImageHubDateBucket(**bucket, asset_count=count))
    return buckets


async def _load_project_refs(
    db: AsyncSession, asset_ids: list[UUID], user_id: UUID, first: UUID | None
) -> tuple[dict[UUID, list[schemas.HubAssetProjectRef]], dict[UUID, UUID]]:
    """Projects and RAW/JPEG pair per photo.

    The project the user is looking at comes first and decides about the pair.
    """
    rows = await db.execute(
        select(models.ProjectAsset, models.Project, models.MetadataState)
        .join(models.Project, models.Project.id == models.ProjectAsset.project_id)
        .outerjoin(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        .where(
            models.ProjectAsset.asset_id.in_(asset_ids),
            belongs_to(models.ProjectAsset.user_id, user_id),
        )
        .order_by(
            models.ProjectAsset.project_id != first, models.ProjectAsset.added_at.desc()
        )
    )
    refs: dict[UUID, list[schemas.HubAssetProjectRef]] = {}
    pairs: dict[UUID, UUID] = {}
    for link, project, metadata in rows:
        if link.pair_id and (first is None or project.id == first):
            # Both photos of a pair must agree if they are paired in two projects.
            known = pairs.get(link.asset_id, link.pair_id)
            pairs[link.asset_id] = min(known, link.pair_id)
        state = metadata and schemas.MetadataStateOut(
            id=metadata.id,
            link_id=link.id,
            rating=int(metadata.rating or 0),
            color_label=_color_label_to_schema(metadata.color_label),
            project_id=project.id,
            picked=bool(metadata.picked),
            rejected=bool(metadata.rejected),
            rating_basis=metadata.rating_basis,
            edits=metadata.edits,
            source_project_id=metadata.source_project_id,
            created_at=metadata.created_at,
            updated_at=metadata.updated_at,
        )
        refs.setdefault(link.asset_id, []).append(
            schemas.HubAssetProjectRef(
                project_id=project.id,
                title=project.title,
                linked_at=link.added_at,
                metadata_state=state,
            )
        )
    return refs, pairs


def hub_asset(
    asset: models.Asset,
    projects: list[schemas.HubAssetProjectRef],
    pair_id: UUID | None,
    storage: PosixStorage,
    suggestion: Suggestion | None = None,
    exported: bool = False,
) -> schemas.HubAsset:
    asset_format = (asset.format or "").upper()
    state = projects[0].metadata_state if projects else None
    return schemas.HubAsset(
        asset_id=asset.id,
        original_filename=asset.original_filename,
        type=(
            "RAW"
            if asset_format == "RAW"
            else "VIDEO" if asset_format in VIDEO_FORMATS else "JPEG"
        ),
        exported=exported,
        broken=is_broken(asset),
        width=asset.width,
        height=asset.height,
        created_at=asset.created_at,
        taken_at=asset.taken_at,
        **derivative_urls(asset, storage)._asdict(),
        ai_rating=suggestion.rating if suggestion else None,
        ai_pick=bool(suggestion and suggestion.pick),
        rating=state.rating if state else 0,
        label=state.color_label if state else schemas.ColorLabel.NONE,
        projects=projects,
        is_paired=pair_id is not None,
        pair_id=str(pair_id) if pair_id else None,
    )


@router.get("/facets", response_model=schemas.ImageHubFacets)
async def list_hub_facets(
    project_id: UUID | None = Query(None),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubFacets:
    """Cameras, lenses and things in the library or a project, the most frequent
    first."""
    in_project = (
        [
            models.Asset.id.in_(
                select(models.ProjectAsset.asset_id).where(
                    models.ProjectAsset.project_id == project_id,
                    models.ProjectAsset.removed_at.is_(None),
                )
            )
        ]
        if project_id
        else []
    )

    listed = [
        models.Asset.user_id == current_user.id,
        models.Asset.status == models.AssetStatus.READY,
        models.Asset.trashed_at.is_(None),
        *in_project,
    ]

    async def values(column) -> list[schemas.ImageHubFacet]:
        count = func.count()
        rows = await db.execute(
            select(column, count)
            .where(column.is_not(None), *listed)
            .group_by(column)
            .order_by(count.desc(), column)
            .limit(MAX_FACETS)
        )
        return [
            schemas.ImageHubFacet(name=name, asset_count=total) for name, total in rows
        ]

    return schemas.ImageHubFacets(
        cameras=await values(models.Asset.camera),
        lenses=await values(models.Asset.lens),
        things=[
            schemas.ThingFacet(key=group.key, name=group.name, asset_count=total)
            for group, total in await subjects.count_kinds(
                db, select(models.Asset.id).where(*listed)
            )
        ],
    )


@router.get("/folders", response_model=list[schemas.ImageHubFolder])
async def list_hub_folders(
    filters: str | None = Query(None),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[schemas.ImageHubFolder]:
    """The folders photos were imported from, each after the one it is in."""
    data = _filter_values(filters)
    photos = await _matching_photos(
        db, current_user.id, data, None, with_links=_needs_links(data)
    )
    return [
        schemas.ImageHubFolder(**folder._asdict())
        for folder in await count_folders(db, current_user.id, photos)
    ]


async def _matching_photos(
    db: AsyncSession,
    user_id: UUID,
    filters: dict,
    project_id: UUID | None,
    with_links: bool,
) -> Select:
    """With links, a photo in several projects has several rows."""
    photos = select(models.Asset.id).where(
        models.Asset.status == models.AssetStatus.READY,
        models.Asset.user_id == user_id,
        *await _filter_conditions(db, filters, user_id, project_id),
    )
    if with_links:
        # Photos without a project belong to the library too, hence the outer joins.
        photos = photos.outerjoin(
            models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id
        ).outerjoin(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
    if project_id:
        photos = photos.where(models.ProjectAsset.project_id == project_id)
    return photos


@router.post("/assets:turn", response_model=list[schemas.TurnedPhoto])
async def turn_library_photos(
    body: schemas.PhotosTurn,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[schemas.TurnedPhoto]:
    """Turn photos in all projects. The answer lacks those that cannot be turned."""
    turned = await turn_photos(
        db, body.asset_ids, body.quarters, user_id=current_user.id
    )
    storage = PosixStorage.from_env()
    assets = await db.scalars(select(models.Asset).where(models.Asset.id.in_(turned)))
    return [
        schemas.TurnedPhoto(
            asset_id=asset.id,
            width=asset.width,
            height=asset.height,
            **derivative_urls(asset, storage)._asdict(),
        )
        for asset in assets
    ]


@router.post("/assets:find-turns", response_model=list[schemas.PhotoToTurn])
async def find_library_turns(
    body: schemas.PhotosToCheck,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[schemas.PhotoToTurn]:
    """Say which photos are not upright. Nothing is changed."""
    if not upright.is_available():
        raise HTTPException(503, "The model that finds the top of a photo is missing.")
    turns = await upright.find_turns(db, body.asset_ids, user_id=current_user.id)
    return [
        schemas.PhotoToTurn(asset_id=asset_id, quarters=quarters)
        for asset_id, quarters in turns.items()
    ]


@router.post("/assets:date", response_model=list[schemas.PhotoDate])
async def change_photo_dates(
    body: schemas.PhotoDatesChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[schemas.PhotoDate]:
    """Correct capture dates. The answer has the photos that were changed."""
    return await change_dates(db, body, user_id=current_user.id)


@router.post("/assets:texts", response_model=list[schemas.PhotoTextsChanged])
async def change_photo_texts(
    body: schemas.PhotoTextsChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[schemas.PhotoTextsChanged]:
    """Change title, caption, keywords and copyright. The answer has the photos that
    were changed."""
    return await change_texts(db, body, user_id=current_user.id)


@router.post("/assets:film", response_model=list[schemas.FilmDataChanged])
async def change_photo_film_data(
    body: schemas.FilmDataChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[schemas.FilmDataChanged]:
    """Change what is known about photos on film, such as the camera. The answer has
    the photos that were changed."""
    return await change_film_data(db, body, user_id=current_user.id)


@router.get("/film-data", response_model=dict[str, list[str]])
async def list_film_data(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> dict[str, list[str]]:
    """What the user entered for other photos, the most frequent first."""
    return await known_film_data(db, user_id=current_user.id)


@router.post("/assets:place", response_model=list[schemas.PhotoPlaceChanged])
async def change_photo_places(
    body: schemas.PhotoPlacesChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[schemas.PhotoPlaceChanged]:
    """Change where photos were taken. The answer has the photos that were changed."""
    return await change_places(db, body, user_id=current_user.id)


@router.get("/matches", response_model=list[UUID])
async def list_hub_matches(
    project_id: UUID,
    filters: str | None = Query(None),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> list[UUID]:
    """The photos of a project that match, for lists that are loaded already."""
    photos = await _matching_photos(
        db, current_user.id, _filter_values(filters), project_id, with_links=True
    )
    return list(await db.scalars(photos.distinct()))


@router.get("/changes", response_model=schemas.ImageHubChanges)
async def list_hub_changes(
    since: datetime | None = Query(
        None, description="`until` of the last answer. Without it, no photo is named"
    ),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubChanges:
    """Photos that are new, changed or deleted, for lists that are loaded already."""
    changes = await library.find_changes(
        db, user_id=current_user.id, since=as_utc(since)
    )
    if changes.ids and await stacks_pairs(db, current_user.id):
        # A photo looks different as well once its other file has arrived.
        partners = await library_pairs(db, current_user.id, changes.ids)
        changes = changes._replace(ids=list({*changes.ids, *partners}))
    # Open pages need all of this every few seconds. Together it is one request.
    return schemas.ImageHubChanges(
        **changes._asdict(),
        import_state=await processing_state(db, current_user),
        ai=await working_state(db, current_user),
    )


class _Source:
    """What a list of the library shows. Both ways to load it ask in the same way."""

    def __init__(
        self,
        mode: Literal["all", "project", "date", "folder"] = Query("project"),
        project_id: UUID | None = Query(None),
        year: int | None = Query(None, ge=1, le=9998),
        month: int | None = Query(None, ge=1, le=12),
        day: int | None = Query(None, ge=1, le=31),
        folder: str | None = Query(None, description="With the folders below it"),
        filters: str | None = Query(None),
        cursor: str | None = Query(None, description="`next_cursor` of the last page"),
    ) -> None:
        self.mode, self.project_id = mode, project_id
        self.year, self.month, self.day = year, month, day
        self.folder = folder
        self.filters = _filter_values(filters)
        self.offset = int(cursor) if cursor and cursor.isdigit() else 0
        # Joining them takes most of the time in a large library.
        self.with_links = bool(
            project_id or mode == "project" or _needs_links(self.filters)
        )

    async def photos(self, db: AsyncSession, user_id: UUID) -> Select:
        photos = await _matching_photos(
            db, user_id, self.filters, self.project_id, with_links=self.with_links
        )
        if self.folder:
            photos = photos.where(in_folder(user_id, self.folder))
        return photos.where(*in_calendar(self.year, self.month, self.day))

    @property
    def is_whole_library(self) -> bool:
        return not (self.with_links or self.folder or self.filters or self.year) and (
            self.month is None and self.day is None
        )

    def sorted(self, photos: Select, *first: ColumnElement) -> Select:
        """The newest photos first, unless something else comes before that. A photo in
        several projects is listed once."""
        order = models.ProjectAsset.added_at if self.mode == "project" else PHOTO_DATE
        if self.with_links:
            order = func.max(order)
            photos = photos.group_by(models.Asset.id)
        return photos.order_by(*first, order.desc(), models.Asset.id)


@router.get("/assets/compact", response_model=schemas.CompactPhotoList)
async def list_compact_assets(
    source: _Source = Depends(),
    member_of: UUID | None = Query(
        None, description="A project. The answer says which photos are in it"
    ),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> Response:
    """All photos of a list from `cursor` on, in the order of `/assets`. For lists that
    are too long to load every detail; `/assets` with ids has those."""
    photos = await source.photos(db, current_user.id)
    compact = await library_lists.compact_list(
        db,
        source.sorted(photos),
        user_id=current_user.id,
        offset=source.offset,
        project_id=source.project_id,
        member_of=member_of,
    )
    # Checking megabytes of text again would take longer than everything else.
    return Response(compact.model_dump_json(), media_type="application/json")


@router.get("/assets", response_model=schemas.ImageHubAssetsPage)
async def list_hub_assets(
    source: _Source = Depends(),
    limit: int = Query(100, ge=0, le=MAX_PAGE),
    best_first: bool = Query(False, description="By the score of the AI"),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubAssetsPage | Response:
    data, project_id = source.filters, source.project_id
    photos = await source.photos(db, current_user.id)
    listed_ids = _listed_ids(data)
    page = {"limit": limit, "offset": source.offset}
    if source.is_whole_library and not best_first:
        found = await library_lists.newest_page(db, photos, **page)
    else:
        first: list[ColumnElement] = []
        if listed_ids:
            # The best results of a search come first.
            places = {id_: number for number, id_ in enumerate(listed_ids)}
            first = [case(places, value=models.Asset.id)]
        elif best_first:
            score = (
                select(models.PhotoAnalysis.score)
                .where(models.PhotoAnalysis.asset_id == models.Asset.id)
                .scalar_subquery()
            )
            first = [score.desc().nulls_last()]
        found = await library_lists.sorted_page(
            db, source.sorted(photos, *first), **page
        )
    asset_ids, total = found

    end = source.offset + len(asset_ids)
    rest = {
        "total": total,
        "next_cursor": str(end) if asset_ids and end < total else None,
        "buckets": (
            await _date_buckets(db, photos, source.year, source.month)
            if source.mode == "date" and not source.day
            else []
        ),
    }
    if db.bind.dialect.name == "sqlite":
        listed = await library.library_json(
            db, asset_ids, user_id=current_user.id, first=project_id
        )
        page_start = schemas.ImageHubAssetsPage(assets=[], **rest).model_dump_json()
        body = page_start.encode().replace(b"[]", listed, 1)
        return Response(body, media_type="application/json")

    assets: list[schemas.HubAsset] = []
    if asset_ids:
        refs, pairs = await _load_project_refs(
            db, asset_ids, current_user.id, project_id
        )
        if not await stacks_pairs(db, current_user.id):
            pairs = {}
        elif not project_id:
            pairs = {**await library_pairs(db, current_user.id, asset_ids), **pairs}
        rows = await db.execute(
            select(models.Asset).where(models.Asset.id.in_(asset_ids))
        )
        by_id = {asset.id: asset for asset in rows.scalars()}
        storage = PosixStorage.from_env()
        suggestions = await load_suggestions(db, current_user.id, asset_ids)
        folders = await load_folders(db, asset_ids)
        assets = [
            hub_asset(
                by_id[asset_id],
                refs.get(asset_id, []),
                pairs.get(asset_id),
                storage,
                suggestions.get(asset_id),
                asset_id in folders and folders[asset_id].exported,
            )
            for asset_id in asset_ids
        ]

    return schemas.ImageHubAssetsPage(assets=assets, **rest)


@router.get("/places", response_model=schemas.PhotoPlaces)
async def list_photo_places(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.PhotoPlaces:
    """Where the photos of the library were taken, with the number of photos."""
    points = await db.execute(
        select(models.Asset.latitude, models.Asset.longitude).where(
            models.Asset.user_id == current_user.id,
            models.Asset.status == models.AssetStatus.READY,
            models.Asset.trashed_at.is_(None),
            models.Asset.latitude.is_not(None),
        )
    )
    return schemas.PhotoPlaces(
        places=count_places(tuple(point) for point in points), tiles=map_tiles()
    )


@router.get("/similar", response_model=schemas.SimilarPhotos)
async def list_similar_photos(
    limit: int = Query(30, ge=1, le=100),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.SimilarPhotos:
    """Groups of photos in the library that show nearly the same, the newest first."""
    storage = PosixStorage.from_env()
    groups = await similar.find_similar(db, current_user.id, storage)
    shown = groups[:limit]
    ids = [shot.photo.id for group in shown for shot in group.shots]
    refs, _ = await _load_project_refs(db, ids, current_user.id, None)
    rows = await db.scalars(select(models.Asset).where(models.Asset.id.in_(ids)))
    assets = {asset.id: asset for asset in rows}
    return schemas.SimilarPhotos(
        total=len(groups),
        groups=[
            schemas.SimilarPhotosGroup(
                best_asset_id=group.best.photo.id,
                shots=[
                    schemas.SimilarShot(
                        asset=hub_asset(
                            assets[shot.photo.id],
                            refs.get(shot.photo.id, []),
                            None,
                            storage,
                        ),
                        asset_ids=shot.asset_ids,
                    )
                    for shot in group.shots
                ],
            )
            for group in shown
        ],
    )


@router.get("/asset-status", response_model=schemas.ImageHubAssetStatus)
async def get_asset_status(
    asset_id: UUID,
    current_project_id: UUID | None = None,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubAssetStatus:
    # Check which projects contain this asset
    result = await db.execute(
        select(models.ProjectAsset.project_id)
        .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
        .where(
            models.Asset.id == asset_id,
            models.ProjectAsset.user_id == current_user.id,
        )
    )
    project_ids = result.scalars().all()
    project_ids_str = [str(pid) for pid in project_ids]

    already_linked = (
        str(current_project_id) in project_ids_str if current_project_id else False
    )
    other = [pid for pid in project_ids_str if pid != str(current_project_id)]

    return schemas.ImageHubAssetStatus(
        already_linked=already_linked, other_projects=other
    )


@router.get("/originals", response_model=schemas.OriginalsSize)
async def get_originals_size(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.OriginalsSize:
    photos, size = await originals_archive.measure_originals(db, current_user.id)
    return schemas.OriginalsSize(photos=photos, bytes=size)


@router.get("/originals.zip")
async def download_originals(
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
    range_header: str | None = Header(None, alias="Range"),
    if_range: str | None = Header(None),
) -> StreamingResponse:
    originals = await originals_archive.list_originals(db, current_user.id)
    # The download can take hours; it needs no connection to the database.
    await db.close()

    def prepare() -> tuple[originals_archive.Archive, str] | None:
        members = originals_archive.find_members(originals, PosixStorage.from_env())
        if not members:
            return None
        archive = originals_archive.Archive(members)
        return archive, archive.etag

    prepared = await asyncio.to_thread(prepare)
    if not prepared:
        raise HTTPException(404, "There are no photos yet.")
    archive, etag = prepared
    filename = f"photos-{datetime.now():%Y-%m-%d}.zip"
    return send_archive(archive, etag, filename, range_header, if_range)
