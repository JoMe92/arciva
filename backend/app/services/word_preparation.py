"""Prepares the words of descriptions for the search, in small steps in the worker."""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from collections.abc import Callable, Sequence
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import db as database
from .. import models
from .photo_search import Document, load_documents, without_words
from .photo_words import VERSION, encode

logger = logging.getLogger("arciva.words")

#: Few enough that others hardly wait for the database.
BATCH = 200
#: Between two steps, so that others get their turn.
STEP_SECONDS = 0.5
POLL_SECONDS = 20
PAUSE_SECONDS = 300

#: The embeddings call it as well, and two at once would prepare the same photos.
_one_at_a_time = asyncio.Lock()


async def _keep_unchanged(db: AsyncSession, ids: Sequence[UUID]) -> dict[UUID, UUID]:
    """The photos with their accounts. Until the commit, nobody changes their texts.

    Otherwise, a change in between would find no words to throw away, and the old ones
    would stay. Never waits for others, as they may wait for this.
    """
    # Also takes the lock of SQLite, which knows no locks of rows.
    await db.execute(
        delete(models.PhotoWords).where(models.PhotoWords.asset_id.in_(ids))
    )
    asset, analysis = models.Asset, models.PhotoAnalysis
    photos = await db.execute(
        select(asset.id, asset.user_id)
        .where(asset.id.in_(ids))
        .with_for_update(skip_locked=True)
    )
    accounts = {id_: user_id for id_, user_id in photos}
    described = await db.scalars(
        select(analysis.asset_id)
        .where(analysis.asset_id.in_(accounts))
        .with_for_update(skip_locked=True)
    )
    return {id_: accounts[id_] for id_ in described}


async def _drop_old_vectors(db: AsyncSession, documents: Sequence[Document]) -> None:
    """The worker makes new ones. Until then, the search does without."""
    vector = models.PhotoVector
    hashes = {document.asset_id: document.text_hash for document in documents}
    stored = await db.execute(
        select(vector.asset_id, vector.text_hash).where(vector.asset_id.in_(hashes))
    )
    if old := [id_ for id_, text_hash in stored if hashes[id_] != text_hash]:
        await db.execute(delete(vector).where(vector.asset_id.in_(old)))


async def prepare_some() -> int:
    """Returns how many photos have words now that had none."""
    async with _one_at_a_time, database.SessionLocal() as db:
        if not (ids := list(await db.scalars(without_words().limit(BATCH)))):
            return 0
        photos: defaultdict[UUID, list[UUID]] = defaultdict(list)
        for id_, user_id in (await _keep_unchanged(db, ids)).items():
            photos[user_id].append(id_)
        documents = [
            document
            for user_id, own in photos.items()
            for document in await load_documents(db, user_id, asset_ids=own)
        ]
        found = await asyncio.to_thread(lambda: [encode(d.text) for d in documents])
        db.add_all(
            models.PhotoWords(
                asset_id=document.asset_id, version=VERSION, sizes=sizes, words=words
            )
            for document, (sizes, words) in zip(documents, found)
        )
        await _drop_old_vectors(db, documents)
        await db.commit()
    return len(documents)


async def prepare_forever(is_quiet: Callable[[], bool]) -> None:
    """Runs beside the jobs of the worker, whenever no photo is imported."""
    while True:
        pause: float = POLL_SECONDS
        try:
            if is_quiet() and await prepare_some():
                pause = STEP_SECONDS
        except Exception:
            logger.exception("prepare_forever: next attempt follows")
            pause = PAUSE_SECONDS
        await asyncio.sleep(pause)
