"""Whether there is a newer version. Asks GitHub only if the owner wants that."""

from __future__ import annotations

import logging
import re
import time

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from .app_settings import get_app_setting, set_app_setting

logger = logging.getLogger("arciva.updates")

RELEASES = "https://github.com/JoMe92/arciva/releases"
_LATEST = "https://api.github.com/repos/JoMe92/arciva/releases/latest"
_KEY = "check_for_updates"
_DAY = 24 * 3600.0
_HOUR = 3600.0

#: The version that was found last, and until when nobody asks again.
_found: str | None = None
_ask_after = 0.0


async def is_enabled(db: AsyncSession) -> bool:
    return bool((await get_app_setting(db, _KEY, {})).get("enabled"))


async def is_undecided(db: AsyncSession) -> bool:
    """Nobody has answered yet whether the server may ask."""
    return await get_app_setting(db, _KEY) is None


async def enable(db: AsyncSession, enabled: bool) -> None:
    await set_app_setting(db, _KEY, {"enabled": enabled})
    await db.commit()


def _numbers(version: str) -> tuple[int, ...]:
    if not re.fullmatch(r"\d{1,6}(\.\d{1,6}){2}", version):
        raise ValueError("this is no version")
    return tuple(int(part) for part in version.split("."))


async def newer_than(current: str) -> str | None:
    """The latest version if it is newer. Asks at most once a day."""
    global _found, _ask_after
    now = time.monotonic()
    if now >= _ask_after:
        # Set first, so that requests at the same time do not ask as well.
        _ask_after = now + _HOUR
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                answer = await client.get(_LATEST)
            answer.raise_for_status()
            version = str(answer.json()["tag_name"]).removeprefix("v")
            _numbers(version)
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            logger.info("updates: no answer: %s", type(exc).__name__)
        else:
            _found, _ask_after = version, now + _DAY
    if _found and _numbers(_found) > _numbers(current):
        return _found
    return None
