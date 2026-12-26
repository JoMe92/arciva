"""Keep `project_assets.photo_date` equal to the date of the photo.

Dates change in many places: the import, the user, corrections of older versions. The
database itself takes them over, so none of these can forget the projects.
"""

from __future__ import annotations

from sqlalchemy import Connection, Table, event, text

from .db import ON_SERVER_CLOCK, Base

#: Like `PHOTO_DATE` in services/photo_index.py. Photos without a capture date count with
#: the time of their import on the clock of the server.
_SQLITE_DATE = (
    "coalesce(taken_at, " "strftime('%Y-%m-%d %H:%M:%f000', created_at, 'localtime'))"
)
_SQLITE = (
    {
        f"project_assets_photo_date_{name}": (
            f"""
        CREATE TRIGGER project_assets_photo_date_{name}
        AFTER {when} ON project_assets
        BEGIN
            UPDATE project_assets SET photo_date = (
                SELECT {_SQLITE_DATE} FROM assets WHERE id = NEW.asset_id
            ) WHERE rowid = NEW.rowid;
        END
        """,
        )
        for name, when in (("insert", "INSERT"), ("update", "UPDATE OF asset_id"))
    }
    | {
        "assets_photo_date": (
            f"""
        CREATE TRIGGER assets_photo_date
        AFTER UPDATE OF taken_at ON assets
        WHEN NEW.taken_at IS NOT OLD.taken_at
        BEGIN
            UPDATE project_assets SET photo_date = (
                SELECT {_SQLITE_DATE} FROM assets WHERE id = NEW.id
            ) WHERE asset_id = NEW.id;
        END
        """,
        )
    }
)
_POSTGRESQL_DATE = f"coalesce(taken_at, {ON_SERVER_CLOCK.format(time='created_at')})"
_POSTGRESQL_NEW_DATE = (
    f"coalesce(NEW.taken_at, {ON_SERVER_CLOCK.format(time='NEW.created_at')})"
)
_POSTGRESQL = {
    "project_assets_photo_date": (
        f"""
        CREATE OR REPLACE FUNCTION arciva_date_link() RETURNS trigger AS $$
        BEGIN
            SELECT {_POSTGRESQL_DATE} INTO NEW.photo_date
            FROM assets WHERE id = NEW.asset_id;
            RETURN NEW;
        END $$ LANGUAGE plpgsql
        """,
        """
        CREATE TRIGGER project_assets_photo_date
        BEFORE INSERT OR UPDATE OF asset_id ON project_assets
        FOR EACH ROW EXECUTE FUNCTION arciva_date_link()
        """,
    ),
    "assets_photo_date": (
        f"""
        CREATE OR REPLACE FUNCTION arciva_date_links_of_photo() RETURNS trigger AS $$
        BEGIN
            UPDATE project_assets
            SET photo_date = {_POSTGRESQL_NEW_DATE}
            WHERE asset_id = NEW.id;
            RETURN NULL;
        END $$ LANGUAGE plpgsql
        """,
        """
        CREATE TRIGGER assets_photo_date
        AFTER UPDATE OF taken_at ON assets
        FOR EACH ROW WHEN (NEW.taken_at IS DISTINCT FROM OLD.taken_at)
        EXECUTE FUNCTION arciva_date_links_of_photo()
        """,
    ),
}


def create_missing(conn: Connection) -> bool:
    """Returns whether one was missing, so that the dates may be wrong."""
    if conn.dialect.name == "sqlite":
        names, wanted = "SELECT name FROM sqlite_master WHERE type = 'trigger'", _SQLITE
    else:
        names = "SELECT tgname FROM pg_trigger WHERE NOT tgisinternal"
        wanted = _POSTGRESQL
    # Even replacing a trigger by the same one waits for everybody who uses the table.
    known = set(conn.scalars(text(names)))
    missing = [statements for name, statements in wanted.items() if name not in known]
    for statements in missing:
        for statement in statements:
            conn.exec_driver_sql(statement)
    return bool(missing)


def fill(conn: Connection) -> None:
    """For links from before the triggers, or from a copy without them."""
    date, source = _POSTGRESQL_DATE, "assets"
    if conn.dialect.name == "sqlite":
        # The table itself is read much slower, see `LISTED_ASSETS` in models.py.
        date, source = _SQLITE_DATE, "assets INDEXED BY ix_assets_row_source"
    conn.exec_driver_sql(
        f"UPDATE project_assets SET photo_date = "
        f"(SELECT {date} FROM {source} WHERE assets.id = project_assets.asset_id)"
    )


@event.listens_for(Table, "after_create")
def _with_table(table: Table, conn: Connection, **_: object) -> None:
    """For databases that are made from the models alone."""
    if table.metadata is Base.metadata and table.name == "project_assets":
        create_missing(conn)
