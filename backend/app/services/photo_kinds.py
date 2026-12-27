"""What a photo of a phone shows: a photo, a screenshot, a document, a note, or something
that was received.

Nothing is sent anywhere for it. The rules know the album, the name and the metadata.
Documents and notes need what the recognition of things keeps about the look of a photo.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable, Sequence
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple
from uuid import UUID

import numpy as np
from sqlalchemy import (
    ColumnElement,
    and_,
    case,
    func,
    literal,
    not_,
    or_,
    select,
    update,
)
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..constants import VIDEO_FORMATS
from ..schemas import KindBy, PhotoKind
from . import ai_consent, subjects
from .photo_source import PHONE

logger = logging.getLogger("arciva.kinds")

PHOTO: PhotoKind = "photo"
SCREENSHOT: PhotoKind = "screenshot"
RECEIVED: PhotoKind = "received"

# As Android and the makers of phones call them. The app has the same lists in
# `GalleryKind.kt`, for photos that are only on the phone.
_SCREEN_ALBUMS = frozenset(
    {
        "screenshots",
        "screenrecorder",
        "screenrecordings",
        "screen recordings",
        "screen recorder",
        "screenrecords",
    }
)
_SCREEN_NAMES = (
    "screenshot_",
    "screenshot ",
    "bildschirmfoto",
    "screen_recording_",
    "screenrecorder-",
    "screen-20",
)
_MESSENGERS = ("whatsapp", "telegram", "signal", "threema")
#: The short side of the screens of phones and tablets.
_SCREEN_WIDTHS = frozenset(
    """640 720 750 828 1008 1080 1125 1170 1179 1206 1220 1224 1240 1242 1260 1264 1280
    1284 1290 1320 1344 1440 1488 1536 1600 1620 1640 1668 1752 1768 1800 1812 1840 1848
    2048 2064""".split()
)

#: What the sentences below describe, for the model of the look. A photo is what its
#: closest sentence says. Measured, see `openspec/changes/phone-photos/design.md`. After
#: a change, run `tools/kind_sentences.py`.
SENTENCES: dict[PhotoKind, tuple[str, ...]] = {
    "document": (
        "a photo of a printed document",
        "a photo of a letter on paper",
        "a photo of a receipt",
        "a photo of a form or a contract",
        "a photo of a presentation slide",
        "a photo of a whiteboard with writing",
    ),
    "note": (
        "a photo of a price tag",
        "a photo of a parking sign with a number",
        "a photo of a label with a serial number",
        "a photo of a handwritten note",
        "a photo of a sticker with a barcode",
    ),
    "photo": (
        "a photo of people",
        "a photo of a landscape",
        "a photo of a city street",
        "a photo of food",
        "a photo of an animal",
        "a photo of a building",
        "a photo of a room",
        "a close up of a plant",
        "a photo of an object on a table",
        "a photo of the sky",
    ),
}
#: By how much another kind must be closer than a photo.
MARGIN = 0.02
SENTENCES_FILE = Path(__file__).parent.parent / "data" / "kind_sentences.npz"

# SQLite limits the number of values in one statement.
_BATCH = 500


class Kind(NamedTuple):
    kind: str | None
    by: str | None


def by_rule(
    name: str,
    folders: Iterable[str],
    asset_format: str,
    size: tuple[int, int] | None,
    camera: str | None,
) -> PhotoKind | None:
    """None if only a look at the picture can tell."""
    paths = [path.casefold().split("/") for path in folders]
    if any(part in _SCREEN_ALBUMS for path in paths for part in path):
        return SCREENSHOT
    if name.casefold().startswith(_SCREEN_NAMES):
        return SCREENSHOT
    if camera:
        return None
    if any(
        path[0] == "download" or any(part.startswith(_MESSENGERS) for part in path)
        for path in paths
    ):
        return RECEIVED
    if asset_format.upper() == "PNG" and size:
        short, long = sorted(size)
        # Tablets are as wide as 4 to 3, phones up to 22 to 9.
        if str(short) in _SCREEN_WIDTHS and 1.3 <= long / short <= 2.5:
            return SCREENSHOT
    return None


@lru_cache(maxsize=1)
def _sentences() -> dict[str, np.ndarray]:
    with np.load(SENTENCES_FILE, allow_pickle=False) as file:
        return {kind: file[kind].astype(np.float32) for kind in SENTENCES}


def by_look(looks: np.ndarray) -> list[PhotoKind]:
    """For each row, which kind of sentences it is closest to."""
    closest = {
        kind: (looks @ rows.T).max(axis=1) for kind, rows in _sentences().items()
    }
    found: list[PhotoKind] = []
    for document, note, photo in zip(
        closest["document"], closest["note"], closest["photo"]
    ):
        if max(document, note) - photo <= MARGIN:
            found.append(PHOTO)
        else:
            found.append("document" if document >= note else "note")
    return found


async def _folders(db: AsyncSession, ids: Sequence[UUID]) -> dict[UUID, list[str]]:
    folder = models.AssetFolder
    rows = await db.execute(
        select(folder.asset_id, folder.path).where(folder.asset_id.in_(ids))
    )
    found: dict[UUID, list[str]] = {}
    for id_, path in rows:
        found.setdefault(id_, []).append(path)
    return found


async def sort_new(db: AsyncSession, asset: models.Asset) -> None:
    """The rules, at the end of the import. Whoever calls this stores the photo."""
    if asset.source != PHONE or asset.kind:
        return
    size = (asset.width, asset.height) if asset.width and asset.height else None
    folders = (await _folders(db, [asset.id])).get(asset.id, [])
    asset.kind = (
        by_rule(
            asset.original_filename, folders, asset.format or "", size, asset.camera
        )
        or PHOTO
    )
    asset.kind_by = "rule"


async def sort_photos(
    db: AsyncSession, user_id: UUID, asset_ids: Iterable[UUID]
) -> int:
    """Find the kind of these photos of a phone, as far as it can be told by now.

    A screenshot of a letter stays a screenshot, but a letter that somebody has sent is a
    document. Once the model has looked, it is the one who said so. What the AI or the
    user said stays as it is. It is not committed. Returns how many have another kind than before.
    """
    asset = models.Asset
    changed = 0
    ids = list(dict.fromkeys(asset_ids))
    for start in range(0, len(ids), _BATCH):
        batch = ids[start : start + _BATCH]
        # Nobody but the rules and the model has said something.
        open_ = or_(asset.kind_by.is_(None), asset.kind_by.in_(("rule", "model")))
        columns = (
            asset.id,
            asset.original_filename,
            asset.format,
            asset.width,
            asset.height,
            asset.camera,
            asset.kind,
            asset.kind_by,
        )
        rows = (
            await db.execute(
                select(*columns).where(
                    asset.id.in_(batch),
                    asset.user_id == user_id,
                    asset.source == PHONE,
                    asset.status == models.AssetStatus.READY,
                    open_,
                )
            )
        ).all()
        folders = await _folders(db, [row.id for row in rows])
        now: dict[UUID, Kind] = {}
        unknown: list[UUID] = []
        for row in rows:
            size = (row.width, row.height) if row.width and row.height else None
            ruled = by_rule(
                row.original_filename,
                folders.get(row.id, []),
                row.format or "",
                size,
                row.camera,
            )
            now[row.id] = Kind(ruled or PHOTO, "rule")
            film = (row.format or "").upper() in VIDEO_FORMATS
            if ruled != SCREENSHOT and not film:
                unknown.append(row.id)
        if unknown:
            looks = (
                await db.execute(subjects.looks(user_id).where(asset.id.in_(unknown)))
            ).all()
            if looks:
                kinds = by_look(subjects.as_rows([look.vector for look in looks]))
                for look, kind in zip(looks, kinds):
                    if now[look.id].kind == RECEIVED and kind != "document":
                        kind = RECEIVED
                    now[look.id] = Kind(kind, "model")
        groups: dict[Kind, list[UUID]] = {}
        for row in rows:
            if Kind(row.kind, row.kind_by) != now[row.id]:
                groups.setdefault(now[row.id], []).append(row.id)
                changed += row.kind != now[row.id].kind
        for kind, group in groups.items():
            # The condition is part of the change, so that it never wins against a user
            # who says something at the same time.
            await db.execute(
                update(asset)
                .where(asset.id.in_(group), open_)
                .values(kind=kind.kind, kind_by=kind.by)
                .execution_options(synchronize_session=False)
            )
    return changed


async def said_by_ai(db: AsyncSession, asset: models.Asset, kind: PhotoKind) -> None:
    """The AI has seen the whole picture, but does not know its album.

    So as for the model, a screenshot by its name stays one, and of what somebody has
    sent it only finds the documents. It is not committed.
    """
    if (asset.format or "").upper() in VIDEO_FORMATS:
        return
    photo = models.Asset
    if kind != "document":
        received = and_(photo.kind == RECEIVED, photo.kind_by.in_(("rule", "model")))
        new_kind: ColumnElement[str] = case((received, RECEIVED), else_=kind)
    else:
        new_kind = literal(kind)
    by_name = and_(photo.kind == SCREENSHOT, photo.kind_by == "rule")
    await db.execute(
        update(photo)
        .where(
            photo.id == asset.id,
            photo.source == PHONE,
            or_(photo.kind_by.is_(None), photo.kind_by != "user"),
            or_(photo.kind.is_(None), not_(by_name)),
        )
        .values(kind=new_kind, kind_by="ai")
        .execution_options(synchronize_session=False)
    )


async def after_look(db: AsyncSession, asset: models.Asset) -> None:
    """The recognition knows by now what a photo looks like, also for its other file."""
    scan = models.PhotoScan
    others = await db.scalars(select(scan.asset_id).where(scan.same_as == asset.id))
    await sort_photos(db, asset.user_id, [asset.id, *others])


async def count_unsorted(db: AsyncSession, user_id: UUID) -> int:
    """Photos of the phone from before there were kinds."""
    asset = models.Asset
    return (
        await db.scalar(
            select(func.count())
            .select_from(asset)
            .where(
                asset.user_id == user_id,
                asset.status == models.AssetStatus.READY,
                asset.trashed_at.is_(None),
                asset.source == PHONE,
                asset.kind.is_(None),
            )
        )
        or 0
    )


async def sort_unsorted(db: AsyncSession, user_id: UUID) -> int:
    """The photos of a phone from before there were kinds, the newest first."""
    asset = models.Asset
    done = 0
    while True:
        ids = list(
            await db.scalars(
                select(asset.id)
                .where(
                    asset.user_id == user_id,
                    asset.status == models.AssetStatus.READY,
                    asset.trashed_at.is_(None),
                    asset.source == PHONE,
                    asset.kind.is_(None),
                )
                .order_by(asset.taken_at.desc())
                .limit(_BATCH)
            )
        )
        if not ids or not await sort_photos(db, user_id, ids):
            break
        # Others can write between two steps.
        await db.commit()
        done += len(ids)
    logger.info("kinds of photos from before: sorted=%s", done)
    return done


async def set_kind(
    db: AsyncSession,
    user_id: UUID,
    asset_ids: Iterable[UUID],
    kind: PhotoKind | None,
    undo_to: KindBy | None = None,
) -> dict[UUID, Kind]:
    """Say by hand what photos of a phone show, or let Arciva find it out again.

    `undo_to` is who had said it, if this takes a change back.

    Returns what each of them had before. Photos of others, and those of a camera, are
    left out. The other file of a pair keeps its own.
    """
    asset = models.Asset
    by: KindBy | None = (undo_to or "user") if kind else None
    ids = list(dict.fromkeys(asset_ids))
    before: dict[UUID, Kind] = {}
    for start in range(0, len(ids), _BATCH):
        rows = await db.execute(
            select(asset.id, asset.kind, asset.kind_by).where(
                asset.id.in_(ids[start : start + _BATCH]),
                asset.user_id == user_id,
                asset.source == PHONE,
            )
        )
        known = {row.id: Kind(row.kind, row.kind_by) for row in rows}
        await db.execute(
            update(asset)
            .where(asset.id.in_(known))
            .values(
                kind=kind,
                kind_by=by,
                needs_consent=ai_consent.after_kind(kind, undone=undo_to is not None),
            )
            .execution_options(synchronize_session=False)
        )
        before |= known
    if kind is None:
        await sort_photos(db, user_id, before)
    await db.commit()
    return before
