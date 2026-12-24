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
