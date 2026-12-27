import asyncio

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from backend.app.schema_utils import ensure_base_schema


@pytest.mark.asyncio
async def test_ensure_base_schema_creates_tables(tmp_path):
    db_path = tmp_path / "db" / "app.db"
    db_path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_async_engine(f"sqlite+aiosqlite:///{db_path}")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            result = await conn.execute(
                text(
                    "SELECT name FROM sqlite_master "
                    "WHERE type='table' AND name='projects'"
                )
            )
            assert result.first() is not None
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_processes_can_update_the_schema_at_the_same_time(tmp_path):
    """API and worker start independently on a database of an earlier version."""
    url = f"sqlite+aiosqlite:///{tmp_path / 'app.db'}"
    # They wait for each other. The 5 s of SQLite are too short on a busy computer.
    engines = [create_async_engine(url, connect_args={"timeout": 60}) for _ in range(4)]
    try:
        await ensure_base_schema(engines[0])
        async with engines[0].begin() as conn:
            for name in ("tags", "archived_at"):
                await conn.execute(text(f"ALTER TABLE projects DROP COLUMN {name}"))
            await conn.execute(text("DROP INDEX ix_project_assets_asset_id"))

        await asyncio.gather(*(ensure_base_schema(engine) for engine in engines))

        async with engines[0].connect() as conn:
            rows = await conn.execute(text("PRAGMA table_info('projects')"))
            names = [row[1] for row in rows]
            indexes = await conn.execute(text("PRAGMA index_list('project_assets')"))
            assert "ix_project_assets_asset_id" in [row[1] for row in indexes]
        assert names.count("tags") == names.count("archived_at") == 1
    finally:
        for engine in engines:
            await engine.dispose()


@pytest.mark.asyncio
async def test_first_account_of_an_earlier_version_becomes_the_owner(tmp_path):
    from backend.app.schema_utils import ADDED_COLUMNS

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            await conn.execute(text("DROP INDEX ix_users_originals_folder"))
            for name in ADDED_COLUMNS["users"]:
                await conn.execute(text(f"ALTER TABLE users DROP COLUMN {name}"))
            await conn.execute(
                text(
                    "INSERT INTO users (id, email, password_hash, created_at) VALUES "
                    "('b', 'second@example.com', 'x', '2026-02-01 00:00:00'), "
                    "('c', 'first@example.com', 'x', '2026-01-01 00:00:00')"
                )
            )
        await ensure_base_schema(engine)
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            rows = await conn.execute(text("SELECT email, is_owner FROM users"))
            assert dict(map(tuple, rows)) == {
                "first@example.com": 1,
                "second@example.com": 0,
            }
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_accounts_that_worked_with_film_keep_its_tools(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    negative = '{"quick_fix": {"film": {"kind": "color"}}}'
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            for table, names in (
                ("users", ["analog_tools"]),
                # Came with the same update.
                ("assets", ["film"]),
            ):
                for name in names:
                    await conn.execute(text(f"ALTER TABLE {table} DROP COLUMN {name}"))
            for user, edits in (
                ("developed", negative),
                ("digital", '{"quick_fix": {"exposure": {"contrast": 1.2}}}'),
            ):
                for statement in (
                    "INSERT INTO users (id, email, password_hash) "
                    "VALUES (:user, :user, 'x')",
                    "INSERT INTO projects (id, user_id, title) "
                    "VALUES (:user, :user, 'Roll')",
                    "INSERT INTO project_assets "
                    "(link_id, project_id, asset_id, user_id, is_preview) "
                    "VALUES (:user, :user, :user, :user, 0)",
                    "INSERT INTO asset_metadata_states "
                    "(id, link_id, rating, color_label, picked, rejected, edits) "
                    "VALUES (:user, :user, 0, 'None', 0, 0, :edits)",
                ):
                    values = {"user": user}
                    if ":edits" in statement:
                        values["edits"] = edits
                    await conn.execute(text(statement), values)
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            rows = await conn.execute(text("SELECT id, analog_tools FROM users"))
            assert dict(map(tuple, rows)) == {"developed": 1, "digital": 0}
            # Choosing otherwise lasts, also after the next start.
            await conn.execute(text("UPDATE users SET analog_tools = 0"))
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            rows = await conn.execute(text("SELECT analog_tools FROM users"))
            assert set(rows.scalars()) == {0}
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_columns_of_the_first_versions_are_added(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    columns = {"assets": ["metadata_json"], "project_assets": ["is_preview"]}
    columns["project_assets"].append("preview_order")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            kinds = "SELECT name FROM sqlite_master WHERE type = :kind AND sql NOT NULL"
            for kind in ("trigger", "index"):
                for name in list(await conn.scalars(text(kinds), {"kind": kind})):
                    await conn.execute(text(f"DROP {kind} {name}"))
            for table, names in columns.items():
                for name in names:
                    await conn.execute(text(f"ALTER TABLE {table} DROP COLUMN {name}"))
            await conn.execute(
                text(
                    "INSERT INTO project_assets (link_id, project_id, asset_id, user_id) "
                    "VALUES ('a', 'b', 'c', 'd')"
                )
            )
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            values = "SELECT is_preview, preview_order FROM project_assets"
            assert (await conn.execute(text(values))).all() == [(0, None)]
            assert not (
                await conn.execute(text("SELECT metadata_json FROM assets"))
            ).all()
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_links_of_an_earlier_version_are_encrypted_and_still_work(tmp_path):
    from backend.app.services import sealed

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    columns = "id, user_id, title, token, downloads, total, photos"
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            await conn.execute(text("ALTER TABLE galleries DROP COLUMN sealed_token"))
            await conn.execute(
                text(
                    "INSERT INTO users (id, email, password_hash) "
                    "VALUES ('u', 'me@example.com', 'x')"
                )
            )
            await conn.execute(
                text(
                    f"INSERT INTO galleries ({columns}) VALUES "
                    "('a', 'u', 'Trip', 'the-secret-link', 0, 0, '[]')"
                )
            )
        await ensure_base_schema(engine)
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            row = (await conn.execute(text("SELECT * FROM galleries"))).mappings().one()
        assert "the-secret-link" not in str(dict(row))
        assert row["token"] == sealed.fingerprint("the-secret-link")
        assert sealed.unseal(row["sealed_token"]) == "the-secret-link"
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_selections_of_an_earlier_version_are_no_news(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    columns = "id, user_id, title, token, downloads, total, photos, selection_sent_at"
    seen = text("SELECT selection_seen_at FROM galleries ORDER BY id")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            await conn.execute(
                text("ALTER TABLE galleries DROP COLUMN selection_seen_at")
            )
            await conn.execute(
                text(
                    "INSERT INTO users (id, email, password_hash) "
                    "VALUES ('u', 'me@example.com', 'x')"
                )
            )
            await conn.execute(
                text(
                    f"INSERT INTO galleries ({columns}) VALUES "
                    "('a', 'u', 'Trip', 'one', 0, 0, '[]', '2026-10-01 10:00:00'), "
                    "('b', 'u', 'Party', 'two', 0, 0, '[]', NULL)"
                )
            )
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            assert list(await conn.scalars(seen)) == ["2026-10-01 10:00:00", None]
            # Those that arrive from now on stay new.
            await conn.execute(text("UPDATE galleries SET selection_seen_at = NULL"))
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            assert list(await conn.scalars(seen)) == [None, None]
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_answers_of_an_earlier_version_get_what_large_orders_need(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            await conn.execute(text("DROP TABLE agent_order_photos"))
            await conn.execute(text("DROP TABLE agent_orders"))
            await conn.execute(text("ALTER TABLE agent_turns DROP COLUMN memory"))
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            for name in ("agent_orders", "agent_order_photos"):
                assert await conn.scalar(text(f"SELECT count(*) FROM {name}")) == 0
            columns = await conn.execute(text("PRAGMA table_info('agent_turns')"))
            assert "memory" in [row[1] for row in columns]
    finally:
        await engine.dispose()


def test_sealed_secrets_need_the_same_key(monkeypatch):
    from types import SimpleNamespace

    from backend.app.services import sealed

    box = sealed.seal("secret")
    assert "secret" not in box and sealed.unseal(box) == "secret"
    other = SimpleNamespace(secret_key="another key")
    monkeypatch.setattr(sealed, "get_settings", lambda: other)
    assert sealed.unseal(box) is None
    assert sealed.unseal(None) is None


@pytest.mark.asyncio
async def test_lists_of_an_earlier_version_learn_about_phones(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    columns = ("source", "kind", "kind_by", "keep", "edits_pending", "placeholder")
    replaced = ("listed", "search", "row", "dated", "camera", "lens", "places")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            for name in replaced:
                await conn.execute(text(f"DROP INDEX ix_assets_{name}_source"))
                await conn.execute(
                    text(f"CREATE INDEX ix_assets_{name} ON assets (id)")
                )
            for name in columns:
                await conn.execute(text(f"ALTER TABLE assets DROP COLUMN {name}"))
            await conn.execute(text("ALTER TABLE photo_analyses DROP COLUMN discard"))

        # API and worker both do this, one after the other.
        await ensure_base_schema(engine)
        await ensure_base_schema(engine)

        async with engine.connect() as conn:
            rows = await conn.execute(text("PRAGMA table_info('assets')"))
            assert {row[1] for row in rows} >= set(columns)
            rows = await conn.execute(text("PRAGMA table_info('photo_analyses')"))
            assert "discard" in {row[1] for row in rows}
            rows = await conn.execute(text("PRAGMA index_list('assets')"))
            indexes = {row[1] for row in rows}
            assert indexes >= {f"ix_assets_{name}_source" for name in replaced}
            assert not indexes & {f"ix_assets_{name}" for name in replaced}
    finally:
        await engine.dispose()
