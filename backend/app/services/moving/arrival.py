"""Gives a photo that arrived what another program knew about it."""

from __future__ import annotations

import asyncio
import logging
from typing import Any
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ... import models
from ...adapters.raw_py import RawPyAdapterError
from ...constants import RAW_EXTENSIONS
from ...decoding.raw import RawDecoder
from ...storage import PosixStorage
from .. import home_files, quick_fixes
from ..links import link_asset_to_project
from ..metadata_states import ensure_state_for_link
from ..photo_index import DESCRIPTION_TAG, index_photo, photo_description
from ..turning import turn_edits, turn_photos
from . import adobe, capture_one
from .edits import PhotoFacts
from .light import light_of_camera
from .record import PhotoRecord, Version, clean_keywords, label_color
from .xmp import record_in_photo

logger = logging.getLogger("arciva.moving")

APPS = {
    "lightroom": "Lightroom",
    "capture-one": "Capture One",
    "luminar": "Luminar",
    "dxo": "DxO PhotoLab",
    "on1": "ON1 Photo RAW",
    "apple-photos": "Apple Photos",
    "google-photos": "Google Photos",
    "darktable": "darktable",
}
#: More would only fill the list of projects.
_MAX_COPIES = 5
#: Quarters of a full turn, clockwise, and whether the photo is mirrored first.
_ORIENTATIONS = {
    1: (0, False),
    2: (0, True),
    3: (2, False),
    4: (2, True),
    5: (3, True),
    6: (1, False),
    7: (1, True),
    8: (3, False),
}
#: LibRaw has numbers of its own.
_FLIPS = {0: 1, 3: 3, 5: 8, 6: 6}


async def bring_over(
    db: AsyncSession, asset: models.Asset, storage: PosixStorage, *, is_new: bool
) -> None:
    """Rating, keywords, projects and edits of the photo from another program.

    What the user did in Arciva is never replaced. A photo must not be lost because of
    this, so failures are only logged.
    """
    # A failure expires the photo.
    asset_id = asset.id
    try:
        await _bring_over(db, asset, storage, is_new)
    except Exception:
        logger.exception("bring_over: asset=%s failed", asset_id)
        await db.rollback()
        await db.refresh(asset)


async def _bring_over(
    db: AsyncSession, asset: models.Asset, storage: PosixStorage, is_new: bool
) -> None:
    rows = (
        await db.scalars(
            select(models.ArrivingRecord).where(
                models.ArrivingRecord.asset_id == asset.id
            )
        )
    ).all()
    if not rows:
        if is_new:
            await _rate_links(db, asset, record_in_photo(asset.metadata_json))
        return

    records: list[tuple[str, PhotoRecord]] = []
    for row in rows:
        record = PhotoRecord.from_json(row.record)
        if row.move_photo_id is None:
            record.add(record_in_photo(asset.metadata_json))
        records.append((row.app, record))

    _describe(asset, [record for _, record in records])
    await db.commit()
    if is_new:
        await _turn(db, asset, records[0][1])

    facts = await _facts(asset, storage, [record for _, record in records])
    for app, record in records:
        for title, key, tags, version in _places(app, record, asset):
            project_id = await _project(db, asset.user_id, title, key, tags)
            link, _ = await link_asset_to_project(
                db, project_id=project_id, asset=asset, user_id=asset.user_id
            )
            state = await ensure_state_for_link(db, link)
            _fill(state, version)
            if not state.edits and version.edits:
                state.edits = _edits(asset, version, facts)
                await quick_fixes.edits_arrived(db, [asset.id])
    for row in rows:
        if row.move_photo_id:
            photo = await db.get(models.MovePhoto, row.move_photo_id)
            if photo:
                photo.asset_id = asset.id
        await db.delete(row)
    asset.reference_count = await db.scalar(
        select(func.count())
        .select_from(models.ProjectAsset)
        .where(models.ProjectAsset.asset_id == asset.id)
    )
    await db.commit()


def _describe(asset: models.Asset, records: list[PhotoRecord]) -> None:
    words = list(asset.keywords or [])
    for record in records:
        words += record.keywords
        # Orange, or a name the user made up.
        words += [
            version.label
            for version in (record, *record.copies)
            if version.label and not label_color(version.label)
        ]
        if record.description and not photo_description(asset.metadata_json):
            asset.metadata_json = {
                **(asset.metadata_json or {}),
                DESCRIPTION_TAG: record.description,
            }
    asset.keywords = clean_keywords(words) or None
    index_photo(asset)


def _fill(state: models.MetadataState, version: Version) -> None:
    """Rate the photo, unless the user has done that."""
    if not state.rating and version.rating:
        state.rating = min(version.rating, 5)
    if state.color_label == models.ColorLabel.NONE:
        if color := label_color(version.label):
            state.color_label = models.ColorLabel(color)
    if not state.picked and not state.rejected:
        state.picked, state.rejected = version.pick > 0, version.pick < 0


async def _rate_links(
    db: AsyncSession, asset: models.Asset, record: PhotoRecord
) -> None:
    """The rating in the file of a photo that was simply imported into a project."""
    if not (record.rating or record.label or record.pick):
        return
    links = await db.scalars(
        select(models.ProjectAsset).where(models.ProjectAsset.asset_id == asset.id)
    )
    for link in links.all():
        _fill(await ensure_state_for_link(db, link), record)
    await db.commit()


def _places(
    app: str, record: PhotoRecord, asset: models.Asset
) -> list[tuple[str, str, list[str], Version]]:
    """The projects for a photo: title, origin, tags and how the photo is rated there."""
    name = APPS.get(app, "another app")
    places: list[tuple[str, str, list[str], Version]] = []
    for album in record.albums:
        *sets, title = album.split("/")
        places.append((title, f"{app}:{album}", sets, record))
    if not places and not record.is_empty:
        # Only photos in projects have a rating and edits.
        year = record.year or (asset.taken_at.year if asset.taken_at else None)
        title = f"From {name} {year}" if year else f"From {name}"
        places.append((title, f"{app}::{year or ''}", [], record))
    for count, copy in enumerate(record.copies[:_MAX_COPIES], start=1):
        title = "Virtual copies" if count == 1 else f"Virtual copies {count}"
        places.append((title, f"{app}::copies-{count}", [name], copy))
    return places


async def _project(
    db: AsyncSession, user_id: UUID, title: str, key: str, tags: list[str]
) -> UUID:
    key = key[:500]
    query = select(models.Project.id).where(
        models.Project.user_id == user_id, models.Project.moved_from == key
    )
    if known := await db.scalar(query):
        return known
    project = models.Project(
        user_id=user_id,
        title=title[:200] or "Untitled project",
        tags=[tag[:64] for tag in dict.fromkeys(tags)],
        moved_from=key,
    )
    try:
        async with db.begin_nested():
            db.add(project)
    except IntegrityError:
        # Another photo of the album was faster.
        return (await db.scalars(query)).one()
    return project.id


def _in_file(asset: models.Asset) -> tuple[int, bool]:
    """The orientation in the file: quarters clockwise, and whether it is mirrored."""
    metadata = asset.metadata_json or {}
    raw = metadata.get("rawpy")
    flip = raw.get("flip") if isinstance(raw, dict) else None
    value = _FLIPS.get(flip, metadata.get("EXIF:Orientation", 1))
    return _ORIENTATIONS.get(value if isinstance(value, int) else 1, (0, False))


def _wanted(version: Version) -> tuple[int, bool] | None:
    """The orientation in the other program, if it is known."""
    if version.edits_of == "capture-one":
        quarters = capture_one.quarters_of(version.edits)
        return None if quarters is None else (quarters, False)
    return _ORIENTATIONS.get(version.orientation or 0)


async def _turn(db: AsyncSession, asset: models.Asset, record: PhotoRecord) -> None:
    wanted, in_file = _wanted(record), _in_file(asset)
    if wanted is None or wanted[1] != in_file[1]:
        return
    turn = (wanted[0] - in_file[0]) % 4
    if quarters := (turn - (asset.turn or 0)) % 4:
        await turn_photos(db, [asset.id], quarters, user_id=asset.user_id)
        await db.refresh(asset)
    elif asset.turn is None:
        # It is meant to be this way.
        asset.turn = 0
        await db.commit()


async def _facts(
    asset: models.Asset, storage: PosixStorage, records: list[PhotoRecord]
) -> PhotoFacts | None:
    edits = [version.edits for r in records for version in (r, *r.copies)]
    if not any(edits) or not asset.width or not asset.height:
        return None
    size = (asset.width, asset.height)
    if (_in_file(asset)[0] + (asset.turn or 0)) % 2:
        size = size[::-1]
    suffix = "." + asset.original_filename.rpartition(".")[2].lower()
    is_raw = suffix in RAW_EXTENSIONS
    light = balance = None
    if is_raw and any({"Temperature", "balance"} & set(entry) for entry in edits):
        try:
            path = await home_files.bring(storage, asset.storage_uri, also_empty=True)
            known = await asyncio.to_thread(RawDecoder().white_balance, path)
        except (RawPyAdapterError, OSError) as exc:
            logger.warning("bring_over: asset=%s no balance: %s", asset.id, exc)
            known = None
        if known:
            balance = tuple(known[0])
            light = light_of_camera(*known)
    maker = str((asset.metadata_json or {}).get("EXIF:Make") or "")
    return PhotoFacts(size, is_raw, maker, light, balance)


def _edits(
    asset: models.Asset, version: Version, facts: PhotoFacts | None
) -> dict[str, Any] | None:
    if facts is None:
        return None
    translate = {
        "adobe": adobe.to_adjustments,
        "capture-one": capture_one.to_adjustments,
    }.get(version.edits_of or "")
    adjustments = translate(version.edits, facts) if translate else None
    if not adjustments:
        return None
    quarters, mirrored = _in_file(asset)
    if mirrored or (_wanted(version) or (0, False))[1]:
        # Its frame is that of the mirrored photo.
        adjustments.pop("crop", None)
        if not adjustments:
            return None
    return turn_edits({"quick_fix": adjustments}, quarters + (asset.turn or 0))
