from __future__ import annotations

import asyncio
import logging
import os
from datetime import datetime, timedelta
from typing import Callable, Dict, Iterable, List, NamedTuple, Sequence, Tuple, TypeVar
from uuid import UUID, uuid4
from weakref import WeakValueDictionary

from sqlalchemy import (
    ColumnElement,
    String,
    and_,
    func,
    literal_column,
    or_,
    select,
    update,
)
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import JPEG_EXTENSIONS, RAW_EXTENSIONS
from ..sql import SHOT_ENDS, SHOT_MARK, as_stored, file_name, moved, stem_of
from .app_settings import get_app_setting, set_app_setting
from .folders import origin_condition, shot_folders
from .metadata_states import has_rating

logger = logging.getLogger("arciva.pairing")

_T = TypeVar("_T")

#: Setting that is there once all projects of an earlier version have their pairs.
PAIRS_MATCHED = "project_pairs_matched"
#: The same for the files of a Pixel, which have different names.
PIXEL_MATCHED = "pixel_pairs_matched"
_WITH_REMOVED = {"include_deleted": True}
_ATTEMPTS = 3


def _same_name(stem: str) -> str:
    """Without what a Pixel adds to the two files of a shot, as in `sql.stem_of`."""
    lower = stem.lower()
    mark = lower.find(SHOT_MARK)
    # Not every small letter has as many characters as its capital one.
    if mark > 0 and lower.endswith(SHOT_ENDS) and len(lower) == len(stem):
        return stem[:mark]
    return stem


def _split(filename: str | None) -> tuple[str | None, str | None]:
    """The name of the shot without folder and extension, and whether it is a JPEG or a
    RAW file."""
    stem, extension = os.path.splitext(os.path.basename(filename or ""))
    extension = extension.lower()
    kind = None
    if extension in JPEG_EXTENSIONS:
        kind = "jpeg"
    elif extension in RAW_EXTENSIONS:
        kind = "raw"
    return _same_name(stem.strip()) or None, kind


#: Both files of one shot note the same time, some RAW files with fractions of a second.
_SAME_SHOT = timedelta(seconds=1)


#: Comes after everything that a file extension begins with.
_AFTER_EXTENSIONS = "~"


def _own_name(filename: str | None) -> str:
    """Of the file, also with what a Pixel adds."""
    stem = os.path.splitext(os.path.basename(filename or ""))[0]
    return stem.strip().lower()


def _one_each(jpegs: Sequence[_T], raws: Sequence[_T], name: Callable[[_T], str]):
    """The JPEG and the RAW file that are a pair, or None. Files with exactly the same name
    come first: next to them, the one that a Pixel names in another way is one more copy.
    """
    if len(jpegs) == len(raws) == 1:
        return jpegs[0], raws[0]
    same = [(one, raw) for one in jpegs for raw in raws if name(one) == name(raw)]
    return same[0] if len(same) == 1 else None


def is_raw(asset: models.Asset) -> bool:
    return _split(asset.original_filename)[1] == "raw"


def same_name(
    asset: type[models.Asset], other: type[models.Asset]
) -> ColumnElement[bool]:
    """Other files of the account with this name and any extension."""
    name = stem_of(asset.original_filename)
    return and_(
        other.user_id == asset.user_id,
        # The index of the names leads to the few files that can be meant.
        name != "",
        file_name(other.original_filename) >= name,
        file_name(other.original_filename) < name + _AFTER_EXTENSIONS,
        stem_of(other.original_filename) == name,
        other.id != asset.id,
    )


def same_shot(
    asset: type[models.Asset], other: type[models.Asset]
) -> ColumnElement[bool]:
    """The other files of a shot, as `find_files_of_shot` finds them."""
    seconds = int(_SAME_SHOT.total_seconds())
    return and_(
        same_name(asset, other),
        other.taken_at.between(
            moved(asset.taken_at, -seconds), moved(asset.taken_at, seconds)
        ),
    )


async def find_same_shot(
    db: AsyncSession, asset: models.Asset, *conditions: ColumnElement[bool]
) -> list[models.Asset]:
    """All JPEG and RAW files with this name and capture time, also those in the trash
    and this one."""
    if not _split(asset.original_filename)[1]:
        return []
    return [
        photo
        for photo in await find_files_of_shot(db, asset, *conditions)
        if _split(photo.original_filename)[1]
    ]


async def find_files_of_shot(
    db: AsyncSession, asset: models.Asset, *conditions: ColumnElement[bool]
) -> list[models.Asset]:
    """The same with files of every format, such as the HEIC file next to a DNG."""
    name = _split(asset.original_filename)[0]
    if not name or not asset.taken_at:
        return []
    # SQLite only knows the lower case of ASCII. Without the name, this reads every photo.
    if name.isascii() and len(name) < models.FILE_NAME_LENGTH:
        start = f"{name.lower()}."
        file = file_name(models.Asset.original_filename)
        conditions += (file >= start, file < start + _AFTER_EXTENSIONS)
    photos = await db.scalars(
        select(models.Asset).where(
            models.Asset.user_id == asset.user_id,
            models.Asset.taken_at.between(
                asset.taken_at - _SAME_SHOT, asset.taken_at + _SAME_SHOT
            ),
            *conditions,
        ),
        execution_options=_WITH_REMOVED,
    )
    return [
        photo
        for photo in photos
        if (_split(photo.original_filename)[0] or "").lower() == name.lower()
    ]


async def find_partner(db: AsyncSession, asset: models.Asset) -> models.Asset | None:
    """The RAW file of a JPEG or the other way round, in a project or not.

    Cameras use names again, so the capture time has to be the same, too. As in a
    project, there is no pair if several files fit.
    """
    photos = await find_same_shot(
        db,
        asset,
        models.Asset.trashed_at.is_(None),
        models.Asset.status == models.AssetStatus.READY,
        # An exported JPEG can look quite different from its original.
        origin_condition("original"),
    )
    shot: dict[str, list[models.Asset]] = {"jpeg": [], "raw": []}
    for photo in photos:
        shot["raw" if is_raw(photo) else "jpeg"].append(photo)
    files = _one_each(
        shot["jpeg"], shot["raw"], lambda photo: _own_name(photo.original_filename)
    )
    if not files:
        return None
    pair = {photo.id: photo for photo in files}
    # An export is no part of the pair of its original.
    return None if pair.pop(asset.id, None) is None else pair.popitem()[1]


class _Link(NamedTuple):
    id: UUID
    pair_id: UUID | None


class _Photo(NamedTuple):
    id: UUID
    original_filename: str


# A project can have thousands of photos, so ids stay text until they are needed.
_COLUMNS = (
    as_stored(models.ProjectAsset.id).label("link_id"),
    as_stored(models.ProjectAsset.pair_id).label("pair_id"),
    as_stored(models.Asset.id).label("photo_id"),
    models.Asset.original_filename,
)


def _key(user_id: UUID) -> str:
    return f"stack_pairs:{user_id}"


async def stacks_pairs(db: AsyncSession, user_id: UUID) -> bool:
    """Whether the user wants to see RAW and JPEG of a shot as one photo."""
    chosen = await get_app_setting(db, _key(user_id))
    if chosen is not None:
        return bool(chosen["enabled"])
    # Earlier versions had a setting in each project.
    in_project = await db.scalar(
        select(models.Project.id)
        .where(
            models.Project.user_id == user_id,
            models.Project.stack_pairs_enabled.is_(True),
        )
        .limit(1)
    )
    return in_project is not None


async def set_stacks_pairs(db: AsyncSession, user_id: UUID, enabled: bool) -> None:
    await set_app_setting(db, _key(user_id), {"enabled": enabled})


async def library_pairs(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID] | None = None
) -> dict[UUID, UUID]:
    """The pair of each photo that has its other file in the library. Without ids, of
    all photos.

    Cameras use the same names again, so the capture time must be the same as well.
    """
    asset = models.Asset
    in_project = select(models.ProjectAsset.asset_id).where(
        models.ProjectAsset.user_id == user_id,
        models.ProjectAsset.pair_id.is_not(None),
    )
    times = select(asset.taken_at).where(asset.taken_at.is_not(None))
    if asset_ids is not None:
        times = times.where(asset.id.in_(asset_ids))
    else:
        # Most photos have a time of their own, so their names are not read.
        times = (
            times.where(
                asset.user_id == user_id, asset.status == models.AssetStatus.READY
            )
            .group_by(asset.taken_at)
            .having(func.count() > 1)
        )
    rows = await db.execute(
        select(asset.id, asset.original_filename, asset.taken_at).where(
            asset.user_id == user_id,
            asset.status == models.AssetStatus.READY,
            asset.taken_at.in_(times),
            # An exported JPEG has the name and the time of its original.
            origin_condition("original"),
            # Their pair is known, and must stay the same for both files.
            asset.id.not_in(in_project),
        )
    )
    shots: dict[tuple[str, datetime], dict[str, list[tuple[UUID, str]]]] = {}
    for asset_id, filename, taken_at in rows:
        name, kind = _split(filename)
        if name and kind:
            shot = shots.setdefault((name.lower(), taken_at), {"jpeg": [], "raw": []})
            shot[kind].append((asset_id, _own_name(filename)))
    pairs: dict[UUID, UUID] = {}
    for shot in shots.values():
        if files := _one_each(shot["jpeg"], shot["raw"], lambda file: file[1]):
            (jpeg, _), (raw, _) = files
            pairs[raw] = pairs[jpeg] = raw
    return pairs


async def _set_pairs(db: AsyncSession, pairs: Dict[UUID, UUID | None]) -> None:
    if pairs:
        await db.execute(
            update(models.ProjectAsset),
            [{"id": link_id, "pair_id": pair_id} for link_id, pair_id in pairs.items()],
        )


async def _share_ratings(db: AsyncSession, pairs: List[Tuple[_Link, _Link]]) -> None:
    """Both photos of a pair have the same rating.

    The RAW file often arrives after its JPEG, which may be rated by then.
    """
    if not pairs:
        return
    known: Dict[UUID, models.MetadataState] = {}
    ids = [link.id for pair in pairs for link in pair]
    # SQLite limits the number of values in one statement.
    for start in range(0, len(ids), 500):
        states = await db.scalars(
            select(models.MetadataState).where(
                models.MetadataState.link_id.in_(ids[start : start + 500])
            )
        )
        known.update((state.link_id, state) for state in states)
    for pair in pairs:
        rated = [
            state
            for link in pair
            if (state := known.get(link.id)) and has_rating(state)
        ]
        if len(rated) != 1:
            continue
        for link in pair:
            if link.id == rated[0].link_id:
                continue
            state = known.get(link.id)
            if state is None:
                state = models.MetadataState(link_id=link.id)
                db.add(state)
            for name in ("rating", "color_label", "picked", "rejected"):
                setattr(state, name, getattr(rated[0], name))
            # Last, as the values above set it to now. A change of a device from before
            # now would else reach only one of the two.
            state.marked_at = rated[0].marked_at or rated[0].updated_at


#: With more names, all photos of the project are compared at once.
_MOST_NAMES = 200
#: SQLite limits the number of values in one statement.
_BATCH = 500
#: Two changes that find the same new pair would both add it.
_syncing: WeakValueDictionary[UUID, asyncio.Lock] = WeakValueDictionary()


class Changed(NamedTuple):
    """Photos of a project whose pairs may be other ones now."""

    project_id: UUID
    user_id: UUID
    asset_ids: set[UUID]
    names: set[str]


async def places_of(
    db: AsyncSession, asset_ids: Iterable[UUID], project_id: UUID | None = None
) -> list[Changed]:
    """Where the photos are, to match them after they are deleted. Without a project,
    in all of them."""
    link, asset = models.ProjectAsset, models.Asset
    query = select(
        link.project_id, link.user_id, asset.id, asset.original_filename
    ).join(asset, asset.id == link.asset_id)
    if project_id is not None:
        query = query.where(link.project_id == project_id)
    places: dict[UUID, Changed] = {}
    ids = list(dict.fromkeys(asset_ids))
    for start in range(0, len(ids), _BATCH):
        rows = await db.execute(
            query.where(link.asset_id.in_(ids[start : start + _BATCH])),
            execution_options=_WITH_REMOVED,
        )
        for project, user_id, asset_id, name in rows:
            place = places.setdefault(project, Changed(project, user_id, set(), set()))
            place.asset_ids.add(asset_id)
            place.names.add(name)
    return list(places.values())


async def match_again(db: AsyncSession, places: Iterable[Changed]) -> None:
    """Call it after the commit: of two files that arrive at the same time, the one
    that is saved last then finds the other."""
    for place in places:
        await _sync(db, place.project_id, place)


async def pair_photos(
    db: AsyncSession, asset_ids: Iterable[UUID], project_id: UUID | None = None
) -> None:
    """Match photos that arrived in projects, came back or were removed."""
    await match_again(db, await places_of(db, asset_ids, project_id))


async def sync_project_pairs(db: AsyncSession, project_id: UUID) -> None:
    """Match all photos of a project."""
    link, asset = models.ProjectAsset, models.Asset
    photos = await db.execute(
        select(asset.id, asset.original_filename)
        .join(link, link.asset_id == asset.id)
        .where(link.project_id == project_id)
    )
    raws = [
        photo
        for photo, name in photos
        # Other names need a look at all photos, which comes at the end anyway.
        if name.isascii() and _split(name)[1] == "raw"
    ]
    # In a large project, nobody else could save anything until all pairs are saved.
    if len(raws) > _MOST_NAMES:
        for start in range(0, len(raws), _MOST_NAMES):
            await pair_photos(db, raws[start : start + _MOST_NAMES], project_id)
    # Finds what is left, like pairs that are none any more.
    await _sync(db, project_id, None)


async def match_all_projects(db: AsyncSession) -> None:
    """For libraries from versions that matched photos when a project was opened."""
    if await get_app_setting(db, PAIRS_MATCHED):
        return
    projects = (await db.scalars(select(models.Project.id))).all()
    for project_id in projects:
        await sync_project_pairs(db, project_id)
    await set_app_setting(db, PAIRS_MATCHED, True)
    await db.commit()


async def match_pixels(db: AsyncSession) -> None:
    """For libraries from versions that did not know that the two files of a Pixel are one
    shot. Only looks at these files, and only adds what is missing."""
    if await get_app_setting(db, PIXEL_MATCHED):
        return
    asset = models.Asset
    names = await db.execute(
        select(asset.id, asset.original_filename).where(
            func.lower(asset.original_filename).contains(SHOT_MARK, autoescape=True)
        )
    )
    raws = [
        id_
        for id_, name in names
        if _split(name)[1] == "raw" and _split(name)[0].lower() != _own_name(name)
    ]
    for start in range(0, len(raws), _MOST_NAMES):
        await pair_photos(db, raws[start : start + _MOST_NAMES])
    await set_app_setting(db, PIXEL_MATCHED, True)
    await db.commit()


async def _sync(db: AsyncSession, project_id: UUID, changed: Changed | None) -> None:
    lock = _syncing.setdefault(project_id, asyncio.Lock())
    async with lock:
        # What the caller has loaded must not expire if this has to start again.
        async with AsyncSession(db.bind, expire_on_commit=False) as own:
            for attempt in range(_ATTEMPTS):
                try:
                    if await _update_pairs(own, project_id, changed):
                        await own.commit()
                    return
                except (IntegrityError, OperationalError):
                    # The API and the worker found the same pair.
                    await own.rollback()
                    if attempt == _ATTEMPTS - 1:
                        raise


def _name_condition(
    user_id: UUID, names: set[str], dialect: str
) -> ColumnElement[bool] | None:
    """Photos of the user with one of the names and any extension, None if only a look
    at all photos can tell.

    Spaces around a name do not count, but only those of the changed photos are seen.
    """
    stems = set()
    for name in names:
        stem = _same_name(os.path.splitext(name)[0])
        # SQLite only knows the capital letters of English.
        if (
            not stem.isascii()
            or stem != stem.strip()
            or not {"/", "\\"}.isdisjoint(stem)
            or len(stem) >= models.FILE_NAME_LENGTH
        ):
            return None
        stems.add(stem.lower())
    if len(stems) > _MOST_NAMES:
        return None
    column: ColumnElement[str] = literal_column(models.FILE_NAME, String)
    if dialect == "postgresql":
        column = column.collate("C")
    owner = models.Asset.user_id == user_id
    # "/" is the character after ".". SQLite only looks each name up in the index if the
    # user is in each part. Otherwise it compares every photo with every name.
    return or_(
        *(
            and_(owner, column >= f"{stem}.", column < f"{stem}/")
            for stem in sorted(stems)
        )
    )


async def _possible_photos(
    db: AsyncSession, project_id: UUID, changed: Changed
) -> set[UUID] | None:
    """All photos whose pair may be another one now, None for the whole project."""
    photos = _name_condition(changed.user_id, changed.names, db.get_bind().dialect.name)
    if photos is None:
        return None
    found = set(changed.asset_ids)
    found.update(
        await db.scalars(
            select(models.Asset.id).where(photos),
            execution_options=_WITH_REMOVED,
        )
    )
    for pair in await _known_pairs(db, project_id, found):
        found.update((pair.jpeg_asset_id, pair.raw_asset_id))
    return found


async def _known_pairs(
    db: AsyncSession, project_id: UUID, asset_ids: set[UUID] | None
) -> list[models.ProjectAssetPair]:
    pair = models.ProjectAssetPair
    query = select(pair).where(pair.project_id == project_id)
    if asset_ids is None:
        return list(await db.scalars(query))
    found: dict[UUID, models.ProjectAssetPair] = {}
    ids = list(asset_ids)
    for start in range(0, len(ids), _BATCH):
        batch = ids[start : start + _BATCH]
        for column in (pair.jpeg_asset_id, pair.raw_asset_id):
            rows = await db.scalars(query.where(column.in_(batch)))
            found.update((row.id, row) for row in rows)
    return list(found.values())


async def _update_pairs(
    db: AsyncSession, project_id: UUID, changed_photos: Changed | None
) -> bool:
    """Whether there was something to change."""
    asset_ids: set[UUID] | None = None
    if changed_photos:
        asset_ids = await _possible_photos(db, project_id, changed_photos)
    query = (
        select(*_COLUMNS)
        .select_from(models.ProjectAsset)
        .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
        .where(models.ProjectAsset.project_id == project_id)
    )
    if asset_ids is None:
        raw_rows = list(await db.execute(query))
    else:
        raw_rows = []
        ids = list(asset_ids)
        for start in range(0, len(ids), _BATCH):
            batch = ids[start : start + _BATCH]
            raw_rows += await db.execute(
                query.where(models.ProjectAsset.asset_id.in_(batch))
            )

    files = [_split(row.original_filename) for row in raw_rows]
    # Without a RAW file there are no pairs, only links to pairs that were.
    has_raw = any(kind == "raw" for _, kind in files)
    rows = [
        (
            _Link(UUID(row.link_id), UUID(row.pair_id) if row.pair_id else None),
            _Photo(UUID(row.photo_id), row.original_filename),
            *file,
        )
        for row, file in zip(raw_rows, files)
        if has_raw or row.pair_id
    ]

    # Cameras give the same names again, and exports keep those of their originals.
    folders = await shot_folders(db, project_id, asset_ids) if rows else {}

    buckets: Dict[str, Dict[str, List[Tuple[_Link, _Photo]]]] = {}
    display_names: Dict[str, str] = {}

    for link, asset, base, kind in rows:
        if not kind or not base:
            continue
        folder = folders.get(asset.id, "")
        if folder is None:
            continue
        if folder:
            base = f"{folder}/{base}"
        key = base.lower()
        bucket = buckets.setdefault(key, {"jpeg": [], "raw": []})
        bucket[kind].append((link, asset))
        display_names.setdefault(key, base)

    targets: Dict[
        str,
        Tuple[
            Tuple[_Link, _Photo],
            Tuple[_Link, _Photo],
        ],
    ] = {}
    ambiguous = 0
    for key, bucket in buckets.items():
        jpeg_items = bucket["jpeg"]
        raw_items = bucket["raw"]
        if files := _one_each(
            jpeg_items, raw_items, lambda item: _own_name(item[1].original_filename)
        ):
            targets[key] = files
        elif len(jpeg_items) > 1 or len(raw_items) > 1:
            ambiguous += 1
    if ambiguous:
        logger.warning(
            "pairing: skipped names=%s project=%s, several files have the same name",
            ambiguous,
            project_id,
        )

    existing_pairs = await _known_pairs(db, project_id, asset_ids)
    existing_by_key = {pair.basename.lower(): pair for pair in existing_pairs}
    existing_by_asset: Dict[UUID, models.ProjectAssetPair] = {}
    for pair in existing_pairs:
        existing_by_asset[pair.jpeg_asset_id] = pair
        existing_by_asset[pair.raw_asset_id] = pair

    asset_pair_map: Dict[UUID, UUID] = {}
    seen_pair_ids: set[UUID] = set()
    changed = False
    links: Dict[UUID, UUID | None] = {}
    new_pairs: List[Tuple[_Link, _Link]] = []

    for key, (
        (jpeg_link, jpeg_asset),
        (raw_link, raw_asset),
    ) in targets.items():
        pair = (
            existing_by_key.get(key)
            or existing_by_asset.get(jpeg_asset.id)
            or existing_by_asset.get(raw_asset.id)
        )
        if pair and key not in existing_by_key:
            existing_by_key[key] = pair
        basename = display_names.get(
            key,
            jpeg_asset.original_filename or raw_asset.original_filename or key,
        )
        if pair is None:
            # Saved together at the end. One by one, others could not write for long.
            pair = models.ProjectAssetPair(
                id=uuid4(),
                project_id=project_id,
                basename=basename,
                jpeg_asset_id=jpeg_asset.id,
                raw_asset_id=raw_asset.id,
            )
            db.add(pair)
            existing_by_key[key] = pair
            existing_by_asset[jpeg_asset.id] = pair
            existing_by_asset[raw_asset.id] = pair
            new_pairs.append((jpeg_link, raw_link))
            changed = True
        else:
            if pair.jpeg_asset_id != jpeg_asset.id:
                old_jpeg = pair.jpeg_asset_id
                pair.jpeg_asset_id = jpeg_asset.id
                if old_jpeg in existing_by_asset:
                    existing_by_asset.pop(old_jpeg, None)
                existing_by_asset[jpeg_asset.id] = pair
                changed = True
            if pair.raw_asset_id != raw_asset.id:
                old_raw = pair.raw_asset_id
                pair.raw_asset_id = raw_asset.id
                if old_raw in existing_by_asset:
                    existing_by_asset.pop(old_raw, None)
                existing_by_asset[raw_asset.id] = pair
                changed = True
            if pair.basename != basename:
                old_key = pair.basename.lower()
                pair.basename = basename
                existing_by_key.pop(old_key, None)
                existing_by_key[key] = pair
                changed = True
        asset_pair_map[jpeg_asset.id] = pair.id
        asset_pair_map[raw_asset.id] = pair.id
        seen_pair_ids.add(pair.id)

        if jpeg_link.pair_id != pair.id:
            links[jpeg_link.id] = pair.id
        if raw_link.pair_id != pair.id:
            links[raw_link.id] = pair.id

    for link, asset, *_ in rows:
        if asset.id not in asset_pair_map and link.pair_id is not None:
            links[link.id] = None

    await _share_ratings(db, new_pairs)
    if links:
        await db.flush()
        await _set_pairs(db, links)
        changed = True

    for pair in existing_pairs:
        if pair.id not in seen_pair_ids:
            await db.delete(pair)
            changed = True

    return changed
