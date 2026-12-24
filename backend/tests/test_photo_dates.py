import uuid
from datetime import datetime

import pytest

from backend.app import models

from test_image_pipeline import (  # noqa: F401
    USER_ID,
    _camera_exif,
    _export,
    _jpeg,
    add_photo,
)

URL = "/v1/image-hub/assets:date"


@pytest.fixture
def change(client):
    async def _change(*photos, **body):
        if photos:
            body["asset_ids"] = [str(photo.id) for photo in photos]
        response = await client.post(URL, json=body)
        assert response.status_code == 200, response.text
        return {item["asset_id"]: item for item in response.json()}

    return _change


async def _date(client, photo):
    return (await client.get(f"/v1/assets/{photo.id}")).json()["taken_at"]


async def _set(TestSessionLocal, photo, **values):
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        for name, value in values.items():
            setattr(asset, name, value)
        await db.commit()


@pytest.mark.asyncio
async def test_set_move_undo_and_return_to_the_file(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    dated, undated = await add_photo(_jpeg()), await add_photo(_jpeg())
    size = {"width": 600, "height": 400}
    await _set(
        TestSessionLocal,
        dated,
        taken_at=datetime(2024, 5, 1, 23, 30),
        metadata_json={"EXIF:DateTimeOriginal": "2024:05:01 23:30:00"},
        **size,
    )
    await _set(
        TestSessionLocal, undated, metadata_json={"File:FileType": "JPEG"}, **size
    )

    # A photo without a date has nothing to move.
    moved = await change(dated, undated, shift_seconds=3600)
    assert list(moved) == [str(dated.id)]
    assert await _date(client, dated) == "2024-05-02T00:30:00Z"

    # The time zone does not matter: it is the time on the clock of the camera.
    both = await change(dated, undated, taken_at="1998-07-12T10:00:00+02:00")
    assert await _date(client, undated) == "1998-07-12T10:00:00Z"
    page = await client.get(
        "/v1/image-hub/assets",
        params={"mode": "date", "year": 1998, "month": 7, "day": 12},
    )
    assert {item["asset_id"] for item in page.json()["assets"]} >= set(both)

    await change(
        dates=[
            {"asset_id": key, "taken_at": item["previous"]}
            for key, item in both.items()
        ]
    )
    assert await _date(client, dated) == "2024-05-02T00:30:00Z"
    assert await _date(client, undated) is None

    await change(dated, undated, from_file=True)
    assert await _date(client, dated) == "2024-05-01T23:30:00Z"
    assert await _date(client, undated) is None


@pytest.mark.asyncio
async def test_restart_and_reprocessing_keep_the_chosen_date(
    client, add_photo, change, TestSessionLocal, monkeypatch  # noqa: F811
):
    from backend.worker import worker

    photo = await add_photo(_jpeg(exif=_camera_exif()))
    await change(photo, taken_at="1998-07-12T10:00:00")
    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    # Processing the photo again reads the date in the file.
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    await worker.correct_capture_dates({})
    assert await _date(client, photo) == "1998-07-12T10:00:00Z"
    # Reading a file does not depend on the correction.
    restored = await change(photo, from_file=True)
    assert restored[str(photo.id)]["taken_at"] == "2024-05-01T10:20:30Z"


@pytest.mark.asyncio
async def test_undo_lets_the_file_decide_again(
    client, add_photo, change, TestSessionLocal, monkeypatch  # noqa: F811
):
    from backend.worker import worker

    exif = _camera_exif()
    exif[0x8298] = "Undo"  # Every photo is stored only once.
    photo = await add_photo(_jpeg(exif=exif))
    changed = (await change(photo, taken_at="1998-07-12T10:00:00"))[str(photo.id)]
    await change(
        dates=[
            {
                "asset_id": str(photo.id),
                "taken_at": changed["previous"],
                "chosen": changed["previous_chosen"],
            }
        ]
    )
    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    assert (await worker.ingest_asset({}, str(photo.id))).get("ok")
    assert await _date(client, photo) == "2024-05-01T10:20:30Z"


@pytest.mark.asyncio
async def test_pairs_and_other_accounts(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    jpeg, raw, copy, foreign = [await add_photo(_jpeg()) for _ in range(4)]
    response = await client.post("/v1/projects", json={"title": "Second"})
    second = uuid.UUID(response.json()["id"])
    async with TestSessionLocal() as db:
        # The RAW file has another partner in another project.
        for project_id, partner in ((add_photo.project_id, jpeg), (second, copy)):
            db.add(
                models.ProjectAssetPair(
                    project_id=project_id,
                    basename="pair",
                    jpeg_asset_id=partner.id,
                    raw_asset_id=raw.id,
                )
            )
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.commit()
        other_id = other.id
    await _set(TestSessionLocal, foreign, user_id=other_id)
    changed = await change(jpeg, foreign, taken_at="2001-02-03T04:05:00")
    assert set(changed) == {str(jpeg.id), str(raw.id), str(copy.id)}
    async with TestSessionLocal() as db:
        assert (await db.get_one(models.Asset, foreign.id)).taken_at is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {},
        {"taken_at": "2001-02-03T04:05:00", "shift_seconds": 1},
        {"taken_at": "0001-01-01T00:00:00"},
        {"dates": []},
    ],
)
async def test_unclear_requests(client, body):
    body = {"asset_ids": [str(uuid.uuid4())], **body}
    assert (await client.post(URL, json=body)).status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("copied", [False, True])
async def test_exports_have_the_corrected_date(
    client, add_photo, change, copied  # noqa: F811
):
    from io import BytesIO

    from PIL import Image

    if copied:
        with BytesIO() as buffer:
            Image.new("I;16", (60, 40), 12345).save(buffer, format="TIFF")
            photo = await add_photo(buffer.getvalue(), "scan.tif")
    else:
        photo = await add_photo(_jpeg(exif=_camera_exif()))
    await change(photo, taken_at="1998-07-12T10:00:00")
    _, image = await _export(
        client,
        add_photo.project_id,
        photo,
        output_format="TIFF" if copied else "JPEG",
        include_location=True,
    )
    assert image.getexif().get_ifd(0x8769)[0x9003] == "1998:07:12 10:00:00"
    if not copied:
        assert image.getexif()[0x010F] == "Fujifilm"
