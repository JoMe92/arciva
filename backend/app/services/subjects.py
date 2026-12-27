"""Which photos show the same person, animal or thing.

The models only suggest. Faces are grouped, but whatever the user confirmed or refused
stays as it is.
"""

from __future__ import annotations

import asyncio
from collections import defaultdict, deque
from collections.abc import Iterable, Sequence
from datetime import datetime, timedelta
from typing import NamedTuple
from uuid import UUID, uuid4

import numpy as np
from sqlalchemy import (
    ColumnElement,
    Select,
    and_,
    delete,
    exists,
    func,
    or_,
    select,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..sql import as_stored
from . import thing_kinds
from .photo_index import normalize, search_form
from .recognition_models import FACE_MODEL, LOOK_MODEL
from .recognition_settings import hold_settings
from .thing_kinds import PERSON

# All limits are for the cosine of two vectors, and only for the models named above.
#: A face joins a person from here on. In 380 pictures of LFW, no two people are as close,
#: and all 70 people with several pictures become a group.
JOIN_FACE = 0.45
#: Several faces nobody has named become a group from here on.
FORM_GROUP = 0.50
#: With fewer, a stranger in the background would become a person.
GROUP_SIZE = 3
#: Less than one in a thousand pairs of different people is above it.
SIMILAR_FACE = 0.363
#: Of 30 things in public pictures, 88 % of the pairs of one thing are above it, and 2 of
#: 961 pairs of different things of one kind.
SAME_THING = 0.86
#: Finds 98 % of them, but one in ten others too.
SIMILAR_THING = 0.78
#: Not measured, as there are no public pictures of one event with names.
SAME_CLOTHES = 0.80
#: Clothes only say something within one event.
SAME_EVENT = timedelta(hours=6)

MAX_MATCHES = 200
MAX_EXAMPLES = 60
#: Rows compared at once, so that a large library does not have to fit into memory.
_CHUNK = 4000
#: SQLite limits the number of values in one statement.
_BATCH = 500
#: Photos of the same person can be stored by the worker and for several helpers at once.
_ATTEMPTS = 5

Thing = models.PhotoThing
Subject = models.Subject


class NotTheSame(ValueError):
    """A person cannot be a thing."""


def _batches(ids: Iterable[UUID]) -> Iterable[list[UUID]]:
    unique = list(dict.fromkeys(ids))
    return (unique[i : i + _BATCH] for i in range(0, len(unique), _BATCH))


def as_rows(vectors: Sequence[bytes]) -> np.ndarray:
    joined = np.frombuffer(b"".join(vectors), np.float16)
    return joined.reshape(len(vectors), -1).astype(np.float32)


def looks(user_id: UUID) -> Select[tuple[UUID, bytes]]:
    """Each photo with what it looks like. Of a pair, one file has it for both."""
    asset, scan = models.Asset, models.PhotoScan
    thing, vector = models.PhotoThing, models.ThingVector
    return (
        select(asset.id, vector.vector)
        .join(scan, scan.asset_id == asset.id)
        .join(thing, thing.asset_id == func.coalesce(scan.same_as, scan.asset_id))
        .join(vector, vector.thing_id == thing.id)
        .where(
            asset.user_id == user_id,
            asset.status == models.AssetStatus.READY,
            thing.user_id == user_id,
            thing.kind == thing_kinds.WHOLE,
            vector.model == LOOK_MODEL,
        )
    )


async def _refused(db: AsyncSession, user_id: UUID) -> dict[UUID, set[UUID]]:
    """For each subject, the things that are something else."""
    refusal = models.ThingRefusal
    rows = await db.execute(
        select(refusal.subject_id, refusal.thing_id)
        .join(Subject, Subject.id == refusal.subject_id)
        .where(Subject.user_id == user_id)
    )
    refused: dict[UUID, set[UUID]] = defaultdict(set)
    for subject_id, thing_id in rows:
        refused[subject_id].add(thing_id)
    return refused


# --- faces ---


class _Faces(NamedTuple):
    """The faces of an account, in the same order in all lists. Ids stay text, as there
    can be a hundred thousand of them."""

    ids: list[str]
    photos: list[str]
    #: None for faces that belong to nobody yet.
    owners: list[str | None]
    clear: list[bool]
    vectors: np.ndarray


async def _load_faces(
    db: AsyncSession, user_id: UUID, *conditions: ColumnElement[bool]
) -> _Faces | None:
    vector = models.ThingVector
    query = (
        select(
            as_stored(Thing.id),
            as_stored(Thing.asset_id),
            as_stored(Thing.subject_id),
            Thing.face_clear,
            vector.vector,
        )
        .join(vector, vector.thing_id == Thing.id)
        .where(
            Thing.user_id == user_id,
            Thing.kind == PERSON,
            Thing.hidden.is_(False),
            vector.model == FACE_MODEL,
            *conditions,
        )
        .order_by(Thing.id)
    )
    # In parts, so that others get their turn meanwhile.
    result = await db.stream(query.execution_options(yield_per=_CHUNK))
    rows = []
    async for part in result.partitions():
        rows += part
    if not rows:
        return None
    ids, photos, owners, clear, vectors = map(list, zip(*rows))
    return _Faces(ids, photos, owners, clear, as_rows(vectors))


def _find_owners(
    faces: _Faces, refused: dict[UUID, set[UUID]], new: Sequence[UUID]
) -> dict[UUID, list[UUID]]:
    """Whose the new faces are.

    Several faces nobody is known for become somebody with an id that is new as well.
    """
    ids, photos, clear, vectors = faces.ids, faces.photos, faces.clear, faces.vectors
    owners = list(faces.owners)
    members: dict[str, list[int]] = defaultdict(list)
    in_photo: dict[str, list[int]] = defaultdict(list)
    for index, (photo, owner) in enumerate(zip(photos, owners)):
        in_photo[photo].append(index)
        if owner:
            members[owner].append(index)
    place = {name: index for index, name in enumerate(ids)}
    joined: dict[UUID, list[UUID]] = defaultdict(list)

    def join(index: int, owner: str) -> None:
        owners[index] = owner
        members[owner].append(index)
        joined[UUID(owner)].append(UUID(ids[index]))

    waiting = deque(place[id_.hex] for id_ in new if id_.hex in place)
    queued = set(waiting)

    def look_again(scores: np.ndarray) -> None:
        """Whoever was close to nobody may be close to a face that joined just now."""
        for other in np.flatnonzero(scores >= JOIN_FACE).tolist():
            if owners[other] is None and other not in queued:
                queued.add(other)
                waiting.append(other)

    while waiting:
        index = waiting.popleft()
        queued.discard(index)
        if owners[index]:
            continue
        scores = vectors @ vectors[index]
        # Nobody is in a photo twice.
        others_in_photo = {owners[i] for i in in_photo[photos[index]]}
        # Whoever has no single face that is close enough is not close enough either.
        near = {owners[i] for i in np.flatnonzero(scores >= JOIN_FACE)}
        close = [
            # Not only close to one odd photo of them.
            (float(np.sort(scores[members[owner]])[-3:].mean()), owner)
            for owner in near - others_in_photo
            if owner and UUID(ids[index]) not in refused.get(UUID(owner), ())
        ]
        closest, owner = max(close, default=(0.0, None))
        if owner and closest >= JOIN_FACE:
            join(index, owner)
            look_again(scores)
            continue
        if not clear[index]:
            continue
        same: dict[str, int] = {}
        alike = np.flatnonzero(scores >= FORM_GROUP)
        for other in alike[np.argsort(-scores[alike], kind="stable")].tolist():
            if owners[other] or not clear[other] or photos[other] == photos[index]:
                continue
            same.setdefault(photos[other], other)
        if len(same) + 1 < GROUP_SIZE:
            continue
        group = uuid4().hex
        for member in (index, *same.values()):
            join(member, group)
            look_again(vectors @ vectors[member])
    return joined


async def _join(db: AsyncSession, subject_id: UUID, faces: Sequence[UUID]) -> int:
    """How many joined. Not those for which the user said something meanwhile."""
    count = 0
    vector, refusal = models.ThingVector, models.ThingRefusal
    for batch in _batches(faces):
        result = await db.execute(
            update(Thing)
            .where(
                Thing.id.in_(batch),
                Thing.subject_id.is_(None),
                Thing.hidden.is_(False),
                exists().where(Subject.id == subject_id),
                # Without one, the user has ended the consent.
                exists().where(vector.thing_id == Thing.id, vector.model == FACE_MODEL),
                ~exists().where(
                    refusal.thing_id == Thing.id, refusal.subject_id == subject_id
                ),
            )
            .values(subject_id=subject_id, confirmed=False)
            .execution_options(synchronize_session=False)
        )
        count += result.rowcount
    return count


async def group_faces(db: AsyncSession, user_id: UUID, new: Sequence[UUID]) -> bool:
    """Finds out whose faces these are. False if that has to be tried again later.

    Commits. Comparing takes a while in a large library, and nobody else could write to
    SQLite until then.
    """
    for _ in range(_ATTEMPTS):
        if await _group_once(db, user_id, new):
            return True
    return False


async def _group_once(db: AsyncSession, user_id: UUID, new: Sequence[UUID]) -> bool:
    """False if something changed while the faces were compared."""
    faces = await _load_faces(db, user_id) if new else None
    refused = await _refused(db, user_id) if faces else {}
    await db.commit()
    if faces is None:
        return True
    joined = await asyncio.to_thread(_find_owners, faces, refused, new)
    if not joined:
        return True
    unchanged = True
    if (await hold_settings(db, user_id)).people:
        known = set(faces.owners)
        for subject_id, ids in joined.items():
            is_new = subject_id.hex not in known
            if is_new:
                db.add(Subject(id=subject_id, user_id=user_id, kind=PERSON))
                await db.flush()
            if await _join(db, subject_id, ids) == len(ids):
                continue
            unchanged = False
            if is_new:
                # Somebody else has grouped some of them. The others would stay a second
                # group of the same person.
                await db.execute(
                    update(Thing)
                    .where(Thing.subject_id == subject_id)
                    .values(subject_id=None)
                    .execution_options(synchronize_session=False)
                )
                await db.execute(delete(Subject).where(Subject.id == subject_id))
    await db.commit()
    return unchanged


def _find_missing(faces: _Faces, refused: set[UUID]) -> list[UUID]:
    """The faces of nobody that are close to those of the one other person."""
    own = [index for index, owner in enumerate(faces.owners) if owner]
    if not own:
        return []
    examples = faces.vectors[own].T
    third = max(0, len(own) - 3)
    closest = np.concatenate(
        [
            np.partition(faces.vectors[i : i + _CHUNK] @ examples, third, axis=1)[
                :, third:
            ].mean(1)
            for i in range(0, len(faces.ids), _CHUNK)
        ]
    )
    taken = {faces.photos[index] for index in own}
    joining = []
    for index in np.argsort(-closest, kind="stable").tolist():
        if closest[index] < JOIN_FACE:
            break
        face, photo = UUID(faces.ids[index]), faces.photos[index]
        if faces.owners[index] or face in refused or photo in taken:
            continue
        taken.add(photo)
        joining.append(face)
    return joining


async def gather_faces(db: AsyncSession, subject: models.Subject) -> None:
    """The faces that belong to nobody yet join somebody who just got a name."""
    faces = await _load_faces(
        db,
        subject.user_id,
        or_(Thing.subject_id == subject.id, Thing.subject_id.is_(None)),
    )
    if faces is None:
        return
    refused = (await _refused(db, subject.user_id)).get(subject.id, set())
    joining = await asyncio.to_thread(_find_missing, faces, refused)
    await _join(db, subject.id, joining)


# --- where else ---


class Match(NamedTuple):
    thing_id: UUID
    asset_id: UUID
    #: The user said so.
    confirmed: bool
    #: Or only similar.
    probable: bool
    score: float


class _Examples(NamedTuple):
    wanted: np.ndarray
    refused: np.ndarray
    #: When the photos of the wanted ones were taken, in the same order.
    times: list[datetime | None]


async def _load_examples(
    db: AsyncSession, model: str, wanted: Sequence[UUID], refused: Sequence[UUID]
) -> _Examples | None:
    vector = models.ThingVector
    found: dict[UUID, tuple[bytes, datetime | None]] = {}
    for batch in _batches([*wanted, *refused]):
        rows = await db.execute(
            select(vector.thing_id, vector.vector, models.Asset.taken_at)
            .join(Thing, Thing.id == vector.thing_id)
            .join(models.Asset, models.Asset.id == Thing.asset_id)
            .where(vector.model == model, vector.thing_id.in_(batch))
        )
        found.update((id_, (data, taken_at)) for id_, data, taken_at in rows)
    known = [found[id_] for id_ in wanted if id_ in found]
    if not known:
        return None
    others = [found[id_][0] for id_ in refused if id_ in found]
    rows = as_rows([data for data, _ in known])
    return _Examples(
        rows,
        as_rows(others) if others else rows[:0],
        [taken_at for _, taken_at in known],
    )


def _compared(vectors: np.ndarray, examples: _Examples) -> np.ndarray:
    """The closest example counts, as the same car looks different from behind."""
    scores = (vectors @ examples.wanted.T).max(1)
    if len(examples.refused):
        scores[(vectors @ examples.refused.T).max(1) > scores] = -1
    return scores


def _comparable(thing: models.PhotoThing, everything: bool) -> ColumnElement[bool]:
    """What the thing could be in another photo."""
    if thing.kind == PERSON:
        return Thing.kind == PERSON
    group = thing_kinds.group_of(thing.label) if thing.label else None
    if group is None or everything:
        return Thing.kind != PERSON
    # Marked by the user, it could be of this kind.
    return and_(
        Thing.kind != PERSON,
        Thing.kind != "photo",
        or_(Thing.label.in_(group.labels), Thing.label.is_(None)),
    )


def _candidates(
    user_id: UUID, model: str, comparable: ColumnElement[bool]
) -> Select[tuple]:
    return (
        select(
            Thing.id,
            Thing.asset_id,
            Thing.subject_id,
            Thing.confirmed,
            models.Asset.taken_at,
            models.ThingVector.vector,
        )
        .join(models.ThingVector, models.ThingVector.thing_id == Thing.id)
        .join(models.Asset, models.Asset.id == Thing.asset_id)
        .where(
            Thing.user_id == user_id,
            Thing.hidden.is_(False),
            models.Asset.trashed_at.is_(None),
            models.ThingVector.model == model,
            comparable,
        )
    )


async def find_matches(
    db: AsyncSession,
    thing: models.PhotoThing,
    everything: bool = False,
) -> list[Match]:
    """Where else this one is: confirmed first, then the closest.

    `everything` compares things of all kinds.
    """
    user_id, subject_id = thing.user_id, thing.subject_id
    wanted, refused = [thing.id], []
    named: set[UUID] = set()
    if subject_id:
        confirmed = await db.scalars(
            select(Thing.id)
            .where(
                Thing.subject_id == subject_id,
                Thing.confirmed.is_(True),
                Thing.id != thing.id,
            )
            .order_by(Thing.face_clear.desc(), Thing.score.desc(), Thing.id)
            .limit(MAX_EXAMPLES)
        )
        wanted += confirmed
        refused = list((await _refused(db, user_id)).get(subject_id, ()))
    # What has another name is somebody else.
    named.update(
        await db.scalars(
            select(Subject.id).where(
                Subject.user_id == user_id,
                Subject.name.is_not(None),
                Subject.id != subject_id if subject_id else True,
            )
        )
    )
    found: dict[UUID, Match] = {}

    def add(match: Match) -> None:
        if match.asset_id == thing.asset_id:
            return
        # Only the best of each photo.
        known = found.get(match.asset_id)
        if not known or match[2:] > known[2:]:
            found[match.asset_id] = match

    if subject_id:
        same = await db.execute(
            select(Thing.id, Thing.asset_id, Thing.confirmed)
            .join(models.Asset, models.Asset.id == Thing.asset_id)
            .where(
                Thing.subject_id == subject_id,
                Thing.hidden.is_(False),
                models.Asset.trashed_at.is_(None),
            )
        )
        for id_, asset_id, is_confirmed in same:
            add(Match(id_, asset_id, is_confirmed, True, 1.0))

    limits = {LOOK_MODEL: (SIMILAR_THING, SAME_THING)}
    if thing.kind == PERSON:
        limits = {
            FACE_MODEL: (SIMILAR_FACE, JOIN_FACE),
            # Never more than a suggestion.
            LOOK_MODEL: (SAME_CLOTHES, 2.0),
        }
    for model, (similar, probable) in limits.items():
        examples = await _load_examples(db, model, wanted, refused)
        if examples is None:
            continue
        query = _candidates(user_id, model, _comparable(thing, everything))
        by_clothes = thing.kind == PERSON and model == LOOK_MODEL
        if by_clothes:
            times = [time for time in examples.times if time]
            if not times:
                continue
            query = query.where(
                or_(
                    *(
                        models.Asset.taken_at.between(
                            time - SAME_EVENT, time + SAME_EVENT
                        )
                        for time in times
                    )
                )
            )
        result = await db.stream(query.execution_options(yield_per=_CHUNK))
        async for rows in result.partitions():
            scores = _compared(as_rows([row.vector for row in rows]), examples)
            for index in np.flatnonzero(scores >= similar):
                row, score = rows[index], float(scores[index])
                if row.id in refused or row.id == thing.id or row.subject_id in named:
                    continue
                add(Match(row.id, row.asset_id, False, score >= probable, score))
    order = sorted(found.values(), key=lambda match: match[2:], reverse=True)
    return order[:MAX_MATCHES]


# --- what the user says ---


def _is_person(kind: str) -> bool:
    return kind == PERSON


async def forget_if_empty(db: AsyncSession, subject_id: UUID | None) -> None:
    """A group without a name is nothing without its photos."""
    if not subject_id:
        return
    left = await db.scalar(
        select(Thing.id).where(Thing.subject_id == subject_id).limit(1)
    )
    if left is None:
        await db.execute(
            delete(Subject)
            .where(Subject.id == subject_id, Subject.name.is_(None))
            .execution_options(synchronize_session=False)
        )


async def assign(
    db: AsyncSession, thing: models.PhotoThing, subject: models.Subject
) -> None:
    if _is_person(thing.kind) != _is_person(subject.kind):
        raise NotTheSame
    before = thing.subject_id
    thing.subject_id, thing.confirmed = subject.id, True
    thing.hidden = False
    await db.execute(
        delete(models.ThingRefusal).where(
            models.ThingRefusal.thing_id == thing.id,
            models.ThingRefusal.subject_id == subject.id,
        )
    )
    await db.flush()
    if before != subject.id:
        await forget_if_empty(db, before)


async def refuse(
    db: AsyncSession, thing: models.PhotoThing, subject_id: UUID | None
) -> None:
    """This is not that one."""
    if not subject_id:
        return
    await db.merge(models.ThingRefusal(thing_id=thing.id, subject_id=subject_id))
    if thing.subject_id == subject_id:
        thing.subject_id, thing.confirmed = None, False
    await db.flush()
    await forget_if_empty(db, subject_id)


async def hide(db: AsyncSession, thing: models.PhotoThing) -> None:
    before = thing.subject_id
    thing.hidden, thing.subject_id, thing.confirmed = True, None, False
    await db.flush()
    await forget_if_empty(db, before)


async def forget(db: AsyncSession, subject: models.Subject) -> None:
    await db.execute(
        update(Thing)
        .where(Thing.subject_id == subject.id)
        .values(subject_id=None, confirmed=False)
        .execution_options(synchronize_session=False)
    )
    await db.delete(subject)
    await db.flush()


async def merge(
    db: AsyncSession, source: models.Subject, target: models.Subject
) -> None:
    """Both are the same. The name of the target stays."""
    if source.id == target.id:
        return
    if _is_person(source.kind) != _is_person(target.kind):
        raise NotTheSame
    refusal = models.ThingRefusal
    # What was not the one is not the other, unless it is there.
    for thing_id in await db.scalars(
        select(refusal.thing_id)
        .join(Thing, Thing.id == refusal.thing_id)
        .where(
            refusal.subject_id == source.id,
            Thing.subject_id.is_distinct_from(target.id),
        )
    ):
        await db.merge(refusal(thing_id=thing_id, subject_id=target.id))
    # The other way round, joining both is the newer decision.
    await db.flush()
    await db.execute(
        delete(refusal)
        .where(
            refusal.subject_id == target.id,
            refusal.thing_id.in_(select(Thing.id).where(Thing.subject_id == source.id)),
        )
        .execution_options(synchronize_session=False)
    )
    await db.execute(
        update(Thing)
        .where(Thing.subject_id == source.id)
        .values(subject_id=target.id)
        .execution_options(synchronize_session="fetch")
    )
    await db.delete(source)
    await db.flush()


async def find_named(
    db: AsyncSession, user_id: UUID, name: str, kind: str
) -> models.Subject | None:
    rows = await db.scalars(
        select(Subject).where(Subject.user_id == user_id, Subject.name.is_not(None))
    )
    return next(
        (
            subject
            for subject in rows
            if subject.name.casefold() == name.casefold()
            and _is_person(subject.kind) == _is_person(kind)
        ),
        None,
    )


async def rename(
    db: AsyncSession, subject: models.Subject, name: str
) -> models.Subject:
    """Returns the one with this name, if there is one already."""
    known = await find_named(db, subject.user_id, name, subject.kind)
    if known and known.id != subject.id:
        await merge(db, subject, known)
        return known
    subject.name = name
    await db.flush()
    return subject


async def give_name(
    db: AsyncSession, thing: models.PhotoThing, name: str
) -> models.Subject:
    """Says who or which one a thing is. With a name before, that was wrong."""
    current = await db.get(Subject, thing.subject_id) if thing.subject_id else None
    if current and (current.name is None or current.name.casefold() == name.casefold()):
        subject = await rename(db, current, name)
    else:
        if current:
            await refuse(db, thing, current.id)
        subject = await find_named(db, thing.user_id, name, thing.kind)
        if subject is None:
            subject = Subject(user_id=thing.user_id, kind=thing.kind, name=name)
            db.add(subject)
            await db.flush()
    await assign(db, thing, subject)
    if _is_person(subject.kind):
        await gather_faces(db, subject)
    return subject


async def confirm(
    db: AsyncSession,
    thing: models.PhotoThing,
    same: Sequence[models.PhotoThing],
    different: Sequence[models.PhotoThing],
) -> models.Subject | None:
    """Says which others are the same as this one, and which are not."""
    if any(_is_person(other.kind) != _is_person(thing.kind) for other in same):
        raise NotTheSame
    subject = await db.get(Subject, thing.subject_id) if thing.subject_id else None
    if subject is None:
        # One without a name, as something has to connect them.
        subject = Subject(user_id=thing.user_id, kind=thing.kind)
        db.add(subject)
        await db.flush()
    await assign(db, thing, subject)
    for other in same:
        group = await db.get(Subject, other.subject_id) if other.subject_id else None
        if group and group.id != subject.id:
            if group.name is None:
                await merge(db, group, subject)
            elif subject.name is None:
                await merge(db, subject, group)
                subject = group
        await assign(db, other, subject)
    for other in different:
        if other.id != thing.id:
            await refuse(db, other, subject.id)
    if _is_person(subject.kind) and same:
        await gather_faces(db, subject)
    return subject


# --- filters ---


def photos_with(condition: ColumnElement[bool], user_id: UUID) -> ColumnElement[bool]:
    """Photos in which such a thing is, also as the other file of a RAW/JPEG pair."""
    scan = models.PhotoScan
    holders = select(Thing.asset_id).where(
        Thing.user_id == user_id, Thing.hidden.is_(False), condition
    )
    return or_(
        models.Asset.id.in_(holders),
        models.Asset.id.in_(
            select(scan.asset_id).where(
                scan.user_id == user_id, scan.same_as.in_(holders)
            )
        ),
    )


def shows_kinds(keys: Iterable[str]) -> ColumnElement[bool]:
    labels = [
        label
        for key in keys
        if key in thing_kinds.GROUPS
        for label in thing_kinds.GROUPS[key].labels
    ]
    return Thing.label.in_(labels)


def filter_conditions(
    user_id: UUID, kinds: Sequence[str], subject_ids: Sequence[UUID]
) -> list[ColumnElement[bool]]:
    """Photos that show all of these."""
    return [
        *(photos_with(shows_kinds([key]), user_id) for key in kinds),
        *(photos_with(Thing.subject_id == id_, user_id) for id_ in subject_ids),
    ]


async def load_names(db: AsyncSession, user_id: UUID) -> list[tuple[UUID, str]]:
    rows = await db.execute(
        select(Subject.id, Subject.name).where(
            Subject.user_id == user_id,
            Subject.name.is_not(None),
            Subject.hidden.is_(False),
        )
    )
    return [(id_, name) for id_, name in rows]


async def search_words(
    db: AsyncSession, user_id: UUID, text: str
) -> dict[str, ColumnElement[bool]]:
    """For the words of a search that mean a kind of thing or a name: the photos."""
    text = normalize(text)
    kinds = thing_kinds.mentioned(text)
    names = [(id_, search_form(name)) for id_, name in await load_names(db, user_id)]
    found: dict[str, ColumnElement[bool]] = {}
    for word in text.split():
        meant = [shows_kinds(kinds[word])] if word in kinds else []
        if ids := [id_ for id_, name in names if search_form(word) in name]:
            meant.append(Thing.subject_id.in_(ids))
        if meant:
            found[word] = photos_with(or_(*meant), user_id)
    return found


async def count_kinds(
    db: AsyncSession, photos: Select[tuple[UUID]]
) -> list[tuple[thing_kinds.Group, int]]:
    """In how many of these photos each kind is, the most frequent first."""
    rows = await db.execute(
        select(Thing.label, Thing.asset_id)
        .distinct()
        .where(
            Thing.asset_id.in_(photos),
            Thing.hidden.is_(False),
            Thing.label.is_not(None),
        )
    )
    seen: dict[str, set[UUID]] = defaultdict(set)
    for label, asset_id in rows:
        if group := thing_kinds.group_of(label):
            seen[group.key].add(asset_id)
    counts = [(thing_kinds.GROUPS[key], len(ids)) for key, ids in seen.items()]
    return sorted(counts, key=lambda found: (-found[1], found[0].name))


class Listed(NamedTuple):
    subject: models.Subject
    photos: int
    #: The one that shows it best.
    cover: UUID | None


async def list_subjects(db: AsyncSession, user_id: UUID) -> list[Listed]:
    """Those with a name first, then the most frequent."""
    asset = models.Asset
    visible = (
        select(
            Thing.id,
            Thing.subject_id,
            func.count(Thing.asset_id)
            .over(partition_by=Thing.subject_id)
            .label("photos"),
            func.row_number()
            .over(
                partition_by=Thing.subject_id,
                order_by=(
                    Thing.face_clear.desc(),
                    Thing.confirmed.desc(),
                    func.coalesce(Thing.score, 0).desc(),
                    Thing.id,
                ),
            )
            .label("place"),
        )
        .join(asset, asset.id == Thing.asset_id)
        .where(
            Thing.user_id == user_id,
            Thing.hidden.is_(False),
            asset.trashed_at.is_(None),
        )
        .subquery()
    )
    rows = await db.execute(
        select(Subject, visible.c.photos, visible.c.id)
        .outerjoin(
            visible, and_(visible.c.subject_id == Subject.id, visible.c.place == 1)
        )
        .where(Subject.user_id == user_id)
    )
    listed = [Listed(subject, photos or 0, cover) for subject, photos, cover in rows]
    return sorted(
        (one for one in listed if one.photos or one.subject.name),
        key=lambda one: (
            one.subject.name is None,
            -one.photos,
            (one.subject.name or "").casefold(),
            one.subject.id,
        ),
    )
