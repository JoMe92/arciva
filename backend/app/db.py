# backend/app/db.py
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnElement, UnaryExpression, event
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    create_async_engine,
    async_sessionmaker,
    AsyncSession,
)
from sqlalchemy.dialects.sqlite.base import SQLiteCompiler
from sqlalchemy.orm import DeclarativeBase, InstrumentedAttribute
from sqlalchemy.sql.operators import custom_op
from .deps import get_settings


class Base(DeclarativeBase):
    pass


_settings = get_settings()
engine = create_async_engine(
    _settings.database_url,
    echo=False,
    # A server can go away, but not a file. Each check would take as long as a query, and
    # there is one before each thumbnail.
    pool_pre_ping=not _settings.database_url.startswith("sqlite"),
    # A connection to SQLite reads the statistics of the tables once.
    pool_recycle=1800,
)

#: Read as part of the memory instead of being copied, and shared by all connections.
_MAPPED_BYTES = 1024 * 1024 * 1024
#: For each connection, of which there may be 15. It only counts for what is not mapped:
#: up to 1 GB, 2 MB read as few pages as 16 MB. Without the mapping, a project with 10,900
#: files needs 32 MB to be read once only, which is too much for a small computer.
_CACHE_KB = 16 * 1024


class _CompilerWithHints(SQLiteCompiler):
    """Passes on `with_hint(..., dialect_name="sqlite")`, which SQLAlchemy leaves out."""

    def get_from_hint_text(self, table: Any, text: str | None) -> str | None:
        return text


def configure_sqlite(target: AsyncEngine) -> None:
    """Let reads continue while another connection writes."""
    if target.dialect.name != "sqlite":
        return
    target.dialect.statement_compiler = _CompilerWithHints

    @event.listens_for(target.sync_engine, "connect")
    def _set_pragmas(connection, _record):
        cursor = connection.cursor()
        cursor.execute("PRAGMA busy_timeout = 15000")
        cursor.execute("PRAGMA journal_mode = WAL")
        cursor.execute("PRAGMA synchronous = NORMAL")
        cursor.execute("PRAGMA foreign_keys = ON")
        cursor.execute(f"PRAGMA mmap_size = {_MAPPED_BYTES}")
        cursor.execute(f"PRAGMA cache_size = -{_CACHE_KB}")
        # Sorts long lists without files.
        cursor.execute("PRAGMA temp_store = MEMORY")
        cursor.close()


#: PostgreSQL counts microseconds from here.
_FIRST_TICK = datetime(2000, 1, 1, tzinfo=timezone.utc)
_TICK = timedelta(microseconds=1)


def _to_ticks(time: datetime) -> tuple[int]:
    if time.tzinfo is None:
        time = time.replace(tzinfo=timezone.utc)
    return ((time - _FIRST_TICK) // _TICK,)


def _from_ticks(ticks: tuple[int]) -> datetime:
    return _FIRST_TICK + timedelta(microseconds=ticks[0])


def server_zone() -> str:
    """The time zone of this computer, by a name that PostgreSQL knows."""
    name = os.environ.get("TZ", "").removeprefix(":")
    if not name:
        _, _, name = str(Path("/etc/localtime").resolve()).partition("/zoneinfo/")
    try:
        return ZoneInfo(name).key
    except (ValueError, OSError, KeyError):
        return "UTC"


#: A time in UTC as the clock of this server showed it, also for the triggers of the
#: database. PostgreSQL may run on another computer, so each connection names the zone.
ON_SERVER_CLOCK = (
    "timezone('UTC', timezone("
    "coalesce(nullif(current_setting('arciva.zone', true), ''), 'UTC'), {time}))"
)


async def _keep_clock(connection: Any) -> None:
    await connection.set_type_codec(
        "timestamptz",
        schema="pg_catalog",
        encoder=_to_ticks,
        decoder=_from_ticks,
        format="tuple",
    )
    await connection.execute("SET TIME ZONE 'UTC'")
    await connection.execute(
        "SELECT set_config('arciva.zone', $1, false)", server_zone()
    )


def configure_postgresql(target: AsyncEngine) -> None:
    """Keep times without a zone as they are, as SQLite does.

    A capture date is the time on the clock of the camera, and nobody knows its zone. The
    driver would take it for the time of this computer, and store it shifted.
    """
    if target.dialect.name != "postgresql":
        return

    @event.listens_for(target.sync_engine, "connect")
    def _set_up(connection, _record):
        connection.run_async(_keep_clock)


def configure(target: AsyncEngine) -> None:
    configure_sqlite(target)
    configure_postgresql(target)


configure(engine)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


def belongs_to(
    account: InstrumentedAttribute[Any], user_id: Any
) -> ColumnElement[bool]:
    """For queries that name single rows: whether they are those of the account.

    Without statistics, SQLite believes that an account has about ten rows, and reads
    all of them instead of the few that are named. The plus keeps it from that.
    """
    if engine.dialect.name != "sqlite":
        return account == user_id
    plain = UnaryExpression(account, operator=custom_op("+"), type_=account.type)
    return plain == user_id


async def get_db() -> AsyncSession:
    async with SessionLocal() as session:
        yield session
