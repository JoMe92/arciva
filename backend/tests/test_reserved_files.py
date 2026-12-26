"""While a photo is imported, an empty file keeps its name for a moment."""

import pytest

from backend.app import models
from backend.app.services import annotations, assets, export_jobs, home_files
from backend.app.services.assets import load_metadata_cache, write_metadata_cache
from backend.app.storage import PosixStorage
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401

BOTH = ["EXIFTOOL_ERROR", "EXIF_PIL_LOAD_FAILED"]


@pytest.fixture
def reserved(add_photo, TestSessionLocal):  # noqa: F811
    """A photo whose place is noted, but whose file has not arrived there."""

    async def _reserved(name: str = "photo.jpg") -> tuple[models.Asset, bytes]:
        data = _jpeg()
        photo = await add_photo(data, name)
        PosixStorage.from_env().place_of(photo.storage_uri).write_bytes(b"")
        async with TestSessionLocal() as db:
            photo = await db.get_one(models.Asset, photo.id)
            photo.status = models.AssetStatus.PROCESSING
            await db.commit()
        return photo, data

    return _reserved


@pytest.mark.asyncio
async def test_looking_at_a_photo_that_is_imported_notes_nothing(
    client, reserved, TestSessionLocal
):
    photo, data = await reserved()
    detail = (await client.get(f"/v1/assets/{photo.id}")).json()
    assert detail["metadata_warnings"] == []
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        assert asset.metadata_warnings is None and asset.metadata_json is None

    # The next look finds the file.
    PosixStorage.from_env().place_of(photo.storage_uri).write_bytes(data)
    detail = (await client.get(f"/v1/assets/{photo.id}")).json()
    assert detail["width"] and detail["height"]
    assert "EXIF_PIL_LOAD_FAILED" not in detail["metadata_warnings"]


@pytest.mark.asyncio
async def test_nobody_gets_the_empty_file(client, reserved):
    storage = PosixStorage.from_env()
    photo, data = await reserved()
    assert await home_files.bring(storage, photo.storage_uri) is None
    assert await export_jobs._source_of(photo, storage) is None
    # A rating would make a file beside it. The import writes it later.
    assert annotations._resolve_asset_path(photo, storage) is None
    path = storage.place_of(photo.storage_uri)
    assert await home_files.bring(storage, photo.storage_uri, also_empty=True) == path

    path.unlink()
    assert await home_files.bring(storage, photo.storage_uri) is None
    assert await home_files.bring(storage, photo.storage_uri, also_empty=True) == path

    path.write_bytes(data)
    assert await home_files.bring(storage, photo.storage_uri) == path
    assert await export_jobs._source_of(photo, storage) == path
    assert annotations._resolve_asset_path(photo, storage) == path

    film, _ = await reserved("film.mp4")
    assert (await client.get(f"/v1/assets/{film.id}/video")).status_code == 404


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("metadata", "warnings", "left"),
    [
        # exiftool has read the photo, so both cannot be true.
        ({"ExifTool:ExifToolVersion": 13.7}, BOTH, ["EXIF_UNAVAILABLE"]),
        # An empty file causes both. Alone, it tells of a damaged picture.
        (
            {"ExifTool:ExifToolVersion": 13.7},
            ["EXIF_PIL_LOAD_FAILED"],
            ["EXIF_UNAVAILABLE", "EXIF_PIL_LOAD_FAILED"],
        ),
        # Without its tags, nobody knows.
        ({"Make": "Test"}, BOTH, ["EXIF_UNAVAILABLE", *BOTH]),
    ],
)
async def test_false_warnings_of_earlier_versions_go_away(
    client, add_photo, TestSessionLocal, metadata, warnings, left  # noqa: F811
):
    photo = await add_photo(_jpeg())
    storage = PosixStorage.from_env()
    before = storage.place_of(photo.storage_uri).read_bytes()
    warnings = ["EXIF_UNAVAILABLE", *warnings]
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        asset.metadata_json, asset.width, asset.height = metadata, 60, 40
        asset.metadata_warnings = "\n".join(warnings)
        await db.commit()
        known = {"metadata": metadata, "width": 60, "height": 40}
        write_metadata_cache(storage, asset, {**known, "warnings": warnings})
    # Also not again from the copy of the metadata beside the previews.
    for _ in range(2):
        detail = (await client.get(f"/v1/assets/{photo.id}")).json()
        assert detail["metadata_warnings"] == left
    assert load_metadata_cache(storage, photo)["warnings"] == left
    assert storage.place_of(photo.storage_uri).read_bytes() == before


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("warnings", "left"), [(BOTH, []), (BOTH[1:], BOTH[1:])], ids=["both", "one"]
)
async def test_reading_again_keeps_a_true_warning(
    client, add_photo, TestSessionLocal, monkeypatch, warnings, left  # noqa: F811
):
    read = (None, (60, 40), {"ExifTool:ExifToolVersion": 13.7}, [])
    monkeypatch.setattr(assets, "read_exif", lambda path: read)
    photo = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        asset.metadata_json = asset.width = asset.height = None
        asset.metadata_warnings = "\n".join(warnings)
        await db.commit()
    detail = (await client.get(f"/v1/assets/{photo.id}")).json()
    assert detail["width"] == 60 and detail["metadata_warnings"] == left
