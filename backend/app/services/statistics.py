"""Statistics of the tables, from which SQLite chooses the way to an answer.

Without them, it believes that an account has about ten photos. PostgreSQL gathers its
own.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import Base, SessionLocal, engine
from .app_settings import get_app_setting, set_app_setting

logger = logging.getLogger("arciva.statistics")

_KEY = "statistics"
#: Any way is fast with fewer rows.
MIN_ROWS = 1000
#: How much a table has to grow or shrink before its statistics are outdated.
_FACTOR = 1.5
#: The contents change as well, such as the scores of photos that are judged later.
MAX_AGE = timedelta(days=7)


async def _count_rows(db: AsyncSession) -> dict[str, int]:
    return {
        table.name: await db.scalar(select(func.count()).select_from(table)) or 0
        for table in Base.metadata.sorted_tables
    }


def _outdated(rows: dict[str, int], known: dict[str, Any]) -> list[str]:
    """Tables that need new statistics.

    Each one counts for itself: photos arrive first, and their links to projects and
    what the AI says about them later. SQLite notes nothing about an empty table.
    """
    large = [name for name, count in rows.items() if count >= MIN_ROWS]
    at = known.get("at")
    if not at or datetime.now(timezone.utc) - datetime.fromisoformat(at) > MAX_AGE:
        return large
    before = known.get("rows", {})
    return [
        name
        for name in large
        if not before.get(name, 0) / _FACTOR
        <= rows[name]
        <= before.get(name, 0) * _FACTOR
    ]


async def refresh() -> bool:
    """Gather them again for tables that are much larger or smaller than last time."""
    if engine.dialect.name != "sqlite":
        return False
    async with SessionLocal() as db:
        rows = await _count_rows(db)
        known = await get_app_setting(db, _KEY) or {}
    tables = _outdated(rows, known)
    if not tables:
        return False
    async with engine.connect() as conn:
        query = "SELECT name, tbl_name FROM sqlite_master WHERE type = 'index'"
        indexes = (await conn.execute(text(f"{query} ORDER BY name"))).all()
    for name, table in indexes:
        if table not in tables:
            continue
        # Nobody else can write meanwhile, so each index has its own transaction.
        async with engine.begin() as conn:
            await conn.execute(text(f'ANALYZE "{name}"'))
    # Only a run over all tables is a new start for their age.
    whole = len(tables) == sum(count >= MIN_ROWS for count in rows.values())
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    noted = {name: rows[name] for name in tables}
    async with SessionLocal() as db:
        await set_app_setting(
            db,
            _KEY,
            {
                "at": now if whole else known["at"],
                "rows": noted if whole else {**known.get("rows", {}), **noted},
            },
        )
        await db.commit()
    # So that the connections of this process know them. Others follow within half an
    # hour, see `pool_recycle`.
    await engine.dispose()
    logger.info("statistics: gathered for %s", ", ".join(tables))
    return True
