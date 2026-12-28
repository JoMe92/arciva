"""Photos that show nearly the same, such as several shots of one scene.

A photo is described once and compared once with the photos before it. The worker does
both beside its jobs, see `compare_forever`, and `models.PhotoLook` keeps the result.
So a page has the groups at once, however large the library is, and a new start of the
server loses nothing.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import PurePath
from typing import Any
from uuid import UUID, uuid4

import arciva_imaging
from sqlalchemy import bindparam, case, delete, func, insert, select, union, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from .. import models
from ..constants import VIDEO_FORMATS
from ..db import SessionLocal
from ..schemas import SourceFilter
from ..storage import PosixStorage
from .derivatives import THUMB_VARIANT, file_variant
from .folders import is_exported, origin_condition
from .photo_index import PHOTO_DATE
from .photo_source import source_condition

logger = logging.getLogger("arciva.similar")

#: Photos that are described before the next ones are looked for.
BATCH = 500
#: New photos that are compared before the result is stored, so that the page sees how
#: far it is, and an import does not wait for a whole library.
CHUNK = 5000
POLL_SECONDS = 5
#: After this time the library is searched again for photos that nothing announced,
#: such as those whose small picture was made later.
IDLE_SECONDS = 600

_WITH_REMOVED = {"include_deleted": True}

#: What can be described: no videos, and nothing that is still on its way.
_IS_PHOTO = (
    models.Asset.status == models.AssetStatus.READY,
    models.Asset.sha256.is_not(None),
    models.Asset.format.not_in(VIDEO_FORMATS),
)


@dataclass
class Shot:
    """One photo, or the RAW and the JPEG file of it."""

    photo: Any
    asset_ids: list[UUID] = field(default_factory=list)
    groups: set[UUID] = field(default_factory=set)


@dataclass
class SimilarGroup:
    shots: list[Shot]
    best: Shot


@dataclass
class Progress:
    """How much of the library has been compared."""

    photos: int
    compared: int


def _quality(shot: Shot) -> tuple:
    """What somebody liked, then what has more to show.

    Of shots with the same camera, the sharper one needs more bytes.
    """
    photo = shot.photo
    pixels = (photo.width or 0) * (photo.height or 0)
    return (photo.rating or 0, photo.picked or 0, pixels, photo.size_bytes or 0)


def _collect_shots(photos: Iterable[Any]) -> list[Shot]:
    shots: dict[Any, Shot] = {}
    for photo in photos:
        is_raw = (photo.format or "").upper() == "RAW"
        # Cameras give both files of a shot the same name and time.
        name = PurePath(photo.original_filename or "").stem.casefold()
        key = (name, photo.taken_at) if photo.taken_at else photo.id
        shot = shots.get(key)
        if shot and ((shot.photo.format or "").upper() == "RAW") != is_raw:
            shot.asset_ids.append(photo.id)
            if not is_raw:
                shot.photo = photo
        else:
            key = photo.id if shot else key
            shot = shots[key] = Shot(photo, [photo.id])
        if photo.group_id:
            shot.groups.add(photo.group_id)
    return list(shots.values())


def _describe(hashes: Sequence[str], storage: PosixStorage) -> list[bytes | None]:
    """A description for each photo: empty if it cannot have one, and none while its
    small picture is missing."""
    # The orientation of the file, so turning a photo changes nothing.
    names = [file_variant(THUMB_VARIANT, 0, developed) for developed in (True, False)]
    paths = [
        next(
            filter(None, (storage.find_derivative(sha, n, "jpg") for n in names)), None
        )
        for sha in hashes
    ]
    looks = iter(arciva_imaging.describe_photos([path for path in paths if path]))
    return [None if path is None else next(looks) or b"" for path in paths]


async def describe_waiting(limit: int = BATCH) -> int:
    """Describes photos that have no description yet. Returns how many there were."""
    asset, look = models.Asset, models.PhotoLook
    storage = PosixStorage.from_env()
    async with SessionLocal() as db:
        # Photos in the trash as well: they may come back.
        rows = await db.execute(
            select(asset.id, asset.user_id, asset.sha256)
            .outerjoin(look, look.asset_id == asset.id)
            .where(*_IS_PHOTO, look.asset_id.is_(None))
            .limit(limit),
            execution_options=_WITH_REMOVED,
        )
        photos = rows.all()
        if not photos:
            return 0
        looks = await asyncio.to_thread(_describe, [p.sha256 for p in photos], storage)
        try:
            await db.execute(
                insert(look),
                [
                    {
                        "asset_id": photo.id,
                        "user_id": photo.user_id,
                        "look": found,
                        # Without a description there is nothing to compare.
                        "compared": not found,
                    }
                    for photo, found in zip(photos, looks, strict=True)
                ],
            )
            await db.commit()
        except IntegrityError:
            # A photo was deleted for good meanwhile. The next round leaves it out.
            await db.rollback()
    return len(photos)


async def describe_again() -> int:
    """Tries the photos whose small picture was missing. Returns how many have one now."""
    asset, look = models.Asset, models.PhotoLook
    storage = PosixStorage.from_env()
    found = 0
    async with SessionLocal() as db:
        rows = await db.execute(
            select(asset.id, asset.sha256)
            .join(look, look.asset_id == asset.id)
            .where(*_IS_PHOTO, look.look.is_(None)),
            execution_options=_WITH_REMOVED,
        )
        photos = rows.all()
        for start in range(0, len(photos), BATCH):
            batch = photos[start : start + BATCH]
            looks = await asyncio.to_thread(
                _describe, [p.sha256 for p in batch], storage
            )
            changes = [
                {"b_id": photo.id, "b_look": known, "b_compared": not known}
                for photo, known in zip(batch, looks, strict=True)
                if known is not None
            ]
            if changes:
                await db.execute(
                    update(look.__table__)
                    .where(look.__table__.c.asset_id == bindparam("b_id"))
                    .values(look=bindparam("b_look"), compared=bindparam("b_compared")),
                    changes,
                )
                await db.commit()
                found += len(changes)
    return found


class _Groups:
    """Which photos belong together, while pairs are added."""

    def __init__(self, groups: Sequence[UUID | None]) -> None:
        self.of = list(groups)
        self._members: dict[UUID, list[int]] = {}
        for place, group in enumerate(self.of):
            if group:
                self._members.setdefault(group, []).append(place)
        #: Places whose group is another one than in the database.
        self.changed: set[int] = set()

    def _put(self, places: list[int], group: UUID) -> None:
        for place in places:
            self.of[place] = group
        self._members.setdefault(group, []).extend(places)
        self.changed.update(places)

    def join(self, pairs: Iterable[tuple[int, int]]) -> None:
        for one, other in pairs:
            a, b = self.of[one], self.of[other]
            if a is None and b is None:
                self._put([one, other], uuid4())
            elif a is None or b is None:
                self._put([one if a is None else other], a or b)  # type: ignore[arg-type]
            elif a != b:
                # The smaller group moves, so a large one is not written again.
                if len(self._members[a]) < len(self._members[b]):
                    a, b = b, a
                self._put(self._members.pop(b), a)


def _seconds(taken: datetime | None) -> float | None:
    return taken.replace(tzinfo=timezone.utc).timestamp() if taken else None


async def compare_waiting(is_quiet: Callable[[], bool] = lambda: True) -> bool:
    """Compares the new photos of one account with all of its photos, and stores which
    belong together. False if no photo waits.

    `is_quiet` is asked between the parts of a large library, so that an import does
    not wait for it. The rest follows with the next call.
    """
    asset, look = models.Asset, models.PhotoLook
    table = look.__table__
    by_id = update(table).where(table.c.asset_id == bindparam("b_id"))
    async with SessionLocal() as db:
        user_id = await db.scalar(
            select(look.user_id).where(look.compared.is_(False)).limit(1)
        )
        if user_id is None:
            return False
        rows = await db.execute(
            select(
                look.asset_id,
                look.look,
                look.group_id,
                look.compared,
                asset.taken_at,
                func.coalesce(is_exported(), 0).label("exported"),
            )
            .join(asset, asset.id == look.asset_id)
            .where(look.user_id == user_id, func.length(look.look) > 0)
            # Those that were compared with each other already come first.
            .order_by(look.compared.desc(), look.asset_id),
            # A photo in the trash keeps its group, and has it when it comes back.
            execution_options=_WITH_REMOVED,
        )
        known = rows.all()
        # An export looks like its original, which must not go to the trash for it.
        exports = [row.asset_id for row in known if row.exported and not row.compared]
        photos = [row for row in known if not row.exported]
        first_new = sum(1 for row in photos if row.compared)
        looks = [(bytes(row.look), _seconds(row.taken_at)) for row in photos]
        groups = _Groups([row.group_id for row in photos])

        async def store(compared: list[UUID]) -> None:
            if groups.changed:
                await db.execute(
                    by_id.values(group_id=bindparam("b_group")),
                    [
                        {"b_id": photos[place].asset_id, "b_group": groups.of[place]}
                        for place in groups.changed
                    ],
                )
                groups.changed.clear()
            if compared:
                await db.execute(
                    by_id.values(compared=True), [{"b_id": id_} for id_ in compared]
                )
            await db.commit()

        await store(exports)
        if first_new == len(photos) and not exports:
            # A row that says it waits, and has nothing to compare. Without this it
            # would be found again at once, for ever.
            await db.execute(
                update(table)
                .where(table.c.user_id == user_id, table.c.compared.is_(False))
                .values(compared=True)
            )
            await db.commit()
        for start in range(first_new, len(photos), CHUNK):
            if start > first_new and not is_quiet():
                break
            end = min(start + CHUNK, len(photos))
            pairs = await asyncio.to_thread(
                arciva_imaging.similar_pairs, looks[:end], start
            )
            groups.join(pairs)
            await store([row.asset_id for row in photos[start:end]])
    return True


async def compare_forever(
    is_quiet: Callable[[], bool], imported: Callable[[], int]
) -> None:
    """Runs beside the jobs of the worker, so that nobody waits for a comparison.

    `imported` counts the photos that arrived. Looking for photos without a description
    reads the whole library, so it happens only when the number has changed, and now
    and then for what nothing announced.
    """
    seen, looked = -1, float("-inf")
    while True:
        busy = False
        try:
            if is_quiet():
                now, count = time.monotonic(), imported()
                rare = now - looked >= IDLE_SECONDS
                if count != seen or rare:
                    busy = bool(await describe_waiting())
                    if not busy:
                        busy = rare and bool(await describe_again())
                        seen, looked = count, now
                busy = await compare_waiting(is_quiet) or busy
        except Exception:
            logger.exception("compare_forever: next attempt follows")
        if not busy:
            await asyncio.sleep(POLL_SECONDS)


async def progress(db: AsyncSession, user_id: UUID) -> Progress:
    asset, look = models.Asset, models.PhotoLook
    row = (
        await db.execute(
            select(
                func.count(),
                func.coalesce(func.sum(case((look.compared, 1), else_=0)), 0),
            )
            .select_from(asset)
            .outerjoin(look, look.asset_id == asset.id)
            .where(asset.user_id == user_id, *_IS_PHOTO)
        )
    ).one()
    return Progress(photos=row[0], compared=row[1])


def _is_kept(group: SimilarGroup, marks: dict[UUID, UUID]) -> bool:
    """Whether the user has decided to keep exactly these photos."""
    found = {marks.get(id_) for shot in group.shots for id_ in shot.asset_ids}
    return len(found) == 1 and None not in found


async def keep_all(
    db: AsyncSession, user_id: UUID, asset_ids: list[UUID], kept: bool
) -> None:
    """Leave out the group of these photos from now on, or show it again."""
    asset, mark = models.Asset, models.KeptSimilar
    own = list(
        await db.scalars(
            select(asset.id).where(asset.id.in_(asset_ids), asset.user_id == user_id)
        )
    )
    await db.execute(delete(mark).where(mark.asset_id.in_(own)))
    if kept:
        group_id = uuid4()
        db.add_all(mark(asset_id=id_, group_id=group_id) for id_ in own)
    await db.commit()


async def find_similar(
    db: AsyncSession, user_id: UUID, source: SourceFilter | None = None
) -> list[SimilarGroup]:
    """The groups found so far, the newest first, and the shots of each in the order
    they were taken."""
    asset, state, look = models.Asset, models.MetadataState, models.PhotoLook
    grouped = select(look.asset_id).where(
        look.user_id == user_id, look.group_id.is_not(None)
    )
    # The other file of a shot may look different, and still belongs to it.
    partner, other = aliased(asset), aliased(asset)
    times = select(other.taken_at).where(
        other.id.in_(grouped), other.taken_at.is_not(None)
    )
    partners = select(partner.id).where(
        partner.user_id == user_id, partner.taken_at.in_(times)
    )
    rows = await db.execute(
        select(
            asset.id,
            asset.original_filename,
            asset.format,
            asset.taken_at,
            asset.width,
            asset.height,
            asset.size_bytes,
            look.group_id,
            func.max(state.rating).label("rating"),
            func.max(case((state.picked, 1), else_=0)).label("picked"),
        )
        .outerjoin(look, look.asset_id == asset.id)
        .outerjoin(models.ProjectAsset, models.ProjectAsset.asset_id == asset.id)
        .outerjoin(state, state.link_id == models.ProjectAsset.id)
        .where(
            asset.user_id == user_id,
            *_IS_PHOTO,
            asset.id.in_(union(grouped, partners)),
            # An export looks like its original, which must not go to the trash for it.
            origin_condition("original"),
            *([source_condition(source)] if source else []),
        )
        .group_by(asset.id, look.group_id)
        .order_by(PHOTO_DATE, asset.original_filename)
    )
    shots = [shot for shot in _collect_shots(rows) if shot.groups]
    # A shot whose two files are in different groups joins them.
    first: dict[UUID, UUID] = {}

    def find(group: UUID) -> UUID:
        while first.setdefault(group, group) != group:
            first[group] = group = first[first[group]]
        return group

    for shot in shots:
        one, *others = shot.groups
        for other in others:
            first[find(other)] = find(one)
    members: dict[UUID, list[Shot]] = {}
    for shot in shots:
        members.setdefault(find(next(iter(shot.groups))), []).append(shot)
    order = {id(shot): index for index, shot in enumerate(shots)}
    found = [
        SimilarGroup(group, max(group, key=_quality))
        for group in members.values()
        # The others may be in the trash, or be exports.
        if len(group) > 1
    ]
    kept = models.KeptSimilar
    marks = {
        asset_id: group_id
        for asset_id, group_id in await db.execute(
            select(kept.asset_id, kept.group_id)
            .join(asset, asset.id == kept.asset_id)
            .where(asset.user_id == user_id)
        )
    }
    found = [group for group in found if not _is_kept(group, marks)]
    return sorted(found, key=lambda group: -order[id(group.shots[-1])])
