"""What the lists read must be the same from SQLite and PostgreSQL."""

import re
import time
import uuid
import zoneinfo
from datetime import datetime

import pytest
from sqlalchemy import String, literal, select
from sqlalchemy.dialects import postgresql, sqlite

from backend.app import models
from backend.app.db import server_zone
from backend.app.services.photo_index import PHOTO_DATE
from backend.app.sql import as_stored, by_bytes, has_word, one_of

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


async def _photo(db, **values) -> models.Asset:
    photo = models.Asset(
        id=uuid.uuid4(),
        user_id=USER,
        original_filename="stored.jpg",
        mime="image/jpeg",
        format="JPEG",
        size_bytes=1,
        status=models.AssetStatus.READY,
        **values,
    )
    db.add(photo)
    await db.commit()
    return photo


@pytest.mark.asyncio
async def test_values_are_read_as_text_and_numbers(db_session):
    asset = models.Asset
    photo = await _photo(
        db_session,
        taken_at=datetime(2024, 6, 1, 12, 30, 1, 5),
        metadata_json={"EXIF:Artist": "Jörg"},
        developed=False,
        width=60,
    )
    columns = "id status taken_at metadata_json developed width height".split()
    row = (
        await db_session.execute(
            select(*(as_stored(getattr(asset, name)) for name in columns)).where(
                asset.id == photo.id
            )
        )
    ).one()
    assert row[0] == photo.id.hex
    assert row[1] == "READY"
    assert row[2] == "2024-06-01 12:30:01.000005"
    assert re.sub(r"\s", "", row[3]) in (
        '{"EXIF:Artist":"Jörg"}',
        '{"EXIF:Artist":"J\\u00f6rg"}',
    )
    assert row[4:] == (0, 60, None)


@pytest.mark.asyncio
async def test_any_number_of_ids(db_session):
    asset = models.Asset
    wanted = await _photo(db_session)
    other = await _photo(db_session)

    async def find(*conditions) -> set[uuid.UUID]:
        both = asset.id.in_([wanted.id, other.id])
        return set(await db_session.scalars(select(asset.id).where(both, *conditions)))

    # More than both databases take as single values.
    many = [*(uuid.uuid4() for _ in range(40_000)), wanted.id]
    assert await find(one_of(asset.id, many)) == {wanted.id}
    assert await find(~one_of(asset.id, many)) == {other.id}
    assert await find(one_of(asset.id, set())) == set()


@pytest.mark.skipif(not hasattr(time, "tzset"), reason="Needs another time zone")
@pytest.mark.asyncio
async def test_the_clock_of_the_camera_is_kept(TestSessionLocal, monkeypatch):
    """Nobody knows in which time zone a photo was taken, so nothing is converted."""
    engine = TestSessionLocal.kw["bind"]
    monkeypatch.setenv("TZ", "Asia/Tokyo")
    time.tzset()
    # Connections learn the zone when they are made.
    await engine.dispose()
    try:
        async with TestSessionLocal() as db:
            taken = datetime(2025, 1, 1)
            dated = await _photo(db, taken_at=taken)
            # Two o'clock on the next day in Tokyo.
            undated = await _photo(db, created_at=datetime(2025, 1, 1, 17, 0))
        async with TestSessionLocal() as db:
            read = (await db.get_one(models.Asset, dated.id)).taken_at
            assert read.replace(tzinfo=None) == taken
            rows = await db.execute(
                select(models.Asset.id, as_stored(models.Asset.taken_at)).where(
                    models.Asset.id.in_([dated.id, undated.id]),
                    PHOTO_DATE >= datetime(2025, 1, 2, 2, 0),
                )
            )
            assert rows.all() == [(undated.id, None)]
    finally:
        monkeypatch.undo()
        time.tzset()
        await engine.dispose()


@pytest.mark.skipif(
    not zoneinfo.available_timezones(),
    reason="Windows has no list of zones, and only PostgreSQL needs one",
)
def test_a_zone_without_a_name_counts_as_utc(monkeypatch):
    monkeypatch.setenv("TZ", "Europe/Berlin")
    assert server_zone() == "Europe/Berlin"
    monkeypatch.setenv("TZ", ":Europe/Berlin")
    assert server_zone() == "Europe/Berlin"
    for strange in ("CET-1CEST,M3.5.0,M10.5.0/3", "../secret", "Nowhere/Land"):
        monkeypatch.setenv("TZ", strange)
        assert server_zone() == "UTC"


def test_sqlite_still_sees_plain_columns():
    """Otherwise it would not read the lists from their indexes."""
    query = select(as_stored(models.Asset.id)).order_by(by_bytes(models.Asset.sha256))
    assert str(query.compile(dialect=sqlite.dialect())) == (
        "SELECT assets.id AS as_stored_1 \nFROM assets ORDER BY assets.sha256"
    )
    text = str(query.compile(dialect=postgresql.dialect()))
    assert "replace(CAST(assets.id AS TEXT), '-', '')" in text
    assert text.endswith('ORDER BY (assets.sha256) COLLATE "C"')


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "text, found",
    [
        ("cat", True),
        ("a cat, asleep", True),
        ("two dogs\ncat\nbird", True),
        ("location", False),
        ("cats", False),
        ("cat5", False),
        ("", False),
        (None, None),
    ],
)
async def test_words_of_their_own(db_session, text, found):
    column = literal(text, String())
    answer = await db_session.scalar(select(has_word(column, "cat")))
    assert answer == found
