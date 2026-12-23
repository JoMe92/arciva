"""What the readers of catalogs have in common. They are files of strangers."""

from __future__ import annotations

import sqlite3
from collections import Counter, defaultdict
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .record import PhotoRecord

#: No text in a catalog is larger, except in a broken or malicious one.
_MAX_VALUE = 64 * 1024 * 1024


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


class CatalogFile:
    """An SQLite database that is only read, and whose own code never runs."""

    def __init__(self, path: Path) -> None:
        try:
            self._db = sqlite3.connect(
                f"{path.absolute().as_uri()}?mode=ro&immutable=1",
                uri=True,
                # One thread reads at a time, but not always the same.
                check_same_thread=False,
            )
            self._db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, _MAX_VALUE)
            self._db.execute("PRAGMA trusted_schema = OFF")
            self._db.row_factory = sqlite3.Row
            self._db.text_factory = lambda data: data.decode(
                "utf-8", "replace"
            ).replace("\0", "")
            # Views could contain anything.
            tables = [
                row["name"]
                for row in self._db.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'table'"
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
        try:
            yield from self._db.execute(
                f'SELECT {selected} FROM "{table}" {rest}', values
            )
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
