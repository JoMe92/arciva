from __future__ import annotations

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.ext.asyncio import create_async_engine

from backend.app.schema_utils import ensure_base_schema


@pytest.mark.asyncio
async def test_archive_and_tags_are_stored(client):
    created = await client.post(
        "/v1/projects", json={"title": "Trip", "tags": [" sea ", "sea", ""]}
    )
    project = created.json()
    assert (project["tags"], project["archived"]) == (["sea"], False)
    url = f"/v1/projects/{project['id']}"

    await client.patch(url, json={"archived": True, "tags": ["sun", "sea"]})
    listed = (await client.get("/v1/projects")).json()
    stored = next(item for item in listed if item["id"] == project["id"])
    assert (stored["tags"], stored["archived"]) == (["sun", "sea"], True)

    # Other changes leave both untouched.
    await client.patch(url, json={"title": "Sea trip"})
    stored = (await client.get(url)).json()
    assert (stored["title"], stored["archived"]) == ("Sea trip", True)
    assert stored["tags"] == ["sun", "sea"]

    restored = await client.patch(url, json={"archived": False, "tags": []})
    assert (restored.json()["archived"], restored.json()["tags"]) == (False, [])


@pytest.mark.asyncio
async def test_existing_databases_get_the_new_columns(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'old.db'}")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            for column in ("tags", "archived_at"):
                await conn.execute(text(f"ALTER TABLE projects DROP COLUMN {column}"))
        for _ in range(2):
            await ensure_base_schema(engine)
        async with engine.connect() as conn:
            columns = await conn.run_sync(
                lambda sync: {c["name"] for c in inspect(sync).get_columns("projects")}
            )
        assert {"tags", "archived_at"} <= columns
    finally:
        await engine.dispose()
