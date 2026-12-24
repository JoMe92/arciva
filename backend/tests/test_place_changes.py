"""Where photos were taken, by hand and from a GPS track."""

import subprocess
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from pydantic import ValidationError

from backend.app import models, schemas
from backend.app.imaging import _get_exiftool_cmd
from backend.app.services import export_metadata
from backend.app.services.place_changes import Track

from test_image_pipeline import _camera_exif, _jpeg, add_photo  # noqa: F401
from test_photo_dates import _set

URL = "/v1/image-hub/assets:place"
LISBON = {"latitude": 38.71, "longitude": -9.14}
REYKJAVIK = {"latitude": 64.15, "longitude": -21.94}
NOWHERE = {"latitude": None, "longitude": None}
START = datetime(2026, 5, 1, 10, tzinfo=timezone.utc)


@pytest.fixture
def change(client):
    async def _change(*photos, **body):
        if photos:
            body["asset_ids"] = [str(photo.id) for photo in photos]
        response = await client.post(URL, json=body)
        assert response.status_code == 200, response.text
        return response.json()

    return _change


async def _place(client, photo):
    detail = (await client.get(f"/v1/assets/{photo.id}")).json()
    return detail["latitude"], detail["longitude"]


def _points(*points):
    """Minutes after the start, latitude and longitude."""
    start = START.timestamp()
    return [(start + minutes * 60, lat, lon) for minutes, lat, lon in points]


@pytest.mark.asyncio
async def test_choose_remove_undo_and_return_to_the_file(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    photo, other = await add_photo(_jpeg()), await add_photo(_jpeg())
    in_file = {"Composite:GPSLatitude": 52.5, "Composite:GPSLongitude": 13.0}
    size = {"width": 600, "height": 400}
    await _set(TestSessionLocal, photo, metadata_json=in_file, **size)
    await _set(TestSessionLocal, other, metadata_json={"File:FileType": "JPEG"}, **size)
    assert len(await change(photo, from_file=True)) == 0

    done = await change(photo, other, place=REYKJAVIK)
    assert len(done) == 2
    assert await _place(client, photo) == await _place(client, other) == (64.15, -21.94)
    places = (await client.get("/v1/image-hub/places")).json()["places"]
    # Photos of other tests are on the map as well.
    assert {**REYKJAVIK, "asset_count": 2} in places
    assert await change(photo, place=REYKJAVIK) == []

    # Other texts must not bring back the place in the file.
    texts = {"asset_ids": [str(photo.id)], "title": "Tram"}
    assert (await client.post("/v1/image-hub/assets:texts", json=texts)).json()
    assert await _place(client, photo) == (64.15, -21.94)

    assert len(await change(photo, place=NOWHERE)) == 1
    assert await _place(client, photo) == (None, None)
    await change(photo, from_file=True)
    assert await _place(client, photo) == (52.5, 13.0)

    before = [{"asset_id": p["asset_id"], "place": p["previous"]} for p in done]
    await change(photos=before)
    assert await _place(client, other) == (None, None)


@pytest.mark.asyncio
async def test_place_from_a_track(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    names = ("on_the_way", "much_later", "has_place", "undated")
    photos = {name: await add_photo(_jpeg()) for name in names}
    # The clock of the camera is two hours ahead of UTC.
    on_the_way = START + timedelta(hours=2, minutes=5)
    dates = {
        "on_the_way": on_the_way,
        "much_later": START + timedelta(hours=9),
        "has_place": on_the_way,
        "undated": None,
    }
    for name, date in dates.items():
        await _set(TestSessionLocal, photos[name], taken_at=date)
    await change(photos["has_place"], place=LISBON)
    track = {
        "points": _points((10, 11.0, 21.0), (0, 10.0, 20.0)),
        "utc_offset_minutes": 120,
    }

    done = await change(*photos.values(), track=track)
    assert [photo["asset_id"] for photo in done] == [str(photos["on_the_way"].id)]
    assert await _place(client, photos["on_the_way"]) == (10.5, 20.5)
    assert await _place(client, photos["has_place"]) == (38.71, -9.14)

    await change(photos["has_place"], track={**track, "replace": True})
    assert await _place(client, photos["has_place"]) == (10.5, 20.5)


@pytest.mark.parametrize(
    ("minutes", "points", "place"),
    [
        (0, [(0, 1, 1)], (1, 1)),
        (-14, [(0, 1, 1)], (1, 1)),
        (-16, [(0, 1, 1)], None),
        # Between two points only if both are near.
        (10, [(0, 1, 1), (100, 2, 2)], (1, 1)),
        (50, [(0, 1, 1), (100, 2, 2)], None),
        # The device rested.
        (50, [(0, 1, 1), (100, 1.001, 1)], (1.0005, 1)),
        # Across the date line, and not around the world.
        (4, [(0, 1, 179.9), (10, 2, -179.9)], (1, 179.9)),
    ],
)
def test_place_at_a_time(minutes, points, place):
    found = Track(schemas.GpsTrack(points=_points(*points))).place_at(
        START + timedelta(minutes=minutes)
    )
    assert (found and (found.latitude, found.longitude)) == place


@pytest.mark.parametrize(
    "wrong",
    [
        {},
        {"place": LISBON, "from_file": True},
        {"place": {"latitude": 38.71}},
        {"place": {"latitude": 91, "longitude": 0}},
        {"track": {"points": []}},
        {"photos": [{"asset_id": str(uuid.uuid4())}]},
    ],
)
def test_wrong_changes_are_refused(wrong):
    with pytest.raises(ValidationError):
        schemas.PhotoPlacesChange(asset_ids=[uuid.uuid4()], **wrong)


@pytest.mark.asyncio
async def test_photos_of_others_stay_as_they_are(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    photo = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Asset, photo.id)).user_id = other.id
        await db.commit()
    assert await change(photo, place=LISBON) == []
    one = {"asset_id": str(photo.id), "place": LISBON}
    assert await change(photos=[one]) == []
    async with TestSessionLocal() as db:
        assert (await db.get_one(models.Asset, photo.id)).place is None


@pytest.mark.parametrize("copied", [False, True])
@pytest.mark.parametrize("include", [False, True])
@pytest.mark.parametrize("place", [{"latitude": -33.5, "longitude": -70.25}, NOWHERE])
def test_exports_have_the_chosen_place(tmp_path, copied, include, place):
    source = tmp_path / "source.jpg"
    source.write_bytes(_jpeg(exif=_camera_exif()))
    town = ["-overwrite_original", "-IPTC:City=Berlin", "-XMP:GPSLatitude=52.5"]
    subprocess.run([*_get_exiftool_cmd(), "-q", *town, str(source)], check=True)
    path = tmp_path / "export.jpg"
    path.write_bytes(source.read_bytes() if copied else _jpeg())
    file = export_metadata.ExportedFile(source, path, copied, place=place)
    export_metadata.write_metadata([file], include)
    names = ["-GPS:all", "-XMP:GPSLatitude", "-IPTC:City", "-Composite:GPSPosition"]
    output = subprocess.run(
        [*_get_exiftool_cmd(), "-n", "-s3", *names, str(path)],
        capture_output=True,
        check=True,
    ).stdout.decode()
    if include and place["latitude"] is not None:
        assert output.splitlines()[-1] == "-33.5 -70.25"
        assert "52.5" not in output
    else:
        assert not output.replace("2.3.0.0", "").strip()
    assert "Berlin" not in output
