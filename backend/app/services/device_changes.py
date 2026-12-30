"""Changes that a device made without a connection, merged into those of the server.

A device sends what a photo was like when it saw it last (`base`) and what it is now.
What the server still has like that is simply changed. If both sides changed the same,
the later one counts. Edits that lose are kept as a version of the photo.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from datetime import datetime, timedelta, timezone
from itertools import count
from typing import Any, NamedTuple
from uuid import UUID

from pydantic import ValidationError
from sqlalchemy import Select, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import defer

from .. import models, schemas
from ..db import belongs_to
from ..storage import PosixStorage
from . import annotations, edit_images, quick_fixes
from .metadata_states import ensure_states_for_links, has_rating
from .turning import turn_edits

#: Numbers that were turned with the photo are not exactly the same any more.
_EXACT = 1e-6


def _same(a: Any, b: Any) -> bool:
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(_same(a[key], b[key]) for key in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(map(_same, a, b))
    numbers = (int, float)
    if (
        isinstance(a, numbers)
        and isinstance(b, numbers)
        and not isinstance(a, bool)
        and not isinstance(b, bool)
    ):
        return abs(a - b) <= _EXACT
    return a == b


def _payload(edits: schemas.QuickFixAdjustments | None) -> dict[str, Any]:
    payload = edits.model_dump(mode="json", exclude_none=True) if edits else {}
    return {name: value for name, value in payload.items() if value != []}


def _stored(edits: dict[str, Any] | None) -> dict[str, Any]:
    quick_fix = (edits or {}).get("quick_fix") or {}
    try:
        # In the form of today, as the device got and sent it.
        return _payload(schemas.QuickFixAdjustments.model_validate(quick_fix))
    except ValidationError:
        return quick_fix


def _turned(payload: dict[str, Any], quarters: int) -> dict[str, Any]:
    return (turn_edits({"quick_fix": payload}, quarters) or {}).get("quick_fix") or {}


def _utc(time: datetime) -> datetime:
    # SQLite forgets the zone.
    return time if time.tzinfo else time.replace(tzinfo=timezone.utc)


class _Conflict(NamedTuple):
    source: str
    time: datetime
    edits: dict[str, Any]


async def _keep_versions(
    db: AsyncSession,
    conflicts: dict[UUID, tuple[_Conflict, schemas.MergedPhoto]],
) -> None:
    """Save losing edits, even beyond the number of versions a user can save."""
    if not conflicts:
        return
    version = models.EditVersion
    # A retry may have a different time because of clock correction. Compare
    # the edits, keeping just the names as we read through the versions.
    names: dict[UUID, set[str]] = {link_id: set() for link_id in conflicts}
    # At most two sources (the device and Arciva). Leave unrelated edits in
    # the database and avoid a temporary sort of all these large JSON values.
    sources = {conflict.source for conflict, _ in conflicts.values()}
    versions = await db.stream(
        select(version.link_id, version.name, version.created_at, version.edits)
        .where(
            version.link_id.in_(conflicts),
            or_(
                *(
                    version.name.startswith(f"{source}, ", autoescape=True)
                    for source in sources
                )
            ),
        )
        .execution_options(yield_per=32)
    )
    earliest: dict[UUID, datetime] = {}
    async for link_id, name, created, edits in versions:
        conflict, answer = conflicts[link_id]
        if not name.startswith(f"{conflict.source}, "):
            continue
        names[link_id].add(name)
        if (link_id not in earliest or created < earliest[link_id]) and _same(
            _stored(edits), conflict.edits
        ):
            earliest[link_id] = created
            answer.version = name

    for link_id, (conflict, answer) in conflicts.items():
        if answer.version is not None:
            continue
        time = conflict.time.astimezone(timezone.utc)
        name = f"{conflict.source}, {time:%Y-%m-%d %H:%M:%S} UTC"
        numbered = next(
            numbered
            for number in count(1)
            if (numbered := name if number == 1 else f"{name} ({number})")
            not in names[link_id]
        )
        db.add(
            version(link_id=link_id, name=numbered, edits={"quick_fix": conflict.edits})
        )
        answer.version = numbered


def _flag(state: models.MetadataState) -> schemas.PhotoFlag:
    if state.rejected:
        return "rejected"
    return "picked" if state.picked else "none"


class _Times(NamedTuple):
    """When the server got its marks and edits."""

    marked: datetime
    edited: datetime


def _times(state: models.MetadataState, *, marks_only: bool = False) -> _Times:
    # The columns are empty for older changes. A photo that nobody touched never wins.
    never = datetime.min.replace(tzinfo=timezone.utc)
    marks = (
        state.rating
        or state.picked
        or state.rejected
        or state.color_label not in (None, models.ColorLabel.NONE)
    )
    marked = state.marked_at or (state.updated_at if marks else None)
    edited = state.edited_at or (
        state.updated_at if not marks_only and state.edits else None
    )
    return _Times(
        marked=_utc(marked) if marked else never,
        edited=_utc(edited) if edited else never,
    )


def _apply_marks(
    state: models.MetadataState,
    change: schemas.MarksChange,
    changed_at: datetime,
    known_at: datetime,
) -> bool:
    """Whether stars, label or flag are different now."""
    now = {
        "rating": state.rating or 0,
        "color_label": schemas.ColorLabel(
            (state.color_label or models.ColorLabel.NONE).value
        ),
        "flag": _flag(state),
    }
    later = changed_at >= known_at
    values = {
        name: value
        for name in now
        if (value := getattr(change.now, name)) not in (None, now[name])
        and (later or getattr(change.base, name) == now[name])
    }
    if "rating" in values:
        state.rating = values["rating"]
        # Whatever it was based on before, this is a decision of the user.
        state.rating_basis = None
    if "color_label" in values:
        state.color_label = models.ColorLabel(values["color_label"].value)
    if "flag" in values:
        state.picked = values["flag"] == "picked"
        state.rejected = values["flag"] == "rejected"
    if values:
        # One time for all marks: a later one of another mark still counts.
        state.marked_at = max(changed_at, known_at)
    return bool(values)


def _apply_edits(
    asset: models.Asset,
    state: models.MetadataState,
    change: schemas.EditsChange,
    changed_at: datetime,
    known_at: datetime,
    device: str,
) -> _Conflict | None:
    """Return losing edits for the batch of versions."""
    turn = ((asset.turn or 0) - change.turn) % 4
    base = _turned(_payload(change.base), turn)
    new = _turned(_payload(change.now), turn)
    current = _stored(state.edits)
    if _same(new, current):
        return None
    kept = None
    if not _same(base, current):
        if changed_at < known_at:
            return _Conflict(device, changed_at, new)
        kept = _Conflict("Arciva", known_at, current)
    others = {k: v for k, v in (state.edits or {}).items() if k != "quick_fix"}
    state.edits = {**others, **({"quick_fix": new} if new else {})} or None
    state.edited_at = changed_at
    return kept


def _links(user_id: UUID) -> Select:
    # Uploads keep using these same photos when merging duplicates. Leave
    # their fields available, but skip the large EXIF payload.
    asset, link = models.Asset, models.ProjectAsset
    return (
        select(asset, link)
        .options(defer(asset.metadata_json, raiseload=True))
        .join(link, link.asset_id == asset.id)
        .where(belongs_to(link.user_id, user_id), belongs_to(asset.user_id, user_id))
    )


async def _find_links(
    db: AsyncSession, user_id: UUID, photos: Iterable[schemas.PhotoChange]
) -> dict[tuple[UUID, UUID], tuple[models.Asset, models.ProjectAsset]]:
    # Two independent IN lists can turn 200 changes into 40,000 matching links.
    link = models.ProjectAsset
    wanted = [(photo.project_id, photo.asset_id) for photo in photos]
    rows = await db.execute(
        _links(user_id).where(tuple_(link.project_id, link.asset_id).in_(wanted))
        # The pair may have changed since the session read the photo.
        .execution_options(populate_existing=True)
    )
    return {(row.project_id, row.asset_id): (asset, row) for asset, row in rows}


async def _partners(
    db: AsyncSession, user_id: UUID, links: Iterable[models.ProjectAsset]
) -> dict[UUID, tuple[models.Asset, models.ProjectAsset]]:
    """The other photo of each pair, which has the same stars, by link."""
    link = models.ProjectAsset
    pairs = {row.pair_id: row for row in links if row.pair_id}
    if not pairs:
        return {}
    rows = await db.execute(_links(user_id).where(link.pair_id.in_(pairs)))
    by_pair: dict[UUID, list[tuple[models.Asset, models.ProjectAsset]]] = {}
    for asset, row in rows:
        by_pair.setdefault(row.pair_id, []).append((asset, row))
    return {
        row.id: other
        for photos in by_pair.values()
        for _, row in photos
        for other in photos
        if other[1].id != row.id
    }


Marked = tuple[models.Asset, models.MetadataState]

#: As many as `DeviceChanges` takes.
MAX_PHOTOS = 200


#: Between the two times of a new row, one of the server and one of the database.
_SAME_MOMENT = timedelta(seconds=5)


def _was_touched(state: models.MetadataState) -> bool:
    """Whether somebody has changed the marks since the photo is in the project."""
    if not state.marked_at:
        return False
    # Up to version 0.52.0, each photo got this time when it came into a project.
    return _utc(state.marked_at) - _utc(state.created_at) > _SAME_MOMENT


async def take_over_marks(
    db: AsyncSession,
    asset: models.Asset,
    link: models.ProjectAsset,
    other: models.MetadataState,
) -> tuple[schemas.PhotoChange | None, Marked | None]:
    """Merge the marks of a second photo with the same file into those of this one.

    Returns the marks for `share_marks`, and the photo if it is different now, for its
    file. The other photo of the pair has to wait: which one that is, is only known once
    the second photo is gone.
    """
    if not has_rating(other):
        return None, None
    state = (await ensure_states_for_links(db, [link], lock=True))[link.id]
    # A mark that this photo does not have is added, also if it is older. But if the
    # user has taken all marks away here, older ones do not come back.
    cleared = _was_touched(state) and not has_rating(state)
    change = schemas.MarksChange(
        changed_at=_times(other).marked,
        base=(
            schemas.PhotoMarks()
            if cleared
            else schemas.PhotoMarks(
                rating=0, color_label=schemas.ColorLabel.NONE, flag="none"
            )
        ),
        # A mark that is not set says nothing against the one of this photo.
        now=schemas.PhotoMarks(
            rating=other.rating or None,
            color_label=(
                None
                if other.color_label == models.ColorLabel.NONE
                else schemas.ColorLabel(other.color_label.value)
            ),
            flag=None if _flag(other) == "none" else _flag(other),
        ),
    )
    changed = _apply_marks(state, change, change.changed_at, _times(state).marked)
    photo = schemas.PhotoChange(
        project_id=link.project_id, asset_id=asset.id, marks=change
    )
    return photo, (asset, state) if changed else None


async def share_marks(
    db: AsyncSession, user_id: UUID, photos: Sequence[schemas.PhotoChange]
) -> None:
    """Give marks that these photos have taken over to the other photos of their pairs.

    Commits. All marks are locked at once and in one order, like changes of a device.
    """
    for start in range(0, len(photos), MAX_PHOTOS):
        await merge(
            db,
            user_id,
            schemas.DeviceChanges(
                device="Arciva",
                sent_at=datetime.now(timezone.utc),
                photos=list(photos[start : start + MAX_PHOTOS]),
            ),
        )


async def merge(
    db: AsyncSession, user_id: UUID, body: schemas.DeviceChanges
) -> list[schemas.MergedPhoto]:
    now = datetime.now(timezone.utc)
    # The clock of a device can be wrong.
    ahead = _utc(body.sent_at) - now
    storage = PosixStorage.from_env()
    links = await _find_links(db, user_id, body.photos)
    marked_links = [
        links[key][1]
        for photo in body.photos
        if photo.marks and (key := (photo.project_id, photo.asset_id)) in links
    ]
    partners = await _partners(db, user_id, marked_links)
    rows = [
        *(link for _, link in links.values()),
        *(row for _, row in partners.values()),
    ]
    marks_only = not any(photo.edits for photo in body.photos)
    states = await ensure_states_for_links(db, rows, lock=True, marks_only=marks_only)
    times = {
        link_id: _times(state, marks_only=marks_only)
        for link_id, state in states.items()
    }
    conflicts: dict[UUID, tuple[_Conflict, schemas.MergedPhoto]] = {}
    merged: list[schemas.MergedPhoto] = []
    marked: dict[UUID, Marked] = {}
    edited: list[UUID] = []

    def on_time(time: datetime) -> datetime:
        return min(_utc(time) - ahead, now)

    for photo in body.photos:
        ids = {"project_id": photo.project_id, "asset_id": photo.asset_id}
        found = links.get((photo.project_id, photo.asset_id))
        if found is None:
            merged.append(schemas.MergedPhoto(**ids, result="gone"))
            continue
        asset, link = found
        state = states[link.id]
        edits = photo.edits
        absent = (
            edit_images.missing(storage, asset.id, edits.now)
            if edits and edits.now
            else set()
        )
        if absent:
            merged.append(
                schemas.MergedPhoto(
                    **ids, result="images_missing", images=sorted(absent)
                )
            )
            continue
        if photo.marks:
            changed_at = on_time(photo.marks.changed_at)
            pair = [(asset, link)] + (
                [partners[link.id]] if link.id in partners else []
            )
            for one, row in pair:
                known_at = times[row.id].marked
                if _apply_marks(states[row.id], photo.marks, changed_at, known_at):
                    marked[row.id] = (one, states[row.id])
        answer = schemas.MergedPhoto(**ids, result="saved")
        if edits:
            edited.append(asset.id)
            conflict = _apply_edits(
                asset,
                state,
                edits,
                on_time(edits.changed_at),
                times[link.id].edited,
                body.device,
            )
            if conflict:
                conflicts[link.id] = (conflict, answer)
        merged.append(answer)
    await _keep_versions(db, conflicts)
    await quick_fixes.edits_arrived(db, edited)
    await db.commit()
    annotations.write_later(marked.values())
    return merged
