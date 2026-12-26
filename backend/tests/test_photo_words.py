"""The prepared words find the same photos as reading all descriptions, only faster."""

import math
import random
import uuid
from collections import Counter

import pytest
import pytest_asyncio
from sqlalchemy import delete, func, select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from backend.app import db as database_module
from backend.app import models
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import photo_search, word_preparation
from backend.app.services.photo_words import Prepared, rank, split_words

from test_photo_date import _photo, database  # noqa: F401


def _points(texts, groups):
    """How the search ranked before, one text after the other."""
    ideas = [set(split_words(" ".join(group))) for group in groups]
    ideas = [idea for idea in ideas if idea]
    words = [split_words(text) for text in texts]
    seen_in = Counter(word for own in words for word in set(own))
    average = sum(map(len, words)) / len(words)
    points = []
    for own in words:
        score, met = 0.0, 0
        for idea in ideas:
            hits = []
            for word in idea.intersection(own):
                n, times = seen_in[word], own.count(word)
                weight = math.log(1 + (len(texts) - n + 0.5) / (n + 0.5))
                length = 1.2 * (0.25 + 0.75 * len(own) / average)
                hits.append(weight * times * 2.2 / (times + length))
            if hits:
                met += 1
                score += max(hits) + 0.2 * (sum(hits) - max(hits))
        points.append(met / len(ideas) * score)
    return points


def _prepared(texts) -> Prepared:
    return Prepared.of((f"{n:032}", text) for n, text in enumerate(texts))


@pytest.mark.parametrize(
    "groups",
    [
        [["woman", "women", "lady"], ["cliff", "rocks"], ["Women on a cliff"]],
        [["graffiti"], ["Schmiererei an der Wand"]],
        [["running", "walks"], ["a"], [], ["???"]],
        [["zeppelin"]],
    ],
)
def test_the_order_is_that_of_each_text_on_its_own(groups):
    chance = random.Random(3)
    words = (
        "a on the woman women lady cliff cliffs rock graffiti wall run running walked "
        "dog sea wave light"
    ).split() + [f"word{n}" for n in range(200)]
    texts = [
        " ".join(chance.choices(words, k=chance.randint(1, 60))) for _ in range(600)
    ]
    points = _points(texts, groups)
    found = [int(key) for key in rank(_prepared(texts), groups)]
    assert sorted(found) == [n for n, score in enumerate(points) if score]
    assert [points[n] for n in found] == pytest.approx(
        sorted(filter(None, points), reverse=True)
    )


def test_words_of_ideas_without_any_photo():
    assert rank(Prepared(), [["dog"]]) == []
    assert rank(_prepared(["A dog."]), []) == []
    assert rank(_prepared(["", "Dogs!"]), [["dog"]]) == [f"{1:032}"]


@pytest_asyncio.fixture
async def library(database, monkeypatch):  # noqa: F811
    """Two accounts with photos that have a description. Also with PostgreSQL."""
    sessions = async_sessionmaker(database, expire_on_commit=False)
    monkeypatch.setattr(database_module, "SessionLocal", sessions)
    return Library(sessions)


class Library:
    def __init__(self, sessions):
        self.sessions = sessions
        self.owner, self.other = uuid.uuid4(), uuid.uuid4()

    async def add(self, user_id, *descriptions):
        async with self.sessions() as db:
            if not await db.get(models.User, user_id):
                email = f"{user_id.hex}@example.com"
                db.add(models.User(id=user_id, email=email, password_hash="-"))
                await db.flush()
            photos = []
            for number, description in enumerate(descriptions):
                photo = _photo(user_id, f"{number}.jpg", None)
                db.add(photo)
                await db.flush()
                db.add(
                    models.PhotoAnalysis(
                        asset_id=photo.id,
                        user_id=user_id,
                        status=models.AnalysisStatus.DONE,
                        description=description,
                        search_words=["found"],
                    )
                )
                photos.append(photo.id)
            await db.commit()
        return photos

    async def change(self, statement):
        async with self.sessions() as db:
            await db.execute(statement)
            await db.commit()

    async def found(self, word, user_id=None):
        async with self.sessions() as db:
            photos = await photo_search.load_prepared(db, user_id or self.owner)
        return {uuid.UUID(key) for key in rank(photos, [[word]])}

    async def count(self):
        async with self.sessions() as db:
            return await db.scalar(select(func.count(models.PhotoWords.asset_id)))


async def _prepare_all():
    while await word_preparation.prepare_some():
        pass


@pytest.mark.asyncio
async def test_nothing_is_missing_until_the_words_are_prepared(library, monkeypatch):
    monkeypatch.setattr(word_preparation, "BATCH", 2)
    dog, cat, dogs = await library.add(library.owner, "A dog.", "A cat.", "Two dogs.")
    for prepared in (0, 2, 3):
        assert await library.count() == prepared
        assert await library.found("dog") == {dog, dogs}
        assert await library.found("cats") == {cat}
        await word_preparation.prepare_some()
    assert await word_preparation.prepare_some() == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("prepared_again", [False, True])
async def test_changed_texts(library, prepared_again):
    asset, analysis = models.Asset, models.PhotoAnalysis
    first, second = await library.add(library.owner, "A dog.", "A dog.")
    await _prepare_all()

    async def changed(statement):
        await library.change(statement)
        if prepared_again:
            await _prepare_all()

    of_first = update(analysis).where(analysis.asset_id == first)
    await changed(of_first.values(description="A cat."))
    assert await library.found("dog") == {second}
    assert await library.found("cat") == {first}
    await changed(of_first.values(search_words=["pet"]))
    assert await library.found("pet") == {first}
    assert await library.found("found") == {second}

    photo = update(asset).where(asset.id == second)
    await changed(photo.values(texts={"caption": "My friend Rex"}))
    assert await library.found("rex") == {second}
    await changed(photo.values(texts=None, metadata_json={"XMP:Description": "Bello"}))
    assert (await library.found("rex"), await library.found("bello")) == (
        set(),
        {second},
    )
    await changed(of_first.values(description=None))
    assert await library.found("pet") == set()


@pytest.mark.asyncio
async def test_other_changes_keep_the_words(library):
    [photo] = await library.add(library.owner, "A dog.")
    await _prepare_all()
    asset, analysis = models.Asset, models.PhotoAnalysis
    await library.change(update(asset).where(asset.id == photo).values(turn=1))
    await library.change(
        update(analysis).where(analysis.asset_id == photo).values(score=70)
    )
    assert await library.count() == 1


@pytest.mark.asyncio
async def test_trash_and_deleted_photos(library):
    asset = models.Asset
    kept, trashed = await library.add(library.owner, "A dog.", "A dog.")
    await _prepare_all()
    photo = update(asset).where(asset.id == trashed)
    await library.change(photo.values(trashed_at=func.now()))
    assert await library.found("dog") == {kept}
    await library.change(photo.values(trashed_at=None))
    assert await library.found("dog") == {kept, trashed}
    await library.change(delete(asset).where(asset.id == trashed))
    assert await library.found("dog") == {kept}
    assert await library.count() == 1


@pytest.mark.asyncio
async def test_each_account_finds_only_its_own_photos(library):
    [own] = await library.add(library.owner, "A dog.")
    [others] = await library.add(library.other, "A dog.")
    for _ in range(2):
        assert await library.found("dog") == {own}
        assert await library.found("dog", library.other) == {others}
        await _prepare_all()


@pytest.mark.asyncio
async def test_library_of_an_earlier_version(library, database):  # noqa: F811
    [photo] = await library.add(library.owner, "A dog.")
    await _prepare_all()
    async with database.begin() as conn:
        await conn.execute(text("DROP TABLE photo_words"))
        for name in ("assets", "photo_analyses"):
            on = "" if conn.dialect.name == "sqlite" else f" ON {name}"
            await conn.execute(text(f"DROP TRIGGER {name}_photo_words{on}"))
    await ensure_base_schema(database)
    assert await library.count() == 0
    assert await library.found("dog") == {photo}
    await _prepare_all()
    assert await library.count() == 1

    # Without a trigger, for example after an earlier version ran, words may be old.
    async with database.begin() as conn:
        on = "" if conn.dialect.name == "sqlite" else " ON photo_analyses"
        await conn.execute(text(f"DROP TRIGGER photo_analyses_photo_words{on}"))
    analysis = models.PhotoAnalysis
    await library.change(update(analysis).values(description="A cat."))
    await ensure_base_schema(database)
    assert await library.found("cat") == {photo}


@pytest.mark.asyncio
async def test_words_of_an_earlier_kind_do_not_count(library, monkeypatch):
    [photo] = await library.add(library.owner, "A dog.")
    await _prepare_all()
    old = update(models.PhotoWords).values(version=0, words=b"", sizes=b"")
    await library.change(old)
    assert await library.found("dog") == {photo}
    assert await word_preparation.prepare_some() == 1
    assert await library.found("dog") == {photo}
    assert await library.count() == 1
