"""Whether a photo comes from the backup of a phone.

Not to be confused with the filter `origin`, which tells originals from exports.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable, Mapping
from uuid import UUID

from sqlalchemy import ColumnElement, and_, case, func, not_, null, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..schemas import Needs, PhotoSource, SourceFilter
from .known_files import content_keys

logger = logging.getLogger("arciva.source")

PHONE: PhotoSource = "phone"
#: Of a user who took the mark back. Nothing marks such a photo again by itself.
NOT_PHONE: PhotoSource = "not-phone"
#: Found again without what the database knew, in an account with photos of a phone. Lists
#: treat it as a photo of a camera, but the AI does not see it without being allowed to.
UNKNOWN: PhotoSource = "unknown"
#: In `needs_consent`, see `ai_consent`: the AI needs "yes", until the user says that the
#: photo is not from a phone.
DOUBT: Needs = "doubt"
NO_PAPERS: SourceFilter = "no-screenshots-or-documents"

#: Without accents and in lower case, as the search compares. It adds the plurals of
#: most words by itself.
SEARCH_WORDS = frozenset(
    "phone smartphone handy handyfoto handyfotos handybild handybilder".split()
)

#: The same for the kinds.
KIND_WORDS: dict[str, SourceFilter] = {
    word: kind
    for kind, words in {
        "phone:screenshot": "screenshot bildschirmfoto bildschirmaufnahme"
        " bildschirmaufnahmen",
        "phone:document": "document dokument dokumente beleg belege quittung"
        " quittungen receipt",
        "phone:note": "note notiz notizen",
    }.items()
    for word in words.split()
}

_INCLUDE_DELETED = {"include_deleted": True}
# SQLite limits the number of values in one statement.
_BATCH = 500


def source_condition(source: SourceFilter) -> ColumnElement[bool]:
    """`not-phone` finds everything else, also photos of which nobody said anything."""
    if source == PHONE:
        return models.Asset.source == PHONE
    if source == "phone:photo":
        # Also those nobody has sorted yet.
        known = or_(models.Asset.kind == "photo", models.Asset.kind.is_(None))
        return and_(models.Asset.source == PHONE, known)
    if source == UNKNOWN:
        return models.Asset.source == UNKNOWN
    if source == NO_PAPERS:
        # Compared with a value, so that photos without a source or a kind stay.
        papers = func.coalesce(models.Asset.kind, "").in_(("screenshot", "document"))
        return not_(and_(func.coalesce(models.Asset.source, "") == PHONE, papers))
    if source != NOT_PHONE:
        kind = source.removeprefix("phone:")
        return and_(models.Asset.source == PHONE, models.Asset.kind == kind)
    # A plain comparison would leave out the photos without a value.
    return models.Asset.source.is_distinct_from(PHONE)


def _batches(ids: Iterable[UUID]) -> Iterable[list[UUID]]:
    unique = list(dict.fromkeys(ids))
    return (unique[i : i + _BATCH] for i in range(0, len(unique), _BATCH))


async def mark_from_phone(
    db: AsyncSession, user_id: UUID, files: Mapping[UUID, str]
) -> int:
    """Mark photos that an earlier version of the app backed up, by ID and checksum.

    Leaves out what does not fit without an error: the app knows photos that are gone
    by now. Returns how many photos are marked now and were not before.
    """
    asset = models.Asset
    marked = 0
    for batch in _batches(files):
        rows = await db.execute(
            select(asset.id, asset.sha256).where(
                asset.id.in_(batch), asset.user_id == user_id
            ),
            # The app asks once only, and a photo can come back from the trash.
            execution_options=_INCLUDE_DELETED,
        )
        fitting = [id_ for id_, key in rows if key in content_keys(files[id_], user_id)]
        # The condition is part of the change, so that it never wins against a user who
        # takes the mark back at the same time.
        result = await db.execute(
            update(asset)
            .where(
                asset.id.in_(fitting),
                or_(asset.source.is_(None), asset.source == UNKNOWN),
            )
            .values(source=PHONE)
            .execution_options(synchronize_session=False)
        )
        marked += result.rowcount
    await db.commit()
    logger.info("photos from before: marked=%s of %s", marked, len(files))
    return marked


def _needs_after(source: PhotoSource | None) -> ColumnElement[str]:
    needs = models.Asset.needs_consent
    if source == NOT_PHONE:
        return case((needs == DOUBT, null()), else_=needs)
    if source == UNKNOWN:
        # Only undo says this.
        return func.coalesce(needs, DOUBT)
    return needs


async def set_source(
    db: AsyncSession,
    user_id: UUID,
    asset_ids: Iterable[UUID],
    source: PhotoSource | None,
) -> dict[UUID, str | None]:
    """Set the source by hand. Returns what each photo of the account had before.

    Only of these photos: the other file of a pair keeps its own.
    """
    asset = models.Asset
    before: dict[UUID, str | None] = {}
    for batch in _batches(asset_ids):
        rows = await db.execute(
            select(asset.id, asset.source).where(
                asset.id.in_(batch), asset.user_id == user_id
            ),
            execution_options=_INCLUDE_DELETED,
        )
        known = {id_: value for id_, value in rows}
        await db.execute(
            update(asset)
            .where(
                asset.id.in_([id_ for id_, value in known.items() if value != source])
            )
            .values(source=source, needs_consent=_needs_after(source))
            .execution_options(synchronize_session=False)
        )
        before |= known
    await db.commit()
    return before
