"""What an account wants to have recognised, which is also its consent for people."""

from __future__ import annotations

from typing import NamedTuple
from uuid import UUID

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from .app_settings import get_app_setting, set_app_setting

PREFIX = "photo_scan:"


class ScanSettings(NamedTuple):
    things: bool = False
    people: bool = False
    #: Why the photos wait, for the settings page.
    problem: str | None = None
    #: The assistant may learn what people, animals and things are called. The names go
    #: to another company with it, so only if the user has turned it on.
    tell_names: bool = False
    #: In which way the faces were grouped, see `photo_scan.GROUPING`.
    grouping: int = 0

    @property
    def enabled(self) -> bool:
        return self.things or self.people


def _key(user_id: UUID) -> str:
    return f"{PREFIX}{user_id}"


async def load_settings(db: AsyncSession, user_id: UUID) -> ScanSettings:
    return ScanSettings(**await get_app_setting(db, _key(user_id), {}))


async def hold_settings(db: AsyncSession, user_id: UUID) -> ScanSettings:
    """Nobody else can change them before this transaction ends.

    For whatever stores something about people. Otherwise it could be stored right after
    the user has turned this off, and would stay.
    """
    setting = models.AppSetting
    own = setting.key == _key(user_id)
    # Changes nothing. SQLite can only keep others away with a write.
    await db.execute(
        update(setting)
        .where(own)
        .values(key=setting.key, updated_at=setting.updated_at)
        .execution_options(synchronize_session=False)
    )
    return ScanSettings(**(await db.scalar(select(setting.value).where(own)) or {}))


async def save_settings(
    db: AsyncSession, user_id: UUID, settings: ScanSettings
) -> None:
    await set_app_setting(db, _key(user_id), settings._asdict())
