"""Photos that show nearly the same, such as several shots of one scene."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import timezone
from pathlib import PurePath
from typing import Any
from uuid import UUID, uuid4

import arciva_imaging
from sqlalchemy import case, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import VIDEO_FORMATS
from ..schemas import SourceFilter
from ..storage import PosixStorage
from .derivatives import THUMB_VARIANT, file_variant
from .folders import origin_condition
from .photo_index import PHOTO_DATE
from .photo_source import source_condition

#: What the photos show, by the content of the file. About 200 bytes each.
_looks: dict[str, bytes | None] = {}


@dataclass
class Shot:
    """One photo, or the RAW and the JPEG file of it."""

    photo: Any
    asset_ids: list[UUID] = field(default_factory=list)


@dataclass
class SimilarGroup:
    shots: list[Shot]
    best: Shot


def _quality(shot: Shot) -> tuple:
    """What somebody liked, then what has more to show.

    Of shots with the same camera, the sharper one needs more bytes.
    """
    photo = shot.photo
    pixels = (photo.width or 0) * (photo.height or 0)
    return (photo.rating or 0, photo.picked or 0, pixels, photo.size_bytes or 0)


def _collect_shots(photos: list[Any]) -> list[Shot]:
    shots: dict[Any, Shot] = {}
    for photo in photos:
        is_raw = (photo.format or "").upper() == "RAW"
        # Cameras give both files of a shot the same name and time.
        name = PurePath(photo.original_filename or "").stem.casefold()
        key = (name, photo.taken_at) if photo.taken_at else photo.id
        known = shots.get(key)
        if known and ((known.photo.format or "").upper() == "RAW") != is_raw:
            known.asset_ids.append(photo.id)
            if not is_raw:
                known.photo = photo
            continue
        shots[photo.id if known else key] = Shot(photo, [photo.id])
    return list(shots.values())


def _group(shots: list[Shot], storage: PosixStorage) -> list[SimilarGroup]:
    missing = {s.photo.sha256 for s in shots if s.photo.sha256 not in _looks}
    # The orientation of the file, so turning a photo changes nothing.
    names = [file_variant(THUMB_VARIANT, 0, developed) for developed in (True, False)]
    paths = {
        sha: path
        for sha in missing
        if (
            path := next(
                filter(None, (storage.find_derivative(sha, n, "jpg") for n in names)),
                None,
            )
        )
    }
    _looks.update(
        zip(paths, arciva_imaging.describe_photos(list(paths.values())), strict=True)
    )
    known = [(shot, look) for shot in shots if (look := _looks.get(shot.photo.sha256))]

    def seconds(shot: Shot) -> float | None:
        taken = shot.photo.taken_at
        return taken.replace(tzinfo=timezone.utc).timestamp() if taken else None

    groups = arciva_imaging.similar_photos(
        [(look, seconds(shot)) for shot, look in known]
    )
    found = []
    for group in groups:
        members = [known[index][0] for index in group]
        found.append(SimilarGroup(members, max(members, key=_quality)))
    return found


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
    db: AsyncSession,
    user_id: UUID,
    storage: PosixStorage,
    source: SourceFilter | None = None,
) -> list[SimilarGroup]:
    """The newest groups first, and the shots of each in the order they were taken."""
    asset, state = models.Asset, models.MetadataState
    rows = await db.execute(
        select(
            asset.id,
            asset.sha256,
            asset.original_filename,
            asset.format,
            asset.taken_at,
            asset.width,
            asset.height,
            asset.size_bytes,
            func.max(state.rating).label("rating"),
            func.max(case((state.picked, 1), else_=0)).label("picked"),
        )
        .outerjoin(models.ProjectAsset, models.ProjectAsset.asset_id == asset.id)
        .outerjoin(state, state.link_id == models.ProjectAsset.id)
        .where(
            asset.user_id == user_id,
            asset.status == models.AssetStatus.READY,
            asset.sha256.is_not(None),
            asset.format.not_in(VIDEO_FORMATS),
            # An export looks like its original, which must not go to the trash for it.
            origin_condition("original"),
            *([source_condition(source)] if source else []),
        )
        .group_by(asset.id)
        .order_by(PHOTO_DATE, asset.original_filename)
    )
    shots = _collect_shots(list(rows))
    groups = await asyncio.to_thread(_group, shots, storage)
    kept = models.KeptSimilar
    marks = {
        asset_id: group_id
        for asset_id, group_id in await db.execute(
            select(kept.asset_id, kept.group_id)
            .join(asset, asset.id == kept.asset_id)
            .where(asset.user_id == user_id)
        )
    }
    groups = [group for group in groups if not _is_kept(group, marks)]
    order = {id(shot): index for index, shot in enumerate(shots)}
    return sorted(groups, key=lambda group: -order[id(group.shots[-1])])
