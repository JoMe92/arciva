import json
import uuid
from datetime import datetime, timezone

import pytest
from sqlalchemy import text, update
from sqlalchemy.ext.asyncio import create_async_engine

from backend.app import models
from backend.app.deps import Settings
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import photo_places
from backend.app.services.photo_index import build_index, photo_place

from test_image_pipeline import add_photo  # noqa: F401

URL = "/v1/image-hub/places"


@pytest.mark.parametrize(
    ("metadata", "place"),
    [
        (
            {"Composite:GPSLatitude": -33.86, "Composite:GPSLongitude": 151.2},
            (-33.86, 151.2),
        ),
        (
            {
                "EXIF:GPSLatitude": 33.86,
                "EXIF:GPSLatitudeRef": "S",
                "EXIF:GPSLongitude": 70.6,
                "EXIF:GPSLongitudeRef": "W",
            },
            (-33.86, -70.6),
        ),
        ({"XMP:GPSLatitude": 0, "XMP:GPSLongitude": 6.6}, (0, 6.6)),
        # No signal, half a place, nonsense.
        ({"EXIF:GPSLatitude": 0, "EXIF:GPSLongitude": 0}, (None, None)),
        ({"EXIF:GPSLatitude": 12.5}, (None, None)),
        ({"EXIF:GPSLatitude": 120, "EXIF:GPSLongitude": 5}, (None, None)),
        ({"EXIF:GPSLatitude": "", "EXIF:GPSLongitude": True}, (None, None)),
        (None, (None, None)),
    ],
)
def test_place_in_the_metadata(metadata, place):
    assert photo_place(metadata) == place
    assert build_index("a.jpg", metadata)[-2:] == place


async def _place(db, asset_id, latitude, longitude, **values):
    await db.execute(
        update(models.Asset)
        .where(models.Asset.id == asset_id)
        .values(latitude=latitude, longitude=longitude, **values)
    )


async def _spots(client) -> dict[tuple[float, float], int]:
    answer = await client.get(URL)
    assert answer.status_code == 200, answer.text
    places = answer.json()["places"]
    return {(p["latitude"], p["longitude"]): p["asset_count"] for p in places}


@pytest.mark.asyncio
async def test_places_and_areas(client, add_photo, TestSessionLocal):  # noqa: F811
    names = ("fiji", "samoa", "samoa2", "nowhere", "trash", "other")
    ids = {name: (await add_photo(b"x", f"{name}.jpg")).id for name in names}
    async with TestSessionLocal() as db:
        await db.execute(update(models.Asset).values(latitude=None, longitude=None))
        await _place(db, ids["fiji"], -17.7, 178.1)
        await _place(db, ids["samoa"], -13.80001, -172.1)
        await _place(db, ids["samoa2"], -13.80002, -172.1)
        await _place(
            db, ids["trash"], -17.7, 178.1, trashed_at=datetime.now(timezone.utc)
        )
        other = models.User(id=uuid.uuid4(), email="m@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        await _place(db, ids["other"], -17.7, 178.1, user_id=other.id)
        await db.commit()

    assert await _spots(client) == {(-17.7, 178.1): 1, (-13.8, -172.1): 2}

    async def inside(south, west, north, east) -> set[str]:
        area = {"south": south, "west": west, "north": north, "east": east}
        answer = await client.get(
            "/v1/image-hub/assets",
            params={"mode": "all", "filters": json.dumps({"area": area})},
        )
        assert answer.status_code == 200
        return {a["original_filename"][:-4] for a in answer.json()["assets"]}

    assert await inside(-20, 170, -10, 180) == {"fiji"}
    # Across the date line.
    assert await inside(-20, 170, -10, -170) == {"fiji", "samoa", "samoa2"}
    assert await inside(0, -180, 90, 180) == set()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "area", [{"south": 1}, "x", {"south": "a", "west": 0, "north": 1, "east": 1}]
)
async def test_wrong_area(client, area):
    params = {"mode": "all", "filters": json.dumps({"area": area})}
    answer = await client.get("/v1/image-hub/assets", params=params)
    assert answer.status_code == 422


@pytest.mark.asyncio
async def test_detailed_map_only_if_chosen(client, monkeypatch):
    assert (await client.get(URL)).json()["tiles"] is None
    address = "https://maps.example.com/{z}/{x}/{y}.png"
    settings = Settings(map_tiles_url=address)
    monkeypatch.setattr(photo_places, "get_settings", lambda: settings)
    assert (await client.get(URL)).json()["tiles"]["url"] == address


@pytest.mark.asyncio
async def test_earlier_database_is_read_again(tmp_path):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'app.db'}")
    user, asset = uuid.uuid4().hex, uuid.uuid4().hex
    terms = text("SELECT search_terms FROM assets")
    try:
        await ensure_base_schema(engine)
        async with engine.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO users (id, email, password_hash) "
                    f"VALUES ('{user}', 'a@example.com', 'x')"
                )
            )
            await conn.execute(
                text(
                    "INSERT INTO assets (id, user_id, format, original_filename, mime,"
                    " size_bytes, status, reference_count, search_terms) VALUES "
                    f"('{asset}', '{user}', 'JPEG', 'a', 'b', 1, 'READY', 1, 'known')"
                )
            )
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            assert await conn.scalar(terms) == "known"
        async with engine.begin() as conn:
            await conn.execute(text("DROP INDEX ix_assets_places_source"))
            for name in ("latitude", "longitude"):
                await conn.execute(text(f"ALTER TABLE assets DROP COLUMN {name}"))
        await ensure_base_schema(engine)
        async with engine.connect() as conn:
            assert await conn.scalar(terms) is None
    finally:
        await engine.dispose()
