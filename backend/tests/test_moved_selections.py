"""Selections of an earlier version, which all visitors of a link had together."""

from __future__ import annotations

import os
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from backend.app import models
from backend.app.db import configure
from backend.app.schema_utils import ensure_base_schema

POSTGRESQL = os.environ.get("TEST_POSTGRESQL_URL")
SENT = "2026-10-01 10:00:00"


@pytest_asyncio.fixture(
    params=[
        "sqlite",
        pytest.param(
            "postgresql",
            marks=pytest.mark.skipif(
                not POSTGRESQL, reason="TEST_POSTGRESQL_URL is not set"
            ),
        ),
    ]
)
async def engine(request, tmp_path):
    if request.param == "sqlite":
        engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    else:
        # The fixture and the test have loops of their own, and so need connections.
        engine = create_async_engine(POSTGRESQL, poolclass=NullPool)
        async with engine.begin() as conn:
            await conn.execute(text("DROP SCHEMA public CASCADE"))
            await conn.execute(text("CREATE SCHEMA public"))
    configure(engine)
    await ensure_base_schema(engine)
    yield engine
    await engine.dispose()


async def _of_an_earlier_version(engine, seen: bool = True) -> dict[str, uuid.UUID]:
    """Galleries with a sent selection, an open one, one without, and notes only."""
    user = uuid.uuid4()
    ids = {name: uuid.uuid4() for name in ("sent", "open", "none", "notes", "host")}
    time = "TIMESTAMP" if engine.dialect.name == "sqlite" else "TIMESTAMPTZ"
    id_type = "CHAR(32)" if engine.dialect.name == "sqlite" else "UUID"
    async with engine.begin() as conn:
        for column in ("selection_sent_at", "selection_seen_at"):
            if seen or column != "selection_seen_at":
                await conn.execute(
                    text(f"ALTER TABLE galleries ADD COLUMN {column} {time}")
                )
        await conn.execute(
            text("ALTER TABLE galleries ADD COLUMN selection_message TEXT")
        )
        await conn.execute(
            text(
                f"CREATE TABLE gallery_choices (gallery_id {id_type} REFERENCES "
                "galleries(id) ON DELETE CASCADE, number INTEGER, chosen BOOLEAN "
                "NOT NULL, note TEXT NOT NULL, PRIMARY KEY (gallery_id, number))"
            )
        )
        await conn.execute(
            models.User.__table__.insert().values(
                id=user, email="me@example.com", password_hash="x"
            )
        )
        for name, id_ in ids.items():
            await conn.execute(
                models.Gallery.__table__.insert().values(
                    id=id_,
                    user_id=user,
                    title=name,
                    token=name,
                    password_hash=f"hash of {name}",
                    downloads=False,
                    total=3,
                    photos=[],
                    views=7,
                    selection=name != "none",
                    on_host=name == "host",
                )
            )
        await conn.execute(
            text(
                f"UPDATE galleries SET selection_sent_at = '{SENT}', "
                "selection_message = 'Thanks' WHERE title = 'sent'"
            )
        )
        rows = [
            ("sent", 1, True, ""),
            ("sent", 2, False, "Brighter"),
            ("sent", 3, True, "Both"),
            ("open", 2, True, ""),
            ("open", 3, False, ""),
            ("notes", 1, False, "Only this"),
        ]
        for name, number, chosen, note in rows:
            await conn.execute(
                text(
                    "INSERT INTO gallery_choices SELECT id, :number, :chosen, :note "
                    "FROM galleries WHERE title = :name"
                ),
                {"name": name, "number": number, "chosen": chosen, "note": note},
            )
    return ids


async def _all(engine, sql: str) -> list[tuple]:
    async with engine.connect() as conn:
        return [tuple(row) for row in await conn.execute(text(sql))]


@pytest.mark.asyncio
async def test_selections_notes_and_views_are_kept(engine):
    await _of_an_earlier_version(engine)
    # The second time, there is nothing left to do.
    await ensure_base_schema(engine)
    await ensure_base_schema(engine)
    visitors = await _all(
        engine,
        "SELECT title, name, secret, v.message, CAST(sent_at AS TEXT) "
        "FROM gallery_visitors v JOIN galleries g ON g.id = gallery_id ORDER BY title",
    )
    assert [row[:4] for row in visitors] == [
        ("notes", "", None, ""),
        ("open", "", None, ""),
        ("sent", "", None, "Thanks"),
    ]
    assert [bool(row[4]) for row in visitors] == [False, False, True]
    assert visitors[2][4].startswith(SENT)
    assert await _all(
        engine,
        "SELECT title, number, m.stars FROM gallery_marks m "
        "JOIN gallery_visitors v ON v.id = visitor_id "
        "JOIN galleries g ON g.id = gallery_id WHERE chosen ORDER BY title, number",
    ) == [("open", 2, 0), ("sent", 1, 0), ("sent", 3, 0)]
    assert await _all(
        engine,
        "SELECT title, c.number, c.text FROM gallery_comments c "
        "JOIN gallery_visitors v ON v.id = visitor_id "
        "JOIN galleries g ON g.id = c.gallery_id WHERE NOT done "
        "ORDER BY title, c.number",
    ) == [
        ("notes", 1, "Only this"),
        ("sent", 2, "Brighter"),
        ("sent", 3, "Both"),
    ]
    galleries = await _all(
        engine,
        "SELECT title, token, password_hash, views, comments_allowed, feedback_new "
        "FROM galleries ORDER BY title",
    )
    assert [(*row[:4], bool(row[4]), bool(row[5])) for row in galleries] == [
        ("host", "host", "hash of host", 7, False, False),
        ("none", "none", "hash of none", 7, False, False),
        ("notes", "notes", "hash of notes", 7, True, False),
        ("open", "open", "hash of open", 7, True, False),
        ("sent", "sent", "hash of sent", 7, True, True),
    ]


@pytest.mark.asyncio
async def test_what_was_sent_before_it_could_be_new_is_no_news(engine):
    await _of_an_earlier_version(engine, seen=False)
    await ensure_base_schema(engine)
    news = await _all(engine, "SELECT title FROM galleries WHERE feedback_new")
    assert news == []
