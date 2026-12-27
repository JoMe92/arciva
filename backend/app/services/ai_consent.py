"""Whether the AI functions may see the photos of a phone.

They were switched on for photos. A phone also has screenshots and documents, which show
accounts, chats and codes. So a user allows its photos apart from the others, and can leave
those out. Whatever sends a photo to the AI has to ask here.
"""

from __future__ import annotations

from collections.abc import Callable, Collection, Sequence
from datetime import datetime, timezone
from typing import Any, NamedTuple
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    and_,
    case,
    false,
    func,
    inspect,
    not_,
    null,
    or_,
    select,
    true,
)
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import aliased

from .. import db as database
from .. import models
from ..constants import UPLOAD_TIME, VIDEO_FORMATS
from ..schemas import Needs, PhoneConsent, PhotoKind
from ..sql import one_of
from .app_settings import get_app_setting, set_app_setting
from .pairing import find_files_of_shot, same_name, same_shot
from .photo_source import DOUBT, PHONE, UNKNOWN

#: Apart from the other settings of the analysis. The worker stores those, and could
#: bring back an old answer.
PREFIX = "photo_analysis_phone"
#: Set as soon as a photo of a phone is deleted for good, which may have been the last one.
_HAD_PHONE = "had_phone_photos"
_LEFT_OUT = ("screenshot", "document")
#: Why something that was already prepared is not sent.
CHANGED = "You have changed what the AI may see. Please try again."
#: In `needs_consent`: it was "yes", and the user has said since then what the photo shows.
SAID: Needs = "said"
#: What can be in `needs_consent`, the least first. "said" only counts together with a kind
#: of the user, so it has to stay as it is wherever the photo goes.
_NEEDS: tuple[Needs, ...] = ("no", "photos", SAID, DOUBT, "yes")
# SQLite limits the number of values in one statement.
_BATCH = 500
_WITH_REMOVED = {"include_deleted": True}


async def load(db: AsyncSession, user_id: UUID) -> PhoneConsent:
    known = await get_app_setting(db, f"{PREFIX}:{user_id}")
    # Also for a value of a newer version, which this one does not understand.
    return known if known in ("yes", "photos") else "no"


async def is_answered(db: AsyncSession, user_id: UUID) -> bool:
    """Whether the user has said anything. Without an answer it is "no", but the app
    still has to ask."""
    return await get_app_setting(db, f"{PREFIX}:{user_id}") is not None


async def save(db: AsyncSession, user_id: UUID, consent: PhoneConsent) -> None:
    await set_app_setting(db, f"{PREFIX}:{user_id}", consent)


def _others() -> ColumnElement[bool]:
    source = models.Asset.source
    return or_(source.is_(None), source.not_in((PHONE, UNKNOWN)))


def _enough(consent: PhoneConsent) -> ColumnElement[bool]:
    """Whether this answer is also enough for the files that are gone, see `remember`."""
    asset = models.Asset
    needs = func.coalesce(asset.needs_consent, "no")
    if consent == "no":
        return needs == "no"
    # As long as nobody has taken it back.
    said = and_(
        needs == SAID,
        func.coalesce(asset.kind_by, "") == "user",
        func.coalesce(asset.kind, "").not_in(("", *_LEFT_OUT)),
    )
    return or_(needs.in_(("no", "photos")), said)


def after_kind(kind: PhotoKind | None, *, undone: bool) -> ColumnElement[str]:
    """`needs_consent` of a photo once the user has said what it shows. Taking that back
    also takes back what it had allowed."""
    needs = models.Asset.needs_consent
    looked = kind is not None and kind not in _LEFT_OUT and not undone
    strict = needs.in_(("yes", SAID, DOUBT))
    return case((strict, SAID if looked else "yes"), else_=needs)


def may_wait(consent: PhoneConsent) -> ColumnElement[bool]:
    """Photos that can have a place in the queue, also if nobody knows yet what they
    show. Those of unknown origin wait for the answer of the user first."""
    if consent == "yes":
        return true()
    asset = models.Asset
    if consent == "no":
        return and_(_others(), _enough(consent))
    not_left_out = or_(asset.kind.is_(None), asset.kind.not_in(_LEFT_OUT))
    phone = and_(func.coalesce(asset.source, "") == PHONE, not_left_out)
    return and_(or_(_others(), phone), _enough(consent))


def may_see(consent: PhoneConsent) -> ColumnElement[bool]:
    """Photos that may be sent now.

    Without screenshots and documents, somebody must have looked at the photo first. The
    rules only know names and albums, and do not notice the photo of a letter. Of films
    nobody knows more than the rules.
    """
    asset = models.Asset
    if consent != "photos":
        return may_wait(consent)
    film = func.upper(asset.format).in_(VIDEO_FORMATS)
    # Never NULL, which would be neither allowed nor refused.
    by = func.coalesce(asset.kind_by, "rule")
    looked = or_(by.in_(("model", "ai", "user")), func.coalesce(film, false()))
    return and_(
        may_wait(consent), or_(_others(), and_(asset.kind.is_not(None), looked))
    )


async def allows(db: AsyncSession, asset: models.Asset) -> bool:
    """Ask right before a photo or its description is sent, with a session that has read
    nothing before.

    What a photo shows can also be in others: in all files of the same shot, wherever they
    came from and also in the trash, and in the photos that it was merged from. None of
    them may be left out.
    """
    consent = await load(db, asset.user_id)
    if not await _allowed(db, asset, consent, may_see):
        return False
    if consent == "yes":
        return True
    other = aliased(models.Asset)
    query = select(other.id).join(models.Asset, same_name(models.Asset, other))
    unread = await db.scalar(
        query.where(models.Asset.id == asset.id, _arrives(other)).limit(1),
        execution_options=_WITH_REMOVED,
    )
    return unread is None


def _arrives(asset: type[models.Asset]) -> ColumnElement[bool]:
    """Files of a phone that nobody has read yet. Without its capture time, such a file
    is not known as a part of its shot, and could be a document.

    One that failed holds up nothing, and neither does an upload that broke off, once it
    is as old as those that `trash` deletes."""
    status = models.AssetStatus
    being_read = asset.status.in_((status.QUEUED, status.PROCESSING))
    begun = and_(
        asset.status == status.UPLOADING,
        asset.created_at > datetime.now(timezone.utc) - UPLOAD_TIME,
    )
    return and_(
        asset.source.in_((PHONE, UNKNOWN)),
        asset.taken_at.is_(None),
        or_(being_read, begun),
    )


async def refused_by_others(
    db: AsyncSession, user_id: UUID, consent: PhoneConsent
) -> set[UUID]:
    """Photos that may not be sent because of another file, for a whole account at once.
    As `allows`, together with `may_see` for the photo itself."""
    lost, photo = models.Asset, aliased(models.Asset)
    of_phone = func.coalesce(photo.source, "") == PHONE
    blocks = or_(not_(may_wait(consent)), and_(not_(of_phone), not_(may_see(consent))))
    refused: set[UUID] = set()
    # From the few files that are left out to those that depend on them.
    for query in (
        select(photo.id).join(lost, same_shot(lost, photo)).where(blocks),
        select(photo.id).join(lost, same_name(lost, photo)).where(_arrives(lost)),
    ):
        refused.update(
            await db.scalars(
                query.where(lost.user_id == user_id), execution_options=_WITH_REMOVED
            )
        )
    merged = await db.scalars(
        select(models.Asset)
        .join(models.PhotoMerge, models.PhotoMerge.asset_id == models.Asset.id)
        .where(models.Asset.user_id == user_id)
    )
    for asset in merged.all():
        if not await _allowed(db, asset, consent, may_see):
            refused.add(asset.id)
    return refused


async def may_describe(db: AsyncSession, user_id: UUID) -> list[ColumnElement[bool]]:
    """Conditions for the photos whose description may be sent.

    A description can have the text of a document word for word, so it needs the same
    permission as the photo. It stays stored, and the search on this server uses it.
    """
    consent = await load(db, user_id)
    if consent == "yes" or not await has_phone(db, user_id):
        return []
    refused = await refused_by_others(db, user_id, consent)
    conditions = [may_see(consent)]
    if refused:
        conditions.append(not_(one_of(models.Asset.id, refused)))
    return conditions


async def describable(user_id: UUID, asset_ids: Collection[UUID]) -> set[UUID]:
    """Those of the photos whose description may be sent now. Ask right before."""
    async with database.SessionLocal() as db:
        conditions = await may_describe(db, user_id)
        found = await db.scalars(
            select(models.Asset.id).where(
                models.Asset.user_id == user_id,
                one_of(models.Asset.id, asset_ids),
                *conditions,
            ),
            execution_options=_WITH_REMOVED,
        )
        return set(found)


def includes(now: PhoneConsent, before: str | None) -> bool:
    """Whether all that this earlier answer allowed is still allowed. Without one, it was
    a time when nobody asked, and everything was."""
    return _ORDER.index(now) >= (_ORDER.index(before) if before in _ORDER else 2)


async def may_be_allowed(db: AsyncSession, asset: models.Asset) -> bool:
    """Whether it is only missing that somebody looks at a file, so the photo can wait."""
    return await _allowed(db, asset, await load(db, asset.user_id), may_wait)


Rule = Callable[[PhoneConsent], ColumnElement[bool]]


async def _allowed(
    db: AsyncSession, asset: models.Asset, consent: PhoneConsent, rule: Rule
) -> bool:
    if consent == "yes":
        return True
    seen: set[UUID] = set()
    waiting = [asset]
    while waiting:
        photo = waiting.pop()
        if photo.id in seen:
            continue
        seen.add(photo.id)
        shot = {photo.id} | {file.id for file in await find_files_of_shot(db, photo)}
        # Somebody has looked at the photo itself. If it is not from the phone, that says
        # nothing, and somebody must have looked at the file that is.
        own = {photo.id} if photo.source == PHONE else shot
        conditions = or_(
            and_(models.Asset.id.in_(own), not_(rule(consent))),
            and_(models.Asset.id.in_(shot - own), not_(may_wait(consent))),
        )
        refused = await db.scalar(
            select(models.Asset.id).where(conditions).limit(1),
            execution_options=_WITH_REMOVED,
        )
        if refused:
            return False
        sources, some_are_gone = await _merged_from(db, photo)
        # Since there are photos of a phone, the result says itself what it was made
        # from. An older one could be from a phone, unless the user said that it is not.
        # Since those are remembered, it says so in `needs_consent`.
        if some_are_gone and not photo.source and await has_phone(db, photo.user_id):
            return False
        waiting += sources
    return True


async def has_phone(db: AsyncSession, user_id: UUID) -> bool:
    """Whether photos of a phone are or were in this account."""
    for key in (PREFIX, _HAD_PHONE):
        if await get_app_setting(db, f"{key}:{user_id}") is not None:
            return True
    asset = models.Asset
    found = await db.scalar(
        select(asset.id)
        .where(
            asset.user_id == user_id,
            # Also one that came with a project, and says it of a file that stayed behind.
            or_(asset.source.in_((PHONE, UNKNOWN)), asset.needs_consent.is_not(None)),
        )
        .limit(1),
        execution_options=_WITH_REMOVED,
    )
    return found is not None


async def _least(db: AsyncSession, asset: models.Asset, rule: Rule) -> PhoneConsent:
    """The least answer with which the AI may see this photo."""
    answers: tuple[PhoneConsent, ...] = ("no", "photos")
    for consent in answers:
        if await _allowed(db, asset, consent, rule):
            return consent
    return "yes"


async def demanded_by_others(
    db: AsyncSession, photos: Sequence[models.Asset]
) -> dict[UUID, Needs]:
    """What must go along if photos leave without the files that protect them here.

    What a photo says about itself is not part of it: the user can still correct that.
    """
    if not photos or not await has_phone(db, photos[0].user_id):
        return {}
    found = {photo.id: as_needs(photo.needs_consent) for photo in photos}
    found = {id_: needs for id_, needs in found.items() if needs != "no"}
    depends = await _that_depend(db, photos[0].user_id, [photo.id for photo in photos])
    for photo in photos:
        if photo.id not in depends:
            continue
        rule = may_wait if photo.source == PHONE else may_see
        needs = await _least(db, photo, rule)
        if needs != await _own(db, photo, rule):
            found[photo.id] = max(needs, found.get(photo.id, "no"), key=_NEEDS.index)
    return found


def as_needs(value: str | None) -> Needs:
    """Also for a value of a newer version, which this one does not understand."""
    return next((needs for needs in _NEEDS if needs == value), "yes" if value else "no")


async def _that_depend(
    db: AsyncSession, user_id: UUID, ids: Sequence[UUID]
) -> set[UUID]:
    """Those with another file of the shot, and merged ones. Most photos have neither, and
    asking for each of a large project takes minutes."""
    asset, other, merge = models.Asset, aliased(models.Asset), models.PhotoMerge
    found: set[UUID] = set()
    for start in range(0, len(ids), _BATCH):
        batch = ids[start : start + _BATCH]
        for query in (
            select(asset.id)
            .join(other, same_shot(asset, other))
            .where(
                asset.id.in_(batch), asset.user_id == user_id, other.user_id == user_id
            ),
            select(merge.asset_id).where(merge.asset_id.in_(batch)),
        ):
            rows = await db.scalars(query, execution_options=_WITH_REMOVED)
            found.update(rows)
    return found


async def _own(db: AsyncSession, asset: models.Asset, rule: Rule) -> PhoneConsent:
    """As `_least`, but only for what the photo says about itself."""
    answers: tuple[PhoneConsent, ...] = ("no", "photos")
    for consent in answers:
        if await db.scalar(
            select(models.Asset.id).where(models.Asset.id == asset.id, rule(consent)),
            execution_options=_WITH_REMOVED,
        ):
            return consent
    return "yes"


async def demand(db: AsyncSession, asset: models.Asset, needs: Needs | None) -> None:
    """Keep what another server or account said about it. It never becomes less."""
    if needs:
        await _note(db, asset, needs)


async def remember(
    db: AsyncSession, user_id: UUID, asset_ids: Collection[UUID], *, gone: bool
) -> None:
    """Call this before photos are deleted for good, or before their capture time changes.

    `allows` then does not find them any more from the other files of the shot, and from
    the photos that were merged from them. Those note here what the lost file demanded,
    so that nothing is sent only because something else was deleted. It is not committed.
    """
    if not await has_phone(db, user_id):
        return
    leaving = set(asset_ids)
    merges: dict[UUID, set[UUID]] = {}
    if gone:
        rows = await db.execute(
            select(models.PhotoMerge.asset_id, models.PhotoMerge.source_ids)
            .join(models.Asset, models.Asset.id == models.PhotoMerge.asset_id)
            .where(models.Asset.user_id == user_id),
            execution_options=_WITH_REMOVED,
        )
        for result, sources in rows:
            for source in sources:
                merges.setdefault(UUID(source), set()).add(result)
    asset, other = models.Asset, aliased(models.Asset)
    shots: dict[UUID, set[UUID]] = {}
    ids = list(leaving)
    for start in range(0, len(ids), _BATCH):
        batch = asset.id.in_(ids[start : start + _BATCH])
        pairs = await db.execute(
            select(asset.id, other.id)
            .join(other, same_shot(asset, other))
            .where(batch, asset.user_id == user_id, other.user_id == user_id),
            execution_options=_WITH_REMOVED,
        )
        for id_, file in pairs:
            if file not in leaving:
                shots.setdefault(id_, set()).add(file)
        from_phone = select(asset.id).where(
            batch, asset.user_id == user_id, asset.source.in_((PHONE, UNKNOWN))
        )
        if gone and await db.scalar(
            from_phone.limit(1), execution_options=_WITH_REMOVED
        ):
            await set_app_setting(db, f"{_HAD_PHONE}:{user_id}", True)
    for id_ in ids:
        results = merges.get(id_, set()) - leaving
        if not results and id_ not in shots:
            continue
        photo = await _get(db, user_id, id_)
        if not photo:
            continue
        for file_id in shots.get(id_, ()):
            if file := await _get(db, user_id, file_id):
                await _keep_in_mind(db, file, photo)
                if not gone:
                    await _keep_in_mind(db, photo, file)
        for result in results:
            if merged := await _get(db, user_id, result):
                await _note(db, merged, await _least(db, photo, may_see))


async def _get(db: AsyncSession, user_id: UUID, asset_id: UUID) -> models.Asset | None:
    return await db.scalar(
        select(models.Asset).where(
            models.Asset.id == asset_id, models.Asset.user_id == user_id
        ),
        execution_options={**_WITH_REMOVED, "populate_existing": True},
    )


async def _keep_in_mind(
    db: AsyncSession, file: models.Asset, lost: models.Asset
) -> None:
    # As in `allows`: whoever looks at a photo of the phone does not need its other file.
    rule = may_wait if file.source == PHONE else may_see
    await _note(db, file, await _least(db, lost, rule))


async def _note(db: AsyncSession, asset: models.Asset, needs: Needs) -> None:
    if _NEEDS.index(needs) <= _NEEDS.index(as_needs(asset.needs_consent)):
        return
    # Before the next photo is asked, which can depend on this one.
    asset.needs_consent = needs
    await db.flush()


class Marks(NamedTuple):
    """What a photo says about itself."""

    user_id: UUID
    source: str | None
    kind: str | None
    kind_by: str | None
    needs: Needs
    #: The file on the drive.
    key: str | None
    is_film: bool


class Remembered(NamedTuple):
    """What a database knows that is about to be replaced by a backup."""

    users: frozenset[UUID]
    had_phone: frozenset[UUID]
    answers: dict[UUID, PhoneConsent]
    photos: dict[UUID, Marks]
    #: For a photo, the other files of its shot with marks.
    shots: dict[UUID, list[UUID]]

    def needs_of_files(self) -> dict[tuple[UUID, str], Needs]:
        """By account and file, for photos that the backup does not know."""
        return {
            (marks.user_id, marks.key): marks.needs
            for marks in self.photos.values()
            if marks.key and marks.needs != "no"
        }


_ORDER: tuple[PhoneConsent, ...] = ("no", "photos", "yes")


async def before_restore(db: AsyncSession) -> Remembered:
    users = frozenset(await db.scalars(select(models.User.id)))
    setting = models.AppSetting
    answers: dict[UUID, PhoneConsent] = {}
    had_phone: set[UUID] = set()
    for prefix in (PREFIX, _HAD_PHONE):
        keys = await db.scalars(
            select(setting.key).where(
                setting.key.startswith(f"{prefix}:", autoescape=True)
            )
        )
        for key in keys.all():
            user_id = UUID(key.removeprefix(f"{prefix}:"))
            had_phone.add(user_id)
            if prefix == PREFIX:
                answers[user_id] = await load(db, user_id)
    photos = await _marks(db)
    had_phone.update(marks.user_id for marks in photos.values())
    shots = await _shots(db, list(photos))
    return Remembered(users, frozenset(had_phone), answers, photos, shots)


async def _shots(db: AsyncSession, ids: list[UUID]) -> dict[UUID, list[UUID]]:
    asset, other = models.Asset, aliased(models.Asset)
    found: dict[UUID, list[UUID]] = {}
    for start in range(0, len(ids), _BATCH):
        rows = await db.execute(
            select(asset.id, other.id)
            .join(other, same_shot(asset, other))
            .where(asset.id.in_(ids[start : start + _BATCH])),
            execution_options=_WITH_REMOVED,
        )
        for id_, file in rows:
            found.setdefault(file, []).append(id_)
    return found


async def _marks(db: AsyncSession) -> dict[UUID, Marks]:
    """Of the photos that are, or could be, from a phone."""
    asset = models.Asset
    connection = await db.connection()
    # An earlier version does not know all of them.
    there = await connection.run_sync(
        lambda sync: {
            column["name"] for column in inspect(sync).get_columns(asset.__tablename__)
        }
    )
    names = ("source", "kind", "kind_by", "needs_consent")
    if "source" not in there:
        return {}
    marked = asset.source.in_((PHONE, UNKNOWN))
    if "needs_consent" in there:
        marked = or_(marked, asset.needs_consent.is_not(None))
    columns = (
        getattr(asset, name) if name in there else null().label(name) for name in names
    )
    rows = await db.execute(
        select(
            asset.id, asset.user_id, asset.storage_uri, asset.format, *columns
        ).where(marked),
        execution_options=_WITH_REMOVED,
    )
    return {
        id_: Marks(
            *(user_id, source, kind, by, as_needs(needs), key),
            is_film=(format_ or "").upper() in VIDEO_FORMATS,
        )
        for id_, user_id, key, format_, source, kind, by, needs in rows
    }


def _demanded(lost: Marks, by_phone: bool) -> PhoneConsent:
    """What a file demands of another one of its shot, as `may_wait` for a photo of the
    phone and `may_see` for others. It is not in the database any more."""
    said = lost.kind_by == "user" and lost.kind not in (None, *_LEFT_OUT)
    needs_all = lost.needs in ("yes", DOUBT) or (lost.needs == SAID and not said)
    if needs_all or lost.source == UNKNOWN:
        return "yes"
    if lost.source != PHONE:
        return "no" if lost.needs == "no" else "photos"
    looked = lost.kind and (lost.is_film or lost.kind_by in ("model", "ai", "user"))
    if lost.kind in _LEFT_OUT or not (by_phone or looked):
        return "yes"
    return "photos"


async def doubt_others(db: AsyncSession, before: Remembered | None) -> None:
    """Treat accounts that the replaced server did not have as if they had a phone. It is
    not committed."""
    known = before.users if before else frozenset()
    for user_id in set(await db.scalars(select(models.User.id))) - known:
        await set_app_setting(db, f"{_HAD_PHONE}:{user_id}", True)


async def after_restore(db: AsyncSession, before: Remembered) -> None:
    """The backup can be older than the first photo of the phone, than the last answer of
    the user, and than what was said about a photo. What is more careful counts. It is not
    committed."""
    users = set(await db.scalars(select(models.User.id)))
    for user_id in before.had_phone & users:
        await set_app_setting(db, f"{_HAD_PHONE}:{user_id}", True)
    for user_id, answer in before.answers.items():
        if user_id in users:
            both = (answer, await load(db, user_id))
            await save(db, user_id, min(both, key=_ORDER.index))
    ids = list(before.photos)
    for start in range(0, len(ids), _BATCH):
        photos = await db.scalars(
            select(models.Asset).where(
                models.Asset.id.in_(ids[start : start + _BATCH]),
            ),
            execution_options=_WITH_REMOVED,
        )
        for photo in photos.all():
            marks = before.photos[photo.id]
            if marks.user_id == photo.user_id:
                await _take_back(db, photo, marks)
    await _miss_files(db, before)


async def _miss_files(db: AsyncSession, before: Remembered) -> None:
    """The backup does not know every file of a shot. Such a file comes back without a
    capture time at first, and nobody knows any more what it shows."""
    ids = list(
        {*before.shots, *(id_ for files in before.shots.values() for id_ in files)}
    )
    there: set[UUID] = set()
    for start in range(0, len(ids), _BATCH):
        there.update(
            await db.scalars(
                select(models.Asset.id).where(
                    models.Asset.id.in_(ids[start : start + _BATCH])
                ),
                execution_options=_WITH_REMOVED,
            )
        )
    for id_, files in before.shots.items():
        lost = [before.photos[file] for file in files if file not in there]
        if not lost or id_ not in there:
            continue
        if photo := await _get(db, lost[0].user_id, id_):
            by_phone = photo.source == PHONE
            demands = (_demanded(marks, by_phone) for marks in lost)
            await _note(db, photo, max(demands, key=_ORDER.index))


async def _take_back(db: AsyncSession, photo: models.Asset, marks: Marks) -> None:
    """The backup can be older than what was said about a photo since then."""
    if marks.source in (PHONE, UNKNOWN):
        photo.source = marks.source
    # Also if the user has taken back what the backup says.
    if photo.source == PHONE and photo.kind not in _LEFT_OUT:
        photo.kind, photo.kind_by = marks.kind, marks.kind_by
    await _note(db, photo, marks.needs)


async def _merged_from(
    db: AsyncSession, asset: models.Asset
) -> tuple[list[models.Asset], bool]:
    """The photos that it was made from, and whether some were deleted for good."""
    merge = await db.get(models.PhotoMerge, asset.id)
    if not merge:
        return [], False
    ids = [UUID(source) for source in merge.source_ids]
    found = await db.scalars(
        select(models.Asset).where(
            models.Asset.id.in_(ids), models.Asset.user_id == asset.user_id
        ),
        execution_options=_WITH_REMOVED,
    )
    photos = list(found)
    return photos, len(photos) < len(ids)


async def allows_picture(user_id: UUID, asset_id: UUID) -> bool:
    """For the assistant in the chat."""
    async with database.SessionLocal() as db:
        asset = await db.scalar(
            select(models.Asset).where(
                models.Asset.id == asset_id, models.Asset.user_id == user_id
            ),
            execution_options={"include_deleted": True},
        )
        return bool(asset and await allows(db, asset))


def most_careful(photos: Sequence[models.Asset]) -> dict[str, Any]:
    """What a photo has to say about itself that is made from these."""
    if not any(photo.source == PHONE for photo in photos):
        doubt = any(photo.source == UNKNOWN for photo in photos)
        return {"source": UNKNOWN} if doubt else {}
    left_out = next((photo for photo in photos if photo.kind in _LEFT_OUT), None)
    return {
        "source": PHONE,
        "kind": left_out and left_out.kind,
        "kind_by": left_out and left_out.kind_by,
        # Whoever makes a photo wants to have it.
        "keep": True,
    }
