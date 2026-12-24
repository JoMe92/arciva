"""Embeddings of the descriptions, which place photos with a similar meaning together."""

from __future__ import annotations

import asyncio
import logging
from hashlib import sha256
from uuid import UUID

import numpy as np
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal
from . import text_service
from .photo_analysis import load_settings
from .photo_search import Document, load_documents

logger = logging.getLogger("arciva.vectors")

BATCH = 128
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
    db: AsyncSession, user_id: UUID, question: str, documents: list[Document]
) -> list[UUID] | None:
    """The documents, the closest first, or ``None`` while many have no vector.

    Raises ``Unavailable``.
    """
    vector = models.PhotoVector
    rows = await db.execute(
        select(vector.asset_id, vector.text_hash, vector.vector)
        .join(models.Asset, models.Asset.id == vector.asset_id)
        .where(
            models.Asset.user_id == user_id,
            vector.model == text_service.embedding_model(),
        )
    )
    stored = {id_: (hash_, data) for id_, hash_, data in rows}
    known = [d for d in documents if d.asset_id in stored]
    changed = [d.asset_id for d in known if stored[d.asset_id][0] != _hash(d.text)]
    if changed:
        # The worker makes new ones. For this question, the old ones will do.
        await db.execute(delete(vector).where(vector.asset_id.in_(changed)))
        await db.commit()
    await db.close()
    if not known or len(known) < 0.9 * len(documents):
        return None
    matrix = np.frombuffer(
        b"".join(stored[d.asset_id][1] for d in known), dtype=np.float16
    ).reshape(len(known), -1)
    asked = (await text_service.embed([_QUESTION + question], timeout=15))[0]
    closeness = matrix.astype(np.float32) @ asked
    return [known[i].asset_id for i in np.argsort(-closeness, kind="stable")]


async def _store_some(user_id: UUID) -> bool:
    model = text_service.embedding_model()
    vector, analysis = models.PhotoVector, models.PhotoAnalysis
    async with SessionLocal() as db:
        if not (await load_settings(db, user_id)).enabled:
            return False
        ids = list(await db.scalars(_missing(analysis.asset_id, user_id).limit(BATCH)))
        documents = await load_documents(db, user_id, asset_ids=ids)
    if not documents:
        return False
    vectors = await text_service.embed([d.text for d in documents])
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
    return True


def _missing(column, user_id: UUID | None = None):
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
        )
    )
    return query.where(analysis.user_id == user_id) if user_id else query


async def store_missing() -> bool:
    """Embeds the next descriptions. Returns whether there were any."""
    async with SessionLocal() as db:
        query = _missing(models.PhotoAnalysis.user_id).distinct()
        users = list(await db.scalars(query))
    return any([await _store_some(user_id) for user_id in users])


async def store_forever() -> None:
    while text_service.configured():
        pause = POLL_SECONDS
        try:
            if await store_missing():
                pause = 1
        except text_service.Unavailable as exc:
            logger.warning("store_forever: %s", exc)
            pause = PAUSE_SECONDS
        except Exception:
            logger.exception("store_forever: next attempt follows")
            pause = PAUSE_SECONDS
        await asyncio.sleep(pause)
