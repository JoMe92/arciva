"""The date by which projects are sorted, and how SQLite finds their photos."""

import json
import os
import uuid
from datetime import datetime

import pytest
import pytest_asyncio
from sqlalchemy import event, inspect, select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from backend.app import models
from backend.app.db import configure
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import assets as assets_service
from backend.app.services import library
from backend.app.services.photo_index import PHOTO_DATE
from backend.app.services.project_counts import project_page

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
POSTGRESQL = os.environ.get("TEST_POSTGRESQL_URL")
IMPORTED = datetime(2023, 7, 1, 12)
NEW_INDEXES = {
    "ix_assets_dated_source",
    "ix_assets_trashed",
    "ix_project_assets_chosen",
    "ix_metadata_states_picked",
}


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
async def test_the_date_follows_the_photo(database):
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


async def _indexes(engine) -> set[str]:
    sqlite = engine.dialect.name == "sqlite"
    query = (
        "SELECT name FROM sqlite_master WHERE type = 'index'"
        if sqlite
        else "SELECT indexname FROM pg_indexes"
    )
    async with engine.connect() as conn:
        return set(await conn.scalars(text(query)))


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
        await conn.execute(text("DROP INDEX IF EXISTS ix_assets_row_source"))
        for name in NEW_INDEXES:
            await conn.execute(text(f"DROP INDEX {name}"))
        await conn.execute(
            text("CREATE INDEX ix_assets_shown ON assets (id, status, trashed_at)")
        )
        await conn.execute(text("ALTER TABLE project_assets DROP COLUMN photo_date"))

    # API and worker both do this, one after the other.
    await ensure_base_schema(database)
    await ensure_base_schema(database)

    indexes = await _indexes(database)
    assert indexes >= NEW_INDEXES and "ix_assets_shown" not in indexes
    async with Session() as db:
        links = (await db.scalars(select(models.ProjectAsset))).all()
        assert len(links) == count and all(link.photo_date for link in links)
        assert await _names(db, user, project, "newest") == ["2", "1", "0"]
        await db.execute(update(models.Asset).values(taken_at=datetime(2001, 6, 1)))
        await db.commit()
        db.expire_all()
        links = await db.scalars(select(models.ProjectAsset))
        assert {link.photo_date.year for link in links} == {2001}


async def _plans(engine, action) -> list[tuple[str, str]]:
    """The queries of ``action`` and how SQLite answers them."""
    seen: list[tuple[str, tuple]] = []

    def _note(_conn, _cursor, statement, parameters, _context, _many):
        if statement.startswith("SELECT"):
            seen.append((statement, parameters))

    event.listen(engine.sync_engine, "before_cursor_execute", _note)
    try:
        async with async_sessionmaker(engine)() as db:
            await action(db)
    finally:
        event.remove(engine.sync_engine, "before_cursor_execute", _note)
    plans = []
    async with engine.connect() as conn:
        for statement, parameters in seen:
            rows = await conn.exec_driver_sql(
                f"EXPLAIN QUERY PLAN {statement}", parameters
            )
            plans.append((statement, "\n".join(row[3] for row in rows)))
    return plans


@pytest.mark.asyncio
async def test_first_names_skip_hidden_photos_before_limiting(database) -> None:
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "one@example.com", photos=6)
        other, _ = await _account(db, "two@example.com")
        rows = (
            await db.execute(
                select(models.Asset, models.ProjectAsset)
                .join(
                    models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id
                )
                .where(models.ProjectAsset.project_id == project)
                .order_by(models.Asset.original_filename)
            )
        ).all()
        rows[0].Asset.trashed_at = IMPORTED
        rows[1].ProjectAsset.removed_at = IMPORTED
        db.add(
            models.Upload(
                asset_id=rows[2].Asset.id, duplicate_id=rows[3].Asset.id, token_hash="-"
            )
        )
        # Two names tie at the page boundary. Their IDs decide which comes first.
        rows[5].Asset.original_filename = "4.JPG"
        db.add(models.MetadataState(link_id=rows[3].ProjectAsset.id, rating=4))
        await db.commit()

        async def names(
            owner: uuid.UUID,
            limit: int | None = None,
            asset_ids: list[uuid.UUID] | None = None,
        ) -> list[dict]:
            return json.loads(
                await assets_service.photo_list_json(
                    db,
                    project,
                    user_id=owner,
                    sort="name",
                    limit=limit,
                    asset_ids=asset_ids,
                )
            )

        whole = await names(user)
        assert len(whole) == 3 and whole[0]["rating"] == 4
        assert await names(user, limit=2) == whole[:2]
        assert await names(other, limit=2) == []
        last = uuid.UUID(whole[-1]["id"])
        assert await names(user, limit=1, asset_ids=[last]) == whole[-1:]


@pytest.mark.asyncio
async def test_sqlite_reads_no_rows_of_photos(database):
    """Also without statistics, which a new library does not have."""
    if database.dialect.name != "sqlite":
        pytest.skip("PostgreSQL keeps large values out of the rows")

    async def plan(**options) -> str:
        plans = await _plans(
            database,
            lambda db: assets_service.photo_list_json(
                db, project, user_id=user, **options
            ),
        )
        return next(plan for query, plan in plans if "FROM project_assets" in query)

    async with async_sessionmaker(database)() as db:
        user, project = await _account(db, "one@example.com")
    whole = await plan(sort="newest")
    assert "project_assets USING COVERING INDEX ix_project_assets_listed" in whole
    assert "assets USING COVERING INDEX ix_assets_row_source (id=?)" in whole
    # By name only the chosen page should look up pairs and edit states.
    named = await plan(sort="name", limit=200)
    assert "ix_project_assets_listed (project_id=? AND asset_id=?" in named
    for sort in ("newest", "oldest"):
        first = await plan(sort=sort, limit=200)
        assert "project_assets USING INDEX ix_project_assets_dated" in first
        assert "assets USING COVERING INDEX ix_assets_row_source (id=?)" in first
        # Only photos of the same second are sorted, not the whole project.
        assert "TEMP B-TREE FOR ORDER BY" not in first


@pytest.mark.asyncio
async def test_covers_and_trash_read_only_their_photos(app, database):
    # `app` replaces the login before it loads the routers, which then keep it.
    from backend.app.routers import projects, trash

    if database.dialect.name != "sqlite":
        pytest.skip("Only SQLite needs help to choose an index")
    found: dict[str, dict] = {}

    async def covers(db) -> None:
        found["covers"] = await projects.load_preview_map(
            db, [project, other_project], user_id=user
        )

    async def cards(db) -> None:
        account = await db.get(models.User, user)
        found["cards"] = await projects.list_projects(db=db, current_user=account)

    async def trashed(db) -> None:
        account = await db.get(models.User, user)
        page = await trash.list_trash(cursor=0, limit=100, db=db, user=account)
        found["trash"] = [photo.original_filename for photo in page.assets]

    async with async_sessionmaker(database)() as db:
        user, project = await _account(db, "one@example.com", photos=5)
        other_user, other_project = await _account(db, "two@example.com", photos=5)
        for account in (user, other_user):
            links = (
                await db.scalars(
                    select(models.ProjectAsset)
                    .join(models.Asset)
                    .where(models.ProjectAsset.user_id == account)
                    .order_by(models.Asset.original_filename)
                )
            ).all()
            links[1].is_preview, links[1].preview_order = True, 0
            db.add(models.MetadataState(link_id=links[2].id, picked=True))
            (await db.get(models.Asset, links[0].asset_id)).trashed_at = IMPORTED
            if account == user:
                expected = [links[1].asset_id, links[2].asset_id]
        await db.commit()

    plans = await _plans(database, covers)
    assert [image.asset_id for image in found["covers"][project]][:2] == expected
    assert not found["covers"].get(other_project)
    used = "\n".join(plan for _, plan in plans)
    assert "project_assets USING INDEX ix_project_assets_chosen" in used
    assert "asset_metadata_states USING INDEX ix_metadata_states_picked" in used

    # The overview ranks only picks. For the other projects it should
    # read at most the newest eligible additions, using the existing order.
    async with async_sessionmaker(database)() as db:
        await db.execute(
            update(models.ProjectAsset)
            .where(models.ProjectAsset.user_id == user)
            .values(is_preview=False)
        )
        await db.commit()
    plans = await _plans(database, cards)
    [card] = found["cards"]
    assert card.id == project and card.preview_images[0].asset_id == expected[1]
    used = "\n".join(plan for _, plan in plans)
    assert "asset_metadata_states USING INDEX ix_metadata_states_picked" in used
    assert "project_assets USING INDEX ix_project_assets_shown" in used
    assert "TEMP B-TREE FOR GROUP BY" not in used

    async def page(db) -> None:
        await db.execute(project_page(user, None, 0, 20))

    [(_, used)] = await _plans(database, page)
    assert "COVERING INDEX ix_project_assets_shown" in used
    assert "SCAN project_assets" not in used
    assert "TEMP B-TREE FOR GROUP BY" not in used

    plans = await _plans(database, trashed)
    assert found["trash"] == ["0.jpg"]
    lists = [plan for query, plan in plans if "trashed_at IS NOT NULL" in query]
    assert len(lists) == 2 and all("ix_assets_trashed" in plan for plan in lists)


@pytest.mark.asyncio
async def test_new_indexes_get_statistics_if_the_others_have_them(database):
    """SQLite otherwise prefers them to all others, however many photos they find."""
    if database.dialect.name != "sqlite":
        pytest.skip("PostgreSQL gathers its own statistics")

    async def measured() -> set[str]:
        async with database.connect() as conn:
            return set(await conn.scalars(text("SELECT idx FROM sqlite_stat1")))

    async with async_sessionmaker(database)() as db:
        await _account(db, "one@example.com")
    async with database.begin() as conn:
        await conn.execute(text("DROP INDEX ix_assets_dated_source"))
    # A new library has no statistics, and does not get some of a few photos.
    await ensure_base_schema(database)
    async with database.connect() as conn:
        assert not await conn.run_sync(
            lambda sync: inspect(sync).has_table("sqlite_stat1")
        )

    async with database.begin() as conn:
        await conn.execute(text("DROP INDEX ix_assets_dated_source"))
        await conn.execute(text('ANALYZE "ix_assets_listed_source"'))
    assert await measured() == {"ix_assets_listed_source"}
    await ensure_base_schema(database)
    names = await measured()
    # Not the one of the trash: some versions of SQLite note nothing for empty indexes.
    assert {"ix_assets_dated_source", "ix_assets_row_source"} <= names
    assert not any("project_assets" in name for name in names)


@pytest.mark.asyncio
async def test_a_copy_without_triggers_gets_its_dates(tmp_path):
    """SQLite counts times differently in a backup from PostgreSQL."""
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


@pytest.mark.asyncio
async def test_poll_starts_at_the_change_indexes(database):
    """Idle polls should not build a list of the entire project."""
    if database.dialect.name != "sqlite":
        pytest.skip("SQLite query plan")

    async def poll(db):
        await library.find_changes(
            db, user_id=USER, project_id=uuid.uuid4(), since=IMPORTED
        )

    queries = await _plans(database, poll)
    assert len(queries) == 2  # IDs, then both counts in one trip
    _, plan = queries[0]
    assert "ix_assets_changed" in plan, plan
    assert "ix_project_assets_changed" in plan, plan
    assert "LIST SUBQUERY" not in plan, plan
    assert "UNION USING TEMP B-TREE" not in plan, plan
