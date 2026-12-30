"""One release check for all devices, and only if the owner agrees."""

from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass
from typing import Any

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from .app_settings import get_app_setting, set_app_setting

logger = logging.getLogger("arciva.updates")

RELEASES = "https://github.com/JoMe92/arciva/releases"
_LATEST = "https://api.github.com/repos/JoMe92/arciva/releases/latest"
_KEY = "check_for_updates"
_CACHE = "latest_release"
_DAY = 24 * 3600
_HOUR = 3600
_checking = asyncio.Lock()


async def is_enabled(db: AsyncSession) -> bool:
    return bool((await get_app_setting(db, _KEY, {})).get("enabled"))


async def is_undecided(db: AsyncSession) -> bool:
    """Nobody has answered yet whether the server may ask."""
    return await get_app_setting(db, _KEY) is None


async def enable(db: AsyncSession, enabled: bool) -> None:
    await set_app_setting(db, _KEY, {"enabled": enabled})
    await db.commit()


def _numbers(version: str) -> tuple[int, ...]:
    if not re.fullmatch(r"[0-9]{1,6}(\.[0-9]{1,6}){2}", version):
        raise ValueError("this is no version")
    return tuple(int(part) for part in version.split("."))


@dataclass(frozen=True)
class Release:
    version: str
    sizes: dict[str, int]

    def newer_than(self, current: str) -> bool:
        return _numbers(self.version) > _numbers(current)


def _parse(data: dict[str, Any]) -> Release:
    tag = data["tag_name"]
    if (
        not isinstance(tag, str)
        or not tag.startswith("v")
        or data.get("draft")
        or data.get("prerelease")
    ):
        raise ValueError("not a release")
    _numbers(tag[1:])
    sizes = {
        asset["name"]: asset["size"]
        for asset in data.get("assets", [])
        if isinstance(asset, dict)
        and asset.get("state") == "uploaded"
        and isinstance(asset.get("name"), str)
        and isinstance(asset.get("size"), int)
        and asset["size"] > 0
    }
    return Release(tag[1:], sizes)


async def latest(db: AsyncSession, *, refresh: bool = False) -> Release | None:
    """Persist the answer across restarts. A failed check can be retried in an hour."""
    # Do not keep a connection while another check or GitHub takes its time.
    await db.close()
    async with _checking:
        if not await is_enabled(db):
            return None
        cached = await get_app_setting(db, _CACHE, {})
        await db.close()
        now = time.time()
        if not refresh and now < cached.get("after", 0) <= now + _DAY:
            if "version" in cached:
                return Release(cached["version"], cached["sizes"])
            return None
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                answer = await client.get(_LATEST)
            answer.raise_for_status()
            release = _parse(answer.json())
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as exc:
            logger.info("updates: no answer: %s", type(exc).__name__)
            await set_app_setting(db, _CACHE, {"after": now + _HOUR})
            release = None
        else:
            await set_app_setting(
                db,
                _CACHE,
                {
                    "after": now + _DAY,
                    "version": release.version,
                    "sizes": release.sizes,
                },
            )
        await db.commit()
        return release


class DownloadError(Exception):
    """The package could not be prepared. Nothing was installed."""


async def package(
    client: httpx.AsyncClient, version: str, name: str
) -> tuple[int, str]:
    """Never install from cached metadata. Check that the offer still holds."""
    answer = await client.get(_LATEST)
    answer.raise_for_status()
    data = answer.json()
    release = _parse(data)
    if release.version != version or name not in release.sizes:
        raise ValueError("release changed")
    for asset in data["assets"]:
        if isinstance(asset, dict) and asset.get("name") == name:
            digest = str(asset.get("digest"))
            if re.fullmatch("sha256:[0-9a-f]{64}", digest):
                return release.sizes[name], digest[7:]
    raise ValueError("no checksum")
