"""Statistics of the tables, from which SQLite chooses the way to an answer.

Without them, it believes that an account has about ten photos. PostgreSQL gathers its
own.
"""

from __future__ import annotations

import logging

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..db import SessionLocal, engine
from .app_settings import get_app_setting, set_app_setting

logger = logging.getLogger("arciva.statistics")

_KEY = "statistics"
#: Any way is fast with fewer photos.
MIN_PHOTOS = 1000
#: How much a library has to grow or shrink before the statistics are outdated.
_FACTOR = 1.5


async def _are_outdated(db: AsyncSession, photos: int) -> bool:
    if photos < MIN_PHOTOS:
        return False
    known = (await get_app_setting(db, _KEY) or {}).get("photos", 0)
    return not known / _FACTOR <= photos <= known * _FACTOR


async def refresh() -> bool:
    """Gather them again if the library is much larger or smaller than last time."""
    if engine.dialect.name != "sqlite":
        return False
    async with SessionLocal() as db:
        photos = await db.scalar(
            select(func.count()).select_from(models.Asset),
            execution_options={"include_deleted": True},
        )
        if not await _are_outdated(db, photos or 0):
            return False
    async with engine.connect() as conn:
        names = "SELECT name FROM sqlite_master WHERE type = 'index' ORDER BY name"
        indexes = (await conn.scalars(text(names))).all()
    for name in indexes:
        # Nobody else can write meanwhile, so each index has its own transaction.
        async with engine.begin() as conn:
            await conn.execute(text(f'ANALYZE "{name}"'))
    async with SessionLocal() as db:
        await set_app_setting(db, _KEY, {"photos": photos})
        await db.commit()
    # So that the connections of this process know them. Others follow within half an
    # hour, see `pool_recycle`.
    await engine.dispose()
    logger.info("statistics: gathered for %s photos", photos)
    return True
