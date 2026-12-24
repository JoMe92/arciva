"""Scans of film: their development, and what the user knows about them."""

import json
import math
import subprocess
import uuid
from io import BytesIO

import pytest
from PIL import Image, ImageStat
from sqlalchemy import select

from backend.app import models, schemas
from backend.app.imaging import _get_exiftool_cmd
from backend.app.services import export_metadata
from backend.app.services.photo_index import build_index
from backend.app.storage import PosixStorage

from test_image_pipeline import _camera_exif, _export, _jpeg, add_photo  # noqa: F401
from test_project_backup import (  # noqa: F401
    _download,
    _photos,
    _restore,
    queued,
    second_account,
)

URL = "/v1/image-hub/assets:film"
BASE = (0.86, 0.6, 0.42)


def _negative() -> bytes:
    """A color negative with a clear edge. The scene gets brighter to the right."""
    width, height = 600, 400
    image = Image.new("RGB", (width, height), tuple(round(v * 255) for v in BASE))
    for x in range(60, 540):
        tone = 0.12 + 0.85 * (x - 60) / 480
        value = tuple(
            round(base * math.exp(-tone * density) * 255)
            for base, density in zip(BASE, (0.9, 1.05, 1.15))
        )
        image.paste(value, (x, 40, x + 1, 360))
    with BytesIO() as buffer:
        image.save(buffer, format="JPEG", quality=97, subsampling=0)
        return buffer.getvalue()


@pytest.fixture
def change(client):
    async def _change(*photos, **body):
        if photos:
            body["asset_ids"] = [str(photo.id) for photo in photos]
        response = await client.post(URL, json=body)
        assert response.status_code == 200, response.text
        return {item["asset_id"]: item for item in response.json()}

    return _change


async def _film_of(client, photo):
    return (await client.get(f"/v1/assets/{photo.id}")).json()["film"]


async def _found(client, word):
    response = await client.get(
        "/v1/image-hub/assets",
        params={"mode": "all", "filters": json.dumps({"search": word})},
    )
    assert response.status_code == 200, response.text
    return response.json()["total"]


async def _give_away(session, *photos):
    """The photos belong to somebody else from now on."""
    async with session() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        for photo in photos:
            (await db.get_one(models.Asset, photo.id)).user_id = other.id
        await db.commit()


@pytest.mark.asyncio
async def test_a_negative_becomes_a_photo(client, add_photo):  # noqa: F811
    scan = _negative()
    photo, waiting = await add_photo(scan), await add_photo(_jpeg())
    storage = PosixStorage.from_env()
    storage.derivative_path(photo.sha256, "thumb_1024", "jpg").write_bytes(scan)
    base = f"/v1/projects/{add_photo.project_id}/assets"
    ids = [str(photo.id), str(waiting.id), str(uuid.uuid4())]

    response = await client.post(f"{base}/film-analysis", json={"asset_ids": ids})
    assert response.status_code == 200, response.text
    # Without a preview there is nothing to look at.
    assert set(response.json()) == {str(photo.id)}
    found = response.json()[str(photo.id)]
    assert found["kind"] == "color"
    rect = found["crop"]["rect"]
    assert abs(rect["x"] - 0.1) < 0.02 and abs(rect["width"] - 0.8) < 0.03
    # Nothing is saved.
    detail = await client.get(f"/v1/assets/{photo.id}")
    assert not (detail.json()["metadata_state"] or {}).get("edits")

    crop = found.pop("crop")
    edits = {"film": found, "crop": crop}
    url = f"{base}/{photo.id}/quick-fix"
    assert (await client.patch(url, json=edits)).status_code == 200

    _, image = await _export(client, add_photo.project_id, photo)
    width, height = image.size
    assert abs(width - 480) < 15 and abs(height - 320) < 15
    dark = ImageStat.Stat(image.crop((0, 0, 40, height))).mean
    light = ImageStat.Stat(image.crop((width - 40, 0, width, height))).mean
    assert max(dark) < 60 and min(light) > 190
    assert max(light) - min(light) < 25

    part = {"x": 0.8, "y": 0.4, "width": 0.08, "height": 0.1, "photo_width": 600}
    region = await client.post(
        f"/v1/assets/{photo.id}/region",
        json={**part, "adjustments": {"film": found}},
    )
    assert region.status_code == 200, region.text
    with Image.open(BytesIO(region.content)) as shown:
        assert min(ImageStat.Stat(shown).mean) > 150

    # The suggestions look at the photo, not at the negative.
    response = await client.post(
        f"{base}/suggested-adjustments", json={"asset_ids": ids}
    )
    assert abs(response.json()[str(photo.id)]["color"]["temperature"]) < 0.3

    # A page from before an update does not know the film.
    old = {"crop": crop, "exposure": {"exposure": 0.1}}
    saved = (await client.patch(url, json=old)).json()
    kept = saved["metadata_state"]["edits"]["quick_fix"]
    assert kept["film"]["kind"] == "color" and kept["exposure"]["exposure"] == 0.1
    saved = (await client.patch(url, json={**old, "film": None})).json()
    assert "film" not in saved["metadata_state"]["edits"]["quick_fix"]


@pytest.mark.asyncio
async def test_only_own_scans_are_analysed(
    client, add_photo, second_account  # noqa: F811
):
    photo = await add_photo(_negative())
    url = f"/v1/projects/{add_photo.project_id}/assets/film-analysis"
    body = {"asset_ids": [str(photo.id)]}
    with second_account():
        assert (await client.post(url, json=body)).status_code == 404
    assert (await client.post(url, json={**body, "kind": "x"})).status_code == 422
    assert (await client.post(url, json={"asset_ids": []})).status_code == 422


@pytest.mark.asyncio
async def test_videos_are_not_analysed(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    scan = _negative()
    video = await add_photo(scan)
    storage = PosixStorage.from_env()
    storage.derivative_path(video.sha256, "thumb_1024", "jpg").write_bytes(scan)
    url = f"/v1/projects/{add_photo.project_id}/assets/film-analysis"
    body = {"asset_ids": [str(video.id)]}
    assert set((await client.post(url, json=body)).json()) == {str(video.id)}
    async with TestSessionLocal() as db:
        (await db.get_one(models.Asset, video.id)).format = "MP4"
        await db.commit()
    assert (await client.post(url, json=body)).json() == {}


def test_looks_have_no_film():
    film = {"kind": "color", "black": BASE, "white": (0.3, 0.2, 0.1)}
    edits = {"film": film, "exposure": {"exposure": 0.5}}
    assert schemas.QuickFixAdjustments(**edits).film
    look = schemas.LookAdjustments.model_validate(edits)
    assert look.film is None and look.exposure


@pytest.mark.asyncio
async def test_change_search_and_undo(
    client, add_photo, change, second_account  # noqa: F811
):
    photo, other = await add_photo(_jpeg()), await add_photo(_jpeg())
    film = {
        "stock": " Kodak  Portra 400 ",
        "iso": 200,
        "camera": "Zenza Bronica",
        "shutter": "1/125 s",
        "aperture": 5.6,
    }
    changed = await change(other, photo, film=film, first_frame=12)
    assert len(changed) == 2
    first = {**film, "stock": "Kodak Portra 400", "shutter": "1/125"}
    assert await _film_of(client, other) == {**first, "frame": 12}
    assert await _film_of(client, photo) == {**first, "frame": 13}
    assert await _found(client, "bronica") == await _found(client, "portra") == 2
    # Nothing is different now, so nothing is changed.
    assert await change(photo, film={"iso": 200}) == {}

    second = await change(photo, film={"stock": "", "aperture": None, "roll": "7a"})
    after = {**first, "frame": 13, "roll": "7a"}
    del after["stock"], after["aperture"]
    assert await _film_of(client, photo) == after
    assert await _found(client, "portra") == 1

    known = (await client.get("/v1/image-hub/film-data")).json()
    assert "Zenza Bronica" in known["camera"] and "7a" in known["roll"]
    assert "iso" not in known
    with second_account():
        known = (await client.get("/v1/image-hub/film-data")).json()
        assert not any(known.values())

    for answer in (second, changed):
        await change(
            photos=[
                {"asset_id": id_, "film": item["previous"]}
                for id_, item in answer.items()
            ]
        )
    assert await _film_of(client, photo) is None
    assert await _found(client, "bronica") == 0


@pytest.mark.asyncio
async def test_photos_of_others_stay_the_same(
    client, add_photo, change, TestSessionLocal  # noqa: F811
):
    photo = await add_photo(_jpeg())
    await _give_away(TestSessionLocal, photo)
    assert await change(photo, film={"camera": "Mine"}, first_frame=1) == {}
    film = {"asset_id": str(photo.id), "film": {"camera": "Mine"}}
    assert await change(photos=[film]) == {}
    async with TestSessionLocal() as db:
        assert (await db.get_one(models.Asset, photo.id)).film is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {},
        {"film": {"iso": 100}},
        {"asset_ids": [str(uuid.uuid4())]},
        {"asset_ids": [str(uuid.uuid4())], "film": {}},
        {"asset_ids": [str(uuid.uuid4())], "film": {"iso": 0}},
        {"asset_ids": [str(uuid.uuid4())], "film": {"shutter": "fast"}},
        {"asset_ids": [str(uuid.uuid4())], "film": {"shutter": "1/0"}},
        {"asset_ids": [str(uuid.uuid4())], "film": {"name": "x"}},
        {"asset_ids": [str(uuid.uuid4())], "first_frame": -1},
        {"photos": [{"asset_id": str(uuid.uuid4()), "film": {}}], "first_frame": 1},
    ],
)
async def test_unclear_changes_are_refused(client, body):
    assert (await client.post(URL, json=body)).status_code == 422


def test_the_camera_replaces_the_scanner():
    metadata = {"EXIF:Model": "Perfection V600", "EXIF:LensModel": "Macro 60"}
    index = build_index(
        "a.jpg", metadata, film={"camera": "Nikon FM2", "stock": "Tri-X"}
    )
    assert index.camera == "Nikon FM2"
    for word in ("tri", "perfection", "macro"):
        assert word in index.search_terms.lower()


@pytest.mark.parametrize("copied", [False, True])
def test_exports_contain_the_film_data(tmp_path, copied):
    source = tmp_path / "source.jpg"
    source.write_bytes(_jpeg(exif=_camera_exif()))
    path = tmp_path / "export.jpg"
    path.write_bytes(source.read_bytes() if copied else _jpeg())
    film = {
        "stock": "Ilford HP5 – 400",
        "camera": "Nikon FM2",
        "lens": "50mm f/1.8",
        "iso": 800,
        "aperture": 5.6,
        "shutter": "1/125",
        "frame": 0,
    }
    file = export_metadata.ExportedFile(source, path, copied, None, film=film)
    export_metadata.write_metadata([file], True)
    output = subprocess.run(
        [*_get_exiftool_cmd(), "-j", "-n", "-G1", str(path)],
        capture_output=True,
        check=True,
    )
    tags = json.loads(output.stdout)[0]
    assert tags["IFD0:Model"] == "Nikon FM2" and "IFD0:Make" not in tags
    assert tags["ExifIFD:LensModel"] == "50mm f/1.8"
    assert (tags["ExifIFD:ISO"], tags["ExifIFD:FNumber"]) == (800, 5.6)
    assert tags["ExifIFD:ExposureTime"] == pytest.approx(1 / 125)
    assert tags["ExifIFD:FileSource"] == 1
    assert tags["ExifIFD:UserComment"] == "Film: Ilford HP5 – 400; Frame: 0"


@pytest.mark.asyncio
async def test_backups_contain_the_film_data(
    client, add_photo, change, second_account, queued, TestSessionLocal  # noqa: F811
):
    photo = await add_photo(_jpeg(), "scan.jpg")
    await change(photo, film={"stock": "Fomapan 100", "frame": 3})
    base = f"/v1/projects/{add_photo.project_id}"
    data = (await _download(client, base)).content
    with second_account():
        restored = await _restore(client, data)
        assert restored.status_code == 201, restored.text
    async with TestSessionLocal() as db:
        _, asset, _ = (await _photos(db, restored.json()["id"]))["scan.jpg"]
        assert asset.film == {"stock": "Fomapan 100", "frame": 3}
        assert asset.user_id != photo.user_id
        own = await db.scalar(
            select(models.Asset.film).where(models.Asset.id == photo.id)
        )
        assert own == {"stock": "Fomapan 100", "frame": 3}
