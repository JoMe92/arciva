"""Expressions that SQLite and PostgreSQL write differently.

The database that runs the query decides, not the one in the settings: a copy for a
backup is always a SQLite file.
"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Integer, String
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.sql.compiler import SQLCompiler
from sqlalchemy.sql.functions import FunctionElement

from .db import ON_SERVER_CLOCK
from .models import GUID


class as_stored(FunctionElement[Any]):  # noqa: N801  used like a function
    """A column as SQLite keeps it, without a Python object for every value.

    Ids are 32 digits without dashes, times are text in UTC, JSON and the names of an
    enum are text, and yes or no is a number. `native/src/list.rs` reads thousands of
    such rows.
    """

    name = "as_stored"
    inherit_cache = True

    def __init__(self, column: Any) -> None:
        super().__init__(column)
        is_number = column.type.python_type in (int, bool)
        self.type = Integer() if is_number else String()


@compiles(as_stored)
def _plain(element: as_stored, compiler: SQLCompiler, **kw: Any) -> str:
    return compiler.process(element.clauses, **kw)


@compiles(as_stored, "postgresql")
def _converted(element: as_stored, compiler: SQLCompiler, **kw: Any) -> str:
    (column,) = element.clauses
    kind = getattr(column.type, "impl", column.type)
    value = compiler.process(column, **kw)
    if isinstance(kind, DateTime):
        return f"to_char({value} AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US')"
    if column.type.python_type is bool:
        return f"CAST({value} AS INTEGER)"
    if column.type.python_type is int:
        return value
    text = f"CAST({value} AS TEXT)"
    return f"replace({text}, '-', '')" if isinstance(column.type, GUID) else text


class by_bytes(FunctionElement[str]):  # noqa: N801  used like a function
    """Text to sort by, in the order that SQLite has and that every server shares.

    PostgreSQL uses the rules of the language of its operating system.
    """

    name = "by_bytes"
    inherit_cache = True
    type = String()


@compiles(by_bytes)
def _as_it_is(element: by_bytes, compiler: SQLCompiler, **kw: Any) -> str:
    return compiler.process(element.clauses, **kw)


@compiles(by_bytes, "postgresql")
def _without_language(element: by_bytes, compiler: SQLCompiler, **kw: Any) -> str:
    return f'({compiler.process(element.clauses, **kw)}) COLLATE "C"'


class on_server_clock(FunctionElement[datetime]):  # noqa: N801  used like a function
    """A time in UTC as the clock of the server showed it.

    It can be compared with `taken_at`, which is the time on the clock of the camera.
    """

    name = "on_server_clock"
    inherit_cache = True
    type = DateTime(timezone=True)


@compiles(on_server_clock, "sqlite")
def _as_text(element: on_server_clock, compiler: SQLCompiler, **kw: Any) -> str:
    # In the form of the times that are stored, so that both compare correctly.
    value = compiler.process(element.clauses, **kw)
    return f"strftime('%Y-%m-%d %H:%M:%f000', {value}, 'localtime')"


@compiles(on_server_clock, "postgresql")
def _shifted(element: on_server_clock, compiler: SQLCompiler, **kw: Any) -> str:
    return ON_SERVER_CLOCK.format(time=compiler.process(element.clauses, **kw))
