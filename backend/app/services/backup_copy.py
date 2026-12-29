"""Copies of the whole database in one SQLite file, whatever the server itself uses.

Such a file can be read on every computer and by every version that follows. A dump of
PostgreSQL would need PostgreSQL again, in a version that fits.
"""

from __future__ import annotations

import asyncio
import sqlite3
from collections.abc import AsyncIterator, Iterable, Sequence
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import (
    JSON,
    Connection,
    DateTime,
    Table,
    Text,
    bindparam,
    cast,
    insert,
    inspect,
    select,
    text,
    type_coerce,
)
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool
from sqlalchemy.schema import CreateTable

from ..db import Base

#: Says who works on something right now, which is not true any more after a restore.
# Importing the rows creates fresh library revisions as well.
SHORT_LIVED = (
    "leases",
    "renderings",
    "makings",
    "library_revisions",
    "score_revisions",
)
_ROWS = 500

Row = dict[str, Any]


class DamagedCopy(Exception):
    """A copy that cannot be relied on."""


def _tables() -> list[Table]:
    from .. import models  # noqa: F401  registers the tables

    return [t for t in Base.metadata.sorted_tables if t.name not in SHORT_LIVED]


def _is_json(column: Any) -> bool:
    return isinstance(column.type, JSON)


def _columns(table: Table, dialect: str, present: Iterable[str]) -> list[Any]:
    """JSON as the text that is stored, so that nothing is lost by reading it."""
    as_text = cast if dialect == "postgresql" else type_coerce
    return [
        as_text(c, Text).label(c.name) if _is_json(c) else c
        for c in table.c
        if c.name in set(present)
    ]


def _file_engine(path: Path) -> AsyncEngine:
    # Without a pool, the file is closed when somebody wants to move it.
    return create_async_engine(f"sqlite+aiosqlite:///{path}", poolclass=NullPool)


def _create_tables(conn: Connection) -> None:
    # The indexes would only make the file larger. A restore creates them.
    for table in _tables():
        conn.execute(CreateTable(table))


def _write_rows(conn: Connection, table: Table, rows: Sequence[Row]) -> None:
    values: Row = {}
    for name in rows[0]:
        column = table.c[name]
        if _is_json(column):
            # A placeholder with the type JSON would pack the text once more.
            value = bindparam(name, type_=Text)
            is_sqlite = conn.dialect.name == "sqlite"
            values[column.name] = (
                type_coerce(value, Text) if is_sqlite else cast(value, column.type)
            )
        else:
            values[column.name] = bindparam(name, type_=column.type)
    conn.execute(insert(table).values(values), rows)


async def _copy_postgres(engine: AsyncEngine, target: Path) -> dict[str, int]:
    copy = _file_engine(target)
    counts: dict[str, int] = {}
    try:
        async with engine.connect() as source, copy.connect() as sink:
            # All tables as they were at the same moment, while others go on writing.
            source = await source.execution_options(
                isolation_level="REPEATABLE READ", postgresql_readonly=True
            )
            await sink.execute(text("PRAGMA synchronous = OFF"))
            await sink.run_sync(_create_tables)
            async with source.begin():
                for table in _tables():
                    counts[table.name] = 0
                    query = select(*_columns(table, "postgresql", table.c.keys()))
                    rows = await source.stream(
                        query, execution_options={"yield_per": _ROWS}
                    )
                    async for part in rows.mappings().partitions():
                        found = [dict(row) for row in part]
                        await sink.run_sync(_write_rows, table, found)
                        counts[table.name] += len(found)
            await sink.commit()
    finally:
        await copy.dispose()
    return counts


def _copy_sqlite(source: Path, target: Path) -> dict[str, int]:
    """In one go, so that nothing changes meanwhile. Others can go on writing."""
    uri = f"{source.as_uri()}?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as old:
        with closing(sqlite3.connect(target)) as new:
            old.backup(new)
            # The copy is a single file, and opens without a second one next to it.
            new.execute("PRAGMA journal_mode = DELETE")
            for name in SHORT_LIVED:
                if _has_table(new, name):
                    new.execute(f"DELETE FROM {name}")
            new.commit()
            return _count(new)


def _has_table(db: sqlite3.Connection, name: str) -> bool:
    query = "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?"
    return db.execute(query, (name,)).fetchone() is not None


def _count(db: sqlite3.Connection) -> dict[str, int]:
    return {
        table.name: db.execute(f"SELECT count(*) FROM {table.name}").fetchone()[0]
        for table in _tables()
        if _has_table(db, table.name)
    }


async def copy_database(engine: AsyncEngine, target: Path) -> dict[str, int]:
    """Write a copy, and return the number of rows of each table in the original."""
    if engine.dialect.name == "postgresql":
        return await _copy_postgres(engine, target)
    return await asyncio.to_thread(
        _copy_sqlite, Path(engine.url.database).resolve(), target
    )


def check(path: Path, expected: dict[str, int]) -> None:
    """Raises DamagedCopy. Reads the whole file."""
    try:
        with closing(sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)) as db:
            answer = db.execute("PRAGMA quick_check(1)").fetchone()[0]
            if answer != "ok":
                raise DamagedCopy(f"The copy of the database is damaged: {answer}")
            found = _count(db)
    except sqlite3.DatabaseError as exc:
        raise DamagedCopy(f"The copy of the database is damaged: {exc}") from exc
    for name, count in expected.items():
        # Tables that a later version has given up are not among those found.
        if name in found and found[name] != count:
            raise DamagedCopy(
                f"The copy has {found[name]} rows of {name} instead of {count}."
            )


async def bring_up_to_date(path: Path) -> None:
    """Let a copy of an earlier version have the tables of this one."""
    from ..schema_utils import ensure_base_schema

    copy = _file_engine(path)
    try:
        await ensure_base_schema(copy)
    finally:
        await copy.dispose()


def _with_zone(table: Table, row: Row) -> Row:
    # SQLite stores every time in UTC, but not that it is UTC.
    for name, value in row.items():
        kind = table.c[name].type
        if isinstance(value, datetime) and value.tzinfo is None:
            if isinstance(kind, DateTime) and kind.timezone:
                row[name] = value.replace(tzinfo=timezone.utc)
        elif _is_json(table.c[name]) and value is not None:
            # SQLite turns a text that is a number into one.
            row[name] = str(value)
    return row


async def _read_rows(source: AsyncConnection, table: Table) -> AsyncIterator[list[Row]]:
    present = await source.run_sync(
        lambda conn: {c["name"] for c in inspect(conn).get_columns(table.name)}
    )
    rows = await source.stream(
        select(*_columns(table, "sqlite", present)),
        execution_options={"yield_per": _ROWS},
    )
    async for part in rows.mappings().partitions():
        yield [_with_zone(table, dict(row)) for row in part]


async def fill_postgres(engine: AsyncEngine, source: Path) -> None:
    """Replace everything in the database by a copy. All of it, or nothing."""
    from ..schema_utils import ensure_base_schema

    await ensure_base_schema(engine)
    copy = _file_engine(source)
    try:
        async with copy.connect() as reader, engine.begin() as writer:
            for table in reversed(Base.metadata.sorted_tables):
                await writer.execute(table.delete())
            for table in _tables():
                async for rows in _read_rows(reader, table):
                    await writer.run_sync(_write_rows, table, rows)
    finally:
        await copy.dispose()
