"""Expressions that SQLite and PostgreSQL write differently.

The database that runs the query decides, not the one in the settings: a copy for a
backup is always a SQLite file.
"""

from __future__ import annotations

import json
from collections.abc import Iterable
from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    DateTime,
    Integer,
    LargeBinary,
    String,
    TypeDecorator,
    and_,
    bindparam,
    case,
    func,
    literal_column,
    or_,
)
from sqlalchemy.dialects import postgresql
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.sql.compiler import SQLCompiler
from sqlalchemy.sql.functions import FunctionElement
from sqlalchemy.types import Boolean

from .db import ON_SERVER_CLOCK
from .models import FILE_NAME_LENGTH, GUID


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


class joined(FunctionElement[Any]):  # noqa: N801  used like a function
    """The texts or bytes of all rows, one after the other, as a single value.

    For thousands of rows, this takes a fraction of the time of an answer with as many.
    Several of them in one query have the rows in the same order.
    """

    name = "joined"
    inherit_cache = True

    def __init__(self, column: Any) -> None:
        super().__init__(column)
        self.type = column.type


@compiles(joined)
def _group(element: joined, compiler: SQLCompiler, **kw: Any) -> str:
    text = f"group_concat({compiler.process(element.clauses, **kw)}, '')"
    is_bytes = isinstance(element.type, LargeBinary)
    return f"CAST({text} AS BLOB)" if is_bytes else text


@compiles(joined, "postgresql")
def _aggregate(element: joined, compiler: SQLCompiler, **kw: Any) -> str:
    nothing = "''::bytea" if isinstance(element.type, LargeBinary) else "''"
    return f"string_agg({compiler.process(element.clauses, **kw)}, {nothing})"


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


def moved(column: ColumnElement[datetime], seconds: int) -> ColumnElement[datetime]:
    """A time some seconds later, or earlier with a negative number."""
    return _moved(column, literal_column(str(int(seconds))))


class _moved(FunctionElement[datetime]):  # noqa: N801  used like a function
    name = "moved"
    inherit_cache = True
    type = DateTime(timezone=True)


@compiles(_moved, "sqlite")
def _moved_text(element: _moved, compiler: SQLCompiler, **kw: Any) -> str:
    column, seconds = (compiler.process(part, **kw) for part in element.clauses)
    return f"strftime('%Y-%m-%d %H:%M:%f000', {column}, '{seconds} seconds')"


@compiles(_moved, "postgresql")
def _moved_time(element: _moved, compiler: SQLCompiler, **kw: Any) -> str:
    column, seconds = (compiler.process(part, **kw) for part in element.clauses)
    return f"({column} + interval '{seconds} seconds')"


class _place_in(FunctionElement[int]):  # noqa: N801  used like a function
    """Where a text begins in another one, from 1, or 0."""

    name = "place_in"
    inherit_cache = True
    type = Integer()


@compiles(_place_in)
def _instr(element: _place_in, compiler: SQLCompiler, **kw: Any) -> str:
    return f"instr({compiler.process(element.clauses, **kw)})"


@compiles(_place_in, "postgresql")
def _strpos(element: _place_in, compiler: SQLCompiler, **kw: Any) -> str:
    return f"strpos({compiler.process(element.clauses, **kw)})"


#: What a Pixel adds to the names of the two files of a shot, as in
#: "PXL_1.RAW-01.MP.COVER.jpg" and "PXL_1.RAW-02.ORIGINAL.dng".
SHOT_MARK = ".raw-"
SHOT_ENDS = (".cover", ".original")


def stem_of(name: ColumnElement[str]) -> ColumnElement[str]:
    """A file name in lower case, up to the dot of its extension, and without what a
    Pixel adds. `pairing.stem` does the same."""
    # Takes away all characters at the end that are not a dot.
    stem = func.lower(func.rtrim(name, func.replace(name, ".", "")))
    mark = _place_in(stem, literal_column(f"'{SHOT_MARK}'"))
    ends = or_(*(stem.like(literal_column(f"'%{end}.'")) for end in SHOT_ENDS))
    one = literal_column("1")
    # What is before the mark must not be empty.
    return case((and_(mark > one, ends), func.substr(stem, one, mark)), else_=stem)


def file_name(name: ColumnElement[str]) -> ColumnElement[str]:
    """As `FILE_NAME` in the models, which has an index, also for an alias of the table."""
    # With a parameter, SQLite would not see that it is the same.
    length = literal_column(str(FILE_NAME_LENGTH))
    return by_bytes(func.lower(func.substr(name, literal_column("1"), length)))


class _Ids(TypeDecorator[Iterable[UUID]]):
    impl = String
    cache_ok = True

    def load_dialect_impl(self, dialect: Any) -> Any:
        if dialect.name == "postgresql":
            return dialect.type_descriptor(
                postgresql.ARRAY(postgresql.UUID(as_uuid=True))
            )
        return dialect.type_descriptor(String())

    def process_bind_param(self, value: Any, dialect: Any) -> Any:
        if dialect.name == "postgresql":
            return list(value)
        return json.dumps([id_.hex for id_ in value])


class one_of(FunctionElement[bool]):  # noqa: N801  used like a function
    """Whether an id is among others, of which there may be any number.

    `in_()` sends each of them as its own value, and both databases take no more than
    32,766 in one statement.
    """

    name = "one_of"
    inherit_cache = True
    type = Boolean()
    # Without this, SQLite gets "… = 1" and does not use the index.
    _is_implicitly_boolean = True

    def __init__(self, column: Any, ids: Iterable[UUID]) -> None:
        super().__init__(column, bindparam(None, ids, type_=_Ids(), unique=True))


@compiles(one_of)
def _in_json(element: one_of, compiler: SQLCompiler, **kw: Any) -> str:
    column, ids = (compiler.process(clause, **kw) for clause in element.clauses)
    return f"({column} IN (SELECT value FROM json_each({ids})))"


@compiles(one_of, "postgresql")
def _in_array(element: one_of, compiler: SQLCompiler, **kw: Any) -> str:
    column, ids = (compiler.process(clause, **kw) for clause in element.clauses)
    return f"({column} = ANY ({ids}))"


class has_word(FunctionElement[bool]):  # noqa: N801  used like a function
    """Whether a text in lower case has a word that is not only a part of another one.

    The word may only have letters from a to z and digits, as others mean something here.
    """

    name = "has_word"
    inherit_cache = True
    type = Boolean()
    _is_implicitly_boolean = True


@compiles(has_word)
def _glob(element: has_word, compiler: SQLCompiler, **kw: Any) -> str:
    column, word = (compiler.process(clause, **kw) for clause in element.clauses)
    # The line breaks are there for a word at the start or the end.
    other = "[^a-z0-9]"
    text = f"char(10) || {column} || char(10)"
    return f"({text} GLOB '*{other}' || {word} || '{other}*')"


@compiles(has_word, "postgresql")
def _match(element: has_word, compiler: SQLCompiler, **kw: Any) -> str:
    column, word = (compiler.process(clause, **kw) for clause in element.clauses)
    return rf"({column} ~ ('\m' || {word} || '\M'))"
