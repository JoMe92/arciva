"""What happened to an account: logins, changes, and who made them.

For the question "was that me?". Kept for half a year.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from fastapi import Request
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from .devices import address_of, describe

logger = logging.getLogger("arciva.security")

KEEP = timedelta(days=180)


def record(
    db: AsyncSession,
    kind: str,
    *,
    user: models.User | None,
    request: Request | None = None,
    detail: str | None = None,
) -> None:
    """Added to the transaction of the change, so there is never one without the other."""
    db.add(
        models.SecurityEvent(
            user_id=user.id if user else None,
            kind=kind,
            detail=detail,
            device=describe(request) if request else None,
            ip_address=address_of(request) if request else None,
        )
    )
    # Without the email address: logs are sent to others when somebody asks for help.
    logger.info("security: %s user=%s", kind, user.id if user else None)


async def delete_old(db: AsyncSession) -> None:
    before = datetime.now(timezone.utc) - KEEP
    await db.execute(
        delete(models.SecurityEvent).where(models.SecurityEvent.created_at < before)
    )
    await db.commit()


#: Whoever has got into an account would do one of these.
LOGIN_CHANGES = (
    "password_changed",
    "password_reset",
    "recovery_code_used",
    "second_factor_off",
)
#: Nobody remembers for longer whether that was them.
_NEWS_FOR = timedelta(days=30)


async def login_changes(
    db: AsyncSession, user: models.User, request: Request
) -> list[str]:
    """What the user has not confirmed yet. Not what was done on this device."""
    event = models.SecurityEvent
    since = datetime.now(timezone.utc) - _NEWS_FOR
    query = select(event).where(
        event.user_id == user.id,
        event.kind.in_(LOGIN_CHANGES),
        event.created_at > since,
    )
    if user.devices_seen_at:
        query = query.where(event.created_at > user.devices_seen_at)
    here = describe(request), address_of(request)
    kinds = [
        row.kind
        for row in await db.scalars(query.order_by(event.created_at))
        if (row.device, row.ip_address) != here
    ]
    return list(dict.fromkeys(kinds))


#: Failures of one account in an hour that are written down. The rest says nothing new.
MAX_FAILURES = 20


async def record_failure(
    db: AsyncSession,
    user: models.User | None,
    request: Request,
    kind: str = "wrong_password",
) -> None:
    """Attempts for accounts that do not exist only go to the log."""
    if user is None:
        logger.info("security: %s for an unknown account", kind)
        return
    since = datetime.now(timezone.utc) - timedelta(hours=1)
    count = await db.scalar(
        select(func.count())
        .select_from(models.SecurityEvent)
        .where(
            models.SecurityEvent.user_id == user.id,
            models.SecurityEvent.kind == kind,
            models.SecurityEvent.created_at > since,
        )
    )
    if (count or 0) < MAX_FAILURES:
        record(db, kind, user=user, request=request)
        await db.commit()
