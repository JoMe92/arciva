"""What the readers of catalogs have in common. They are files of strangers."""

from __future__ import annotations

import sqlite3
import time
from collections import Counter, defaultdict
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .record import PhotoRecord

#: No text in a catalog is larger, except in a broken or malicious one.
_MAX_VALUE = 64 * 1024 * 1024
#: Seconds until the next row, and for the whole catalog. Others wait meanwhile.
_MAX_WAIT = 2 * 60
_MAX_TIME = 60 * 60
#: Steps of SQLite until the time is looked at.
_STEPS = 100_000


class CatalogError(ValueError):
    """The file is no catalog that can be read. The message is for the user."""


@dataclass
class CatalogPhoto:
    path: str
    record: PhotoRecord


@dataclass
class CatalogNotes:
    """What the user should know about the catalog, apart from its photos."""

    #: Folders with photos, and how many are in them.
    folders: Counter[str] = field(default_factory=Counter)
    #: What stays behind, and in how many photos.
    left: Counter[str] = field(default_factory=Counter)


def _allow(action: int, _first: str | None, second: str | None, *_: Any) -> int:
    """Nothing but reading. The full text search has errors that a prepared index can use
    (CVE-2026-154740), and no catalog needs it."""
    if action in (sqlite3.SQLITE_SELECT, sqlite3.SQLITE_READ, sqlite3.SQLITE_PRAGMA):
        return sqlite3.SQLITE_OK
    if action == sqlite3.SQLITE_FUNCTION and second != "match":
        return sqlite3.SQLITE_OK
    return sqlite3.SQLITE_DENY


class CatalogFile:
    """An SQLite database that is only read, and whose own code never runs."""

    def __init__(self, path: Path) -> None:
        self._ends_at = time.monotonic() + _MAX_TIME
        self._wait()
        try:
            self._db = sqlite3.connect(
                f"{path.absolute().as_uri()}?mode=ro&immutable=1",
                uri=True,
                # One thread reads at a time, but not always the same.
                check_same_thread=False,
            )
            self._db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, _MAX_VALUE)
            self._db.set_progress_handler(self._is_too_late, _STEPS)
            self._db.execute("PRAGMA trusted_schema = OFF")
            for option in (
                sqlite3.SQLITE_DBCONFIG_ENABLE_VIEW,
                sqlite3.SQLITE_DBCONFIG_ENABLE_TRIGGER,
            ):
                self._db.setconfig(option, False)
            self._db.setconfig(sqlite3.SQLITE_DBCONFIG_DEFENSIVE, True)
            self._db.set_authorizer(_allow)
            self._db.row_factory = sqlite3.Row
            self._db.text_factory = lambda data: data.decode(
                "utf-8", "replace"
            ).replace("\0", "")
            # Views could contain anything, and virtual tables read from views.
            tables = [
                row["name"]
                for row in self._db.execute(
                    "SELECT name FROM pragma_table_list"
                    " WHERE schema = 'main' AND type = 'table'"
                )
            ]
            self.columns = {
                name.lower(): {
                    row["name"].lower()
                    for row in self._db.execute(
                        "SELECT name FROM pragma_table_info(?)", (name,)
                    )
                }
                for name in tables
            }
        except sqlite3.Error as exc:
            self.close()
            raise CatalogError("The file is damaged, or no catalog.") from exc

    def _wait(self) -> None:
        self._row_by = min(time.monotonic() + _MAX_WAIT, self._ends_at)

    def _is_too_late(self) -> bool:
        return time.monotonic() > self._row_by

    def close(self) -> None:
        if db := getattr(self, "_db", None):
            db.close()

    def has(self, table: str, *columns: str) -> bool:
        present = self.columns.get(table.lower())
        return present is not None and {c.lower() for c in columns} <= present

    def rows(
        self, table: str, columns: str, rest: str = "", values: tuple[Any, ...] = ()
    ) -> Iterator[sqlite3.Row]:
        """Rows of a table. Columns that this version of the catalog lacks are None."""
        present = self.columns.get(table.lower())
        if present is None:
            return
        names = columns.split()
        selected = ", ".join(
            (
                f'"{name}"'
                if name.lower() in present or name == "rowid"
                else f'NULL AS "{name}"'
            )
            for name in names
        )
        self._wait()
        try:
            for row in self._db.execute(
                f'SELECT {selected} FROM "{table}" {rest}', values
            ):
                yield row
                self._wait()
        except sqlite3.Error as exc:
            raise CatalogError("The catalog is damaged.") from exc

    def places(self, table: str, column: str) -> dict[Any, list[int]]:
        """Where the rows for each value of a column are.

        Asking for one value after the other would search the whole table each time if
        this version of the catalog has no index for it.
        """
        found: dict[Any, list[int]] = defaultdict(list)
        if self.has(table, column):
            for row in self.rows(table, f"rowid {column}"):
                found[row[column]].append(row["rowid"])
        return found


def tree_paths(
    nodes: dict[Any, tuple[str | None, Any]], id_: Any, limit: int = 50
) -> list[str]:
    """The names from the top down to a node of a tree of ids, names and parents."""
    names: list[str] = []
    while id_ in nodes and limit:
        name, id_ = nodes[id_]
        if name and name.strip():
            names.append(name.strip())
        limit -= 1
    return names[::-1]
