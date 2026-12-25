"""Which photos show the same person, animal or thing.

The models only suggest. Faces are grouped, but whatever the user confirmed or refused
stays as it is.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Sequence
from datetime import datetime, timedelta
from typing import NamedTuple
from uuid import UUID

import numpy as np
from sqlalchemy import ColumnElement, Select, and_, delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from . import thing_kinds
from .photo_index import normalize, search_form
from .recognition_models import FACE_MODEL, LOOK_MODEL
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


def _closeness(scores: np.ndarray) -> float:
    """How close a face is to a person: not only to one odd photo of them."""
    return float(np.sort(scores)[-3:].mean())


async def group_faces(
    db: AsyncSession, user_id: UUID, new: Sequence[UUID] | None = None
) -> None:
    """Finds out whose faces these are, or all those that belong to nobody yet."""
    if new is not None and not new:
        return
    rows = (
        await db.execute(
            select(
                Thing.id,
                Thing.asset_id,
                Thing.subject_id,
                Thing.face_clear,
                models.ThingVector.vector,
            )
            .join(models.ThingVector, models.ThingVector.thing_id == Thing.id)
            .where(
                Thing.user_id == user_id,
                Thing.kind == PERSON,
                Thing.hidden.is_(False),
                models.ThingVector.model == FACE_MODEL,
            )
            .order_by(Thing.id)
        )
    ).all()
    if not rows:
        return
    refused = await _refused(db, user_id)
    vectors = as_rows([row.vector for row in rows])
    place = {row.id: index for index, row in enumerate(rows)}
    owner: list[UUID | None] = [row.subject_id for row in rows]
    members: dict[UUID, list[int]] = defaultdict(list)
    for index, subject_id in enumerate(owner):
        if subject_id:
            members[subject_id].append(index)
    wanted = [id_ for id_ in (new or place) if id_ in place]
    joined: dict[UUID, list[UUID]] = defaultdict(list)

    def join(index: int, subject_id: UUID) -> None:
        owner[index] = subject_id
        members[subject_id].append(index)
        joined[subject_id].append(rows[index].id)

    for thing_id in wanted:
        index = place[thing_id]
        if owner[index]:
            continue
        scores = vectors @ vectors[index]
        asset_id = rows[index].asset_id
        # Nobody is in a photo twice.
        in_photo = {
            subject_id
            for subject_id in members
            if any(rows[i].asset_id == asset_id for i in members[subject_id])
        }
        close = [
            (_closeness(scores[indexes]), subject_id)
            for subject_id, indexes in members.items()
            if subject_id not in in_photo and thing_id not in refused[subject_id]
        ]
        best = max(close, default=(0.0, None), key=lambda found: found[0])
        if best[1] and best[0] >= JOIN_FACE:
            join(index, best[1])
            continue
        if not rows[index].face_clear:
            continue
        others: dict[UUID, int] = {}
        for other in np.argsort(-scores):
            row = rows[other]
            if scores[other] < FORM_GROUP:
                break
            if owner[other] or not row.face_clear or row.asset_id == asset_id:
                continue
            others.setdefault(row.asset_id, int(other))
        if len(others) + 1 < GROUP_SIZE:
            continue
        subject = Subject(user_id=user_id, kind=PERSON)
        db.add(subject)
        await db.flush()
        for member in (index, *others.values()):
            join(member, subject.id)
    for subject_id, ids in joined.items():
        for batch in _batches(ids):
            await db.execute(
                update(Thing)
                .where(Thing.id.in_(batch))
                .values(subject_id=subject_id, confirmed=False)
                .execution_options(synchronize_session=False)
            )


async def gather_faces(db: AsyncSession, subject: models.Subject) -> None:
    """The faces that belong to nobody yet join somebody who just got a name."""
    vector = models.ThingVector
    rows = (
        await db.execute(
            select(Thing.id, Thing.asset_id, Thing.subject_id, vector.vector)
            .join(vector, vector.thing_id == Thing.id)
            .where(
                Thing.user_id == subject.user_id,
                Thing.kind == PERSON,
                Thing.hidden.is_(False),
                vector.model == FACE_MODEL,
                or_(Thing.subject_id == subject.id, Thing.subject_id.is_(None)),
            )
        )
    ).all()
    own = [index for index, row in enumerate(rows) if row.subject_id]
    if not own:
        return
    vectors = as_rows([row.vector for row in rows])
    closest = np.sort(vectors @ vectors[own].T, axis=1)[:, -3:].mean(1)
    taken = {rows[index].asset_id for index in own}
    refused = (await _refused(db, subject.user_id)).get(subject.id, set())
    joining = []
    for index in np.argsort(-closest):
        row = rows[index]
        if closest[index] < JOIN_FACE:
            break
        if row.subject_id or row.id in refused or row.asset_id in taken:
            continue
        taken.add(row.asset_id)
        joining.append(row.id)
    for batch in _batches(joining):
        await db.execute(
            update(Thing)
            .where(Thing.id.in_(batch))
            .values(subject_id=subject.id, confirmed=False)
            .execution_options(synchronize_session=False)
        )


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


async def _forget_if_empty(db: AsyncSession, subject_id: UUID | None) -> None:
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
        await _forget_if_empty(db, before)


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
    await _forget_if_empty(db, subject_id)


async def hide(db: AsyncSession, thing: models.PhotoThing) -> None:
    before = thing.subject_id
    thing.hidden, thing.subject_id, thing.confirmed = True, None, False
    await db.flush()
    await _forget_if_empty(db, before)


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
