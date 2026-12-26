"""Photos by their stars: which ones, and how SQLite finds them."""

import random
import uuid
from datetime import datetime, timedelta

import pytest
from sqlalchemy import and_, event, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from backend.app import models
from backend.app.services import photo_suggestions, search_conditions

from test_photo_date import _photo, database  # noqa: F401

START = datetime(2024, 1, 1)


@pytest.fixture(autouse=True)
def _replaced_first(app):
    """The routers may only be imported after `app` has replaced what they use."""


async def _library(db, email: str, photos: int, seed: int) -> dict[uuid.UUID, dict]:
    """Photos in no, one or several projects, with stars of the user and of the AI."""
    chance, user = random.Random(seed), uuid.uuid4()
    db.add(models.User(id=user, email=email, password_hash="-"))
    await db.flush()
    projects = [uuid.uuid4() for _ in range(3)]
    db.add_all(models.Project(id=p, user_id=user, title=email) for p in projects)
    await db.flush()
    known = {}
    for number in range(photos):
        photo = _photo(user, f"{number}.jpg", START + timedelta(days=number))
        score = chance.choice([None, 20, 45, 60, 75, 90])
        db.add(photo)
        await db.flush()
        if score is not None:
            db.add(models.PhotoAnalysis(asset_id=photo.id, user_id=user, score=score))
        links = []
        for place in chance.sample(projects, chance.choice([0, 1, 1, 2, 3])):
            link = models.ProjectAsset(
                id=uuid.uuid4(),
                user_id=user,
                project_id=place,
                asset_id=photo.id,
                added_at=START + timedelta(minutes=chance.randrange(10**6)),
            )
            db.add(link)
            await db.flush()
            state = {"rating": 0, "picked": False, "rejected": False}
            if chance.random() < 0.7:
                state["rating"] = chance.choice([0, 0, 1, 3, 4, 5])
                state[chance.choice(["picked", "rejected"])] = chance.random() < 0.2
                db.add(models.MetadataState(link_id=link.id, **state))
            links.append({"at": link.added_at, "project": place, **state})
        known[photo.id] = {"score": score, "links": links, "user": user}
    await db.commit()
    return known


def _expected(known: dict[uuid.UUID, dict], minimum: int) -> set[uuid.UUID]:
    """The rule in plain Python: own stars in any project, or else the suggestion as
    long as nothing is decided in the project the photo was added to last."""
    found = set()
    for photo, facts in known.items():
        links = sorted(facts["links"], key=lambda link: link["at"])
        last = links[-1] if links else {"rating": 0, "picked": 0, "rejected": 0}
        undecided = not (last["rating"] or last["picked"] or last["rejected"])
        suggested = photo_suggestions.stars(facts["score"]) if facts["score"] else 0
        if any(link["rating"] >= minimum for link in links) or (
            undecided and suggested >= minimum
        ):
            found.add(photo)
    return found


@pytest.mark.asyncio
async def test_finds_the_right_photos(database, monkeypatch):  # noqa: F811
    from backend.app.routers.hub import _matching_photos

    monkeypatch.setattr("backend.app.db.engine", database)
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        first = await _library(db, "one@example.com", 150, seed=1)
        second = await _library(db, "two@example.com", 60, seed=2)
        for known in (first, second):
            user = next(iter(known.values()))["user"]
            for minimum in (1, 3, 4, 5):
                filters = {"ratings": [minimum]}
                library = await _matching_photos(db, user, filters, None, True)
                expected = _expected(known, minimum)
                assert expected and set(await db.scalars(library)) == expected
                asked = select(models.Asset.id).where(
                    search_conditions._has_stars(user, minimum)
                )
                assert set(await db.scalars(asked)) == expected
                # Without those that only have a suggestion.
                filters["ratedBy"] = "user"
                own = await _matching_photos(db, user, filters, None, True)
                assert set(await db.scalars(own)) == {
                    photo
                    for photo in expected
                    if any(p["rating"] >= minimum for p in known[photo]["links"])
                }


@pytest.mark.asyncio
async def test_sqlite_looks_up_the_links_of_one_photo(
    database, monkeypatch  # noqa: F811
):
    """Also without statistics. By the account, it would read all links for each photo."""
    from backend.app.routers.hub import _matching_photos

    if database.dialect.name != "sqlite":
        pytest.skip("the plan of SQLite")
    monkeypatch.setattr("backend.app.db.engine", database)
    # Of two indexes that seem equally good, SQLite takes the one that was made last. In
    # a library from before 0.50.0 this is the one of the account, elsewhere it is chance.
    async with database.begin() as conn:
        for table in ("project_assets", "photo_analyses"):
            for index in models.Base.metadata.tables[table].indexes:
                if next(iter(index.columns)).name == "user_id":
                    await conn.run_sync(index.drop)
                    await conn.run_sync(index.create)
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        known = await _library(db, "one@example.com", 5, seed=3)
        user = next(iter(known.values()))["user"]
        library = await _matching_photos(db, user, {"ratings": [4]}, None, True)
        asked = select(models.Asset.id).where(
            and_(
                models.Asset.user_id == user,
                search_conditions._has_stars(user, 4),
            )
        )
        connection = await db.connection()
        seen = []

        @event.listens_for(database.sync_engine, "before_cursor_execute")
        def _note(_conn, _cursor, statement, parameters, _context, _many):
            if statement.startswith("SELECT"):
                seen.append((statement, parameters))

        for query in (library, asked):
            seen.clear()
            await db.execute(query)
            [(statement, parameters)] = seen
            plan = [
                row[3]
                for row in await connection.exec_driver_sql(
                    f"EXPLAIN QUERY PLAN {statement}", parameters
                )
            ]
            [later] = [step for step in plan if "project_assets_1" in step]
            assert "ix_project_assets_asset_id (asset_id=?)" in later, plan
