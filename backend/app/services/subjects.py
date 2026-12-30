"""Which photos show the same person, animal or thing.

The models only suggest. Faces are grouped, but whatever the user confirmed or refused
stays as it is.
"""

from __future__ import annotations

import asyncio
from collections import defaultdict, deque
from collections.abc import Iterable, Sequence
from datetime import datetime, timedelta, timezone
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
#: A face joins a person from here on. In 380 pictures of LFW, no two people
#: are as close, and all 70 people with several pictures become a group.
JOIN_FACE = 0.45
#: Several faces nobody has named become a group from here on.
FORM_GROUP = 0.50
#: With fewer, a stranger in the background would become a person.
GROUP_SIZE = 3
#: Less than one in a thousand pairs of different people is above it.
SIMILAR_FACE = 0.363
#: Of 30 things in public pictures, 88 % of the pairs of one thing are above
#: it, and 2 of 961 pairs of different things of one kind.
SAME_THING = 0.86
#: Finds 98 % of them, but one in ten others too.
SIMILAR_THING = 0.78
#: Not measured, as there are no public pictures of one event with names.
SAME_CLOTHES = 0.80
#: Clothes only say something within one event.
SAME_EVENT = timedelta(hours=6)

#: A face is compared with this many faces of a person. With all of them, a large group
#: takes in strangers. Of 2,000 mixed faces, three are close to one in 32 people.
#: Ten already find 94 % of the other photos of somebody.
EXAMPLES = 30

#: Groups that are compared with each other to ask whether they are the same.
MAX_ASKED = 200

MAX_MATCHES = 200
MAX_EXAMPLES = 60
#: Rows compared at once, so that a large library does not have to fit into memory.
_CHUNK = 4000
#: SQLite limits the number of values in one statement.
_BATCH = 500
#: The worker and several helpers can store one person's photos at once.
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


def _refused_for(subject_id: UUID) -> Select[tuple[UUID]]:
    refusal = models.ThingRefusal
    return select(refusal.thing_id).where(refusal.subject_id == subject_id)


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
    #: The user said whose face it is. None if nobody has said anything.
    confirmed: list[bool] | None = None
    #: A refused face missed on a later scan is only a negative example.
    missing: frozenset[int] = frozenset()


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
            Thing.confirmed,
            Thing.hidden,
        )
        .join(vector, vector.thing_id == Thing.id)
        .where(
            Thing.user_id == user_id,
            Thing.kind == PERSON,
            or_(
                Thing.hidden.is_(False),
                and_(
                    Thing.label.is_(None),
                    Thing.marked.is_(False),
                    Thing.subject_id.is_(None),
                ),
            ),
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
    ids, photos, owners, clear, vectors, confirmed, hidden = map(list, zip(*rows))
    missing = frozenset(i for i, invisible in enumerate(hidden) if invisible)
    return _Faces(ids, photos, owners, clear, as_rows(vectors), confirmed, missing)


def _different_views(
    vectors: np.ndarray, confirmed: list[int], limit: int
) -> list[int]:
    """Make room for other views among many nearly identical shots."""
    if len(confirmed) <= limit:
        return confirmed
    left = np.asarray(confirmed)
    chosen: list[int] = []
    # The three closest examples vote together. Keep three per view where
    # possible. Bound the work even when every shot looks different.
    for _ in range(limit // GROUP_SIZE):
        if len(left) < GROUP_SIZE:
            break
        own = vectors[left]
        middle = np.argmax(own @ own.mean(0))
        scores = own @ own[middle]
        same = scores >= FORM_GROUP
        if np.count_nonzero(same) >= GROUP_SIZE:
            best = np.argpartition(-scores, GROUP_SIZE - 1)[:GROUP_SIZE]
            chosen.extend(left[best].tolist())
        left = left[~same]
    taken = set(chosen)
    return chosen + [i for i in confirmed if i not in taken][: limit - len(chosen)]


def _pick_examples(faces: _Faces, members: Sequence[int]) -> list[int]:
    """The faces that stand for a person: what the user confirmed, then what fits it.

    An unclear face is never one unless the user said so, as blurred faces of different
    people look alike.
    """
    vectors, confirmed = faces.vectors, faces.confirmed or [False] * len(faces.ids)
    said = [index for index in members if confirmed[index]]
    if len(said) > MAX_EXAMPLES:
        clear = [i for i in said if faces.clear[i]]
        if len(clear) >= MAX_EXAMPLES:
            return _different_views(vectors, clear, MAX_EXAMPLES)
        unclear = [i for i in said if not faces.clear[i]]
        return clear + _different_views(vectors, unclear, MAX_EXAMPLES - len(clear))
    others = [i for i in members if faces.clear[i] and not confirmed[i]]
    if said:
        room = EXAMPLES - len(said)
        if room <= 0 or not others:
            return said
        closeness = (vectors[others] @ vectors[said].T).max(1)
        best = np.argsort(-closeness, kind="stable")[:room].tolist()
        return said + [others[i] for i in best if closeness[i] >= FORM_GROUP]
    others = others or list(members)
    if len(others) <= EXAMPLES:
        return others
    # Those around the middle. After a few steps, it lies among the faces of whoever is
    # there most often, also if a group has others in it.
    own = vectors[others]
    best = np.arange(len(others))
    for _ in range(5):
        best = np.argsort(-(own @ own[best].mean(0)), kind="stable")[:EXAMPLES]
    return [others[i] for i in best.tolist()]


def _closest(scores: np.ndarray) -> np.ndarray:
    """For each row, how close its three closest examples are on average."""
    return np.sort(scores, axis=1)[:, -3:].mean(1)


def _find_owners(
    faces: _Faces, refused: dict[UUID, set[UUID]], new: Sequence[UUID]
) -> dict[UUID, list[UUID]]:
    """Whose the new faces are.

    Several faces nobody is known for become somebody with an id that is new as well.
    """
    ids, photos, clear, vectors = faces.ids, faces.photos, faces.clear, faces.vectors
    owners = list(faces.owners)
    examples: dict[str, list[int]] = {}
    place = {name: index for index, name in enumerate(ids)}
    members: dict[str, list[int]] = defaultdict(list)
    in_photo: dict[str, list[int]] = defaultdict(list)
    for index, (photo, owner) in enumerate(zip(photos, owners)):
        in_photo[photo].append(index)
        if owner:
            members[owner].append(index)
    joined: dict[UUID, list[UUID]] = defaultdict(list)
    wrong = {
        subject_id.hex: [place[id_.hex] for id_ in own if id_.hex in place]
        for subject_id, own in refused.items()
    }

    def examples_of(owner: str) -> list[int]:
        if owner not in examples:
            examples[owner] = _pick_examples(faces, members[owner])
        return examples[owner]

    def closeness(owner: str, scores: np.ndarray) -> float:
        """0 for a face that is closer to one the user has refused."""
        own = scores[examples_of(owner)]
        if (others := wrong.get(owner)) and scores[others].max() > own.max():
            return 0.0
        return float(np.sort(own)[-3:].mean())

    def join(index: int, owner: str) -> None:
        owners[index] = owner
        known = examples_of(owner) if members[owner] else examples.setdefault(owner, [])
        if clear[index] and len(known) < EXAMPLES:
            known.append(index)
        members[owner].append(index)
        joined[UUID(owner)].append(UUID(ids[index]))

    waiting = deque(
        place[id_.hex]
        for id_ in new
        if id_.hex in place and place[id_.hex] not in faces.missing
    )
    queued = set(waiting)
    held_out: set[int] = set()

    def look_again(scores: np.ndarray) -> None:
        """Whoever was close to nobody may be close to a face that joined just now."""
        for other in np.flatnonzero(scores >= JOIN_FACE).tolist():
            if (
                owners[other] is None
                and other not in queued
                and other not in faces.missing
            ):
                queued.add(other)
                waiting.append(other)

    def try_known(index: int, scores: np.ndarray) -> bool:
        """A match or a tie excludes this face from starting a new group."""
        held_out.discard(index)
        # Nobody is in a photo twice.
        others_in_photo = {owners[i] for i in in_photo[photos[index]]}
        # Whoever has no single face that is close enough is not close enough either.
        near = {owners[i] for i in np.flatnonzero(scores >= JOIN_FACE)}
        close = [
            # Not only close to one odd photo of them.
            (closeness(owner, scores), owner)
            for owner in near - others_in_photo
            if owner and UUID(ids[index]) not in refused.get(UUID(owner), ())
        ]
        closest, owner = max(close, default=(0.0, None))
        if not owner or closest < JOIN_FACE:
            return False
        # A face still in the queue should choose when its turn comes. An
        # apparent tie within the precision of the stored vectors stays open.
        if index in queued or any(
            other != owner and closest - score <= np.finfo(np.float16).eps
            for score, other in close
        ):
            held_out.add(index)
        else:
            join(index, owner)
            look_again(scores)
        return True

    while waiting:
        index = waiting.popleft()
        queued.discard(index)
        if owners[index]:
            continue
        scores = vectors @ vectors[index]
        if try_known(index, scores) or not clear[index]:
            continue
        same: dict[str, int] = {}
        alike = np.flatnonzero(scores >= FORM_GROUP)
        for other in alike[np.argsort(-scores[alike], kind="stable")].tolist():
            if other in held_out or other in faces.missing:
                continue
            if owners[other] or not clear[other] or photos[other] == photos[index]:
                continue
            same.setdefault(photos[other], other)
            if len(same) == MAX_EXAMPLES:
                break
        if len(same) + 1 < GROUP_SIZE:
            continue
        # Maximise the lowest similarity in the trio. Otherwise a pair of
        # identical shots can win even if both barely resemble the new face.
        candidates = list(same.values())
        own = vectors[candidates]
        limits = np.minimum.outer(scores[candidates], scores[candidates])
        pairs = np.triu(np.minimum(own @ own.T, limits), k=1)
        first, second = np.unravel_index(pairs.argmax(), pairs.shape)
        if pairs[first, second] < FORM_GROUP:
            continue
        # The other two may have been stored together with this face, or may
        # have waited since before the person they belong to was known.
        trio = [(index, scores)]
        for other in (candidates[first], candidates[second]):
            compared = vectors @ vectors[other]
            if not try_known(other, compared):
                trio.append((other, compared))
        if len(trio) < GROUP_SIZE:
            # There may still be a trio among the remaining candidates.
            if index not in queued and len(alike) > GROUP_SIZE:
                queued.add(index)
                waiting.append(index)
            continue
        group = uuid4().hex
        for member, values in trio:
            join(member, group)
            look_again(values)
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


def _find_missing(faces: _Faces, refused: set[UUID], owner: UUID) -> list[UUID]:
    """The faces of nobody that are close to those of this person."""
    own = [index for index, one in enumerate(faces.owners) if one == owner.hex]
    if not own:
        return []
    closest = _measure(faces, own, refused)
    taken = {faces.photos[index] for index in own}
    joining = []
    for index in np.argsort(-closest, kind="stable").tolist():
        if closest[index] < JOIN_FACE:
            break
        face, photo = UUID(faces.ids[index]), faces.photos[index]
        if (
            index in faces.missing
            or faces.owners[index]
            or face in refused
            or photo in taken
        ):
            continue
        taken.add(photo)
        joining.append(face)
    return joining


def _measure(
    faces: _Faces, own: Sequence[int], refused: set[UUID], *, others: bool = True
) -> np.ndarray:
    """How close each face is to the person with the faces `own`.

    0 if it is closer to one the user has refused. Without `others`, only for `own`.
    """
    rows = np.arange(len(faces.ids)) if others else np.asarray(own)
    examples = _pick_examples(faces, own)
    wrong = [i for i, id_ in enumerate(faces.ids) if refused and UUID(id_) in refused]
    itself = {index: column for column, index in enumerate(examples)}
    parts = []
    for start in range(0, len(rows), _CHUNK):
        part = rows[start : start + _CHUNK]
        scores = faces.vectors[part] @ faces.vectors[examples].T
        if len(examples) > 1:
            for row, index in enumerate(part.tolist()):
                # Everybody is close to themselves, which says nothing.
                if index in itself:
                    column = itself[index]
                    scores[row, column] = np.delete(scores[row], column).min()
        close = _closest(scores)
        if wrong:
            bad = (faces.vectors[part] @ faces.vectors[wrong].T).max(1)
            close[bad > scores.max(1)] = 0
        parts.append(close)
    return np.concatenate(parts)


async def gather_faces(db: AsyncSession, subject: models.Subject) -> None:
    """The faces that belong to nobody yet join somebody who just got a name."""
    faces = await _load_faces(
        db,
        subject.user_id,
        or_(
            Thing.subject_id == subject.id,
            Thing.subject_id.is_(None),
            Thing.id.in_(_refused_for(subject.id)),
        ),
    )
    if faces is None:
        return
    refused = (await _refused(db, subject.user_id)).get(subject.id, set())
    joining = await asyncio.to_thread(_find_missing, faces, refused, subject.id)
    await _join(db, subject.id, joining)


async def _release(db: AsyncSession, faces: Iterable[UUID]) -> int:
    """Release faces unless the user said something meanwhile."""
    count = 0
    for batch in _batches(faces):
        result = await db.execute(
            update(Thing)
            .where(Thing.id.in_(batch), Thing.confirmed.is_(False))
            .values(subject_id=None)
            .execution_options(synchronize_session=False)
        )
        count += result.rowcount
    return count


async def _group_later(db: AsyncSession, faces: Iterable[UUID]) -> None:
    """Has the worker find out whose they are, as that takes a while."""
    scan = models.PhotoScan
    for batch in _batches(faces):
        photos = select(Thing.asset_id).where(Thing.id.in_(batch))
        await db.execute(
            update(scan)
            .where(scan.asset_id.in_(photos))
            # Long enough ago that nobody is thought to be busy with them.
            .values(faces_wait_since=datetime.now(timezone.utc) - timedelta(days=1))
            .execution_options(synchronize_session=False)
        )


def _find_unfit(faces: _Faces, refused: set[UUID], owner: UUID) -> list[UUID]:
    own = [index for index, one in enumerate(faces.owners) if one == owner.hex]
    if not own:
        return []
    close = _measure(faces, own, refused, others=False)
    said = faces.confirmed or [False] * len(faces.ids)
    return [
        UUID(faces.ids[index])
        for index, score in zip(own, close.tolist())
        if score < JOIN_FACE and not said[index]
    ]


async def check_faces(db: AsyncSession, subject: models.Subject) -> int:
    """Takes out the faces that do not fit to what the user said. Returns how many.

    Whoever was put to a person by mistake has often brought others along.
    """
    faces = await _load_faces(
        db,
        subject.user_id,
        or_(Thing.subject_id == subject.id, Thing.id.in_(_refused_for(subject.id))),
    )
    if faces is None:
        return 0
    refused = (await _refused(db, subject.user_id)).get(subject.id, set())
    unfit = await asyncio.to_thread(_find_unfit, faces, refused, subject.id)
    count = await _release(db, unfit)
    await _group_later(db, unfit)
    return count


async def rebuild_groups(db: AsyncSession, user_id: UUID) -> bool:
    """Groups all faces anew, for groups that were made in an earlier way.

    What the user said stays: names, answers and hidden people. Commits. False if the
    user has turned the recognition of people off.
    """
    if not (await hold_settings(db, user_id)).people:
        await db.commit()
        return False
    said = exists().where(Thing.subject_id == Subject.id, Thing.confirmed.is_(True))
    own = (Subject.user_id == user_id, Subject.kind == PERSON)
    # A "no" between two unnamed groups belongs to the group it was given for.
    refused = exists().where(models.ThingRefusal.subject_id == Subject.id)
    kept = or_(Subject.name.is_not(None), Subject.hidden.is_(True), said, refused)
    dissolved = list(await db.scalars(select(Subject.id).where(*own, ~kept)))
    for batch in _batches(dissolved):
        await db.execute(
            update(Thing)
            .where(Thing.subject_id.in_(batch))
            .values(subject_id=None)
            .execution_options(synchronize_session=False)
        )
        await db.execute(
            delete(Subject)
            .where(Subject.id.in_(batch))
            .execution_options(synchronize_session=False)
        )
    await db.commit()
    for subject in list(await db.scalars(select(Subject).where(*own))):
        await check_faces(db, subject)
        await db.commit()
    waiting = await db.scalars(
        select(Thing.id).where(
            Thing.user_id == user_id,
            Thing.kind == PERSON,
            Thing.hidden.is_(False),
            Thing.subject_id.is_(None),
            Thing.face_box.is_not(None),
        )
        # Clear faces first, as only they begin a group.
        .order_by(Thing.face_clear.desc(), Thing.id)
    )
    done = True
    everybody = list(waiting)
    for start in range(0, len(everybody), _CHUNK):
        done &= await group_faces(db, user_id, everybody[start : start + _CHUNK])
    return done


# --- all photos of one, and who is unknown ---


class Shown(NamedTuple):
    thing_id: UUID
    asset_id: UUID
    confirmed: bool


class Page(NamedTuple):
    shown: list[Shown]
    total: int
    confirmed: int


_visible = (Thing.hidden.is_(False), models.Asset.trashed_at.is_(None))


async def list_photos(
    db: AsyncSession, subject: models.Subject, start: int, limit: int
) -> Page:
    """What the system only thinks comes first, the least certain at the top."""
    rows = (
        await db.execute(
            select(Thing.id, Thing.asset_id, Thing.confirmed)
            .join(models.Asset, models.Asset.id == Thing.asset_id)
            .where(Thing.subject_id == subject.id, *_visible)
            .order_by(models.Asset.taken_at.desc(), Thing.id)
        )
    ).all()
    closeness: dict[str, float] = {}
    if _is_person(subject.kind):
        faces = await _load_faces(
            db,
            subject.user_id,
            or_(Thing.subject_id == subject.id, Thing.id.in_(_refused_for(subject.id))),
        )
        own = faces and [i for i, o in enumerate(faces.owners) if o == subject.id.hex]
        if own:
            refused = (await _refused(db, subject.user_id)).get(subject.id, set())
            scores = await asyncio.to_thread(
                _measure, faces, own, refused, others=False
            )
            closeness = dict(zip((faces.ids[i] for i in own), scores.tolist()))
    shown = sorted(
        (Shown(*row) for row in rows),
        key=lambda one: (one.confirmed, closeness.get(one.thing_id.hex, 0.0)),
    )
    confirmed = sum(one.confirmed for one in shown)
    return Page(shown[start : start + limit], len(shown), confirmed)


async def list_unknown(db: AsyncSession, user_id: UUID, start: int, limit: int) -> Page:
    """Clear faces that belong to nobody, the newest first."""
    unknown = (
        Thing.user_id == user_id,
        Thing.kind == PERSON,
        Thing.subject_id.is_(None),
        Thing.face_clear.is_(True),
        *_visible,
    )
    asset = models.Asset
    total = await db.scalar(
        select(func.count(Thing.id))
        .join(asset, asset.id == Thing.asset_id)
        .where(*unknown)
    )
    rows = await db.execute(
        select(Thing.id, Thing.asset_id, Thing.confirmed)
        .join(asset, asset.id == Thing.asset_id)
        .where(*unknown)
        .order_by(asset.taken_at.desc(), Thing.id)
        .offset(start)
        .limit(limit)
    )
    return Page([Shown(*row) for row in rows], total or 0, 0)


# --- questions ---


class Question(NamedTuple):
    """Are these two the same person?"""

    known: UUID
    other: UUID
    known_face: UUID
    other_face: UUID


def _find_questions(
    faces: _Faces, refused: dict[UUID, set[UUID]], named: set[str], limit: int
) -> list[Question]:
    members: dict[str, list[int]] = defaultdict(list)
    for index, owner in enumerate(faces.owners):
        if owner:
            members[owner].append(index)
    # The largest groups. Whoever is in three photos can wait.
    order = sorted(members, key=lambda one: (one not in named, -len(members[one])))
    order = order[:MAX_ASKED]
    examples = {one: _pick_examples(faces, members[one]) for one in order}
    photos = {one: {faces.photos[i] for i in members[one]} for one in order}
    ids = {one: {UUID(faces.ids[i]) for i in members[one]} for one in order}
    found: list[tuple[float, Question]] = []
    for place, known in enumerate(order):
        for other in order[place + 1 :]:
            if known in named and other in named:
                continue
            if not photos[known].isdisjoint(photos[other]):
                continue
            scores = faces.vectors[examples[known]] @ faces.vectors[examples[other]].T
            close = float(np.sort(scores, axis=None)[-3:].mean())
            if close < SIMILAR_FACE:
                continue
            if (
                refused.get(UUID(known), set()) & ids[other]
                or refused.get(UUID(other), set()) & ids[known]
            ):
                continue
            row, column = np.unravel_index(int(scores.argmax()), scores.shape)
            question = Question(
                UUID(known),
                UUID(other),
                UUID(faces.ids[examples[known][int(row)]]),
                UUID(faces.ids[examples[other][int(column)]]),
            )
            found.append((close, question))
    found.sort(key=lambda one: -one[0])
    return [question for _, question in found[:limit]]


async def list_questions(db: AsyncSession, user_id: UUID, limit: int) -> list[Question]:
    """Groups that are probably the same person, the most certain first."""
    visible = select(Subject.id).where(
        Subject.user_id == user_id, Subject.hidden.is_(False)
    )
    faces = await _load_faces(db, user_id, Thing.subject_id.in_(visible))
    if faces is None:
        return []
    named = {id_.hex for id_, _ in await load_names(db, user_id)}
    refused = await _refused(db, user_id)
    return await asyncio.to_thread(_find_questions, faces, refused, named, limit)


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
    #: When each example was taken, in the same order as its vector.
    times: list[datetime | None]
    refused_times: list[datetime | None]


async def _load_examples(
    db: AsyncSession,
    user_id: UUID,
    model: str,
    wanted: Sequence[UUID],
    refused: Sequence[UUID],
) -> _Examples | None:
    vector = models.ThingVector
    found: dict[UUID, tuple[bytes, datetime | None]] = {}
    for batch in _batches([*wanted, *refused]):
        rows = await db.execute(
            select(vector.thing_id, vector.vector, models.Asset.taken_at)
            .join(Thing, Thing.id == vector.thing_id)
            .join(models.Asset, models.Asset.id == Thing.asset_id)
            .where(
                Thing.user_id == user_id,
                models.Asset.user_id == user_id,
                vector.model == model,
                vector.thing_id.in_(batch),
            )
        )
        found.update((id_, (data, taken_at)) for id_, data, taken_at in rows)
    known = [found[id_] for id_ in wanted if id_ in found]
    if not known:
        return None
    others = [found[id_] for id_ in refused if id_ in found]
    rows = as_rows([data for data, _ in known])
    return _Examples(
        rows,
        as_rows([data for data, _ in others]) if others else rows[:0],
        [taken_at for _, taken_at in known],
        [taken_at for _, taken_at in others],
    )


def _capture_times(times: Sequence[datetime | None]) -> np.ndarray:
    # PostgreSQL returns UTC, SQLite the same clock reading without a zone.
    return np.array(
        [
            t.astimezone(timezone.utc).replace(tzinfo=None) if t and t.tzinfo else t
            for t in times
        ],
        dtype="datetime64[us]",
    )


def _compared(
    vectors: np.ndarray,
    examples: _Examples,
    taken: Sequence[datetime | None] | None = None,
) -> np.ndarray:
    """The closest example counts, as the same car looks different from behind."""
    times = _capture_times(taken) if taken is not None else None

    def best(known: np.ndarray, dates: Sequence[datetime | None]) -> np.ndarray:
        # A person can have any number of refused examples.
        closest = np.full(len(vectors), -1, np.float32)
        for start in range(0, len(known), MAX_EXAMPLES):
            part = slice(start, start + MAX_EXAMPLES)
            scores = vectors @ known[part].T
            if times is not None:
                # The query found a photo near *some* example. Only clothes
                # from this event count. Missing dates match no event.
                gap = np.abs(times[:, None] - _capture_times(dates[part]))
                scores[~(gap <= np.timedelta64(SAME_EVENT))] = -1
            np.maximum(closest, scores.max(1), out=closest)
        return closest

    scores = best(examples.wanted, examples.times)
    if len(examples.refused):
        scores[best(examples.refused, examples.refused_times) > scores] = -1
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
            models.Asset.user_id == user_id,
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
                Thing.user_id == user_id,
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
                Thing.user_id == user_id,
                models.Asset.user_id == user_id,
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
        examples = await _load_examples(db, user_id, model, wanted, refused)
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
            taken = [row.taken_at for row in rows] if by_clothes else None
            scores = _compared(as_rows([row.vector for row in rows]), examples, taken)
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


async def answer(
    db: AsyncSession,
    subject: models.Subject,
    same: Sequence[models.PhotoThing],
    different: Sequence[models.PhotoThing],
) -> int:
    """What the user says about the photos of somebody.

    Returns how many others were taken out, as they look like the refused ones.
    """
    for thing in same:
        await assign(db, thing, subject)
    for thing in different:
        thing_subject = thing.subject_id
        await db.merge(models.ThingRefusal(thing_id=thing.id, subject_id=subject.id))
        if thing_subject == subject.id:
            thing.subject_id, thing.confirmed = None, False
    await db.flush()
    if not different or not _is_person(subject.kind):
        return 0
    await _group_later(db, [thing.id for thing in different])
    count = await check_faces(db, subject)
    await forget_if_empty(db, subject.id)
    return count


async def name_all(
    db: AsyncSession, things: Sequence[models.PhotoThing], name: str
) -> models.Subject:
    """They are all the one with this name, and not who they were thought to be."""
    first = things[0]
    if any(_is_person(thing.kind) != _is_person(first.kind) for thing in things):
        raise NotTheSame
    subject = await find_named(db, first.user_id, name, first.kind)
    if subject is None:
        subject = Subject(user_id=first.user_id, kind=first.kind, name=name)
        db.add(subject)
        await db.flush()
    left: dict[UUID, None] = {}
    for thing in things:
        if thing.subject_id and thing.subject_id != subject.id:
            left[thing.subject_id] = None
            await refuse(db, thing, thing.subject_id)
        await assign(db, thing, subject)
    if _is_person(subject.kind):
        for id_ in left:
            if before := await db.get(Subject, id_, populate_existing=True):
                await check_faces(db, before)
        await gather_faces(db, subject)
    return subject


async def name_group(
    db: AsyncSession, subject: models.Subject, name: str
) -> models.Subject:
    """Names everybody in a group. The picture the user saw is who is meant."""
    if _is_person(subject.kind):
        confirmed = await db.scalar(
            select(Thing.id)
            .where(Thing.subject_id == subject.id, Thing.confirmed.is_(True))
            .limit(1)
        )
        cover = None if confirmed else await find_cover(db, subject)
        if cover:
            await assign(db, await db.get_one(Thing, cover), subject)
    subject = await rename(db, subject, name)
    if _is_person(subject.kind):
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


async def find_cover(db: AsyncSession, subject: models.Subject) -> UUID | None:
    listed = await list_subjects(db, subject.user_id, subject.id)
    return listed[0].cover if listed else None


async def list_subjects(
    db: AsyncSession, user_id: UUID, only: UUID | None = None
) -> list[Listed]:
    """Those with a name first, then the most frequent."""
    asset = models.Asset
    wanted = [Thing.subject_id == only] if only else []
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
            *wanted,
        )
        .subquery()
    )
    rows = await db.execute(
        select(Subject, visible.c.photos, visible.c.id)
        .outerjoin(
            visible, and_(visible.c.subject_id == Subject.id, visible.c.place == 1)
        )
        .where(Subject.user_id == user_id, *([Subject.id == only] if only else []))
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
