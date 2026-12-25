"""Who works on what, and until when: this server, or another computer that helps.

What has to be done is not noted here. It follows from the photos themselves, so work
that is lost costs time, but never a photo. A lease only keeps others away from it for a
while. Its id is a secret of whoever holds it, and is checked in the transaction that
stores the result.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, NamedTuple
from uuid import UUID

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
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import db as database
from .. import models

logger = logging.getLogger("arciva.leases")

#: Without a sign of life for so long, somebody else gets the work.
EXPIRES = timedelta(seconds=60)
RENEW_SECONDS = 20
#: A program that hangs may still report. Whatever takes longer is given to others.
LONGEST = timedelta(minutes=10)
#: After so many helpers, only this server tries it. A file that crashes the program
#: would otherwise stop one helper after the other.
MOST_HELPERS = 2
#: A helper that fails this often in a row gets nothing for a while.
FAILURES_BEFORE_REST = 3
SHORTEST_REST = timedelta(minutes=1)
LONGEST_REST = timedelta(minutes=30)
SERVER = "server"
_WITH_DELETED = {"include_deleted": True}

#: Sorting everything that waits can take longer than the work itself, so the next ones
#: are remembered for a while. With fewer, sorting is fast and the order always right.
_NEXT = 200
_NEXT_SECONDS = 30

#: Builds the query for the ids that wait, the first one first.
Waiting = Callable[[], Select[tuple[UUID]]]


class Held(NamedTuple):
    id: UUID
    kind: str
    subject_id: UUID
    helper_id: UUID | None
    details: dict[str, Any]


def now() -> datetime:
    return datetime.now(timezone.utc)


def aware(value: datetime | None) -> datetime | None:
    """SQLite forgets the time zone, which always is UTC."""
    if value is None or value.tzinfo:
        return value
    return value.replace(tzinfo=timezone.utc)


def _held(row: models.Lease) -> Held:
    return Held(row.id, row.kind, row.subject_id, row.helper_id, dict(row.details))


def _open_to(
    kind: str, subject: ColumnElement[UUID], helper_id: UUID | None, troubled: bool
) -> ColumnElement[bool]:
    lease, trouble = models.Lease, models.WorkTrouble
    taken = exists().where(lease.kind == kind, lease.subject_id == subject)
    of_subject = and_(trouble.kind == kind, trouble.subject_id == subject)
    if helper_id is None:
        closed = exists().where(of_subject, trouble.failed.is_(True))
    else:
        closed = exists().where(
            of_subject,
            or_(
                trouble.failed.is_(True),
                trouble.tries >= MOST_HELPERS,
                trouble.helper_id == helper_id,
            ),
        )
    wanted = and_(~taken, ~closed)
    return and_(wanted, exists().where(of_subject)) if troubled else wanted


#: By the kind of work, who asks, and whether only troubled work counts: until when
#: they are remembered, and the ids.
_next: dict[tuple[str, UUID | None, bool], tuple[float, list[UUID]]] = {}


async def _first_of(
    db: AsyncSession,
    kind: str,
    waiting: Waiting,
    subject: ColumnElement[UUID],
    helper_id: UUID | None,
    troubled: bool,
) -> UUID | None:
    free = waiting().where(_open_to(kind, subject, helper_id, troubled))
    who = (kind, helper_id, troubled)
    end, known = _next.get(who, (0.0, []))
    if time.monotonic() < end:
        # Asked once more, as they may be done, taken or deleted by now.
        found = await db.scalar(
            free.where(subject.in_(known)).limit(1), execution_options=_WITH_DELETED
        )
        if found:
            return found
    rows = await db.scalars(free.limit(_NEXT), execution_options=_WITH_DELETED)
    ids = list(rows)
    if len(ids) == _NEXT:
        _next[who] = (time.monotonic() + _NEXT_SECONDS, ids)
    else:
        _next.pop(who, None)
    return ids[0] if ids else None


async def take(
    db: AsyncSession,
    kind: str,
    waiting: Waiting,
    subject: ColumnElement[UUID],
    helper_id: UUID | None = None,
    *,
    only_troubled: bool = False,
    longest: timedelta = LONGEST,
) -> Held | None:
    """The next work that is free, held for whoever asks."""
    await end_old(db)
    for _ in range(10):
        found = await _first_of(db, kind, waiting, subject, helper_id, only_troubled)
        if found is None:
            return None
        start = now()
        row = models.Lease(
            kind=kind,
            subject_id=found,
            helper_id=helper_id,
            details={},
            started_at=start,
            expires_at=start + EXPIRES,
            ends_at=start + longest,
        )
        db.add(row)
        try:
            await db.flush()
        except IntegrityError:
            # Another process of this server was faster.
            await db.rollback()
            continue
        # It may have been finished between looking and taking.
        if await db.scalar(
            waiting().where(subject == found).limit(1), execution_options=_WITH_DELETED
        ):
            await db.commit()
            return _held(row)
        await db.rollback()
    return None


async def count_open(
    db: AsyncSession,
    kind: str,
    waiting: Waiting,
    subject: ColumnElement[UUID],
    helper_id: UUID | None,
    *,
    most: int,
) -> int:
    """How much `take` could give, up to `most`."""
    free = waiting().order_by(None).where(_open_to(kind, subject, helper_id, False))
    count = await db.scalar(
        select(func.count()).select_from(free.limit(most).subquery()),
        execution_options=_WITH_DELETED,
    )
    return count or 0


async def describe(db: AsyncSession, held: Held, details: dict[str, Any]) -> Held:
    await db.execute(
        update(models.Lease).where(models.Lease.id == held.id).values(details=details)
    )
    return held._replace(details=details)


async def find(db: AsyncSession, lease_id: UUID, helper_id: UUID) -> Held | None:
    moment = now()
    row = await db.scalar(
        select(models.Lease).where(
            models.Lease.id == lease_id,
            models.Lease.helper_id == helper_id,
            models.Lease.expires_at > moment,
            models.Lease.ends_at > moment,
        )
    )
    return _held(row) if row else None


async def renew(db: AsyncSession, lease_id: UUID) -> bool:
    moment = now()
    result = await db.execute(
        update(models.Lease)
        .where(models.Lease.id == lease_id, models.Lease.ends_at > moment)
        .values(expires_at=moment + EXPIRES)
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    return bool(result.rowcount)


async def _drop(db: AsyncSession, lease_id: UUID) -> models.Lease | None:
    row = await db.scalar(
        delete(models.Lease)
        .where(models.Lease.id == lease_id)
        .returning(models.Lease)
        .execution_options(synchronize_session=False)
    )
    return row


async def finish(db: AsyncSession, held: Held, *, worked: bool = True) -> bool:
    """Ends a lease in the transaction that stores the result.

    False if it is over: somebody else has the work, and the result must not be stored.
    """
    row = await _drop(db, held.id)
    if row is None:
        return False
    if not worked:
        return True
    await db.execute(
        delete(models.WorkTrouble).where(
            models.WorkTrouble.kind == held.kind,
            models.WorkTrouble.subject_id == held.subject_id,
        )
    )
    end = now()
    seconds = max(0.001, (end - aware(row.started_at)).total_seconds())
    await _count(db, held, seconds)
    if held.helper_id:
        await db.execute(
            update(models.HelperWork)
            .where(
                models.HelperWork.helper_id == held.helper_id,
                models.HelperWork.kind == held.kind,
            )
            .values(done_at=end, failures=0, rests_until=None, problem=None)
            .execution_options(synchronize_session=False)
        )
    return True


async def _count(db: AsyncSession, held: Held, seconds: float) -> None:
    day = models.WorkDay
    is_postgres = db.get_bind().dialect.name == "postgresql"
    insert = postgresql.insert if is_postgres else sqlite.insert
    values = {
        "day": now().astimezone().strftime("%Y-%m-%d"),
        "kind": held.kind,
        "worker": str(held.helper_id) if held.helper_id else SERVER,
        "done": 1,
        "seconds": seconds,
    }
    await db.execute(
        insert(day)
        .values(**values)
        .on_conflict_do_update(
            index_elements=["day", "kind", "worker"],
            set_={"done": day.done + 1, "seconds": day.seconds * 0.8 + seconds * 0.2},
        )
    )


async def give_back(db: AsyncSession, held: Held) -> None:
    """It was not even tried, or waits for something that is not there now."""
    await _drop(db, held.id)
    await db.commit()


async def leave_to_server(db: AsyncSession, held: Held, reason: str) -> None:
    """Nobody's fault, but no helper can do it."""
    await _drop(db, held.id)
    trouble = await _note_trouble(
        db, held.kind, held.subject_id, held.helper_id, reason
    )
    trouble.tries = MOST_HELPERS
    await db.commit()


async def _note_trouble(
    db: AsyncSession, kind: str, subject_id: UUID, helper_id: UUID | None, reason: str
) -> models.WorkTrouble:
    trouble = await db.get(models.WorkTrouble, (kind, subject_id))
    if trouble is None:
        trouble = models.WorkTrouble(kind=kind, subject_id=subject_id, tries=0)
        db.add(trouble)
    if helper_id is None:
        trouble.failed = True
    else:
        trouble.tries += 1
        trouble.helper_id = helper_id
    trouble.reason = reason[:500]
    await db.flush()
    return trouble


async def fail(db: AsyncSession, held: Held, reason: str) -> None:
    """Work of a helper counts against the helper, work of the server against itself."""
    if await _drop(db, held.id) is None:
        await db.rollback()
        return
    await _note_trouble(db, held.kind, held.subject_id, held.helper_id, reason)
    if held.helper_id:
        await _count_failure(db, held, reason)
    await db.commit()


async def _count_failure(db: AsyncSession, held: Held, reason: str) -> None:
    work = await db.get(models.HelperWork, (held.helper_id, held.kind))
    if work is None:
        return
    work.failures += 1
    work.problem = reason[:500]
    more = work.failures - FAILURES_BEFORE_REST
    if more >= 0:
        rest = min(LONGEST_REST, SHORTEST_REST * 2 ** min(more, 10))
        work.rests_until = now() + rest
        logger.warning(
            "helper=%s rests from %s for %s s", held.helper_id, held.kind, rest.seconds
        )


async def end_old(db: AsyncSession) -> None:
    """Give away the work of computers that disappeared or hang."""
    lease, moment = models.Lease, now()
    is_old = or_(lease.expires_at <= moment, lease.ends_at <= moment)
    # Asked every second, and almost always there is nothing to write.
    if not await db.scalar(select(exists().where(is_old))):
        return
    rows = list(
        await db.scalars(
            delete(lease)
            .where(is_old)
            .returning(lease)
            .execution_options(synchronize_session=False)
        )
    )
    for row in rows:
        logger.info("lost: kind=%s helper=%s", row.kind, row.helper_id)
        if row.helper_id:
            await _note_trouble(
                db, row.kind, row.subject_id, row.helper_id, "The helper disappeared."
            )
    await db.commit()


async def end_all_of(db: AsyncSession, helper_id: UUID | None) -> None:
    """At an orderly end, and when this server starts again after any other one."""
    # Compares with NULL as well.
    await db.execute(
        delete(models.Lease)
        .where(models.Lease.helper_id.is_not_distinct_from(helper_id))
        .execution_options(synchronize_session=False)
    )
    await db.commit()


async def try_again(db: AsyncSession, kind: str) -> None:
    trouble = models.WorkTrouble
    await db.execute(
        delete(trouble).where(trouble.kind == kind, trouble.failed.is_(True))
    )
    await db.commit()


@asynccontextmanager
async def kept(held: Held) -> AsyncIterator[None]:
    """Extends a lease of this server for as long as the block runs."""

    async def extend() -> None:
        while True:
            await asyncio.sleep(RENEW_SECONDS)
            try:
                async with database.SessionLocal() as db:
                    if not await renew(db, held.id):
                        return
            except Exception:
                logger.exception("could not extend a lease")

    task = asyncio.create_task(extend())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
