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
    engines = [create_async_engine(url) for _ in range(4)]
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
