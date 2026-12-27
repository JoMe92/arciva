"""When RAW and JPEG files of a project are matched, and how much that reads."""

import asyncio
import json
import random
import uuid
from datetime import datetime

import pytest
from sqlalchemy import event, insert, literal, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.orm import aliased

from backend.app import models
from backend.app.services import pairing
from backend.app.services.assets import photo_list_json
from backend.app.services.folders import remember_folder
from backend.app.services.trash import set_removed
from backend.app.sql import stem_of
from backend.tests.test_photo_date import _account, _photo, database  # noqa: F401


async def _add(db, user, project, name: str, folder: str | None = None) -> uuid.UUID:
    photo = _photo(user, name, None)
    db.add(photo)
    await db.flush()
    if entry := remember_folder(photo, folder):
        db.add(entry)
    db.add(models.ProjectAsset(user_id=user, project_id=project, asset_id=photo.id))
    await db.commit()
    return photo.id


async def _pairs(db, project) -> set[tuple[uuid.UUID, uuid.UUID]]:
    """The pairs, which both files have to know."""
    rows = await db.execute(
        select(models.ProjectAsset.pair_id, models.ProjectAsset.asset_id).where(
            models.ProjectAsset.project_id == project,
            models.ProjectAsset.pair_id.is_not(None),
        )
    )
    links: dict[uuid.UUID, set[uuid.UUID]] = {}
    for pair_id, asset_id in rows:
        links.setdefault(pair_id, set()).add(asset_id)
    pair = models.ProjectAssetPair
    pairs = {
        pair_id: (jpeg, raw)
        for pair_id, jpeg, raw in await db.execute(
            select(pair.id, pair.jpeg_asset_id, pair.raw_asset_id).where(
                pair.project_id == project
            )
        )
    }
    assert links == {pair_id: set(files) for pair_id, files in pairs.items()}
    return set(pairs.values())


async def _upload(client, project: str, name: str) -> str:
    answer = await client.post(
        f"/v1/projects/{project}/uploads/init",
        json={"filename": name, "size_bytes": 10, "mime": "image/jpeg"},
    )
    assert answer.status_code == 201, answer.text
    return answer.json()["asset_id"]


@pytest.mark.asyncio
@pytest.mark.parametrize("together", [True, False])
async def test_an_upload_finds_its_pair(client, TestSessionLocal, together):
    project = (await client.post("/v1/projects", json={"title": "New"})).json()["id"]
    names = ["IMG_7.CR3", "IMG_7.JPG", "IMG_70.JPG"]
    if together:
        ids = await asyncio.gather(*(_upload(client, project, n) for n in names))
    else:
        ids = [await _upload(client, project, name) for name in names]
    async with TestSessionLocal() as db:
        raw, jpeg, _ = map(uuid.UUID, ids)
        assert await _pairs(db, uuid.UUID(project)) == {(jpeg, raw)}


@pytest.mark.asyncio
async def test_reading_matches_nothing(client, TestSessionLocal, monkeypatch):
    project = (await client.post("/v1/projects", json={"title": "Read"})).json()["id"]
    photo = await _upload(client, project, "IMG_8.JPG")

    async def fail(*_args):
        raise AssertionError("Nothing has changed")

    monkeypatch.setattr(pairing, "_update_pairs", fail)
    url = f"/v1/projects/{project}/assets"
    # As the AI rating does.
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(photo))
        asset.metadata_warnings = "RATED"
        await db.commit()
    for query in ("", "?limit=1", "/changes?since=2020-01-01T00:00:00Z"):
        assert (await client.get(url + query)).status_code == 200
    rating = {"asset_ids": [photo], "rating": 3}
    answer = await client.post(f"{url}/interactions:apply", json=rating)
    assert answer.status_code == 200


@pytest.mark.asyncio
async def test_pairs_follow_every_change(database):  # noqa: F811
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "one@example.com", photos=0)
        other_user, other = await _account(db, "two@example.com", photos=0)
        jpeg = await _add(db, user, project, "img_1.jpg")
        raw = await _add(db, user, project, "IMG_1.CR3")
        # The same name in another account and project.
        theirs = await _add(db, other_user, other, "IMG_1.JPG")
        await pairing.pair_photos(db, [theirs])
        assert not await _pairs(db, project) and not await _pairs(db, other)

        await pairing.pair_photos(db, [raw])
        assert await _pairs(db, project) == {(jpeg, raw)}
        assert not await _pairs(db, other)
        listed = json.loads(
            await photo_list_json(db, project, user_id=user, sort="name")
        )
        assert {item["pair_id"] for item in listed} == {listed[0]["pair_id"]}

        # Somebody else cannot change it.
        await set_removed(
            db, project_id=project, asset_ids=[raw], user_id=other_user, removed=True
        )
        assert await _pairs(db, project) == {(jpeg, raw)}
        for removed, expected in ((True, set()), (False, {(jpeg, raw)})):
            await set_removed(
                db, project_id=project, asset_ids=[raw], user_id=user, removed=removed
            )
            assert await _pairs(db, project) == expected

        renamed = await db.get(models.Asset, jpeg)
        renamed.original_filename = "IMG_2.JPG"
        await db.commit()
        await pairing.pair_photos(db, [jpeg])
        assert not await _pairs(db, project)


@pytest.mark.asyncio
async def test_names_that_exist_twice_need_one_line(database, caplog):  # noqa: F811
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "one@example.com", photos=0)
        twice = [
            await _add(db, user, project, f"IMG_{number}.JPG")
            for number in range(3)
            for _ in range(2)
        ]
        raw = await _add(db, user, project, "IMG_0.CR3")
        await pairing.sync_project_pairs(db, project)
        lines = [r.getMessage() for r in caplog.records if r.name == "arciva.pairing"]
        assert len(lines) == 1 and "names=3" in lines[0]
        assert not await _pairs(db, project)

        # Now it is clear which one belongs to the RAW file.
        await set_removed(
            db, project_id=project, asset_ids=twice[:1], user_id=user, removed=True
        )
        assert await _pairs(db, project) == {(twice[1], raw)}


@pytest.mark.asyncio
async def test_two_processes_find_the_same_pair(database, monkeypatch):  # noqa: F811
    """The lock only helps within one of them."""

    class NoLock(dict):
        def setdefault(self, _key, lock):
            return lock

    monkeypatch.setattr(pairing, "_syncing", NoLock())
    sessions = async_sessionmaker(database, expire_on_commit=False)
    async with sessions() as db:
        user, project = await _account(db, "one@example.com", photos=0)
        jpeg = await _add(db, user, project, "IMG_1.JPG")
        raw = await _add(db, user, project, "IMG_1.CR3")

    async def arrives(asset_id):
        async with sessions() as db:
            await pairing.pair_photos(db, [asset_id])

    await asyncio.gather(*(arrives(photo) for photo in (jpeg, raw) * 3))
    async with sessions() as db:
        assert await _pairs(db, project) == {(jpeg, raw)}


@pytest.mark.asyncio
async def test_one_photo_is_matched_like_all(database):  # noqa: F811
    """Only looking at the names that changed has the same result."""
    chance = random.Random(5)
    stems = ["IMG_1", "img_1", "IMG.1", "IMG", "Été", "été", " X 1", "a/Y_1", "%"]
    folders = [None, None, "May/RAW", "May/JPG", "May/Export", "June"]
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "one@example.com", photos=0)
        photos: list[uuid.UUID] = []
        for step in range(60):
            if photos and chance.random() < 0.35:
                await set_removed(
                    db,
                    project_id=project,
                    asset_ids=chance.sample(photos, min(2, len(photos))),
                    user_id=user,
                    removed=chance.random() < 0.6,
                )
            else:
                name = chance.choice(stems) + chance.choice([".JPG", ".jpg", ".CR3"])
                photo = await _add(db, user, project, name, chance.choice(folders))
                await pairing.pair_photos(db, [photo])
                photos.append(photo)
            found = await _pairs(db, project)
            await pairing.sync_project_pairs(db, project)
            assert await _pairs(db, project) == found, step


@pytest.mark.asyncio
async def test_a_photo_reads_only_files_with_its_name(database):  # noqa: F811
    if database.dialect.name != "sqlite":
        pytest.skip("the plan of SQLite")
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "one@example.com", photos=20)
        jpeg = await _add(db, user, project, "IMG_1.JPG")
        raw = await _add(db, user, project, "IMG_1.CR3")
        asked = []

        @event.listens_for(database.sync_engine, "before_cursor_execute")
        def _note(_conn, _cursor, statement, parameters, _context, _many):
            if statement.startswith("SELECT"):
                asked.append((statement, parameters))

        await pairing.pair_photos(db, [raw])
        assert await _pairs(db, project) == {(jpeg, raw)}
        changed = await pairing.places_of(db, [raw])
        assert await pairing._possible_photos(db, project, changed[0]) == {jpeg, raw}
        connection = await db.connection()
        plans = [
            row[3]
            for statement, parameters in list(asked)
            if "FROM assets" in statement
            for row in await connection.exec_driver_sql(
                f"EXPLAIN QUERY PLAN {statement}", parameters
            )
        ]
        assert any("ix_assets_name" in plan for plan in plans), plans
        assert not any(plan.startswith("SCAN") for plan in plans), plans


@pytest.mark.asyncio
async def test_many_names_are_looked_up_in_the_index(database):  # noqa: F811
    if database.dialect.name != "sqlite":
        pytest.skip("the plan of SQLite")
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, _ = await _account(db, "one@example.com", photos=20)
        names = {f"IMG_{number}.CR3" for number in range(50)}
        condition = pairing._name_condition(user, names, "sqlite")
        query = select(models.Asset.id).where(condition).compile(database.sync_engine)
        connection = await db.connection()
        plan = [
            row[3]
            for row in await connection.exec_driver_sql(
                f"EXPLAIN QUERY PLAN {query}",
                tuple(str(query.params[name]) for name in query.positiontup),
            )
        ]
        # The user and both ends of the name, and not only the user.
        searches = [step for step in plan if step.startswith("SEARCH")]
        assert len(searches) == len(names)
        assert all("ix_assets_name (user_id=? AND" in step for step in searches), plan


@pytest.mark.asyncio
async def test_large_projects_are_saved_in_steps(database, monkeypatch):  # noqa: F811
    monkeypatch.setattr(pairing, "_MOST_NAMES", 2)
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "one@example.com", photos=0)
        names = [f"IMG_{number}" for number in range(5)] + ["Été"]
        expected = {
            tuple(
                [await _add(db, user, project, name + end) for end in (".JPG", ".CR3")]
            )
            for name in names
        }
        saved, update_pairs = [], pairing._update_pairs

        async def count(own, *arguments):
            changed = await update_pairs(own, *arguments)
            await own.flush()
            pairs = await own.scalars(select(models.ProjectAssetPair))
            saved.append(len(pairs.all()))
            return changed

        monkeypatch.setattr(pairing, "_update_pairs", count)
        await pairing.sync_project_pairs(db, project)
        assert saved == [2, 4, 5, 6]
        assert await _pairs(db, project) == expected


@pytest.mark.asyncio
async def test_libraries_of_earlier_versions(database, monkeypatch):  # noqa: F811
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "one@example.com", photos=0)
        # Arrived after the project was open for the last time.
        jpeg = await _add(db, user, project, "Été.JPG")
        raw = await _add(db, user, project, "ÉTÉ.CR3")
        await pairing.match_all_projects(db)
        assert await _pairs(db, project) == {(jpeg, raw)}

        async def fail(*_args):
            raise AssertionError("Once is enough")

        monkeypatch.setattr(pairing, "_update_pairs", fail)
        await pairing.match_all_projects(db)


PIXEL = [
    ("PXL_1.RAW-01.COVER.jpg", "PXL_1.RAW-02.ORIGINAL.dng"),
    ("PXL_1.RAW-01.MP.COVER.JPG", "pxl_1.raw-02.original.DNG"),
    ("PXL_1.NIGHT.RAW-01.COVER.jpg", "PXL_1.NIGHT.RAW-02.ORIGINAL.dng"),
]


@pytest.mark.parametrize(
    "name, stem",
    [
        *((name, "pxl_1") for pair in PIXEL[:2] for name in pair),
        ("PXL_1.NIGHT.RAW-02.ORIGINAL.dng", "pxl_1.night"),
        ("PXL_1.MP.jpg", "pxl_1.mp"),
        # These only look alike.
        ("PXL_1.RAW-01.COVER-edited.jpg", "pxl_1.raw-01.cover-edited"),
        ("IMG.RAW-1.jpg", "img.raw-1"),
        (".RAW-01.COVER.jpg", ".raw-01.cover"),
        ("100%_1.COVER.jpg", "100%_1.cover"),
        ("IMG_1.CR3", "img_1"),
    ],
)
@pytest.mark.asyncio
async def test_the_database_knows_the_same_names(database, name, stem):  # noqa: F811
    assert pairing._split(name)[0].lower() == stem
    async with database.connect() as conn:
        assert await conn.scalar(select(stem_of(literal(name)))) == f"{stem}."


@pytest.mark.asyncio
@pytest.mark.parametrize("names", PIXEL)
async def test_the_two_files_of_a_pixel_are_a_pair(database, names):  # noqa: F811
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "pixel@example.com", photos=0)
        ids = [await _add(db, user, project, name) for name in names]
        # Another shot, and an edited copy of this one.
        await _add(db, user, project, "PXL_2.RAW-02.ORIGINAL.dng")
        await _add(db, user, project, "PXL_1.RAW-01.COVER-edited.jpg")
        await pairing.pair_photos(db, [ids[1]], project)
        assert await _pairs(db, project) == {tuple(ids)}
        await db.execute(update(models.Asset).values(taken_at=datetime(2026, 5, 3)))
        await db.commit()
        for id_, other in (ids, ids[::-1]):
            photo = await db.get_one(models.Asset, id_, populate_existing=True)
            found = {one.id for one in await pairing.find_files_of_shot(db, photo)}
            assert found == set(ids)
            query = select(models.Asset.id).join(
                shot := aliased(models.Asset), pairing.same_shot(shot, models.Asset)
            )
            assert list(await db.scalars(query.where(shot.id == id_))) == [other]


@pytest.mark.asyncio
async def test_an_update_finds_the_pairs_of_a_pixel(
    database, monkeypatch  # noqa: F811
):  # noqa: F811
    """A project from before has both files, and matched all others already."""
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "pixel@example.com", photos=0)
        ids = [await _add(db, user, project, name) for name in PIXEL[0]]
        db.add(models.AppSetting(key="project_pairs_matched", value=True))
        await db.commit()
        await db.execute(
            insert(models.MetadataState),
            [
                {"link_id": link, "rating": 4 if asset == ids[1] else 0}
                for link, asset in await db.execute(
                    select(models.ProjectAsset.id, models.ProjectAsset.asset_id)
                )
            ],
        )
        # A pair whose JPEG has the name of the RAW file stays, as does one of a camera.
        old = [
            await _add(db, user, project, name)
            for name in ("PXL_3.RAW-02.ORIGINAL.jpg", "PXL_3.RAW-02.ORIGINAL.dng")
        ]
        await pairing.pair_photos(db, old, project)
        await _add(db, user, project, "PXL_3.RAW-01.COVER.jpg")
        camera = [await _add(db, user, project, n) for n in ("I_1.jpg", "I_1.dng")]
        touched = []
        sync = pairing._sync

        async def watched(db, project_id, changed):
            touched.append(changed.names)
            await sync(db, project_id, changed)

        monkeypatch.setattr(pairing, "_sync", watched)
        await pairing.match_pixels(db)
        assert await _pairs(db, project) == {tuple(ids), tuple(old)}
        assert camera and all(".raw-" in n.lower() for part in touched for n in part)
        stars = await db.scalars(
            select(models.MetadataState.rating)
            .join(models.ProjectAsset)
            .where(models.ProjectAsset.asset_id.in_(ids))
            .execution_options(populate_existing=True)
        )
        assert list(stars) == [4, 4]
        touched.clear()
        await pairing.match_pixels(db)
        assert not touched


@pytest.mark.asyncio
async def test_two_ratings_of_a_pixel_stay_as_they_are(database):  # noqa: F811
    async with async_sessionmaker(database, expire_on_commit=False)() as db:
        user, project = await _account(db, "pixel@example.com", photos=0)
        ids = [await _add(db, user, project, name) for name in PIXEL[0]]
        rows = await db.execute(
            select(models.ProjectAsset.id, models.ProjectAsset.asset_id)
        )
        states = [
            {"link_id": link, "rating": 2 + ids.index(asset)} for link, asset in rows
        ]
        await db.execute(insert(models.MetadataState), states)
        await db.commit()
        await pairing.match_pixels(db)
        assert await _pairs(db, project) == {tuple(ids)}
        found = await db.execute(
            select(models.ProjectAsset.asset_id, models.MetadataState.rating).join(
                models.MetadataState,
                models.MetadataState.link_id == models.ProjectAsset.id,
            )
        )
        assert dict(found.tuples().all()) == {ids[0]: 2, ids[1]: 3}
