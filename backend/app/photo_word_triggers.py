"""Throw away the prepared words of a photo when one of its texts changes.

Texts change in many places: the AI, the user, metadata that is read again. The database
itself notices it, so none of these can leave the search with old words. The worker
prepares new ones, see services/photo_words.py.
"""

from __future__ import annotations

from sqlalchemy import Connection, Table, event, text

from .db import Base

#: The columns of which the text for the search is made, see `load_documents`.
_SOURCES = {
    "assets": ("id", ("texts", "metadata_json")),
    "photo_analyses": ("asset_id", ("description", "search_words")),
}


def _name(table: str) -> str:
    return f"{table}_photo_words"


def _sqlite(table: str) -> list[str]:
    key, columns = _SOURCES[table]
    changed = " OR ".join(f"NEW.{c} IS NOT OLD.{c}" for c in columns)
    return [
        f"""
        CREATE TRIGGER {_name(table)}
        AFTER UPDATE OF {", ".join(columns)} ON {table}
        WHEN {changed}
        BEGIN
            DELETE FROM photo_words WHERE asset_id = NEW.{key};
        END
        """
    ]


def _postgresql(table: str) -> list[str]:
    key, columns = _SOURCES[table]
    # JSON cannot be compared as it is.
    changed = " OR ".join(
        f"NEW.{c}::text IS DISTINCT FROM OLD.{c}::text" for c in columns
    )
    return [
        f"""
        CREATE OR REPLACE FUNCTION arciva_{_name(table)}() RETURNS trigger AS $$
        BEGIN
            DELETE FROM photo_words WHERE asset_id = NEW.{key};
            RETURN NULL;
        END $$ LANGUAGE plpgsql
        """,
        f"""
        CREATE TRIGGER {_name(table)}
        AFTER UPDATE OF {", ".join(columns)} ON {table}
        FOR EACH ROW WHEN ({changed})
        EXECUTE FUNCTION arciva_{_name(table)}()
        """,
    ]


def create_missing(conn: Connection) -> None:
    """If one was missing, the words may be old, so they are prepared again."""
    if conn.dialect.name == "sqlite":
        names, statements = "SELECT name FROM sqlite_master", _sqlite
    else:
        names, statements = "SELECT tgname FROM pg_trigger", _postgresql
    # Even replacing a trigger by the same one waits for everybody who uses the table.
    known = set(conn.scalars(text(names)))
    missing = [table for table in _SOURCES if _name(table) not in known]
    for table in missing:
        for statement in statements(table):
            conn.exec_driver_sql(statement)
    if missing:
        conn.exec_driver_sql("DELETE FROM photo_words")


@event.listens_for(Table, "after_create")
def _with_table(table: Table, conn: Connection, **_: object) -> None:
    """For databases that are made from the models alone.

    The table refers to the photos, so it comes after them. That of the descriptions may
    come later.
    """
    if table.metadata is not Base.metadata or table.name not in (
        "photo_words",
        "photo_analyses",
    ):
        return
    tables = set(conn.dialect.get_table_names(conn))
    if {"photo_words", *_SOURCES} <= tables:
        create_missing(conn)
