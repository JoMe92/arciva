from __future__ import annotations

import asyncio
import logging
from uuid import uuid4

from sqlalchemy import Connection, func, inspect, select, text
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.schema import CreateIndex

from . import library_triggers, photo_date_triggers, photo_word_triggers
from .db import engine as async_engine, Base

logger = logging.getLogger("arciva.schema")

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
        "analog_tools",
    ),
    "helpers": ("hardware_address", "wakes", "woken_at"),
    "uploads": ("arriving_until",),
    "user_sessions": ("device", "ip_address", "new_device"),
    "galleries": (
        "password_hash",
        "views",
        "last_viewed_at",
        "sealed_token",
        "selection",
        "selection_limit",
        "project_id",
        "on_host",
        "text",
        "sender",
        "stars",
        "comments_allowed",
        "full_size",
        "cover",
        "published",
        "publish_problem",
        "feedback",
        "feedback_number",
        "feedback_revision",
        "feedback_id_base",
        "feedback_checked_at",
        "feedback_new",
        "delivers_id",
    ),
    "gallery_marks": ("version",),
    "projects": ("tags", "archived_at", "moved_from"),
    "assets": (
        "metadata_json",
        "given_up_at",
        "turn_due",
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
        "source",
        "kind",
        "kind_by",
        "keep",
        "needs_consent",
        "edits_pending",
        "placeholder",
    ),
    "photo_analyses": ("discard",),
    "project_assets": (
        "is_preview",
        "preview_order",
        "removed_at",
        "stack_id",
        "photo_date",
    ),
    "asset_metadata_states": ("rating_basis", "marked_at", "edited_at"),
    "export_jobs": ("skipped", "home_state"),
    "photo_scans": ("faces_wait_since", "people_look"),
    "agent_turns": ("memory", "chat_id"),
    "looks": ("category", "own"),
}


#: Others contain the same. Besides the space and the time to write them, SQLite may
#: choose one of them and read all photos of an account to find a few.
REPLACED_INDEXES = (
    "ix_assets_library",
    "ix_assets_shown",
    "ix_assets_user_id",
    "ix_assets_listed",
    "ix_assets_search",
    "ix_assets_row",
    "ix_assets_dated",
    "ix_assets_camera",
    "ix_assets_lens",
    "ix_assets_places",
    "ix_project_assets_user_id",
    "ix_photo_analyses_user_id",
    "ix_photo_scans_user_id",
    "ix_photo_scans_state",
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
    show_analog_tools = False
    for table, names in ADDED_COLUMNS.items():
        present = {column["name"] for column in inspect(conn).get_columns(table)}
        for name in names:
            if name in present:
                continue
            column_type = Base.metadata.tables[table].c[name].type.compile(conn.dialect)
            if table == "galleries" and name in {
                "feedback_revision",
                "feedback_id_base",
            }:
                column_type += " DEFAULT 0 NOT NULL"
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {column_type}"))
            logger.info("ensure_base_schema: added %s.%s", table, name)
            if (table, name) == ("project_assets", "is_preview"):
                conn.execute(text("UPDATE project_assets SET is_preview = FALSE"))
            if (table, name) == ("assets", "latitude"):
                # The worker then reads the known metadata of all photos again.
                conn.execute(text("UPDATE assets SET search_terms = NULL"))
            if (table, name) == ("galleries", "sealed_token"):
                _seal_gallery_links(conn)
            if (table, name) == ("users", "is_owner"):
                # Whoever set up the server created the first account.
                conn.execute(
                    text(
                        "UPDATE users SET is_owner = (id = (SELECT id FROM users "
                        "ORDER BY created_at, id LIMIT 1))"
                    )
                )
            show_analog_tools |= (table, name) == ("users", "analog_tools")
    # Asks columns of other tables, which may just have been added.
    if show_analog_tools:
        _show_analog_tools(conn)


def _show_analog_tools(conn: Connection) -> None:
    """Whoever worked with film before these tools could be hidden keeps them."""
    conn.execute(
        text(
            "UPDATE users SET analog_tools = ("
            "EXISTS (SELECT 1 FROM assets WHERE assets.user_id = users.id "
            "AND CAST(assets.film AS TEXT) LIKE '{%') "
            "OR EXISTS (SELECT 1 FROM projects "
            "JOIN project_assets ON project_assets.project_id = projects.id "
            "JOIN asset_metadata_states "
            "ON asset_metadata_states.link_id = project_assets.link_id "
            "WHERE projects.user_id = users.id "
            "AND CAST(asset_metadata_states.edits AS TEXT) LIKE :developed))"
        ),
        {"developed": '%"film": {%'},
    )


def _seal_gallery_links(conn: Connection) -> None:
    """Earlier versions stored the links so that everybody could read them."""
    from .services import sealed

    rows = conn.execute(text("SELECT id, token FROM galleries")).all()
    for gallery_id, token in rows:
        conn.execute(
            text(
                "UPDATE galleries SET token = :found, sealed_token = :box"
                " WHERE id = :id"
            ),
            {
                "found": sealed.fingerprint(token),
                "box": sealed.seal(token),
                "id": gallery_id,
            },
        )


def _move_gallery_choices(conn: Connection) -> None:
    """Earlier versions kept one selection for all visitors of a gallery.

    It becomes one of a visitor without a name, and its notes become comments.
    """
    if not inspect(conn).has_table("gallery_choices"):
        return
    present = {column["name"] for column in inspect(conn).get_columns("galleries")}
    if "selection_sent_at" in present:
        # What was sent before it could be new is no news.
        seen = "selection_seen_at IS NULL" if "selection_seen_at" in present else "0=1"
        for statement in (
            "INSERT INTO gallery_visitors (gallery_id, name, sent_at, message) "
            "SELECT id, '', selection_sent_at, COALESCE(selection_message, '') "
            "FROM galleries WHERE selection_sent_at IS NOT NULL OR id IN "
            "(SELECT gallery_id FROM gallery_choices WHERE chosen OR note <> '')",
            "INSERT INTO gallery_marks (visitor_id, number, chosen, stars) "
            "SELECT v.id, c.number, c.chosen, 0 FROM gallery_choices c "
            "JOIN gallery_visitors v ON v.gallery_id = c.gallery_id "
            "WHERE v.secret IS NULL AND c.chosen",
            # Nobody noted when they were written.
            "INSERT INTO gallery_comments "
            "(gallery_id, number, visitor_id, text, created_at, done) "
            "SELECT g.id, c.number, v.id, c.note, COALESCE(g.selection_sent_at, "
            "g.last_viewed_at, g.created_at), FALSE FROM gallery_choices c "
            "JOIN galleries g ON g.id = c.gallery_id "
            "JOIN gallery_visitors v ON v.gallery_id = g.id "
            "WHERE v.secret IS NULL AND c.note <> '' ORDER BY g.id, c.number",
            # Whoever could choose photos could also write a note.
            "UPDATE galleries SET comments_allowed = TRUE "
            "WHERE selection AND on_host IS NOT TRUE",
            "UPDATE galleries SET feedback_new = TRUE "
            f"WHERE selection_sent_at IS NOT NULL AND {seen}",
        ):
            conn.execute(text(statement))
    conn.execute(text("DROP TABLE gallery_choices"))
    logger.info("ensure_base_schema: moved the selections of galleries")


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


def _give_requests_a_chat(conn: Connection) -> None:
    """Earlier versions had one chat for each account. Its requests stay together, as
    the first chat of the account."""
    from .services.agent_chats import title_of

    turns = Base.metadata.tables["agent_turns"]
    chats = Base.metadata.tables["agent_chats"]
    rows = conn.execute(
        select(turns.c.user_id, turns.c.request, turns.c.created_at)
        .where(turns.c.chat_id.is_(None))
        .order_by(turns.c.created_at)
    ).all()
    first: dict = {}
    last: dict = {}
    for user_id, request, asked_at in rows:
        first.setdefault(user_id, (request, asked_at))
        last[user_id] = asked_at
    for user_id, (request, asked_at) in first.items():
        chat_id = uuid4()
        conn.execute(
            chats.insert().values(
                id=chat_id,
                user_id=user_id,
                title=title_of(request),
                created_at=asked_at,
                updated_at=last[user_id],
            )
        )
        conn.execute(
            turns.update()
            .where(turns.c.user_id == user_id, turns.c.chat_id.is_(None))
            .values(chat_id=chat_id)
        )
    if first:
        logger.info("ensure_base_schema: %s chats from earlier versions", len(first))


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


def _measure_new_indexes(conn: Connection) -> bool:
    """Complete the statistics that `services/statistics.py` gathered earlier.

    SQLite believes that an index without them finds a few rows, prefers it to all
    others, and so reads the photos of an account one by one. Returns whether there
    were new ones.
    """
    if conn.dialect.name != "sqlite" or not inspect(conn).has_table("sqlite_stat1"):
        return False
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
    return bool(names)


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
        await conn.run_sync(_give_requests_a_chat)
        await conn.run_sync(_move_gallery_choices)
        await conn.run_sync(_allow_exports_without_project)
        await conn.run_sync(_add_missing_indexes)
        # After the indexes, which make this fast.
        if await conn.run_sync(photo_date_triggers.create_missing):
            await conn.run_sync(photo_date_triggers.fill)
        await conn.run_sync(photo_word_triggers.create_missing)
        await conn.run_sync(library_triggers.create_missing)
        measured = await conn.run_sync(_measure_new_indexes)
        await conn.run_sync(_repair_references)
    if measured:
        # New indexes of a large library are hundreds of megabytes in the log. Until
        # SQLite has moved them into the database, lists take a third longer.
        async with engine.connect() as conn:
            await conn.exec_driver_sql("PRAGMA wal_checkpoint(TRUNCATE)")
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
