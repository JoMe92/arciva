from __future__ import annotations

import asyncio
import logging
from typing import Iterable

from sqlalchemy import Connection, func, inspect, select, text
from sqlalchemy.ext.asyncio import AsyncSession, AsyncEngine
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.schema import CreateIndex

from . import photo_date_triggers
from .db import engine as async_engine, Base

logger = logging.getLogger("arciva.schema")

_preview_columns_ready = False
_preview_columns_lock = asyncio.Lock()
_asset_metadata_ready = False
_asset_metadata_lock = asyncio.Lock()
_base_schema_ready = False
_base_schema_lock = asyncio.Lock()

# Any fixed number works, as long as every process uses the same one.
_SCHEMA_LOCK_ID = 727_482


# Columns that tables from earlier versions may lack.
ADDED_COLUMNS = {
    "users": (
        "originals_folder",
        "is_owner",
        "locked_at",
        "deleted_at",
        "totp_secret",
        "totp_enabled_at",
        "totp_last_step",
        "recovery_codes",
        "devices_seen_at",
    ),
    "helpers": ("hardware_address", "wakes", "woken_at"),
    "user_sessions": ("device", "ip_address", "new_device"),
    "galleries": (
        "password_hash",
        "views",
        "last_viewed_at",
        "sealed_token",
        "selection",
        "selection_limit",
        "selection_sent_at",
        "selection_message",
        "selection_seen_at",
        "project_id",
    ),
    "projects": ("tags", "archived_at", "moved_from"),
    "assets": (
        "trashed_at",
        "camera",
        "lens",
        "search_terms",
        "keywords",
        "texts",
        "film",
        "place",
        "turn",
        "date_chosen",
        "latitude",
        "longitude",
        "developed",
        "changed_at",
    ),
    "project_assets": ("removed_at", "stack_id", "photo_date"),
    "asset_metadata_states": ("rating_basis", "marked_at", "edited_at"),
    "export_jobs": ("skipped", "home_state"),
}


#: Others contain the same. Besides the space and the time to write them, SQLite may
#: choose one of them and read all photos of an account to find a few.
REPLACED_INDEXES = (
    "ix_assets_library",
    "ix_assets_shown",
    "ix_assets_user_id",
    "ix_project_assets_user_id",
    "ix_photo_analyses_user_id",
)

_REPAIRED = "references_repaired"


def _lock_schema(conn: Connection) -> None:
    """Let one process at a time update the schema, until the transaction ends.

    API and worker start independently and must not add the same column twice.
    """
    if conn.dialect.name == "sqlite":
        conn.execute(text("BEGIN IMMEDIATE"))
    elif conn.dialect.name == "postgresql":
        conn.execute(select(func.pg_advisory_xact_lock(_SCHEMA_LOCK_ID)))


def _add_missing_columns(conn: Connection) -> None:
    """Bring tables from earlier versions up to date."""
    for table, names in ADDED_COLUMNS.items():
        present = {column["name"] for column in inspect(conn).get_columns(table)}
        for name in names:
            if name in present:
                continue
            column_type = Base.metadata.tables[table].c[name].type.compile(conn.dialect)
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {column_type}"))
            logger.info("ensure_base_schema: added %s.%s", table, name)
            if (table, name) == ("assets", "latitude"):
                # The worker then reads the known metadata of all photos again.
                conn.execute(text("UPDATE assets SET search_terms = NULL"))
            if (table, name) == ("galleries", "sealed_token"):
                _seal_gallery_links(conn)
            if (table, name) == ("galleries", "selection_seen_at"):
                # What was sent before this version is no news.
                conn.execute(
                    text("UPDATE galleries SET selection_seen_at = selection_sent_at")
                )
            if (table, name) == ("users", "is_owner"):
                # Whoever set up the server created the first account.
                conn.execute(
                    text(
                        "UPDATE users SET is_owner = (id = (SELECT id FROM users "
                        "ORDER BY created_at, id LIMIT 1))"
                    )
                )


def _seal_gallery_links(conn: Connection) -> None:
    """Earlier versions stored the links so that everybody could read them."""
    from .services import sealed

    rows = conn.execute(text("SELECT id, token FROM galleries")).all()
    for gallery_id, token in rows:
        conn.execute(
            text(
                "UPDATE galleries SET token = :found, sealed_token = :box WHERE id = :id"
            ),
            {
                "found": sealed.fingerprint(token),
                "box": sealed.seal(token),
                "id": gallery_id,
            },
        )


def _allow_exports_without_project(conn: Connection) -> None:
    """Exports of library photos have no project, which earlier versions required."""
    table = Base.metadata.tables["export_jobs"]
    columns = {
        column["name"]: column for column in inspect(conn).get_columns(table.name)
    }
    if columns["project_id"]["nullable"]:
        return
    if conn.dialect.name == "sqlite":
        # SQLite cannot change a column. Nothing refers to this table.
        for index in inspect(conn).get_indexes(table.name):
            conn.execute(text(f"DROP INDEX {index['name']}"))
        conn.execute(text("ALTER TABLE export_jobs RENAME TO export_jobs_old"))
        table.create(conn)
        names = ", ".join(column.name for column in table.c if column.name in columns)
        conn.execute(
            text(
                f"INSERT INTO export_jobs ({names}) SELECT {names} FROM export_jobs_old"
            )
        )
        conn.execute(text("DROP TABLE export_jobs_old"))
    else:
        conn.execute(text("ALTER TABLE export_jobs ALTER project_id DROP NOT NULL"))
    logger.info("ensure_base_schema: exports no longer need a project")


def _add_missing_indexes(conn: Connection) -> None:
    """`create_all` skips the indexes of tables that already exist."""
    for name in REPLACED_INDEXES:
        conn.execute(text(f"DROP INDEX IF EXISTS {name}"))
    for table in Base.metadata.sorted_tables:
        for index in table.indexes:
            if index.info.get("dialect", conn.dialect.name) != conn.dialect.name:
                continue
            # `checkfirst` does not see indexes of expressions in SQLite.
            conn.execute(CreateIndex(index, if_not_exists=True))


def _measure_new_indexes(conn: Connection) -> None:
    """Complete the statistics that `services/statistics.py` gathered earlier.

    SQLite believes that an index without them finds a few rows, prefers it to all
    others, and so reads the photos of an account one by one.
    """
    if conn.dialect.name != "sqlite" or not inspect(conn).has_table("sqlite_stat1"):
        return
    # Tables without any statistics had no rows then. They wait for the next time.
    names = conn.scalars(
        text(
            "SELECT name FROM sqlite_master WHERE type = 'index' "
            "AND tbl_name IN (SELECT tbl FROM sqlite_stat1) AND name NOT IN "
            "(SELECT idx FROM sqlite_stat1 WHERE idx IS NOT NULL)"
        )
    ).all()
    for name in names:
        conn.execute(text(f'ANALYZE "{name}"'))


def _repair_references(conn: Connection) -> None:
    """Apply deletions that SQLite did not pass on while it ignored references."""
    settings = Base.metadata.tables["app_settings"]
    if conn.dialect.name != "sqlite" or conn.scalar(
        select(settings.c.key).where(settings.c.key == _REPAIRED)
    ):
        return
    # Every connection respects references now, so once is enough. In a library with
    # 300,000 photos this takes a minute.
    conn.execute(settings.insert().values(key=_REPAIRED, value=True))
    for table in Base.metadata.sorted_tables:
        for key in table.foreign_keys:
            lost = key.parent.is_not(None) & key.parent.not_in(select(key.column))
            if key.ondelete == "CASCADE":
                result = conn.execute(table.delete().where(lost))
            elif key.ondelete == "SET NULL":
                result = conn.execute(
                    table.update().where(lost).values({key.parent: None})
                )
            else:
                continue
            if result.rowcount:
                logger.info(
                    "ensure_base_schema: repaired %s rows of %s",
                    result.rowcount,
                    key.parent,
                )


async def _create_base_schema(engine: AsyncEngine) -> None:
    from . import models  # noqa: F401  registers the tables

    async with engine.begin() as conn:
        await conn.run_sync(_lock_schema)
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_add_missing_columns)
        await conn.run_sync(_allow_exports_without_project)
        await conn.run_sync(_add_missing_indexes)
        # After the indexes, which make this fast.
        if await conn.run_sync(photo_date_triggers.create_missing):
            await conn.run_sync(photo_date_triggers.fill)
        await conn.run_sync(_measure_new_indexes)
        await conn.run_sync(_repair_references)
    logger.info("ensure_base_schema: base schema ready on %s", engine.url)


async def ensure_base_schema(engine: AsyncEngine | None = None) -> None:
    """
    Ensure the primary tables exist before serving requests.
    """
    target_engine = engine or async_engine
    if engine is None:
        global _base_schema_ready
        if _base_schema_ready:
            return
        async with _base_schema_lock:
            if _base_schema_ready:
                return
            await _create_base_schema(target_engine)
            _base_schema_ready = True
        return
    await _create_base_schema(target_engine)


def _build_statements(existing: Iterable[str]) -> list[str]:
    present = set(existing)
    statements: list[str] = []
    if "is_preview" not in present:
        statements.append(
            "ALTER TABLE project_assets ADD COLUMN IF NOT EXISTS "
            "is_preview BOOLEAN NOT NULL DEFAULT FALSE"
        )
    if "preview_order" not in present:
        statements.append(
            "ALTER TABLE project_assets ADD COLUMN IF NOT EXISTS "
            "preview_order INTEGER"
        )
        statements.append(
            "UPDATE project_assets SET preview_order = 0 "
            "WHERE is_preview = TRUE AND preview_order IS NULL"
        )
    return statements


async def ensure_preview_columns(_: AsyncSession | None = None) -> None:
    """
    Lazily ensure the optional preview columns exist.

    The session argument is accepted for convenience so the helper can
    be awaited from request handlers without additional plumbing.
    """
    global _preview_columns_ready
    if _preview_columns_ready:
        return

    async with _preview_columns_lock:
        if _preview_columns_ready:
            return

        try:
            async with async_engine.begin() as conn:
                if conn.dialect.name == "sqlite":
                    pragma = await conn.execute(
                        text("PRAGMA table_info('project_assets')")
                    )
                    existing = (row[1] for row in pragma)
                else:
                    result = await conn.execute(
                        text(
                            """
                            SELECT column_name
                            FROM information_schema.columns
                            WHERE table_name = 'project_assets'
                              AND column_name IN (
                                'is_preview', 'preview_order'
                              )
                            """
                        )
                    )
                    existing = (row[0] for row in result)

                statements = _build_statements(existing)
                for stmt in statements:
                    logger.info("ensure_preview_columns: applying %s", stmt)
                    await conn.execute(text(stmt))
        except SQLAlchemyError:
            logger.exception("ensure_preview_columns: failed to apply schema patch")
            raise

        _preview_columns_ready = True
        logger.info("ensure_preview_columns: preview columns ready")


async def ensure_asset_metadata_column(_: AsyncSession | None = None) -> None:
    """
    Lazily ensure the optional metadata_json column exists on assets.
    """
    global _asset_metadata_ready
    if _asset_metadata_ready:
        return

    async with _asset_metadata_lock:
        if _asset_metadata_ready:
            return

        try:
            async with async_engine.begin() as conn:
                column_present = False
                if conn.dialect.name == "sqlite":
                    pragma = await conn.execute(text("PRAGMA table_info('assets')"))
                    column_present = any(row[1] == "metadata_json" for row in pragma)
                else:
                    result = await conn.execute(
                        text(
                            """
                            SELECT column_name
                            FROM information_schema.columns
                            WHERE table_name = 'assets'
                              AND column_name = 'metadata_json'
                            """
                        )
                    )
                    column_present = result.first() is not None

                if not column_present:
                    stmt = (
                        "ALTER TABLE assets ADD COLUMN IF NOT EXISTS "
                        "metadata_json JSON"
                        if conn.dialect.name == "sqlite"
                        else "ALTER TABLE assets ADD COLUMN IF NOT EXISTS "
                        "metadata_json JSONB"
                    )
                    logger.info("ensure_asset_metadata_column: applying %s", stmt)
                    await conn.execute(text(stmt))
        except SQLAlchemyError:
            logger.exception(
                "ensure_asset_metadata_column: failed to apply schema patch"
            )
            raise

        _asset_metadata_ready = True
        logger.info("ensure_asset_metadata_column: metadata column ready")
