"""Finds photos by what they look like, with a model on this computer.

The recognition already keeps for each photo as a whole what it looks like. The same model
turns words in many languages into numbers that compare with those. So photos without a
description are found as well, nothing is sent anywhere, and it costs nothing.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Sequence
from typing import Literal, NamedTuple
from uuid import UUID

import numpy as np
from sqlalchemy import ColumnElement, Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from . import photo_scan, recognition_models
from .recognition_models import LOOK_MODEL
from .subjects import as_rows

logger = logging.getLogger("arciva.search")

#: Below, a photo shows something else. Single words are less close than whole sentences.
#: Measured, see ``openspec/changes/archive/2026-12-25-find-photos-better/design.md``.
MIN_CLOSENESS = 0.07
#: What is much less close than the best photo is only there because nothing else is.
_LEAST_OF_BEST = 0.6
#: For a photo as the example. Pictures are closer to each other than to words.
MIN_ALIKE = 0.7
_CHUNK = 4000
#: How long the model stays in memory after a search.
KEEP_SECONDS = 300

#: Not yet: the files of the model are loading, or no photo was looked at so far.
LookState = Literal["on", "waiting", "off"]

_release: asyncio.TimerHandle | None = None


class Picture(NamedTuple):
    asset_id: UUID
    closeness: float


class Pictures(NamedTuple):
    #: Those that fit, the best first.
    fitting: list[UUID]
    #: Everything that was compared, the closest first.
    compared: list[UUID]


def _looks(user_id: UUID) -> Select[tuple[UUID, bytes]]:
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
            thing.kind == photo_scan.WHOLE,
            vector.model == LOOK_MODEL,
        )
    )


async def is_ready(db: AsyncSession, user_id: UUID) -> bool:
    if not recognition_models.can_read_words():
        return False
    if not (await photo_scan.load_settings(db, user_id)).things:
        return False
    return (await db.execute(_looks(user_id).limit(1))).first() is not None


async def state(db: AsyncSession, user_id: UUID) -> LookState:
    """For the settings, which tell apart what is off and what only takes time."""
    if await is_ready(db, user_id):
        return "on"
    things = (await photo_scan.load_settings(db, user_id)).things
    return "waiting" if things else "off"


async def _compare(
    db: AsyncSession,
    user_id: UUID,
    wanted: np.ndarray,
    conditions: Sequence[ColumnElement[bool]],
) -> list[Picture]:
    query = _looks(user_id).where(*conditions)
    found: list[Picture] = []
    # In parts, as a large library would not fit into memory.
    result = await db.stream(query.execution_options(yield_per=_CHUNK))
    async for rows in result.partitions():
        closeness = as_rows([row.vector for row in rows]) @ wanted
        found += [Picture(row.id, float(c)) for row, c in zip(rows, closeness)]
    return sorted(found, key=lambda picture: picture.closeness, reverse=True)


def _forget_model_later() -> None:
    """The model needs much memory, and the next question often follows soon."""
    global _release
    if _release:
        _release.cancel()
    loop = asyncio.get_running_loop()
    _release = loop.call_later(
        KEEP_SECONDS, loop.run_in_executor, None, recognition_models.release_words
    )


async def find_by_words(
    db: AsyncSession,
    user_id: UUID,
    words: str,
    conditions: Sequence[ColumnElement[bool]] = (),
) -> Pictures | None:
    """``None`` if the user has not turned it on, or it is not ready yet."""
    if not await is_ready(db, user_id):
        return None
    try:
        wanted = await asyncio.to_thread(recognition_models.describe_words, words)
    except Exception:
        # The search by descriptions still works.
        logger.exception("picture search: the words could not be read")
        return None
    finally:
        _forget_model_later()
    found = await _compare(db, user_id, wanted, conditions)
    best = found[0].closeness if found else 0
    limit = max(MIN_CLOSENESS, best * _LEAST_OF_BEST)
    return Pictures(
        [picture.asset_id for picture in found if picture.closeness >= limit],
        [picture.asset_id for picture in found],
    )


async def find_alike(
    db: AsyncSession,
    user_id: UUID,
    asset_id: UUID,
    limit: int,
    conditions: Sequence[ColumnElement[bool]] = (),
) -> list[UUID] | None:
    """Photos that look like this one, or ``None`` if nobody looked at it yet.

    The conditions are for the others. The photo itself always comes first.
    """
    own = await db.execute(_looks(user_id).where(models.Asset.id == asset_id))
    row = own.first()
    if row is None:
        return None
    found = await _compare(db, user_id, as_rows([row.vector])[0], conditions)
    ids = [picture.asset_id for picture in found if picture.closeness >= MIN_ALIKE]
    return [asset_id, *(id_ for id_ in ids if id_ != asset_id)][:limit]
