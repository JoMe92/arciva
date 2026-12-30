"""Invalidate the order and suggested picks in the transaction that changes them."""

from __future__ import annotations

from sqlalchemy import Connection, text

from .db import ON_SERVER_CLOCK


_READY = "{row}.status = 'READY' AND {row}.trashed_at IS NULL"
_SCORED = "{row}.score IS NOT NULL"


def _order_changed(sqlite: bool) -> str:
    # Match PHOTO_DATE. Changing the import time of a dated photo does not move it.
    imported = (
        "strftime('%Y-%m-%d %H:%M:%f000', {row}.created_at, 'localtime')"
        if sqlite
        else ON_SERVER_CLOCK.format(time="{row}.created_at")
    )
    date = "coalesce({row}.taken_at, " + imported + ")"
    different = "IS NOT" if sqlite else "IS DISTINCT FROM"
    return (
        f"({_READY.format(row='OLD')}) <> ({_READY.format(row='NEW')})"
        " OR OLD.user_id <> NEW.user_id OR OLD.id <> NEW.id"
        f" OR {date.format(row='OLD')} {different} {date.format(row='NEW')}"
    )


def _sqlite(
    conn: Connection, name: str, table: str, columns: str, relevant: str, changed: str
) -> None:
    for event, when, owners in (
        ("insert", "INSERT", ["NEW"]),
        ("delete", "DELETE", ["OLD"]),
        ("update", f"UPDATE OF {columns}", ["OLD", "NEW"]),
    ):
        changes = " OR ".join(relevant.format(row=row) for row in owners)
        if event == "update":
            changes = f"({changes}) AND ({changed})"
        users = ", ".join(f"{row}.user_id" for row in owners)
        # A cascade may already have removed the account.
        conn.exec_driver_sql(
            f"""
            CREATE TRIGGER IF NOT EXISTS {name}_{event}
            AFTER {when} ON {table} WHEN {changes}
            BEGIN
                INSERT INTO {name}_revisions(user_id, revision)
                SELECT id, lower(hex(randomblob(16))) FROM users WHERE id IN ({users})
                ON CONFLICT(user_id) DO UPDATE SET revision = excluded.revision;
            END
            """
        )


def _postgresql(
    conn: Connection, name: str, table: str, columns: str, relevant: str, changed: str
) -> None:
    trigger = f"{name}_changed_v2"
    present = text(
        "SELECT 1 FROM pg_trigger WHERE tgname = :name "
        f"AND tgrelid = '{table}'::regclass"
    )
    if conn.scalar(present, {"name": trigger}):
        return
    if name == "library":
        conn.exec_driver_sql("DROP TRIGGER IF EXISTS library_changed ON assets")
    conn.exec_driver_sql(
        f"""
        CREATE OR REPLACE FUNCTION arciva_{name}_changed() RETURNS trigger AS $$
        BEGIN
            IF (TG_OP <> 'UPDATE' OR ({changed})) AND (
                (TG_OP <> 'INSERT' AND {relevant.format(row='OLD')})
                OR (TG_OP <> 'DELETE' AND {relevant.format(row='NEW')})
            ) THEN
                INSERT INTO {name}_revisions(user_id, revision)
                SELECT id, gen_random_uuid() FROM users
                WHERE id IN (OLD.user_id, NEW.user_id)
                ON CONFLICT(user_id) DO UPDATE SET revision = excluded.revision;
            END IF;
            RETURN NULL;
        END $$ LANGUAGE plpgsql
        """
    )
    conn.exec_driver_sql(
        f"""
        CREATE TRIGGER {trigger}
        AFTER INSERT OR DELETE OR UPDATE OF {columns} ON {table}
        FOR EACH ROW EXECUTE FUNCTION arciva_{name}_changed()
        """
    )


def create_missing(conn: Connection) -> None:
    sqlite = conn.dialect.name == "sqlite"
    if sqlite:
        # The original trigger fired even for SET taken_at = taken_at.
        previous = conn.scalar(
            text(
                "SELECT sql FROM sqlite_master WHERE type='trigger' "
                "AND name='library_update'"
            )
        )
        if previous and "OLD.taken_at" not in previous:
            conn.exec_driver_sql("DROP TRIGGER library_update")
    install = _sqlite if sqlite else _postgresql
    install(
        conn,
        "library",
        "assets",
        "id, user_id, status, trashed_at, taken_at, created_at",
        _READY,
        _order_changed(sqlite),
    )
    different = "IS NOT" if sqlite else "IS DISTINCT FROM"
    install(
        conn,
        "score",
        "photo_analyses",
        "asset_id, user_id, score",
        _SCORED,
        f"OLD.score {different} NEW.score OR OLD.asset_id <> NEW.asset_id "
        "OR OLD.user_id <> NEW.user_id",
    )
    # Existing users and restored SQLite backups can predate both revisions.
    # Give them a fresh token before a process caches the first calculation.
    token = "lower(hex(randomblob(16)))" if sqlite else "gen_random_uuid()"
    for table in ("library_revisions", "score_revisions"):
        conn.exec_driver_sql(
            f"""
            INSERT INTO {table}(user_id, revision)
            SELECT id, {token} FROM users
            WHERE NOT EXISTS (SELECT 1 FROM {table} WHERE user_id = users.id)
            ON CONFLICT(user_id) DO NOTHING
            """
        )
