"""Embeddings of the descriptions, which place photos with a similar meaning together."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Sequence
from uuid import UUID

import numpy as np
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal
from ..sql import as_stored
from . import ai_consent, search_settings, text_service
from .assistants import NotSwitchedOn
from .photo_analysis import load_settings, require_switched_on
from .photo_search import load_documents
from .photo_words import Key
from .subjects import as_rows
from .word_preparation import prepare_some

logger = logging.getLogger("arciva.vectors")

BATCH = 128
_CHUNK = 4000
POLL_SECONDS = 10
PAUSE_SECONDS = 300
#: Without it, short questions find almost nothing.
_QUESTION = (
    "Instruct: Given a search query, find photos whose description fits what the "
    "person means\nQuery: "
)


async def nearest(
    db: AsyncSession,
    user_id: UUID,
    question: str,
    photos: Sequence[Key],
    key: str,
) -> list[Key] | None:
    """The photos, the closest first, or ``None`` while many have no vector.

    Raises ``Unavailable`` or ``NotSwitchedOn``.
    """
    vector = models.PhotoVector
    own = (
        models.Asset.user_id == user_id,
        vector.model == text_service.embedding_model(),
    )
    join = (models.Asset, models.Asset.id == vector.asset_id)
    photo = as_stored(vector.asset_id).label("photo")
    # Those of a changed text will do until the worker has made new ones.
    stored = set(await db.scalars(select(photo).join(*join).where(*own)))
    await db.close()
    known = [one for one in photos if one in stored]
    if not known or len(known) < 0.9 * len(photos):
        return None
    await require_switched_on(user_id)
    asked = (await text_service.embed([_QUESTION + question], key, timeout=15))[0]
    closeness: dict[Key, float] = {}
    # In parts, as those of a large library need hundreds of megabytes.
    vectors = select(photo, vector.vector).join(*join).where(*own)
    result = await db.stream(vectors.execution_options(yield_per=_CHUNK))
    async for rows in result.partitions():
        part = as_rows([row.vector for row in rows]) @ asked
        closeness.update(zip([row.photo for row in rows], part.tolist()))
    # An answer in words follows, which takes seconds and needs no connection.
    await db.close()
    found = [one for one in known if one in closeness]
    return sorted(found, key=closeness.__getitem__, reverse=True)


async def _store_some(user_id: UUID, key: str) -> bool:
    model = text_service.embedding_model()
    vector, analysis = models.PhotoVector, models.PhotoAnalysis
    async with SessionLocal() as db:
        if not (await load_settings(db, user_id)).enabled:
            return False
        # Those that may not be sent would be the first ones for ever.
        missing = _missing(analysis.asset_id, user_id).where(
            *await ai_consent.may_describe(db, user_id)
        )
        ids = list(await db.scalars(missing.limit(BATCH)))
        documents = await load_documents(db, user_id, asset_ids=ids)
    if not documents:
        return False
    try:
        # Reading many descriptions can take a while.
        await require_switched_on(user_id)
    except NotSwitchedOn:
        return False
    may_go = await ai_consent.describable(user_id, ids)
    documents = [one for one in documents if one.asset_id in may_go]
    if not documents:
        return False
    vectors = await text_service.embed([d.text for d in documents], key)
    async with SessionLocal() as db:
        # Meanwhile, photos may be deleted, or described in another way. Nobody would
        # notice later that a vector belongs to a text from before.
        now = await load_documents(db, user_id, asset_ids=ids)
        hashes = {document.asset_id: document.text_hash for document in now}
        for document, values in zip(documents, vectors):
            if hashes.get(document.asset_id) == document.text_hash:
                await db.merge(
                    vector(
                        asset_id=document.asset_id,
                        model=model,
                        text_hash=document.text_hash,
                        vector=values.astype(np.float16).tobytes(),
                    )
                )
        await db.commit()
        await search_settings.note_problem(db, user_id, None)
    return True


def _missing(column, user_id: UUID):
    vector, analysis = models.PhotoVector, models.PhotoAnalysis
    query = (
        select(column)
        .join(models.Asset, models.Asset.id == analysis.asset_id)
        .outerjoin(
            vector,
            (vector.asset_id == analysis.asset_id)
            & (vector.model == text_service.embedding_model()),
        )
        .where(
            analysis.description.is_not(None),
            models.Asset.status == models.AssetStatus.READY,
            vector.asset_id.is_(None),
            models.Asset.user_id == user_id,
        )
    )
    return query


async def count_prepared(db: AsyncSession, user_id: UUID) -> tuple[int, int]:
    """How many descriptions have a vector, and how many there are that may be sent."""
    analysis = models.PhotoAnalysis
    may_go = await ai_consent.may_describe(db, user_id)
    described = await db.scalar(
        select(func.count(analysis.asset_id))
        .join(models.Asset, models.Asset.id == analysis.asset_id)
        .where(
            models.Asset.user_id == user_id,
            analysis.description.is_not(None),
            models.Asset.status == models.AssetStatus.READY,
            *may_go,
        )
    )
    missing = await db.scalar(
        _missing(func.count(analysis.asset_id), user_id).where(*may_go)
    )
    return (described or 0) - (missing or 0), described or 0


#: Accounts whose key did not work, until when. Another key gets a new chance at once.
_paused: dict[tuple[UUID, str], float] = {}


async def store_missing() -> bool:
    """Embeds the next descriptions. Returns whether there were any."""
    # Notices which texts have changed since.
    await prepare_some()
    async with SessionLocal() as db:
        users = await search_settings.users_with_embeddings(db)
    now = time.monotonic()
    for paused in [who for who, until in _paused.items() if until <= now]:
        del _paused[paused]
    stored = False
    for user_id, key in users.items():
        if (user_id, key) in _paused:
            continue
        # The problem of one account does not stop the others.
        try:
            stored |= await _store_some(user_id, key)
        except text_service.Unavailable as exc:
            logger.warning("store_missing: %s", exc)
            _paused[user_id, key] = now + PAUSE_SECONDS
            if isinstance(exc, text_service.KeyRefused):
                async with SessionLocal() as db:
                    await search_settings.note_problem(db, user_id, str(exc))
    return stored


async def store_forever() -> None:
    # Always, as somebody may enter a key at any time.
    while True:
        pause = POLL_SECONDS
        try:
            if await store_missing():
                pause = 1
        except Exception:
            logger.exception("store_forever: next attempt follows")
            pause = PAUSE_SECONDS
        await asyncio.sleep(pause)
