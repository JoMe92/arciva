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
from ..db import get_db
from ..security import get_current_user
from ..services import (
    ai_consent,
    client_feedback,
    library,
    library_lists,
    library_windows,
    originals_archive,
    similar,
    subjects,
    upright,
)
from ..services.assets import PhotoOrder, by_bytes
from ..services.derivatives import derivative_urls
from ..services.folders import (
    count_folders,
    folder_paths,
    in_folder,
    origin_condition,
)
from ..services.library_lists import in_calendar, in_period
from ..services.pairing import library_pairs, stacks_pairs
from ..services.photo_dates import change_dates
from ..services.film_data import change_film_data, known_film_data
from ..services.photo_texts import change_texts
from ..services.place_changes import change_places
from ..services.photo_index import PHOTO_DATE, search_condition
from ..services import photo_discard
from ..services.photo_places import area_condition, count_places, map_tiles
from ..services.photo_source import source_condition
from ..services.photo_suggestions import (
    pick_condition,
    stars_condition,
)
from ..services.project_counts import project_page
from ..services.turning import turn_photos
from ..sql import one_of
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


@router.get("/projects", response_model=schemas.ImageHubProjectListResponse)
async def list_hub_projects(
    query: str | None = Query(None),
    sort: str | None = Query("-updated_at"),
    cursor: int = Query(0, ge=0, le=schemas.MAX_ROWS),
    limit: int = Query(100, ge=1, le=200),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubProjectListResponse:
    page = project_page(current_user.id, query, cursor, limit)
    rows = (await db.execute(page)).all()

    projects = []
    has_more = bool(rows) and rows[0].has_more

    # The same cover as on the project card.
    covers = await load_preview_map(
        db, [row.id for row in rows], user_id=current_user.id, count=1
    )
    for pid, title, last_linked, count, _ in rows:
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

    next_cursor = str(cursor + limit) if has_more else None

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
        validated = schemas.LibraryFilters.model_validate(data)
    except ValidationError as exc:
        name = exc.errors()[0]["loc"][0]
        raise HTTPException(422, f"filters: {name} has a wrong value") from exc
    if validated.feedback:
        data["feedback"] = validated.feedback
    return data


async def _feedback_conditions(
    db: AsyncSession, user_id: UUID, feedback: schemas.LibraryFeedback
) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = []
    if feedback.project:
        if not await db.scalar(
            select(models.Project.id).where(
                models.Project.user_id == user_id,
                models.Project.id == feedback.project,
            )
        ):
            raise HTTPException(404, "Project no longer available. Change the filter.")
        # A saved comparison keeps its own project even in another project's list.
        rated = (
            select(models.ProjectAsset.asset_id)
            .join(
                models.MetadataState,
                models.MetadataState.link_id == models.ProjectAsset.id,
            )
            .where(
                models.ProjectAsset.user_id == user_id,
                models.ProjectAsset.project_id == feedback.project,
                models.ProjectAsset.removed_at.is_(None),
                models.MetadataState.rating == feedback.mine,
            )
        )
        conditions.append(models.Asset.id.in_(rated))
    if feedback.has_client_criteria:
        matched = await client_feedback.matching_assets(db, user_id, feedback)
        conditions.append(one_of(models.Asset.id, matched))
    return conditions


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
                readable=(
                    await ai_consent.may_describe(db, user_id)
                    if data.get("reader") == "assistant"
                    else ()
                ),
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
    if source := data.get("source"):
        conditions.append(source_condition(source))

    if feedback := data.get("feedback"):
        conditions.extend(await _feedback_conditions(db, user_id, feedback))
    if ratings := data.get("ratings"):
        if data.get("ratedBy") == "user":
            rating = func.coalesce(models.MetadataState.rating, 0)
            conditions.append(rating >= min(ratings))
        else:
            conditions.append(stars_condition(user_id, min(ratings), project_id))
    if data.get("aiPicks"):
        conditions.append(await pick_condition(db, user_id))
    if data.get("aiDiscards"):
        conditions.append(await photo_discard.suggested(db, user_id))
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


@router.get("/facets", response_model=schemas.ImageHubFacets)
async def list_hub_facets(
    project_id: UUID | None = Query(None),
    source: schemas.SourceFilter | None = Query(None),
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
        *([source_condition(source)] if source else []),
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
    since: schemas.Moment | None = Query(
        None, description="`until` of the last answer. Without it, no photo is named"
    ),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ImageHubChanges:
    """Photos that are new, changed or deleted, for lists that are loaded already."""
    changes = await library.find_changes(db, user_id=current_user.id, since=since)
    revision = None
    if changes.ids and await stacks_pairs(db, current_user.id):
        # A photo looks different as well once its other file has arrived.
        partners = await library_pairs(db, current_user.id, changes.ids)
        changes = changes._replace(ids=list({*changes.ids, *partners}))
    elif changes.ids:
        revision = await library_windows.revision(db, current_user.id)
    # Open pages need all of this every few seconds. Together it is one request.
    return schemas.ImageHubChanges(
        **changes._asdict(),
        window_revision=revision,
        import_state=await processing_state(
            db, current_user, waiting=changes.processing
        ),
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
        cursor: int = Query(
            0,
            ge=0,
            le=schemas.MAX_ROWS,
            description="`next_cursor` of the last page",
        ),
        sort: PhotoOrder | None = Query(
            None,
            description="Without it, a project has the last added photos first, and"
            " everything else the newest",
        ),
    ) -> None:
        self.mode, self.project_id = mode, project_id
        self.year, self.month, self.day = year, month, day
        self.folder = folder
        self.filters = _filter_values(filters)
        feedback = self.filters.get("feedback")
        self.display_project = (feedback and feedback.project) or project_id
        self.offset = cursor
        default = "added" if mode == "project" else "newest"
        self.order: PhotoOrder = sort or default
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
    def is_read_by_date(self) -> bool:
        """The whole library, or all of it with or without phone photos, the newest
        first. The indexes have no other order."""
        others = any(name != "source" for name in self.filters)
        dated = self.year or self.month or self.day
        narrowed = self.with_links or self.folder or others or dated
        return self.order == "newest" and not narrowed

    @property
    def can_jump(self) -> bool:
        return (
            self.mode == "all"
            and self.is_read_by_date
            and not self.filters
            and not self.offset
        )

    def _order(self) -> tuple[ColumnElement, bool]:
        """What the photos are sorted by, and whether the highest value comes first."""
        if self.order == "name":
            return by_bytes(func.lower(models.Asset.original_filename)), False
        if self.order == "added":
            if self.mode == "project":
                return models.ProjectAsset.added_at, True
            return models.Asset.created_at, True
        return PHOTO_DATE, self.order == "newest"

    def sorted(self, photos: Select, *first: ColumnElement) -> Select:
        """In the chosen order, unless something else comes before that. A photo in
        several projects is listed once."""
        order, highest_first = self._order()
        if self.with_links:
            order = func.max(order)
            photos = photos.group_by(models.Asset.id)
        order = order.desc() if highest_first else order.asc()
        if self.with_links:
            # Photos without a project have no date in one.
            order = order.nulls_last()
        return photos.order_by(*first, order, models.Asset.id)


@router.get("/assets/window", response_model=schemas.LibraryWindow)
async def jump_to_photos(
    revision: str = Query(..., min_length=32, max_length=32),
    at: int = Query(0, ge=0, le=schemas.MAX_ROWS),
    limit: int = Query(128, ge=1, le=256),
    overview: bool = Query(False),
    around: UUID | None = Query(None),
    source: _Source = Depends(),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> Response:
    """A range starting at a zero-based position, or centred on a photo."""
    if not source.can_jump or (at and around):
        raise HTTPException(422, "Choose one position in the unfiltered library.")
    body = await library_windows.window(
        db,
        await source.photos(db, current_user.id),
        user_id=current_user.id,
        expected=revision,
        at=at,
        limit=limit,
        overview=overview,
        around=around,
    )
    return Response(body, media_type="application/json")


@router.get("/assets/compact", response_model=schemas.CompactPhotoList)
async def list_compact_assets(
    revision: str | None = Query(None),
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
    if revision is not None:
        if not source.can_jump or member_of:
            raise HTTPException(422, "Choose the whole unfiltered library.")
        await library_windows.check(db, current_user.id, revision)
    compact = await library_lists.compact_list(
        db,
        source.sorted(photos),
        user_id=current_user.id,
        offset=source.offset,
        project_id=source.display_project,
        member_of=member_of,
    )
    if revision is not None:
        await library_windows.check(db, current_user.id, revision)
    # Checking megabytes of text again would take longer than everything else.
    return Response(compact.model_dump_json(), media_type="application/json")


@router.get("/assets", response_model=schemas.ImageHubAssetsPage)
async def list_hub_assets(
    source: _Source = Depends(),
    limit: int = Query(100, ge=0, le=MAX_PAGE),
    best_first: bool = Query(False, description="By the score of the AI"),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> Response:
    data = source.filters
    photos = await source.photos(db, current_user.id)
    listed_ids = _listed_ids(data)
    page = {"limit": limit, "offset": source.offset}
    revision = (
        await library_windows.revision(db, current_user.id)
        if source.can_jump and limit and not best_first
        else None
    )
    if source.is_read_by_date and not best_first:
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
    listed = await library.library_json(
        db, asset_ids, user_id=current_user.id, first=source.display_project
    )
    if (
        revision
        and total >= library_windows.MIN_PHOTOS
        and end < total
        and not await stacks_pairs(db, current_user.id)
        and revision == await library_windows.revision(db, current_user.id)
    ):
        rest["window_revision"] = revision
    page_start = schemas.ImageHubAssetsPage(assets=[], **rest).model_dump_json()
    body = page_start.encode().replace(b"[]", listed, 1)
    return Response(body, media_type="application/json")


@router.get("/places", response_model=schemas.PhotoPlaces)
async def list_photo_places(
    source: schemas.SourceFilter | None = Query(None),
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
            *([source_condition(source)] if source else []),
        )
    )
    return schemas.PhotoPlaces(
        places=count_places(tuple(point) for point in points), tiles=map_tiles()
    )


@router.get("/similar", response_model=schemas.SimilarPhotos)
async def list_similar_photos(
    limit: int = Query(30, ge=1, le=1000),
    source: schemas.SourceFilter | None = Query(None),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.SimilarPhotos:
    """Groups of photos in the library that show nearly the same, the newest first.

    The worker compares the photos, so this only reads what it has found so far.
    """
    storage = PosixStorage.from_env()
    groups = await similar.find_similar(db, current_user.id, source)
    progress = await similar.progress(db, current_user.id)
    shown = groups[:limit]
    ids = [shot.photo.id for group in shown for shot in group.shots]
    refs = await library.project_refs(db, ids, current_user.id)
    rows = await db.scalars(select(models.Asset).where(models.Asset.id.in_(ids)))
    assets = {asset.id: asset for asset in rows}
    return schemas.SimilarPhotos(
        total=len(groups),
        photos=progress.photos,
        compared=progress.compared,
        groups=[
            schemas.SimilarPhotosGroup(
                best_asset_id=group.best.photo.id,
                shots=[
                    schemas.SimilarShot(
                        asset=library.hub_asset(
                            assets[shot.photo.id], storage, refs.get(shot.photo.id, [])
                        ),
                        asset_ids=shot.asset_ids,
                    )
                    for shot in group.shots
                ],
            )
            for group in shown
        ],
    )


@router.post("/similar/keep", status_code=204)
async def keep_similar_photos(
    body: schemas.KeepSimilar,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> None:
    """Hides a group whose photos all stay, or brings it back."""
    await similar.keep_all(db, current_user.id, body.asset_ids, body.kept)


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
