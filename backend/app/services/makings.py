"""Films and merged photos that a helper makes, while somebody waits for them.

Each is one large piece of work. Whoever needs it asks `make_there` first, and does it
on this server if that returns False. So nothing here can make a film fail.
"""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import Select, delete, exists, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner
from ..db import SessionLocal
from ..files import replace_patiently
from . import helpers, leases
from .leases import Held

logger = logging.getLogger("arciva.exports")

FILM, MERGE = "film", "merge"
RESULT = "result"
WAITING, DONE = "waiting", "done"
LOOK_SECONDS = 1.0
#: All helpers are busy with other large work, for example.
PATIENCE_SECONDS = 60.0
#: The job that waits for a merged photo ends after 30 minutes. Half of it is left for
#: this server.
LONGEST_SECONDS = {FILM: 7200.0, MERGE: 900.0}
_STARTS = {FILM: (4, b"ftyp"), MERGE: (0, b"\xff\xd8\xff")}


def waiting() -> Select[tuple[UUID]]:
    row = models.Making
    return select(row.id).where(row.state == WAITING).order_by(row.created_at)


# --- for the requests of helpers ---


async def input_files(db: AsyncSession, held: Held) -> dict[str, Path] | None:
    """None if nobody waits for it any more."""
    row = await db.get(models.Making, held.subject_id)
    if row is None:
        return None
    return {name: Path(path) for name, path in row.files.items()}


async def details_of(db: AsyncSession, held: Held) -> dict[str, Any]:
    row = await db.get(models.Making, held.subject_id)
    return {**row.details, "task": row.task}


def is_result(path: Path, task: str) -> bool:
    """Whether it can be what was asked for. Somebody else has made it."""
    offset, start = _STARTS[task]
    with path.open("rb") as file:
        return file.read(16)[offset:].startswith(start)


async def store(held: Held, result: Path) -> bool:
    async with SessionLocal() as db:
        if not await leases.finish(db, held):
            await db.rollback()
            return False
        row = await db.get(models.Making, held.subject_id)
        if row is not None:
            target = Path(row.target)
            if target.parent.is_dir():
                await asyncio.to_thread(replace_patiently, result, target)
                row.state = DONE
        await db.commit()
    return True


# --- for whoever needs it ---


async def _nothing() -> None:
    pass


async def make_there(
    task: str,
    details: dict[str, Any],
    files: dict[str, Path],
    target: Path,
    check: Callable[[], Awaitable[None]] = _nothing,
) -> bool:
    """Whether a helper has written the target. `check` raises if it is not needed."""
    async with SessionLocal() as db:
        if not await helpers.is_covered(db, helpers.COMBINE):
            return False
        row = models.Making(
            id=uuid.uuid4(),
            task=task,
            details=photo_owner.noted(details),
            files={name: str(path) for name, path in files.items()},
            target=str(target),
            state=WAITING,
        )
        db.add(row)
        await db.commit()
        making_id = row.id
    try:
        is_done = await _wait_for(making_id, LONGEST_SECONDS[task], check)
    finally:
        await _forget(making_id)
    logger.info("makings: task=%s by a helper=%s", task, is_done)
    # It may have been finished just before it was forgotten.
    return await asyncio.to_thread(target.is_file)


async def _wait_for(
    making_id: UUID, longest: float, check: Callable[[], Awaitable[None]]
) -> bool:
    row, lease, trouble = models.Making, models.Lease, models.WorkTrouble
    begun = last_held = time.monotonic()
    while time.monotonic() - begun < longest:
        await asyncio.sleep(LOOK_SECONDS)
        await check()
        async with SessionLocal() as db:
            await leases.end_old(db)
            state = await db.scalar(select(row.state).where(row.id == making_id))
            if state != WAITING:
                return state == DONE
            held = exists().where(
                lease.kind == helpers.COMBINE, lease.subject_id == making_id
            )
            if await db.scalar(select(held)):
                last_held = time.monotonic()
                continue
            failed = exists().where(
                trouble.kind == helpers.COMBINE, trouble.subject_id == making_id
            )
            # This server can do it for certain, unlike another helper.
            if await db.scalar(select(failed)):
                return False
            if not await helpers.is_covered(db, helpers.COMBINE):
                return False
        if time.monotonic() - last_held > PATIENCE_SECONDS:
            return False
    return False


async def _forget(making_id: UUID) -> None:
    async with SessionLocal() as db:
        for table in (models.Lease, models.WorkTrouble):
            await db.execute(
                delete(table)
                .where(table.kind == helpers.COMBINE, table.subject_id == making_id)
                .execution_options(synchronize_session=False)
            )
        await db.execute(delete(models.Making).where(models.Making.id == making_id))
        await db.commit()


async def forget_all() -> None:
    """Of a server that ended meanwhile. Whoever still waits does it on this server."""
    async with SessionLocal() as db:
        ids = list(await db.scalars(select(models.Making.id)))
    for making_id in ids:
        await _forget(making_id)
