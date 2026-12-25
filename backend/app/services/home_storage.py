"""The storage at home: connecting it, and what the owner sees of it.

Unlike a helper, it has something to lose. So it does not trust this server: it checks
every order, and its limits can only be changed there. See `home_orders.py` for what it
is asked for, and `backend/storage_agent` for the other side.
"""

from __future__ import annotations

import asyncio
import logging
import secrets
import shutil
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..deps import get_settings
from ..storage import ORIGINALS_KEY, PosixStorage, placeholder
from . import helpers, home_files, identity, signed_requests
from .app_settings import get_app_setting, set_app_setting
from .home_words import commitment, new_number, words
from .leases import aware, now

logger = logging.getLogger("arciva.home")

#: Each side understands this one and the one before.
PROTOCOL = 1
OLDEST_PROTOCOL = 1

CODE_KEY = "home_storage_code"
_SETTINGS_KEY = "home_storage"
_NOTE_SEEN = timedelta(seconds=10)
#: More would only be a long list.
_MOST_PROBLEMS = 50
MOST_WAITING = 5000

INCLUDE_DELETED = {"include_deleted": True}


class Refused(Exception):
    """Says why, for the person at the other computer or in the settings."""


# --- settings ---


async def only_at_home(db: AsyncSession) -> bool:
    """Whether originals leave this server once they are at home."""
    return bool((await get_app_setting(db, _SETTINGS_KEY, {})).get("only_at_home"))


async def set_only_at_home(db: AsyncSession, wanted: bool) -> None:
    await set_app_setting(db, _SETTINGS_KEY, {"only_at_home": wanted})
    await db.commit()


# --- connecting ---


async def main_agent(db: AsyncSession) -> models.StorageAgent | None:
    return await db.scalar(
        select(models.StorageAgent).where(models.StorageAgent.is_main.is_(True))
    )


async def is_connected(db: AsyncSession) -> bool:
    agent = await main_agent(db)
    return agent is not None and agent.confirmed_at is not None


async def new_code(db: AsyncSession, replaces: UUID | None) -> tuple[str, datetime]:
    return await helpers.new_code(
        db, CODE_KEY, replaces=str(replaces) if replaces else None
    )


async def _replaced(
    db: AsyncSession, agent_id: str, folder_mark: str
) -> models.StorageAgent:
    agent = await db.get(models.StorageAgent, UUID(agent_id))
    if agent is None:
        raise Refused("The storage that should be replaced is gone.")
    if agent.folder_mark != folder_mark:
        copy = models.HomeCopy
        only_there = await db.scalar(
            select(func.count())
            .select_from(copy)
            .where(copy.agent_id == agent.id, copy.here.is_(False))
        )
        if only_there and agent.is_main:
            raise Refused(
                f"This is another folder, and {only_there} originals are only in the "
                "old one. Use the folder that has them, or a copy of all of it."
            )
        await db.execute(delete(copy).where(copy.agent_id == agent.id))
    else:
        # It may be a copy of the folder, so everything is looked at again.
        await db.execute(
            update(models.HomeCopy)
            .where(models.HomeCopy.agent_id == agent.id)
            .values(checked_at=datetime(2000, 1, 1, tzinfo=now().tzinfo))
        )
    return agent


async def connect(
    db: AsyncSession, given: schemas.StorageConnect, address: str | None
) -> models.StorageAgent:
    """Raises ``helpers.CodeRefused``, ``Refused`` or ValueError for a wrong key."""
    signed_requests.load_public(given.public_key)
    known = await helpers.use_code(db, given.code, CODE_KEY)
    if known.get("replaces"):
        agent = await _replaced(db, known["replaces"], given.folder_mark)
    else:
        same = select(models.StorageAgent).where(
            models.StorageAgent.folder_mark == given.folder_mark
        )
        if await db.scalar(same):
            raise Refused(
                "This folder is connected already. Choose “Replace” in the settings."
            )
        agent = models.StorageAgent(is_main=await main_agent(db) is None)
        db.add(agent)
    agent.name = " ".join(given.name.split())[:50] or "Storage"
    agent.public_key = given.public_key
    agent.folder_mark = given.folder_mark
    agent.commitment, agent.number = given.commitment, new_number()
    agent.words = None
    agent.system, agent.version = given.system, given.version
    agent.ip_address = address
    agent.confirmed_at = None
    agent.last_seen_at = now()
    await db.flush()
    return agent


def show_number(agent: models.StorageAgent, number: str) -> None:
    """The last step of connecting, which gives the words. Raises ``Refused``."""
    if not secrets.compare_digest(commitment(number), agent.commitment):
        raise Refused("This is another number than before. Connect it again.")
    server = identity.public_key(get_settings().secret_key)
    agent.words = words(server, agent.public_key, number, agent.number)


async def confirm(db: AsyncSession, agent: models.StorageAgent) -> None:
    """Somebody has compared the words. Raises ``Refused``."""
    if agent.words is None:
        raise Refused("This storage has not finished connecting. Connect it again.")
    if agent.confirmed_at is None:
        # Not before, as edits of all accounts are written for it from now on.
        await asyncio.to_thread(home_files.prepare, PosixStorage.from_env())
        agent.confirmed_at = now()
        await db.commit()


async def note_seen(
    db: AsyncSession,
    agent: models.StorageAgent,
    address: str | None,
    status: dict[str, Any] | None = None,
) -> None:
    if agent.is_main and agent.confirmed_at:
        await asyncio.to_thread(home_files.note_seen, PosixStorage.from_env())
    seen = aware(agent.last_seen_at)
    if status is not None and status != agent.status:
        agent.status = status
    elif seen and now() - seen < _NOTE_SEEN and agent.ip_address == address:
        return
    agent.last_seen_at, agent.ip_address = now(), address
    await db.commit()


async def remove(db: AsyncSession, agent: models.StorageAgent) -> None:
    """Its key ends at once. The files at home stay. Raises ``Refused``."""
    copy = models.HomeCopy
    if agent.is_main:
        only_there = await db.scalar(
            select(func.count())
            .select_from(copy)
            .where(copy.agent_id == agent.id, copy.here.is_(False))
        )
        if only_there:
            raise Refused(
                f"{only_there} originals are only there. Switch off “Originals only at "
                "home” first and wait until all are back, or replace this storage."
            )
        storage = PosixStorage.from_env()
        keys = list(await db.scalars(select(copy.key).where(copy.agent_id == agent.id)))

        def forget() -> None:
            for key in keys:
                if path := storage.place_of(key):
                    placeholder(path).unlink(missing_ok=True)

        await asyncio.to_thread(forget)
    await db.execute(delete(copy).where(copy.agent_id == agent.id))
    was_main = agent.is_main
    await db.delete(agent)
    await db.flush()
    if was_main:
        following = await db.scalar(
            select(models.StorageAgent).order_by(models.StorageAgent.created_at)
        )
        if following:
            following.is_main = True


# --- what the owner sees ---


def state_of(agent: models.StorageAgent) -> str:
    seen = aware(agent.last_seen_at)
    if agent.confirmed_at is None:
        return "unconfirmed"
    if seen is None or (now() - seen).total_seconds() > home_files.PRESENT_SECONDS:
        return "away"
    return str(agent.status.get("state") or "connected")


async def _agent_out(
    db: AsyncSession, agent: models.StorageAgent, originals: int
) -> schemas.StorageAgentOut:
    copy, asset = models.HomeCopy, models.Asset
    count, size, only_there = (
        await db.execute(
            select(
                func.count(),
                func.coalesce(func.sum(copy.size), 0),
                func.count().filter(copy.here.is_(False)),
            ).where(copy.agent_id == agent.id)
        )
    ).one()
    troubled = select(copy.problem, asset.id, asset.original_filename)
    troubled = troubled.join(asset, asset.id == copy.asset_id).where(
        copy.agent_id == agent.id, copy.problem.is_not(None)
    )
    rows = await db.execute(
        troubled.limit(_MOST_PROBLEMS), execution_options=INCLUDE_DELETED
    )
    status = agent.status
    from . import home_orders  # which needs this module

    return schemas.StorageAgentOut(
        id=agent.id,
        name=agent.name,
        is_main=agent.is_main,
        state=state_of(agent),
        words=agent.words if agent.confirmed_at is None else None,
        system=agent.system,
        version=agent.version,
        ip_address=agent.ip_address,
        last_seen_at=aware(agent.last_seen_at),
        stored=count,
        stored_bytes=int(size),
        only_there=only_there if agent.is_main else 0,
        waiting=max(0, originals - count),
        free_bytes=status.get("free"),
        total_bytes=status.get("total"),
        limits=status.get("limits"),
        must_agree=(
            await home_orders.count_deleted(db, agent)
            if status.get("must_agree")
            else 0
        ),
        last_backup_at=aware(agent.last_backup_at),
        problems=[
            schemas.HomeProblem(asset_id=asset_id, name=name, problem=problem)
            for problem, asset_id, name in rows
        ],
    )


def _is_original():
    asset = models.Asset
    return asset.storage_uri.like(f"{ORIGINALS_KEY}/%")


async def overview(db: AsyncSession) -> schemas.HomeStorageOut:
    agents = list(
        await db.scalars(
            select(models.StorageAgent).order_by(models.StorageAgent.created_at)
        )
    )
    originals = 0
    if agents:
        originals = await db.scalar(
            select(func.count(models.Asset.id)).where(_is_original()),
            execution_options=INCLUDE_DELETED,
        )
    disk = await asyncio.to_thread(shutil.disk_usage, PosixStorage.from_env().root)
    return schemas.HomeStorageOut(
        only_at_home=await only_at_home(db),
        # Ways out of this are the owner's: more space, or a storage that is back.
        server_nearly_full=bool(agents) and disk.free < 0.2 * disk.total,
        agents=[await _agent_out(db, agent, originals or 0) for agent in agents],
    )


async def waiting_of(db: AsyncSession, user_id: UUID) -> schemas.HomeWaiting:
    """The photos of an account that are not at home yet, which can be read quickly."""
    main = await main_agent(db)
    if main is None or main.confirmed_at is None:
        return schemas.HomeWaiting(connected=False)
    asset, copy = models.Asset, models.HomeCopy
    stored = select(copy.asset_id).where(
        copy.agent_id == main.id, copy.asset_id == asset.id
    )
    query = select(asset.id).where(
        asset.user_id == user_id,
        # Those that cannot be read have no file that could go anywhere. All others
        # count from the start, or an import would seem to be at home too early.
        or_(asset.storage_uri.is_not(None), asset.status != models.AssetStatus.ERROR),
        ~stored.exists(),
    )
    rows = await db.scalars(query.limit(MOST_WAITING))
    return schemas.HomeWaiting(
        connected=True,
        there=state_of(main) != "away",
        last_seen_at=aware(main.last_seen_at),
        asset_ids=list(rows),
    )
