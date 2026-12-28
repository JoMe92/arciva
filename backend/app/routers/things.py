"""People, animals and things in photos, and where else they are."""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from io import BytesIO
from pathlib import Path
from uuid import UUID

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services import (
    derivatives,
    library,
    object_tools,
    photo_scan,
    picture_search,
    recognition_models,
    subjects,
    thing_kinds,
)
from ..services.model_files import ModelUnavailable
from ..services.photo_source import source_condition
from ..storage import PosixStorage

router = APIRouter(prefix="/v1", tags=["things"])

PICTURE_SIDE = 320
#: As many as the address of a request has room for.
MAX_ALIKE = 150
_NOT_LOADED = "The model could not be loaded. The server needs the internet once."
_NOT_THE_SAME = "A person and a thing cannot be the same."


# --- turning it on ---


async def _state(db: AsyncSession, user: models.User) -> schemas.RecognitionState:
    settings = await photo_scan.load_settings(db, user.id)
    counts = await photo_scan.count_photos(db, user.id, settings)
    graphics = await photo_scan.load_graphics(db)
    return schemas.RecognitionState(
        **settings._asdict(), **counts._asdict(), graphics=graphics
    )


@router.get("/recognition", response_model=schemas.RecognitionState)
async def get_state(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.RecognitionState:
    return await _state(db, user)


@router.put("/recognition", response_model=schemas.RecognitionState)
async def switch(
    body: schemas.RecognitionSwitch,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.RecognitionState:
    """Turns the recognition on or off. What is turned off is deleted."""
    settings = (await photo_scan.hold_settings(db, user.id))._replace(
        things=body.things, people=body.people, problem=None
    )
    if body.tell_names is not None:
        settings = settings._replace(tell_names=body.tell_names)
    await photo_scan.save_settings(db, user.id, settings)
    if not settings.enabled:
        await photo_scan.forget_all(db, user.id)
    elif not body.people:
        await photo_scan.forget_people(db, user.id)
    elif not body.things:
        await photo_scan.forget_things(db, user.id)
    await db.commit()
    return await _state(db, user)


@router.post(
    "/recognition/photos", response_model=schemas.RecognitionState, status_code=202
)
async def scan_library(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.RecognitionState:
    """Has all photos looked at that were not yet."""
    if not (await photo_scan.load_settings(db, user.id)).enabled:
        raise HTTPException(409, "Please turn on the recognition first.")
    await photo_scan.queue_photos(db, user.id)
    await db.commit()
    return await _state(db, user)


@router.delete("/recognition/photos", response_model=schemas.RecognitionState)
async def stop_scanning(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.RecognitionState:
    """Takes back the photos that still wait. What was found stays."""
    await photo_scan.forget_waiting(db, user.id)
    await db.commit()
    return await _state(db, user)


def _require(settings: photo_scan.ScanSettings, kind: str) -> None:
    if not (settings.people if kind == thing_kinds.PERSON else settings.things):
        raise HTTPException(409, "Please turn on the recognition first.")


# --- the things in a photo ---


async def _own_asset(
    db: AsyncSession, asset_id: UUID, user: models.User
) -> models.Asset:
    asset = await db.scalar(
        select(models.Asset).where(
            models.Asset.id == asset_id, models.Asset.user_id == user.id
        )
    )
    if asset is None:
        raise HTTPException(404, "The photo is not available.")
    return asset


async def _own_thing(
    db: AsyncSession, thing_id: UUID, user: models.User
) -> models.PhotoThing:
    thing = await db.get(models.PhotoThing, thing_id)
    if thing is None or thing.user_id != user.id or thing.kind == thing_kinds.WHOLE:
        raise HTTPException(404, "This was not found in any photo.")
    return thing


async def _own_things(
    db: AsyncSession, ids: Sequence[UUID], user: models.User
) -> list[models.PhotoThing]:
    # The whole photo can be the match for something the user marked.
    rows = await db.scalars(
        select(models.PhotoThing).where(
            models.PhotoThing.id.in_(ids), models.PhotoThing.user_id == user.id
        )
    )
    things = {thing.id: thing for thing in rows}
    if len(things) < len(set(ids)):
        raise HTTPException(404, "This was not found in any photo.")
    return list(things.values())


async def _own_subject(
    db: AsyncSession, subject_id: UUID, user: models.User
) -> models.Subject:
    subject = await db.get(models.Subject, subject_id)
    if subject is None or subject.user_id != user.id:
        raise HTTPException(404, "There is no such person or thing.")
    return subject


def _ref(subject: models.Subject | None) -> schemas.SubjectRef | None:
    return subject and schemas.SubjectRef(id=subject.id, name=subject.name)


async def _things_out(
    db: AsyncSession, things: Sequence[models.PhotoThing], turn: int | None
) -> list[schemas.ThingOut]:
    ids = {thing.subject_id for thing in things if thing.subject_id}
    rows = await db.scalars(select(models.Subject).where(models.Subject.id.in_(ids)))
    known = {subject.id: subject for subject in rows}
    found = []
    for thing in things:
        group = thing_kinds.group_of(thing.label) if thing.label else None
        found.append(
            schemas.ThingOut(
                id=thing.id,
                kind=thing.kind,
                label=group.name if group else thing.label,
                box=photo_scan.turned(thing.box, turn),
                has_face=thing.face_box is not None,
                marked=thing.marked,
                subject=_ref(known.get(thing.subject_id)),
                confirmed=thing.confirmed,
            )
        )
    return found


async def _one_out(
    db: AsyncSession, thing: models.PhotoThing, turn: int | None = None
) -> schemas.ThingOut:
    if turn is None:
        turn = (await db.get_one(models.Asset, thing.asset_id)).turn
    return (await _things_out(db, [thing], turn))[0]


@router.get("/assets/{asset_id}/things", response_model=schemas.PhotoThings)
async def list_things(
    asset_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.PhotoThings:
    """What was found in a photo, people first, then the largest."""
    asset = await _own_asset(db, asset_id, user)
    scan = await db.get(models.PhotoScan, asset_id)
    holder = await photo_scan.holder_of(db, asset)
    settings = await photo_scan.load_settings(db, user.id)
    thing = models.PhotoThing
    rows = list(
        await db.scalars(
            select(thing).where(
                thing.asset_id == (holder.asset_id if holder else asset_id),
                thing.user_id == user.id,
                thing.kind != thing_kinds.WHOLE,
                thing.hidden.is_(False),
            )
        )
    )
    if not settings.people:
        # Nothing can be done with them.
        rows = [row for row in rows if row.kind != thing_kinds.PERSON]
    rows.sort(
        key=lambda row: (
            row.kind != thing_kinds.PERSON,
            -row.box[2] * row.box[3],
            row.id,
        )
    )
    return schemas.PhotoThings(
        status=scan.status.value if scan else None,
        things=await _things_out(db, rows, asset.turn),
    )


@router.get("/assets/{asset_id}/alike", response_model=schemas.AlikePhotos)
async def list_alike(
    asset_id: UUID,
    source: schemas.SourceFilter | None = Query(None),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AlikePhotos:
    """Photos that look like this one, the closest first."""
    await _own_asset(db, asset_id, user)
    found = await picture_search.find_alike(
        db,
        user.id,
        asset_id,
        MAX_ALIKE,
        [source_condition(source)] if source else [],
    )
    if found is None:
        raise HTTPException(409, "Arciva has not looked at this photo yet.")
    return schemas.AlikePhotos(photos=found)


def _box_of(scores: list[float], masks: list[bytes]) -> recognition_models.Box | None:
    """Around the answer the model is most sure of."""
    best = masks[int(np.argmax(scores))]
    side = object_tools.MASK_SIDE
    inside = np.frombuffer(best, np.uint8).reshape(side, side) > 127
    rows, columns = np.flatnonzero(inside.any(1)), np.flatnonzero(inside.any(0))
    if not len(rows):
        return None
    left, top = int(columns[0]), int(rows[0])
    width, height = int(columns[-1]) + 1 - left, int(rows[-1]) + 1 - top
    return left / side, top / side, width / side, height / side


@router.post(
    "/assets/{asset_id}/things", response_model=schemas.ThingOut, status_code=201
)
async def mark_thing(
    asset_id: UUID,
    body: schemas.MarkThing,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ThingOut:
    """Marks something that was not found."""
    asset = await _own_asset(db, asset_id, user)
    _require(await photo_scan.load_settings(db, user.id), body.kind)
    file = asset.sha256 and derivatives.find_preview(asset, PosixStorage.from_env())
    if not file:
        raise HTTPException(404, "The photo is not available.")
    # What follows takes a while and needs no connection to the database.
    await db.commit()
    try:
        box = body.box
        if box is None:
            scores, masks = await object_tools.find_object(
                f"{asset.sha256}/{file[0]}", file[1], [(body.x, body.y, True)]
            )
            box = _box_of(scores, masks)
            if box is None:
                raise HTTPException(422, "There is nothing to be found here.")
        thing = await photo_scan.mark(db, asset, file[1], body.kind, box)
    except ModelUnavailable:
        raise HTTPException(503, _NOT_LOADED) from None
    finally:
        recognition_models.release()
    # The user may have turned it off in the meantime.
    _require(await photo_scan.hold_settings(db, user.id), body.kind)
    if thing.face_box and thing.subject_id is None:
        await subjects.group_faces(db, user.id, [thing.id])
        await db.refresh(thing)
    out = await _one_out(db, thing, asset.turn)
    await db.commit()
    return out


def _cut_out(path: Path, box: recognition_models.Box) -> bytes:
    with Image.open(path) as file:
        part = recognition_models.cut_out(file.convert("RGB"), box, margin=0.1)
    part.thumbnail((PICTURE_SIDE, PICTURE_SIDE))
    with BytesIO() as target:
        part.save(target, "JPEG", quality=85)
        return target.getvalue()


@router.get(
    "/things/{thing_id}/picture",
    response_class=Response,
    responses={200: {"content": {"image/jpeg": {}}}},
)
async def get_picture(
    thing_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> Response:
    """The person or thing, cut out of the photo. Of people, their face."""
    thing = await _own_thing(db, thing_id, user)
    asset = await _own_asset(db, thing.asset_id, user)
    file = derivatives.find_preview(asset, PosixStorage.from_env())
    if not file:
        raise HTTPException(404, "The photo is not available.")
    box = photo_scan.turned(thing.face_box or thing.box, asset.turn)
    if thing.face_box:
        # With hair and chin, a face is much easier to recognise.
        left, top, width, height = box
        x, y = max(0.0, left - width * 0.4), max(0.0, top - height * 0.4)
        box = (
            x,
            y,
            min(1.0, left + width * 1.4) - x,
            min(1.0, top + height * 1.4) - y,
        )
    await db.close()
    jpeg = await asyncio.to_thread(_cut_out, file[1], box)
    return Response(
        jpeg,
        media_type="image/jpeg",
        # Short, as it is gone after the recognition was turned off.
        headers={"Cache-Control": "private, max-age=300"},
    )


@router.delete("/things/{thing_id}", status_code=204)
async def hide_thing(
    thing_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    """There is no such thing, or nobody is interested in it."""
    await subjects.hide(db, await _own_thing(db, thing_id, user))
    await db.commit()


# --- where else, and who ---


async def _matches_out(
    db: AsyncSession,
    user: models.User,
    subject_id: UUID | None,
    matches: Sequence[subjects.Match],
) -> schemas.ThingMatches:
    ids = [match.asset_id for match in matches]
    rows = await db.scalars(select(models.Asset).where(models.Asset.id.in_(ids)))
    assets = {asset.id: asset for asset in rows}
    storage = PosixStorage.from_env()
    subject = await db.get(models.Subject, subject_id) if subject_id else None
    return schemas.ThingMatches(
        subject=_ref(subject),
        matches=[
            schemas.ThingMatch(
                thing_id=match.thing_id,
                asset=library.hub_asset(assets[match.asset_id], storage),
                confirmed=match.confirmed,
                probable=match.probable,
            )
            for match in matches
            if match.asset_id in assets
        ],
    )


@router.get("/things/{thing_id}/matches", response_model=schemas.ThingMatches)
async def list_matches(
    thing_id: UUID,
    everything: bool = Query(False, description="Also things of other kinds"),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ThingMatches:
    """Other photos of the same one: confirmed ones first, then the closest."""
    thing = await _own_thing(db, thing_id, user)
    matches = await subjects.find_matches(db, thing, everything)
    return await _matches_out(db, user, thing.subject_id, matches)


@router.post("/things/{thing_id}/same", response_model=schemas.ThingOut)
async def answer_matches(
    thing_id: UUID,
    body: schemas.ThingAnswers,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ThingOut:
    """Says which others are the same as this one, and which are not."""
    settings = await photo_scan.hold_settings(db, user.id)
    thing = await _own_thing(db, thing_id, user)
    same = await _own_things(db, body.same, user)
    different = await _own_things(db, body.different, user)
    _require(settings, thing.kind)
    if set(body.same) & set(body.different):
        raise HTTPException(422, "A photo cannot be both.")
    try:
        await subjects.confirm(db, thing, same, different)
    except subjects.NotTheSame:
        raise HTTPException(422, _NOT_THE_SAME) from None
    await db.commit()
    await db.refresh(thing)
    return await _one_out(db, thing)


@router.put("/things/name", response_model=schemas.SubjectRef)
async def name_things(
    body: schemas.NameThings,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.SubjectRef:
    """Says that all of these are the one with this name, and nobody else."""
    settings = await photo_scan.hold_settings(db, user.id)
    things = await _own_things(db, body.things, user)
    _require(settings, things[0].kind)
    try:
        subject = await subjects.name_all(db, things, body.name)
    except subjects.NotTheSame:
        raise HTTPException(422, _NOT_THE_SAME) from None
    await db.commit()
    return _ref(subject)


@router.put("/things/{thing_id}/name", response_model=schemas.ThingOut)
async def name_thing(
    thing_id: UUID,
    body: schemas.NameIn,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ThingOut:
    """Says who or which one it is. The same name means the same one."""
    settings = await photo_scan.hold_settings(db, user.id)
    thing = await _own_thing(db, thing_id, user)
    _require(settings, thing.kind)
    await subjects.give_name(db, thing, body.name)
    await db.commit()
    await db.refresh(thing)
    return await _one_out(db, thing)


@router.post("/things/{thing_id}/wrong", response_model=schemas.ThingOut)
async def refuse_name(
    thing_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ThingOut:
    """Says that it is somebody or something else."""
    thing = await _own_thing(db, thing_id, user)
    await subjects.refuse(db, thing, thing.subject_id)
    await db.commit()
    await db.refresh(thing)
    return await _one_out(db, thing)


@router.get("/subjects", response_model=list[schemas.SubjectOut])
async def list_subjects(
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.SubjectOut]:
    """People, animals and things that are in several photos, or have a name."""
    return [
        schemas.SubjectOut(
            id=one.subject.id,
            name=one.subject.name,
            kind=one.subject.kind,
            hidden=one.subject.hidden,
            asset_count=one.photos,
            cover_thing_id=one.cover,
        )
        for one in await subjects.list_subjects(db, user.id)
    ]


async def _page_out(
    db: AsyncSession, page: subjects.Page, start: int, subject: models.Subject | None
) -> schemas.ThingPhotos:
    ids = [one.asset_id for one in page.shown]
    rows = await db.scalars(select(models.Asset).where(models.Asset.id.in_(ids)))
    assets = {asset.id: asset for asset in rows}
    storage = PosixStorage.from_env()
    after = start + len(page.shown)
    return schemas.ThingPhotos(
        subject=_ref(subject),
        kind=subject.kind if subject else thing_kinds.PERSON,
        hidden=bool(subject and subject.hidden),
        total=page.total,
        confirmed=page.confirmed,
        photos=[
            schemas.ThingPhoto(
                thing_id=one.thing_id,
                asset=library.hub_asset(assets[one.asset_id], storage),
                confirmed=one.confirmed,
            )
            for one in page.shown
            if one.asset_id in assets
        ],
        next_cursor=after if after < page.total else None,
    )


@router.get("/subjects/questions", response_model=list[schemas.SubjectQuestion])
async def list_questions(
    limit: int = Query(5, ge=1, le=20),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> list[schemas.SubjectQuestion]:
    """Groups of faces that are probably the same person, for the user to decide."""
    questions = await subjects.list_questions(db, user.id, limit)
    ids = {id_ for one in questions for id_ in (one.known, one.other)}
    rows = await db.scalars(select(models.Subject).where(models.Subject.id.in_(ids)))
    known = {subject.id: subject for subject in rows}
    return [
        schemas.SubjectQuestion(
            known=_ref(known[one.known]),
            other=_ref(known[one.other]),
            known_thing_id=one.known_face,
            other_thing_id=one.other_face,
        )
        for one in questions
        if one.known in known and one.other in known
    ]


@router.get("/subjects/unknown", response_model=schemas.ThingPhotos)
async def list_unknown(
    cursor: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ThingPhotos:
    """Clear faces that belong to nobody, the newest first."""
    page = await subjects.list_unknown(db, user.id, cursor, limit)
    return await _page_out(db, page, cursor, None)


@router.get("/subjects/{subject_id}/photos", response_model=schemas.ThingPhotos)
async def list_photos(
    subject_id: UUID,
    cursor: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=200),
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.ThingPhotos:
    """All photos of one. What nobody has confirmed first, the least certain on top."""
    subject = await _own_subject(db, subject_id, user)
    page = await subjects.list_photos(db, subject, cursor, limit)
    return await _page_out(db, page, cursor, subject)


@router.post("/subjects/{subject_id}/answers", response_model=schemas.AnswersTaken)
async def answer_photos(
    subject_id: UUID,
    body: schemas.ThingAnswers,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.AnswersTaken:
    """Says which photos show this one, and which do not.

    Faces that are closer to a refused one are taken out as well.
    """
    settings = await photo_scan.hold_settings(db, user.id)
    subject = await _own_subject(db, subject_id, user)
    _require(settings, subject.kind)
    if set(body.same) & set(body.different):
        raise HTTPException(422, "A photo cannot be both.")
    same = await _own_things(db, body.same, user)
    different = await _own_things(db, body.different, user)
    try:
        others = await subjects.answer(db, subject, same, different)
    except subjects.NotTheSame:
        raise HTTPException(422, _NOT_THE_SAME) from None
    await db.commit()
    return schemas.AnswersTaken(others=others)


@router.post("/subjects/{subject_id}/merge", response_model=schemas.SubjectRef)
async def merge_subject(
    subject_id: UUID,
    body: schemas.MergeSubject,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.SubjectRef:
    """Both are the same. The name of this one stays."""
    settings = await photo_scan.hold_settings(db, user.id)
    target = await _own_subject(db, subject_id, user)
    source = await _own_subject(db, body.other, user)
    _require(settings, target.kind)
    seen = await _own_things(db, body.seen, user)
    if any(thing.subject_id not in (source.id, target.id) for thing in seen):
        raise HTTPException(409, "This has changed in the meantime.")
    try:
        await subjects.merge(db, source, target)
        # The faces the user has compared. They are examples from now on.
        for thing in seen:
            await db.refresh(thing)
            await subjects.assign(db, thing, target)
    except subjects.NotTheSame:
        raise HTTPException(422, _NOT_THE_SAME) from None
    if target.kind == thing_kinds.PERSON:
        await subjects.gather_faces(db, target)
    await db.commit()
    return _ref(target)


@router.patch("/subjects/{subject_id}", response_model=schemas.SubjectRef)
async def change_subject(
    subject_id: UUID,
    body: schemas.SubjectChange,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> schemas.SubjectRef:
    """Names or hides one. With the name of another one, both become one."""
    subject = await _own_subject(db, subject_id, user)
    if body.hidden is not None:
        subject.hidden = body.hidden
    if body.name:
        _require(await photo_scan.hold_settings(db, user.id), subject.kind)
        subject = await subjects.name_group(db, subject, body.name)
    await db.commit()
    return _ref(subject)


@router.delete("/subjects/{subject_id}", status_code=204)
async def delete_subject(
    subject_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    user: models.User = Depends(get_current_user),
) -> None:
    """Forgets the name and what belongs together. The photos stay."""
    subject = await _own_subject(db, subject_id, user)
    await subjects.forget(db, subject)
    await db.commit()
