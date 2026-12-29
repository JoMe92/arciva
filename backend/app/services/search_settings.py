"""How the search by meaning works for an account: who does what, and with whose key."""

from __future__ import annotations

import logging
from typing import Literal, NamedTuple
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..deps import get_settings
from . import assistants, text_service
from .app_settings import get_app_setting, set_app_setting
from .sealed import seal, unseal

logger = logging.getLogger("arciva.search")

#: A program with the plan of the user, or the text service.
ChooserId = Literal["claude", "codex", "service"]

SETTINGS = "photo_search"
#: Apart from the settings, as the worker writes it while the user may change those.
PROBLEM = "photo_search_problem"


#: Keys that cannot be read, as the worker would otherwise complain every few seconds.
_unreadable: set[str] = set()


def _read(sealed_key: str) -> str | None:
    if sealed_key in _unreadable:
        return None
    if (key := unseal(sealed_key)) is None:
        _unreadable.add(sealed_key)
    return key


class SearchSettings(NamedTuple):
    #: ``None`` stands for the default, which depends on whose key it is.
    chooser: ChooserId | None = None
    #: Embeddings of the descriptions by the text service.
    prepare: bool = True
    by_itself: bool | None = None
    sealed_key: str | None = None
    #: The only part of the key that is ever shown.
    key_end: str | None = None
    # Resolved for this request. Never persist it with the independent search options.
    program: assistants.Program | None = None

    @property
    def key(self) -> str | None:
        """An own key that cannot be read any more is not replaced by somebody else's."""
        if self.sealed_key:
            return _read(self.sealed_key)
        return text_service.server_key()

    @property
    def embedding_key(self) -> str | None:
        return self.key if self.prepare else None

    @property
    def chosen(self) -> ChooserId:
        # The key of a server is there to be used. One's own costs money, so ask first.
        servers = not self.sealed_key and self.key
        chosen = self.chooser or ("service" if servers else None)
        if chosen is None or (chosen == "service" and not self.key):
            return self.program or get_settings().ai_program
        return chosen

    @property
    def starts_by_itself(self) -> bool:
        """Never with the plan of the user, which photos and the assistant need too."""
        if self.chosen != "service":
            return False
        return not self.sealed_key if self.by_itself is None else self.by_itself


async def load(db: AsyncSession, user_id: UUID) -> SearchSettings:
    # Both choices are needed for status, cache keys and the service fallback.
    search, program = f"{SETTINGS}:{user_id}", assistants.program_key(user_id)
    setting = models.AppSetting
    rows = await db.execute(
        select(setting.key, setting.value).where(setting.key.in_((search, program)))
    )
    values = dict(rows.all())
    return SearchSettings(
        **values.get(search, {}), program=values.get(program, get_settings().ai_program)
    )


async def save(db: AsyncSession, user_id: UUID, settings: SearchSettings) -> None:
    options = settings._asdict()
    del options["program"]
    await set_app_setting(db, f"{SETTINGS}:{user_id}", options)


def with_key(settings: SearchSettings, key: str) -> SearchSettings:
    return settings._replace(sealed_key=seal(key), key_end=key[-4:], prepare=True)


def without_key(settings: SearchSettings) -> SearchSettings:
    chooser = None if settings.chooser == "service" else settings.chooser
    return settings._replace(
        chooser=chooser, by_itself=None, sealed_key=None, key_end=None
    )


async def load_problem(db: AsyncSession, user_id: UUID) -> str | None:
    return await get_app_setting(db, f"{PROBLEM}:{user_id}")


async def note_problem(db: AsyncSession, user_id: UUID, problem: str | None) -> None:
    """Keeps why the service refuses the key, until it accepts it again."""
    if await load_problem(db, user_id) == problem:
        return
    try:
        await set_app_setting(db, f"{PROBLEM}:{user_id}", problem)
        await db.commit()
    except IntegrityError:
        # The server and the worker noticed it at the same time.
        await db.rollback()


async def users_with_embeddings(db: AsyncSession) -> dict[UUID, str]:
    """The accounts whose descriptions the service may read, with the key for each."""
    setting = models.AppSetting
    rows = await db.execute(
        select(setting.key, setting.value).where(setting.key.startswith(f"{SETTINGS}:"))
    )
    settings = {
        UUID(name.split(":", 1)[1]): SearchSettings(**value) for name, value in rows
    }
    if text_service.server_key():
        for user_id in await db.scalars(select(models.User.id)):
            settings.setdefault(user_id, SearchSettings())
    return {id_: key for id_, own in settings.items() if (key := own.embedding_key)}
