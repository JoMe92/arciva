"""Invalidate positions in the library in the transaction that changes the order.

Do this only for changes to the ordered set. Rating, developing and analysing photos
can keep going while somebody jumps through a long list.
"""

from __future__ import annotations

from sqlalchemy import Connection, text


_COLUMNS = "id, user_id, status, trashed_at, taken_at, created_at"
_READY = "{row}.status = 'READY' AND {row}.trashed_at IS NULL"


def _sqlite(conn: Connection) -> None:
    for name, when, owners in (
        ("insert", "INSERT", ["NEW"]),
        ("delete", "DELETE", ["OLD"]),
        ("update", f"UPDATE OF {_COLUMNS}", ["OLD", "NEW"]),
    ):
        changes = " OR ".join(_READY.format(row=row) for row in owners)
        users = ", ".join(f"{row}.user_id" for row in owners)
        # A cascade may already have removed the account.
        conn.exec_driver_sql(
            f"""
            CREATE TRIGGER IF NOT EXISTS library_{name}
            AFTER {when} ON assets WHEN {changes}
            BEGIN
                INSERT INTO library_revisions(user_id, revision)
                SELECT id, lower(hex(randomblob(16))) FROM users WHERE id IN ({users})
                ON CONFLICT(user_id) DO UPDATE SET revision = excluded.revision;
            END
            """
        )


def create_missing(conn: Connection) -> None:
    if conn.dialect.name == "sqlite":
        _sqlite(conn)
        return
    trigger = text(
        "SELECT 1 FROM pg_trigger WHERE tgname = 'library_changed' "
        "AND tgrelid = 'assets'::regclass"
    )
    if conn.scalar(trigger):
        return
    conn.exec_driver_sql(
        f"""
        CREATE OR REPLACE FUNCTION arciva_library_changed() RETURNS trigger AS $$
        BEGIN
            IF (TG_OP <> 'INSERT' AND {_READY.format(row='OLD')})
               OR (TG_OP <> 'DELETE' AND {_READY.format(row='NEW')}) THEN
                INSERT INTO library_revisions(user_id, revision)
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
        CREATE TRIGGER library_changed
        AFTER INSERT OR DELETE OR UPDATE OF {_COLUMNS} ON assets
        FOR EACH ROW EXECUTE FUNCTION arciva_library_changed()
        """
    )
