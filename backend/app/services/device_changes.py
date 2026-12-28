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
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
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


async def _keep_version(
    db: AsyncSession,
    link_id: UUID,
    source: str,
    time: datetime,
    payload: dict[str, Any],
) -> str:
    """Also beyond the number of versions that a user can save: nothing gets lost."""
    versions = await db.scalars(
        select(models.EditVersion)
        .where(models.EditVersion.link_id == link_id)
        .order_by(models.EditVersion.created_at)
    )
    known = {version.name: version.edits for version in versions}
    # A device sends a change again if the answer got lost. Its time is another one
    # then, as the time on the way counts as an error of the clock.
    for name, edits in known.items():
        if name.startswith(f"{source}, ") and _same(_stored(edits), payload):
            return name
    name = f"{source}, {time.astimezone(timezone.utc):%Y-%m-%d %H:%M:%S} UTC"
    numbered = next(
        numbered
        for number in count(1)
        if (numbered := name if number == 1 else f"{name} ({number})") not in known
    )
    db.add(
        models.EditVersion(link_id=link_id, name=numbered, edits={"quick_fix": payload})
    )
    return numbered


def _flag(state: models.MetadataState) -> schemas.PhotoFlag:
    if state.rejected:
        return "rejected"
    return "picked" if state.picked else "none"


class _Times(NamedTuple):
    """When the server got its marks and edits."""

    marked: datetime
    edited: datetime


def _times(state: models.MetadataState) -> _Times:
    # The columns are empty for older changes. A photo that nobody touched never wins.
    never = datetime.min.replace(tzinfo=timezone.utc)
    marks = (
        state.rating
        or state.picked
        or state.rejected
        or state.color_label not in (None, models.ColorLabel.NONE)
    )
    marked = state.marked_at or (state.updated_at if marks else None)
    edited = state.edited_at or (state.updated_at if state.edits else None)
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


async def _apply_edits(
    db: AsyncSession,
    asset: models.Asset,
    state: models.MetadataState,
    change: schemas.EditsChange,
    changed_at: datetime,
    known_at: datetime,
    device: str,
) -> str | None:
    """Returns the name of the version that keeps the edits that lost."""
    turn = ((asset.turn or 0) - change.turn) % 4
    base = _turned(_payload(change.base), turn)
    new = _turned(_payload(change.now), turn)
    current = _stored(state.edits)
    if _same(new, current):
        return None
    kept = None
    if not _same(base, current):
        if changed_at < known_at:
            return await _keep_version(db, state.link_id, device, changed_at, new)
        kept = await _keep_version(db, state.link_id, "Arciva", known_at, current)
    others = {k: v for k, v in (state.edits or {}).items() if k != "quick_fix"}
    state.edits = {**others, **({"quick_fix": new} if new else {})} or None
    state.edited_at = changed_at
    return kept


async def _find_links(
    db: AsyncSession, user_id: UUID, photos: Iterable[schemas.PhotoChange]
) -> dict[tuple[UUID, UUID], tuple[models.Asset, models.ProjectAsset]]:
    link = models.ProjectAsset
    rows = await db.execute(
        select(models.Asset, link)
        .join(link, link.asset_id == models.Asset.id)
        .where(
            link.user_id == user_id,
            models.Asset.user_id == user_id,
            link.project_id.in_({photo.project_id for photo in photos}),
            link.asset_id.in_({photo.asset_id for photo in photos}),
        )
        # The pair may have changed since the session read the photo.
        .execution_options(populate_existing=True)
    )
    return {(row.project_id, row.asset_id): (asset, row) for asset, row in rows}


async def _partners(
    db: AsyncSession, links: Iterable[models.ProjectAsset]
) -> dict[UUID, tuple[models.Asset, models.ProjectAsset]]:
    """The other photo of each pair, which has the same stars, by link."""
    link = models.ProjectAsset
    pairs = {row.pair_id: row for row in links if row.pair_id}
    if not pairs:
        return {}
    rows = await db.execute(
        select(models.Asset, link)
        .join(link, link.asset_id == models.Asset.id)
        .where(link.pair_id.in_(pairs))
    )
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


async def _locked_states(
    db: AsyncSession, links: Iterable[models.ProjectAsset]
) -> dict[UUID, models.MetadataState]:
    """By link. Two devices can send changes of the same photo at once."""
    states = await ensure_states_for_links(
        db, list({row.id: row for row in links}.values())
    )
    await db.execute(
        select(models.MetadataState)
        .where(models.MetadataState.link_id.in_(states))
        .order_by(models.MetadataState.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    return states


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
    state = (await _locked_states(db, [link]))[link.id]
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
    partners = await _partners(db, [link for _, link in links.values()])
    rows = [
        *(link for _, link in links.values()),
        *(row for _, row in partners.values()),
    ]
    states = await _locked_states(db, rows)
    times = {link_id: _times(state) for link_id, state in states.items()}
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
        version = None
        if edits:
            edited.append(asset.id)
            version = await _apply_edits(
                db,
                asset,
                state,
                edits,
                on_time(edits.changed_at),
                times[link.id].edited,
                body.device,
            )
        merged.append(schemas.MergedPhoto(**ids, result="saved", version=version))
    await quick_fixes.edits_arrived(db, edited)
    await db.commit()
    annotations.write_later(marked.values())
    return merged
