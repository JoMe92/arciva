"""Finds people, animals and things in photos, with models on this computer.

The owner of the server can connect more computers that do it, see `helpers.py`.

Each account turns it on for itself, and people separately, as the vectors of faces are
biometric data. Which photos show the same one is decided in `subjects.py`.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import defaultdict
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import NamedTuple
from uuid import UUID

import numpy as np
from PIL import Image
from sqlalchemy import (
    ColumnElement,
    Select,
    and_,
    bindparam,
    delete,
    func,
    not_,
    or_,
    select,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from .. import models
from ..constants import VIDEO_FORMATS
from ..db import SessionLocal
from ..storage import PosixStorage
from . import (
    helpers,
    leases,
    photo_kinds,
    recognition_models,
    shown_records,
    subjects,
    thing_kinds,
)
from .app_settings import get_app_setting, set_app_setting
from .derivatives import find_preview
from .leases import Held
from .model_files import ModelUnavailable
from .pairing import find_partner
from .recognition_models import FACE_MODEL, LOOK_MODEL, Box, Face, Found
from .recognition_settings import (
    PREFIX,
    ScanSettings,
    hold_settings,
    load_settings,
    save_settings,
)
from .shown_records import count_records

logger = logging.getLogger("arciva.scan")

MAX_ATTEMPTS = 3
#: Raised when people are found in a better way. The user is then offered to have older
#: photos looked at again.
PEOPLE_LOOK = 3
#: Raised when faces are grouped in a better way. The groups are then made anew.
GROUPING = 2
POLL_SECONDS = 5
#: How long to wait after the models could not be loaded.
PAUSE_SECONDS = 300
#: More would be things nobody looks for.
MAX_THINGS = 10
MAX_PEOPLE = 20
#: Of the preview. Of smaller things, too little can be seen.
MIN_SIDE = 48
MIN_FACE_SIDE = 28
CLEAR_FACE_SIDE = 60
CLEAR_FACE_SCORE = 0.8
#: A new scan finds the same thing if its place overlaps by this much.
_SAME_PLACE = 0.5
#: Two looks at a photo found the same face.
_SAME_FACE = 0.3
#: What the user marks is one that was found already.
_SAME_THING = 0.75
#: Whoever stored the faces of a photo is no longer busy with them after this.
GROUPED_WITHIN = timedelta(minutes=10)
#: Share one load of the account's faces, even when several helpers finish together.
GROUP_PHOTOS = 8
GROUP_SECONDS = 20

_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="photo-scan")


class Seen(NamedTuple):
    kind: str
    label: str | None
    score: float | None
    box: Box
    look: np.ndarray | None = None
    face_box: Box | None = None
    face: np.ndarray | None = None
    face_clear: bool = False


def turned(box: Sequence[float], quarters: int | None) -> Box:
    """The same place after the photo was turned clockwise."""
    x, y, width, height = box
    for _ in range((quarters or 0) % 4):
        x, y, width, height = 1 - y - height, x, height, width
    return max(0.0, x), max(0.0, y), width, height


# --- which photos ---


def _can_be_scanned():
    asset = models.Asset
    return (
        asset.status == models.AssetStatus.READY,
        func.upper(asset.format).not_in(VIDEO_FORMATS),
    )


def _done(settings: ScanSettings) -> ColumnElement[bool]:
    scan = models.PhotoScan
    done = [scan.status == models.AnalysisStatus.DONE]
    if settings.things:
        done.append(scan.with_things.is_(True))
    if settings.people:
        done.append(scan.with_people.is_(True))
        # Without a value, a comparison would be neither true nor false.
        done.append(func.coalesce(scan.people_look, 0) == PEOPLE_LOOK)
    return and_(*done)


async def queue_photos(
    db: AsyncSession, user_id: UUID, asset_ids: Sequence[UUID] | None = None
) -> int:
    """Have these photos looked at, or all that were not yet."""
    settings = await load_settings(db, user_id)
    scan = models.PhotoScan
    # Joined, as this runs for each imported photo: a list of all photos that were
    # looked at takes a second in a large library.
    query = (
        select(models.Asset.id, scan.asset_id)
        .outerjoin(scan, scan.asset_id == models.Asset.id)
        .where(
            models.Asset.user_id == user_id,
            *_can_be_scanned(),
            or_(
                scan.asset_id.is_(None),
                and_(
                    scan.status != models.AnalysisStatus.WAITING, not_(_done(settings))
                ),
            ),
        )
    )
    if asset_ids is not None:
        query = query.where(models.Asset.id.in_(asset_ids))
    wanted = (await db.execute(query)).all()
    again = [{"asset_id": known} for _, known in wanted if known]
    if again:
        await db.execute(
            update(scan),
            [
                {**row, "status": models.AnalysisStatus.WAITING, "attempts": 0}
                for row in again
            ],
        )
    db.add_all(
        [scan(asset_id=id_, user_id=user_id) for id_, known in wanted if not known]
    )
    return len(wanted)


async def queue_imported(db: AsyncSession, asset: models.Asset) -> None:
    if (await load_settings(db, asset.user_id)).enabled:
        await queue_photos(db, asset.user_id, [asset.id])
        await db.commit()


async def try_again(db: AsyncSession) -> None:
    """The photos of all accounts that could not be looked at."""
    scan = models.PhotoScan
    await db.execute(
        update(scan)
        .where(scan.status == models.AnalysisStatus.FAILED)
        .values(status=models.AnalysisStatus.WAITING, attempts=0)
        .execution_options(synchronize_session=False)
    )
    await db.commit()


async def forget_waiting(db: AsyncSession, user_id: UUID) -> None:
    await db.execute(
        delete(models.PhotoScan).where(
            models.PhotoScan.user_id == user_id,
            models.PhotoScan.status == models.AnalysisStatus.WAITING,
        )
    )


class Counts(NamedTuple):
    new: int
    waiting: int
    done: int
    failed: int


async def count_photos(
    db: AsyncSession, user_id: UUID, settings: ScanSettings
) -> Counts:
    scan = models.PhotoScan
    found = await count_records(
        db,
        user_id,
        scan,
        (scan.status, scan.with_things, scan.with_people, scan.people_look),
    )
    waiting = done = failed = 0
    for (status, things, people, look), count in found.items():
        if status == models.AnalysisStatus.WAITING:
            waiting += count
        elif status == models.AnalysisStatus.FAILED:
            failed += count
        # Otherwise something was turned on since then, or is found better now.
        elif things >= settings.things and (
            not settings.people or (people and look == PEOPLE_LOOK)
        ):
            done += count
    photos = await shown_records.count_photos(db, user_id, *_can_be_scanned())
    new = max(0, photos - waiting - done - failed)
    return Counts(new=new, waiting=waiting, done=done, failed=failed)


async def forget_people(db: AsyncSession, user_id: UUID) -> None:
    """Deletes everything that recognises a person, and the names of people."""
    thing, vector, subject = models.PhotoThing, models.ThingVector, models.Subject
    people = select(thing.id).where(
        thing.user_id == user_id, thing.kind == thing_kinds.PERSON
    )
    await db.execute(
        delete(vector)
        .where(vector.thing_id.in_(people))
        .execution_options(synchronize_session=False)
    )
    await db.execute(
        update(thing)
        .where(thing.user_id == user_id, thing.kind == thing_kinds.PERSON)
        .values(
            face_box=None,
            face_clear=False,
            subject_id=None,
            confirmed=False,
        )
        .execution_options(synchronize_session=False)
    )
    await db.execute(
        delete(subject)
        .where(subject.user_id == user_id, subject.kind == thing_kinds.PERSON)
        .execution_options(synchronize_session=False)
    )
    await db.execute(
        update(models.PhotoScan)
        .where(models.PhotoScan.user_id == user_id)
        .values(with_people=False, faces_wait_since=None)
        .execution_options(synchronize_session=False)
    )


async def forget_things(db: AsyncSession, user_id: UUID) -> None:
    """Deletes all but the people, also what the user named."""
    for table in (models.PhotoThing, models.Subject):
        await db.execute(
            delete(table)
            .where(table.user_id == user_id, table.kind != thing_kinds.PERSON)
            .execution_options(synchronize_session=False)
        )
    await db.execute(
        update(models.PhotoScan)
        .where(models.PhotoScan.user_id == user_id)
        .values(with_things=False)
        .execution_options(synchronize_session=False)
    )


async def forget_all(db: AsyncSession, user_id: UUID) -> None:
    """Deletes all that was found, also what the user named."""
    for table in (models.PhotoThing, models.Subject, models.PhotoScan):
        await db.execute(
            delete(table)
            .where(table.user_id == user_id)
            .execution_options(synchronize_session=False)
        )


# --- looking at a photo ---


def _side(box: Box, image: Image.Image) -> float:
    return min(box[2] * image.width, box[3] * image.height)


def _center_in(face: Face, box: Box) -> bool:
    x, y = face.box[0] + face.box[2] / 2, face.box[1] + face.box[3] / 2
    left, top, width, height = box
    return left <= x <= left + width and top <= y <= top + height


def _fit(face: Face, person: Box) -> float:
    """How well a face is where the head of this person should be. 0 if not at all.

    In a group, the box of one person often holds the faces of others too. The own one
    is near the top, in the middle, and has the right size.
    """
    left, top, width, height = person
    if not _center_in(face, (left, top, width, height * 0.7)):
        return 0.0
    aside = abs(face.box[0] + face.box[2] / 2 - left - width / 2) / width
    below = max(0.0, face.box[1] - top) / height
    wide = min(1.0, face.box[2] / width / 0.3)
    return (1 - aside) * (1 - below) * wide


def _find_people(
    image: Image.Image, found: list[Found], animals: Sequence[Found] = ()
) -> list[tuple[Found, Face | None]]:
    """The people with their faces. Each face belongs to one of them only."""
    faces = [
        face
        for face in recognition_models.find_all_faces(image)
        if _side(face.box, image) >= MIN_FACE_SIDE
    ]
    pairs = sorted(
        (
            (fit, person, face)
            for person, one in enumerate(found)
            for face, other in enumerate(faces)
            if (fit := _fit(other, one.box))
        ),
        reverse=True,
    )
    own: dict[int, int] = {}
    for _, person, face in pairs:
        if person not in own and face not in own.values():
            own[person] = face
    people: list[tuple[Found, Face | None]] = []
    known = list(faces)
    for index, person in enumerate(found):
        face = faces[own[index]] if index in own else None
        if face is None and person.box[3] < 0.7:
            face = _look_closer(image, person.box, known)
            if face:
                known.append(face)
        people.append((person, face))
    # A portrait can be so close that no person is found around the face.
    for index, face in enumerate(faces):
        if index in own.values():
            continue
        # The model also takes the faces of dogs for those of people.
        if any(_center_in(face, animal.box) for animal in animals):
            continue
        people.append((Found(face.box, "Person", face.score), face))
    return people


def _look_closer(image: Image.Image, box: Box, known: Sequence[Face]) -> Face | None:
    left, top, width, height = box
    upper = (left, top, width, height * 0.6)
    part = recognition_models.cut_out(image, upper, margin=0)
    size = np.array([part.width / image.width, part.height / image.height], np.float32)
    start = np.array([left, top], np.float32)
    best, closest = 0.0, None
    for face in recognition_models.find_faces(part):
        if _side(face.box, part) < MIN_FACE_SIDE:
            continue
        x, y, w, h = face.box
        place = (
            float(left + x * size[0]),
            float(top + y * size[1]),
            float(w * size[0]),
            float(h * size[1]),
        )
        # A neighbour in front can be larger than the face we are looking for.
        if any(recognition_models.overlap(place, f.box) >= _SAME_FACE for f in known):
            continue
        candidate = face._replace(box=place, points=face.points * size + start)
        fit = _fit(candidate, box)
        if fit > best:
            best, closest = fit, candidate
    return closest


def _weight(found: Found) -> float:
    return found.score * (found.box[2] * found.box[3]) ** 0.5


def _with_face(seen: Seen, image: Image.Image, face: Face) -> Seen:
    return seen._replace(
        face_box=face.box,
        face=recognition_models.describe_face(image, face),
        face_clear=face.score >= CLEAR_FACE_SCORE
        and _side(face.box, image) >= CLEAR_FACE_SIDE,
    )


def look_at(image: Image.Image, settings: ScanSettings) -> list[Seen]:
    """Everything in an upright photo that is worth remembering."""
    found = recognition_models.find_things(image)
    is_person = {
        id(f): thing_kinds.kind_of(f.label) == thing_kinds.PERSON for f in found
    }
    people = sorted((f for f in found if is_person[id(f)]), key=_weight, reverse=True)
    things = [
        f for f in found if not is_person[id(f)] and _side(f.box, image) >= MIN_SIDE
    ]
    things = sorted(things, key=_weight, reverse=True)[:MAX_THINGS]
    animals = [f for f in found if thing_kinds.kind_of(f.label) == "animal"]
    describe = recognition_models.describe
    seen: list[Seen] = []
    if settings.things:
        seen.append(Seen(thing_kinds.WHOLE, None, None, (0, 0, 1, 1), describe(image)))
        for thing in things:
            look = describe(recognition_models.cut_out(image, thing.box))
            kind = thing_kinds.kind_of(thing.label)
            seen.append(Seen(kind, thing.label, thing.score, thing.box, look))
    people = people[:MAX_PEOPLE]
    if not settings.people:
        # That there is a person says nothing about who it is.
        return seen + [
            Seen(thing_kinds.PERSON, p.label, p.score, p.box) for p in people
        ]
    for person, face in _find_people(image, people, animals):
        # For a close portrait the face itself stands in for the missing body.
        clothes = None
        has_body = face is None or person.box != face.box
        if has_body and _side(person.box, image) >= MIN_SIDE:
            clothes = describe(recognition_models.cut_out(image, person.box))
        known = Seen(
            thing_kinds.PERSON, person.label, person.score, person.box, clothes
        )
        seen.append(_with_face(known, image, face) if face else known)
    return seen


def look_at_file(path: Path, settings: ScanSettings) -> list[Seen]:
    with Image.open(path) as file:
        image = file.convert("RGB")
    return look_at(image, settings)


# --- storing it ---


def _add_vectors(db: AsyncSession, row: models.PhotoThing, seen: Seen) -> None:
    for model, vector in ((LOOK_MODEL, seen.look), (FACE_MODEL, seen.face)):
        if vector is not None:
            data = recognition_models.as_bytes(vector)
            db.add(models.ThingVector(thing_id=row.id, model=model, vector=data))


def _people_again(
    known: Sequence[models.PhotoThing], seen: Sequence[Seen], quarters: int
) -> dict[int, models.PhotoThing]:
    """Reserve matching faces before a body can claim its neighbour's answers."""
    people = {row.id: row for row in known if row.kind == thing_kinds.PERSON}
    if not people:
        return {}
    pairs: list[tuple[bool, float, int, UUID]] = []
    for index, one in enumerate(seen):
        if one.kind != thing_kinds.PERSON:
            continue
        box = turned(one.box, -quarters)
        face = turned(one.face_box, -quarters) if one.face_box else None
        for row in people.values():
            if row.face_box and face:
                # Different faces rule out a match even with identical bodies.
                shared = recognition_models.overlap(tuple(row.face_box), face)
                if shared >= _SAME_FACE:
                    pairs.append((True, shared, index, row.id))
            elif not row.marked:
                shared = recognition_models.overlap(tuple(row.box), box)
                if shared >= _SAME_PLACE:
                    pairs.append((False, shared, index, row.id))
    own: dict[int, models.PhotoThing] = {}
    for _, _, index, id_ in sorted(pairs, reverse=True):
        if index not in own and id_ in people:
            own[index] = people.pop(id_)
    return own


async def _store(
    db: AsyncSession,
    asset: models.Asset,
    quarters: int,
    seen: list[Seen],
    *,
    people_only: bool = False,
) -> list[UUID]:
    """Keeps what the user said about things that are found again.

    Returns the people with a new face.
    """
    thing = models.PhotoThing
    refusal = models.ThingRefusal
    has_refusal = select(refusal.thing_id).where(refusal.thing_id == thing.id).exists()
    query = select(thing, has_refusal).where(
        thing.asset_id == asset.id, thing.user_id == asset.user_id
    )
    if people_only:
        query = query.where(thing.kind == thing_kinds.PERSON)
    known: list[models.PhotoThing] = []
    refused: set[UUID] = set()
    for row, said_no in await db.execute(query):
        known.append(row)
        if said_no and row.kind == thing_kinds.PERSON:
            refused.add(row.id)
    people = _people_again(known, seen, quarters)
    faces: list[UUID] = []
    left_behind: set[UUID] = set()
    left = {row.id: row for row in known if not row.marked}
    for index, one in enumerate(seen):
        box = turned(one.box, -quarters)
        face_box = turned(one.face_box, -quarters) if one.face_box else None
        if one.kind == thing_kinds.PERSON:
            same = people.get(index)
            if same and same.marked:
                continue
        else:
            same = max(
                (row for row in left.values() if row.kind == one.kind),
                key=lambda row: recognition_models.overlap(tuple(row.box), box),
                default=None,
            )
            if same and recognition_models.overlap(tuple(same.box), box) < _SAME_PLACE:
                same = None
        if same:
            row = left.pop(same.id)
        else:
            row = thing(asset_id=asset.id, user_id=asset.user_id, kind=one.kind)
            db.add(row)
        if same and one.kind == thing_kinds.PERSON:
            if row.hidden and row.label is None:
                # Found again, possibly just the body this time.
                row.hidden = False
                row.label, row.score, row.box = one.label, one.score, list(box)
            if row.face_box and not face_box:
                # A body alone must not replace the face the user answered about.
                if row.confirmed or row.hidden or row.id in refused:
                    continue
            if row.subject_id and not row.confirmed and not (row.face_box and face_box):
                left_behind.add(row.subject_id)
                row.subject_id = None
        row.label, row.score, row.box = one.label, one.score, list(box)
        row.face_box = list(face_box) if face_box else None
        row.face_clear = one.face_clear
        await db.flush()
        await db.execute(
            delete(models.ThingVector).where(models.ThingVector.thing_id == row.id)
        )
        _add_vectors(db, row, one)
        if one.face is not None and row.subject_id is None and not row.hidden:
            faces.append(row.id)
    for row in left.values():
        if not (row.confirmed or row.hidden):
            if row.subject_id:
                left_behind.add(row.subject_id)
            if row.id in refused:
                # Deleting it would cascade to the refusals. An automatic person
                # without a detector label is missing, unlike one the user hid.
                row.hidden, row.subject_id = True, None
                row.label, row.score = None, None
            else:
                await db.delete(row)
    await db.flush()
    for subject_id in left_behind:
        await subjects.forget_if_empty(db, subject_id)
    return faces


async def _take_from_partner(
    db: AsyncSession,
    asset: models.Asset,
    scan: models.PhotoScan,
    settings: ScanSettings,
) -> bool:
    """Both files of a RAW and JPEG pair show the same, so one of them is enough."""
    source = scan.same_as
    if source is None:
        partner = await find_partner(db, asset)
        if not partner:
            return False
        source = partner.id
    other = models.PhotoScan
    known = await db.scalar(
        select(other).where(other.asset_id == source, other.user_id == asset.user_id)
    )
    if known and known.same_as:
        return False
    if (
        known
        and known.status == models.AnalysisStatus.DONE
        and settings.people <= known.with_people
        and settings.things <= known.with_things
        and (not settings.people or known.people_look == PEOPLE_LOOK)
    ):
        scan.same_as = source
        return True
    if scan.same_as:
        # The source failed or is unavailable. Keep its answers when looking
        # at the remaining file, and use that one for both from now on.
        await _inherit_findings(db, scan, known)
        if known:
            known.same_as = asset.id
    return False


class Look(NamedTuple):
    """What has to be looked at."""

    #: None if there is no picture of the photo.
    file: Path | None
    settings: ScanSettings
    quarters: int


async def prepare(db: AsyncSession, held: Held) -> Look | None:
    """None if there is nothing to look at any more. The lease has ended then."""
    asset_id = held.subject_id
    asset = await db.get(models.Asset, asset_id)
    scan = await db.get(models.PhotoScan, asset_id)
    if asset is None or scan is None:
        await leases.give_back(db, held)
        return None
    settings = await load_settings(db, asset.user_id)
    own_things = await db.scalar(
        select(func.count())
        .select_from(models.PhotoThing)
        .where(
            models.PhotoThing.asset_id == asset_id,
            models.PhotoThing.user_id == asset.user_id,
        )
    )
    if not own_things and await _take_from_partner(db, asset, scan, settings):
        scan.status = models.AnalysisStatus.DONE
        scan.with_people, scan.with_things = settings.people, settings.things
        scan.people_look = PEOPLE_LOOK if settings.people else None
        await db.flush()
        await photo_kinds.sort_photos(db, asset.user_id, [asset_id])
        await leases.give_back(db, held)
        return None
    # When only the way of finding people changed, keep the current scene
    # and object vectors. Helpers receive the same reduced job as the server.
    if (
        settings.people
        and settings.things
        and scan.with_things
        and not scan.same_as
        and (not scan.with_people or scan.people_look != PEOPLE_LOOK)
    ):
        thing, vector = models.PhotoThing, models.ThingVector
        whole = await db.scalar(
            select(thing.id)
            .join(vector, vector.thing_id == thing.id)
            .where(
                thing.asset_id == asset_id,
                thing.user_id == asset.user_id,
                thing.kind == thing_kinds.WHOLE,
                vector.model == LOOK_MODEL,
            )
            .limit(1)
        )
        if whole:
            settings = settings._replace(things=False)
    # Its other file is not ready any more.
    scan.same_as = None
    await db.commit()
    file = find_preview(asset, PosixStorage.from_env())
    return Look(file[1] if file else None, settings, asset.turn or 0)


async def store(held: Held, look: Look, seen: list[Seen] | None) -> bool:
    """What was found, or None if that failed on this server.

    False if somebody else has this work by now. The result is then lost.
    """
    asset_id, settings = held.subject_id, look.settings
    async with SessionLocal() as db:
        if not await leases.finish(db, held, worked=seen is not None):
            await db.rollback()
            return False
        scan = await db.get(models.PhotoScan, asset_id)
        asset = await db.get(models.Asset, asset_id)
        # Turned off, or deleted in the meantime.
        now = await hold_settings(db, scan.user_id) if scan else ScanSettings()
        if scan is None or asset is None or not now.enabled:
            await db.commit()
            return True
        if seen is None:
            scan.attempts += 1
            if scan.attempts >= MAX_ATTEMPTS or look.file is None:
                scan.status = models.AnalysisStatus.FAILED
            await db.commit()
            return True
        if not settings.things or not now.things:
            seen = [one for one in seen if one.kind == thing_kinds.PERSON]
        if not settings.people or not now.people:
            # The consent may have ended while the photo was looked at.
            seen = [
                (
                    one._replace(look=None, face=None, face_box=None, face_clear=False)
                    if one.kind == thing_kinds.PERSON
                    else one
                )
                for one in seen
            ]
        faces = await _store(
            db, asset, look.quarters, seen, people_only=not settings.things
        )
        await photo_kinds.after_look(db, asset)
        scan.status = models.AnalysisStatus.DONE
        scan.with_people = settings.people and now.people
        scan.people_look = PEOPLE_LOOK if scan.with_people else None
        scan.with_things = now.things and (settings.things or scan.with_things)
        scan.faces_wait_since = datetime.now(timezone.utc) if faces else None
        user_id = asset.user_id
        more = False
        if faces or user_id in _collecting:
            more = (
                await db.scalar(
                    select(models.PhotoScan.asset_id)
                    .where(
                        models.PhotoScan.user_id == user_id,
                        models.PhotoScan.status == models.AnalysisStatus.WAITING,
                        models.PhotoScan.asset_id != asset_id,
                    )
                    .limit(1)
                )
                is not None
            )
        await db.commit()
    batch = _collecting.get(user_id)
    if faces:
        if batch is None or batch.ready.is_set():
            batch = _collecting[user_id] = _FaceBatch(user_id, batch)
        batch.photos.add(asset_id)
    if batch and (not more or len(batch.photos) >= GROUP_PHOTOS):
        batch.ready.set()
        await asyncio.shield(batch.task)
    return True


class _FaceBatch:
    """Only photo IDs wait in memory. The database remembers interrupted work."""

    def __init__(self, user_id: UUID, previous: _FaceBatch | None) -> None:
        self.photos: set[UUID] = set()
        self.ready = asyncio.Event()
        self.task = asyncio.create_task(self._run(user_id, previous))

    async def _run(self, user_id: UUID, previous: _FaceBatch | None) -> None:
        try:
            # The last photo may fail or be taken by another computer.
            try:
                async with asyncio.timeout(GROUP_SECONDS):
                    await self.ready.wait()
            except TimeoutError:
                self.ready.set()
            # A helper finishing one batch need never wait for the next.
            if previous:
                await asyncio.wait({previous.task})
            await group_waiting(user_id, self.photos)
        except Exception:
            # The photos are stored. The worker retries from the markers.
            logger.exception("store: faces not grouped")
        finally:
            if _collecting.get(user_id) is self:
                del _collecting[user_id]


_collecting: dict[UUID, _FaceBatch] = {}


async def _group(
    db: AsyncSession,
    user_id: UUID,
    photos: dict[UUID, datetime],
    faces: Sequence[UUID],
) -> None:
    if not await subjects.group_faces(db, user_id, faces):
        return
    # Another scan or a correction may have requested a new comparison meanwhile.
    # Separate primary key lookups avoid a scan of the account on SQLite.
    table = models.PhotoScan.__table__
    await db.execute(
        update(table)
        .where(
            table.c.user_id == user_id,
            table.c.asset_id == bindparam("photo"),
            table.c.faces_wait_since == bindparam("requested"),
        )
        .values(faces_wait_since=None),
        [{"photo": photo, "requested": since} for photo, since in photos.items()],
    )
    await db.commit()


async def group_waiting(
    account: UUID | None = None, batch: set[UUID] | None = None
) -> None:
    """Compare a batch, or recover old markers left by an interrupted process.

    Read the current faces after waiting, as a user may have changed them.
    """
    scan, thing = models.PhotoScan, models.PhotoThing
    query = select(
        scan.user_id, scan.asset_id, scan.faces_wait_since, thing.id
    ).outerjoin(
        thing,
        and_(
            thing.asset_id == scan.asset_id,
            thing.user_id == scan.user_id,
            thing.kind == thing_kinds.PERSON,
            thing.hidden.is_(False),
            thing.subject_id.is_(None),
            thing.face_box.is_not(None),
        ),
    )
    if account is not None:
        query = query.where(scan.user_id == account)
    if batch is not None:
        query = query.where(
            scan.asset_id.in_(batch),
            scan.faces_wait_since.is_not(None),
        )
    else:
        query = query.where(
            scan.faces_wait_since < datetime.now(timezone.utc) - GROUPED_WITHIN
        )
    photos: dict[UUID, dict[UUID, datetime]] = defaultdict(dict)
    faces: dict[UUID, list[UUID]] = defaultdict(list)
    async with SessionLocal() as db:
        for user_id, asset_id, since, thing_id in await db.execute(
            query.order_by(scan.faces_wait_since, scan.asset_id, thing.id)
        ):
            photos[user_id][asset_id] = since
            if thing_id:
                faces[user_id].append(thing_id)
        for user_id, waiting_photos in photos.items():
            await _group(db, user_id, waiting_photos, faces[user_id])


async def rebuild_old_groups() -> None:
    """Rebuild groups for accounts that used an earlier grouping method."""
    async with SessionLocal() as db:
        setting = models.AppSetting
        rows = await db.execute(
            select(setting.key, setting.value).where(setting.key.startswith(PREFIX))
        )
        users = [
            UUID(key.removeprefix(PREFIX))
            for key, value in rows
            if (known := ScanSettings(**value)).people and known.grouping != GROUPING
        ]
    for user_id in users:
        async with SessionLocal() as db:
            started = time.monotonic()
            if not await subjects.rebuild_groups(db, user_id):
                continue
            settings = await hold_settings(db, user_id)
            if settings.people:
                await save_settings(db, user_id, settings._replace(grouping=GROUPING))
            await db.commit()
            logger.info("faces grouped anew in %.0f s", time.monotonic() - started)


async def group_faces_again() -> None:
    await rebuild_old_groups()
    await group_waiting()


async def scan_photo(held: Held) -> None:
    """Raises ``ModelUnavailable`` if the photo should wait."""
    async with SessionLocal() as db:
        look = await prepare(db, held)
    if look is None:
        return
    seen: list[Seen] | None = None
    if look.file:
        try:
            async with leases.kept(held):
                seen = await asyncio.get_running_loop().run_in_executor(
                    _worker, look_at_file, look.file, look.settings
                )
        except ModelUnavailable:
            raise
        except Exception:
            logger.exception("scan_photo: asset=%s failed", held.subject_id)
    await store(held, look, seen)


# --- marked by the user ---


async def holder_of(db: AsyncSession, asset: models.Asset) -> models.PhotoScan | None:
    """The scan that has the things of a photo, maybe that of its other file."""
    scan = await db.get(models.PhotoScan, asset.id)
    if scan and scan.same_as:
        return await db.get(models.PhotoScan, scan.same_as)
    return scan


def _look_at_part(path: Path, kind: str, box: Box) -> Seen:
    with Image.open(path) as file:
        image = file.convert("RGB")
    look = recognition_models.describe(recognition_models.cut_out(image, box))
    seen = Seen(kind, None, None, box, look)
    if kind != thing_kinds.PERSON:
        return seen
    _, face = _find_people(image, [Found(box, "", 1.0)])[0]
    return _with_face(seen, image, face) if face else seen


async def mark(
    db: AsyncSession, asset: models.Asset, path: Path, kind: str, box: Box
) -> models.PhotoThing:
    """Remembers what the user marked in an upright photo, or finds what is known there.

    It is not committed yet, so that nothing stays if the user has turned this off
    meanwhile. Afterwards, `subjects.group_faces` finds out who it is.

    Raises ``ModelUnavailable``.
    """
    scan = await holder_of(db, asset)
    asset_id = scan.asset_id if scan else asset.id
    place = turned(box, -(asset.turn or 0))
    is_person = kind == thing_kinds.PERSON
    thing = models.PhotoThing
    known = await db.scalars(
        select(thing).where(
            thing.asset_id == asset_id,
            thing.user_id == asset.user_id,
            thing.kind != thing_kinds.WHOLE,
            (thing.kind == thing_kinds.PERSON) == is_person,
        )
    )
    best = max(
        known,
        key=lambda row: recognition_models.overlap(tuple(row.box), place),
        default=None,
    )
    if best and recognition_models.overlap(tuple(best.box), place) >= _SAME_THING:
        best.hidden = False
        return best
    # What follows takes seconds. Others can write in the meantime.
    await db.commit()
    seen = await asyncio.get_running_loop().run_in_executor(
        _worker, _look_at_part, path, kind, box
    )
    row = thing(
        asset_id=asset_id,
        user_id=asset.user_id,
        kind=kind,
        box=list(place),
        marked=True,
        face_clear=seen.face_clear,
    )
    if seen.face_box:
        row.face_box = list(turned(seen.face_box, -(asset.turn or 0)))
    db.add(row)
    await db.flush()
    _add_vectors(db, row, seen)
    await db.flush()
    return row


async def _inherit_findings(
    db: AsyncSession, staying: models.PhotoScan, source: models.PhotoScan | None
) -> None:
    thing = models.PhotoThing
    await db.execute(
        update(thing)
        .where(
            thing.asset_id == staying.same_as,
            thing.user_id == staying.user_id,
        )
        .values(asset_id=staying.asset_id)
        .execution_options(synchronize_session=False)
    )
    staying.same_as = None
    if source and source.faces_wait_since is not None:
        # A pending batch can still have the old id. Recovery needs the new one.
        staying.faces_wait_since = source.faces_wait_since
        source.faces_wait_since = None


async def hand_over(db: AsyncSession, asset_ids: Sequence[UUID]) -> None:
    """Before deletion, move the findings of a pair to the file that stays."""
    scan, source = models.PhotoScan, aliased(models.PhotoScan)
    rows = await db.execute(
        select(scan, source)
        .outerjoin(
            source,
            and_(source.asset_id == scan.same_as, source.user_id == scan.user_id),
        )
        .where(scan.same_as.in_(asset_ids), scan.asset_id.not_in(asset_ids))
    )
    for staying, known in rows:
        await _inherit_findings(db, staying, known)
    await db.flush()


# --- the graphics card of this server ---

GRAPHICS = "photo_scan_graphics"


async def load_graphics(db: AsyncSession) -> str | None:
    """The name of the graphics card, if this server uses one."""
    return await get_app_setting(db, GRAPHICS)


async def _note_graphics(card: str | None) -> None:
    async with SessionLocal() as db:
        if await load_graphics(db) != card:
            await set_app_setting(db, GRAPHICS, card)
            await db.commit()


# --- the loop ---


async def _set_problem(user_id: UUID, problem: str | None) -> None:
    async with SessionLocal() as db:
        if (await load_settings(db, user_id)).problem == problem:
            return
        # Read again, as the user may have turned it off since.
        settings = await hold_settings(db, user_id)
        if settings.enabled:
            await save_settings(db, user_id, settings._replace(problem=problem))
        await db.commit()


def _ready(
    scan: type[models.PhotoScan], asset: type[models.Asset]
) -> ColumnElement[bool]:
    return and_(
        scan.status == models.AnalysisStatus.WAITING,
        # A RAW photo looks different once it is developed.
        asset.developed.is_not(False),
        asset.status == models.AssetStatus.READY,
        asset.trashed_at.is_(None),
    )


def waiting() -> Select[tuple[UUID]]:
    scan = models.PhotoScan
    # On a rescan, only the file holding the findings can go first. Otherwise
    # a helper can split the pair before its new results arrive.
    source, file = aliased(scan), aliased(models.Asset)
    earlier = (
        select(source.asset_id)
        .join(file, file.id == source.asset_id)
        .where(
            source.asset_id == scan.same_as,
            source.user_id == scan.user_id,
            source.same_as.is_(None),
            _ready(source, file),
        )
    )
    return (
        select(scan.asset_id)
        .join(models.Asset, models.Asset.id == scan.asset_id)
        .where(
            _ready(scan, models.Asset),
            or_(scan.same_as.is_(None), ~earlier.exists()),
        )
        .order_by(scan.attempts, models.Asset.created_at.desc(), models.Asset.id)
    )


async def scan_next() -> bool:
    """Looks at the next photo. Returns whether there was one."""
    async with SessionLocal() as db:
        held = await leases.take(
            db,
            helpers.RECOGNIZE,
            waiting,
            models.PhotoScan.asset_id,
            only_troubled=await helpers.leaves_to_helpers(db, helpers.RECOGNIZE),
        )
        if held is None:
            return False
        scan = await db.get(models.PhotoScan, held.subject_id)
        user_id = scan.user_id if scan else None
    try:
        await scan_photo(held)
    except BaseException as exc:
        async with SessionLocal() as db:
            await leases.give_back(db, held)
        if isinstance(exc, ModelUnavailable) and user_id:
            await _set_problem(
                user_id,
                "The models could not be loaded. The server needs the internet once.",
            )
        raise
    if user_id:
        await _set_problem(user_id, None)
    return True


#: When to try again to load the files for searches. ``None`` once they are here.
_words_due: float | None = 0


async def _prepare_searches() -> None:
    """Loads the files that find photos by words, before anybody searches."""
    global _words_due
    if _words_due is None or time.monotonic() < _words_due:
        return
    async with SessionLocal() as db:
        setting = models.AppSetting
        rows = await db.scalars(
            select(setting.value).where(setting.key.startswith(PREFIX))
        )
        wanted = any(ScanSettings(**value).things for value in rows)
    if not wanted:
        return
    try:
        await asyncio.to_thread(recognition_models.load_word_files)
        _words_due = None
    except ModelUnavailable:
        # Photos can be looked at all the same.
        _words_due = time.monotonic() + PAUSE_SECONDS


async def scan_forever(
    is_quiet: Callable[[], bool], card_in_use: Callable[[], str | None] = lambda: None
) -> None:
    """Runs beside the jobs of the worker, whenever no photo is imported."""
    while True:
        pause: float = 0
        try:
            await _prepare_searches()
            if is_quiet() and await scan_next():
                await _note_graphics(card_in_use())
                continue
            pause = POLL_SECONDS
            recognition_models.release()
        except ModelUnavailable:
            pause = PAUSE_SECONDS
        except Exception:
            logger.exception("scan_forever: next attempt follows")
            pause = PAUSE_SECONDS
        await asyncio.sleep(pause)
