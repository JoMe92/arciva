"""The date by which projects are sorted, and how SQLite finds their photos."""

import os
import uuid
from datetime import datetime

import pytest
import pytest_asyncio
from sqlalchemy import event, select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from backend.app import models
from backend.app.db import configure_sqlite
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import assets as assets_service
from backend.app.services.photo_index import PHOTO_DATE

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
POSTGRESQL = os.environ.get("TEST_POSTGRESQL_URL")
IMPORTED = datetime(2023, 7, 1, 12)


def _photo(user: uuid.UUID, name: str, taken: datetime | None) -> models.Asset:
    return models.Asset(
        id=uuid.uuid4(),
        user_id=user,
        original_filename=name,
        mime="image/jpeg",
        size_bytes=1,
        format="JPEG",
        status=models.AssetStatus.READY,
        taken_at=taken,
        created_at=IMPORTED,
    )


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
async def database(request, tmp_path):
    """An empty database of its own, as a start of the server makes it."""
    if request.param == "sqlite":
        engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'own.db'}")
        configure_sqlite(engine)
    else:
        # The fixture and the test have loops of their own, and so need connections.
        engine = create_async_engine(POSTGRESQL, poolclass=NullPool)
        async with engine.begin() as conn:
            await conn.execute(text("DROP SCHEMA public CASCADE"))
            await conn.execute(text("CREATE SCHEMA public"))
    await ensure_base_schema(engine)
    yield engine
    await engine.dispose()


async def _account(db, email: str, photos: int = 3) -> tuple[uuid.UUID, uuid.UUID]:
    """An account with a project. The last photo has no capture date."""
    user, project = uuid.uuid4(), uuid.uuid4()
    db.add(models.User(id=user, email=email, password_hash="-"))
    await db.flush()
    db.add(models.Project(id=project, user_id=user, title=email))
    await db.flush()
    for number in range(photos):
        last = number == photos - 1
        photo = _photo(
            user,
            f"{number}.jpg",
            None if last else datetime(2020 + number, 1, 1),
        )
        db.add(photo)
        await db.flush()
        db.add(models.ProjectAsset(user_id=user, project_id=project, asset_id=photo.id))
    await db.commit()
    return user, project


async def _wrong_dates(db) -> list:
    """Links whose stored date is not that of their photo."""
    rows = await db.execute(
        select(models.ProjectAsset.photo_date, PHOTO_DATE)
        .join(models.Asset, models.Asset.id == models.ProjectAsset.asset_id)
        .execution_options(include_deleted=True)
    )
    return [row for row in rows.all() if row[0] is None or row[0] != row[1]]


async def _names(db, user: uuid.UUID, project: uuid.UUID, sort: str) -> list[str]:
    items = await assets_service.load_asset_items(db, project, user_id=user, sort=sort)
    ids = await assets_service.photo_ids_in_order(db, project, user_id=user, sort=sort)
    assert ids == [item.id for item in items]
    return [item.original_filename[0] for item in items]


@pytest.mark.asyncio
async def test_the_date_follows_the_photo(database, monkeypatch):
    if database.dialect.name == "postgresql":
        # The expression is chosen for the database of the application.
        monkeypatch.setitem(
            globals(),
            "PHOTO_DATE",
            text("coalesce(assets.taken_at, assets.created_at)"),
        )
    Session = async_sessionmaker(database, expire_on_commit=False)
    async with Session() as db:
        user, project = await _account(db, "one@example.com")
        other_user, other_project = await _account(db, "two@example.com")
        assert await _names(db, user, project, "newest") == ["2", "1", "0"]
        assert await _names(db, user, project, "oldest") == ["0", "1", "2"]

        # The user corrects a date, in one statement for many photos.
        own = models.Asset.user_id == user
        await db.execute(
            update(models.Asset)
            .where(own, models.Asset.original_filename == "0.jpg")
            .values(taken_at=datetime(2030, 1, 1))
        )
        await db.commit()
        assert await _names(db, user, project, "newest") == ["0", "2", "1"]

        # The import finds a date, and somebody takes one away.
        photos = {
            p.original_filename: p
            for p in await db.scalars(select(models.Asset).where(own))
        }
        photos["2.jpg"].taken_at = datetime(2031, 1, 1)
        photos["1.jpg"].taken_at = None
        await db.commit()
        assert await _names(db, user, project, "newest") == ["2", "0", "1"]

        # A photo in a second project, and a duplicate that takes over a link.
        second = models.Project(id=uuid.uuid4(), user_id=user, title="Second")
        db.add(second)
        await db.flush()
        link = models.ProjectAsset(
            user_id=user, project_id=second.id, asset_id=photos["0.jpg"].id
        )
        db.add(link)
        await db.commit()
        assert not await _wrong_dates(db)
        link.asset_id = photos["1.jpg"].id
        await db.commit()
        assert not await _wrong_dates(db)

        # Nothing of this concerns the other account, or shows it photos.
        assert await _names(db, other_user, other_project, "newest") == ["2", "1", "0"]
        assert await _names(db, other_user, project, "newest") == []


@pytest.mark.asyncio
async def test_an_earlier_database_gets_its_dates(database):
    Session = async_sessionmaker(database, expire_on_commit=False)
    async with Session() as db:
        user, project = await _account(db, "one@example.com")
        count = len((await db.scalars(select(models.ProjectAsset))).all())
    sqlite = database.dialect.name == "sqlite"
    on = (lambda table: "") if sqlite else (lambda table: f" ON {table}")
    async with database.begin() as conn:
        triggers = (
            {
                "project_assets_photo_date_insert": "",
                "project_assets_photo_date_update": "",
                "assets_photo_date": "",
            }
            if sqlite
            else {
                "project_assets_photo_date": "project_assets",
                "assets_photo_date": "assets",
            }
        )
        for name, table in triggers.items():
            await conn.execute(text(f"DROP TRIGGER {name}{on(table)}"))
        await conn.execute(text("DROP INDEX ix_project_assets_dated"))
        await conn.execute(text("DROP INDEX IF EXISTS ix_project_assets_listed"))
        await conn.execute(text("DROP INDEX IF EXISTS ix_assets_row"))
        await conn.execute(text("ALTER TABLE project_assets DROP COLUMN photo_date"))

    # API and worker both do this, one after the other.
    await ensure_base_schema(database)
    await ensure_base_schema(database)

    async with Session() as db:
        links = (await db.scalars(select(models.ProjectAsset))).all()
        assert len(links) == count and all(link.photo_date for link in links)
        assert await _names(db, user, project, "newest") == ["2", "1", "0"]
        await db.execute(update(models.Asset).values(taken_at=datetime(2001, 6, 1)))
        await db.commit()
        db.expire_all()
        links = await db.scalars(select(models.ProjectAsset))
        assert {link.photo_date.year for link in links} == {2001}


@pytest.mark.asyncio
async def test_sqlite_reads_no_rows_of_photos(database):
    """Also without statistics, which a new library does not have."""
    if database.dialect.name != "sqlite":
        pytest.skip("PostgreSQL keeps large values out of the rows")
    seen: list[tuple[str, tuple]] = []

    @event.listens_for(database.sync_engine, "before_cursor_execute")
    def _note(_conn, _cursor, statement, parameters, _context, _many):
        seen.append((statement, parameters))

    async def plan(**options) -> str:
        seen.clear()
        async with async_sessionmaker(database)() as db:
            await assets_service.photo_list_json(db, project, user_id=user, **options)
        statement, parameters = next(s for s in seen if "FROM project_assets" in s[0])
        async with database.connect() as conn:
            rows = await conn.exec_driver_sql(
                f"EXPLAIN QUERY PLAN {statement}", parameters
            )
            return "\n".join(row[3] for row in rows)

    async with async_sessionmaker(database)() as db:
        user, project = await _account(db, "one@example.com")
    whole = await plan(sort="newest")
    assert "project_assets USING COVERING INDEX ix_project_assets_listed" in whole
    assert "assets USING COVERING INDEX ix_assets_row (id=?)" in whole
    for sort in ("newest", "oldest"):
        first = await plan(sort=sort, limit=200)
        assert "project_assets USING INDEX ix_project_assets_dated" in first
        assert "assets USING COVERING INDEX ix_assets_row (id=?)" in first
        # Only photos of the same second are sorted, not the whole project.
        assert "TEMP B-TREE FOR ORDER BY" not in first


@pytest.mark.asyncio
async def test_a_copy_without_triggers_gets_its_dates(tmp_path):
    """A backup of PostgreSQL is such a file, with times that SQLite counts otherwise."""
    from backend.app.services import backup_copy

    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'copy.db'}")
    async with engine.begin() as conn:
        await conn.run_sync(backup_copy._create_tables)
    async with async_sessionmaker(engine)() as db:
        await _account(db, "one@example.com")
        await db.execute(
            update(models.ProjectAsset).values(photo_date=datetime(1999, 1, 1))
        )
        await db.commit()
    await engine.dispose()

    await backup_copy.bring_up_to_date(tmp_path / "copy.db")

    async with async_sessionmaker(engine)() as db:
        assert not await _wrong_dates(db)
    await engine.dispose()
