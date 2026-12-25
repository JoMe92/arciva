"""Embeddings of the descriptions, which place photos with a similar meaning together."""

from __future__ import annotations

import asyncio
import logging
import time
from hashlib import sha256
from uuid import UUID

import numpy as np
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal
from ..sql import one_of
from . import search_settings, text_service
from .photo_analysis import load_settings
from .photo_search import Document, load_documents
from .subjects import as_rows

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


def _hash(text: str) -> str:
    return sha256(text.encode()).hexdigest()


async def nearest(
    db: AsyncSession,
    user_id: UUID,
    question: str,
    documents: list[Document],
    key: str,
) -> list[UUID] | None:
    """The documents, the closest first, or ``None`` while many have no vector.

    Raises ``Unavailable``.
    """
    vector = models.PhotoVector
    own = (
        models.Asset.user_id == user_id,
        vector.model == text_service.embedding_model(),
    )
    join = (models.Asset, models.Asset.id == vector.asset_id)
    hashes = select(vector.asset_id, vector.text_hash).join(*join).where(*own)
    stored = {id_: hash_ for id_, hash_ in await db.execute(hashes)}
    await db.close()
    known = [d for d in documents if d.asset_id in stored]
    changed = [d.asset_id for d in known if stored[d.asset_id] != _hash(d.text)]
    found = None
    if known and len(known) >= 0.9 * len(documents):
        asked = (await text_service.embed([_QUESTION + question], key, timeout=15))[0]
        closeness: dict[UUID, float] = {}
        # In parts, as those of a large library need hundreds of megabytes.
        vectors = select(vector.asset_id, vector.vector).join(*join).where(*own)
        result = await db.stream(vectors.execution_options(yield_per=_CHUNK))
        async for rows in result.partitions():
            part = as_rows([row.vector for row in rows]) @ asked
            closeness.update(zip([row.asset_id for row in rows], part.tolist()))
        ids = [d.asset_id for d in known if d.asset_id in closeness]
        found = sorted(ids, key=closeness.__getitem__, reverse=True)
    if changed:
        # The worker makes new ones. For this question, the old ones will do.
        await db.execute(delete(vector).where(one_of(vector.asset_id, changed)))
        await db.commit()
    # An answer in words follows, which takes seconds and needs no connection.
    await db.close()
    return found


async def _store_some(user_id: UUID, key: str) -> bool:
    model = text_service.embedding_model()
    vector, analysis = models.PhotoVector, models.PhotoAnalysis
    async with SessionLocal() as db:
        if not (await load_settings(db, user_id)).enabled:
            return False
        ids = list(await db.scalars(_missing(analysis.asset_id, user_id).limit(BATCH)))
        documents = await load_documents(db, user_id, asset_ids=ids)
    if not documents:
        return False
    vectors = await text_service.embed([d.text for d in documents], key)
    async with SessionLocal() as db:
        found = await db.scalars(
            select(models.Asset.id).where(models.Asset.id.in_(ids))
        )
        # Photos may be deleted in the meantime.
        left = set(found)
        for document, values in zip(documents, vectors):
            if document.asset_id in left:
                await db.merge(
                    vector(
                        asset_id=document.asset_id,
                        model=model,
                        text_hash=_hash(document.text),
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
    """How many descriptions have a vector, and how many there are."""
    analysis = models.PhotoAnalysis
    described = await db.scalar(
        select(func.count(analysis.asset_id))
        .join(models.Asset, models.Asset.id == analysis.asset_id)
        .where(
            models.Asset.user_id == user_id,
            analysis.description.is_not(None),
            models.Asset.status == models.AssetStatus.READY,
        )
    )
    missing = await db.scalar(_missing(func.count(analysis.asset_id), user_id))
    return (described or 0) - (missing or 0), described or 0


#: Accounts whose key did not work, until when. Another key gets a new chance at once.
_paused: dict[tuple[UUID, str], float] = {}


async def store_missing() -> bool:
    """Embeds the next descriptions. Returns whether there were any."""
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
