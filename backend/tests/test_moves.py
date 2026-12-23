"""Moving to Arciva from another program, from the catalog to the photo."""

from __future__ import annotations

import asyncio
import io
import uuid

import pytest
import pytest_asyncio
from PIL import Image
from sqlalchemy import delete, select

from backend.app import models
from backend.app.services.moving import catalogs as reading
from backend.tests import catalogs, raw_files
from backend.tests.test_moving_formats import XMP

USER_ID = uuid.UUID("12345678-1234-5678-1234-567812345678")


def jpeg(size=(600, 400), **options) -> bytes:
    """A photo that no other test has."""
    data = uuid.uuid4().bytes * 3
    image = Image.frombytes("RGB", (4, 4), data).resize(size)
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", **options)
    return buffer.getvalue()


@pytest.fixture(autouse=True)
def worker(client, monkeypatch, TestSessionLocal):
    """Photos are processed as soon as they are complete."""
    from backend.app.services import jobs
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)

    async def enqueue(name, *args):
        assert name == "ingest_asset"
        await worker.ingest_asset({}, *args)

    monkeypatch.setattr(jobs, "enqueue", enqueue)


@pytest_asyncio.fixture(autouse=True)
async def empty(TestSessionLocal):
    async with TestSessionLocal() as db:
        for table in (models.Move, models.Project, models.Asset):
            await db.execute(delete(table).where(table.user_id == USER_ID))
        await db.commit()


@pytest.fixture
def add_catalog(client):
    async def add(data: bytes, name="Photos.lrcat"):
        answer = await client.post(
            "/v1/moves/catalogs", params={"name": name}, content=data
        )
        assert answer.status_code == 202, answer.text
        id_ = answer.json()["id"]
        await reading.wait_until_read(uuid.UUID(id_))
        return (await client.get(f"/v1/moves/{id_}")).json()

    return add


@pytest.fixture
def send(client):
    async def send(data: bytes, name: str, about: dict | None) -> str:
        info = {"filename": name, "size_bytes": len(data), "mime": "image/jpeg"}
        init = (await client.post("/v1/uploads/init", json=info)).json()
        id_ = init["asset_id"]
        headers = {"X-Upload-Token": init["upload_token"]}
        await client.put(f"/v1/uploads/{id_}", content=data, headers=headers)
        if about is not None:
            answer = await client.put(f"/v1/moves/uploads/{id_}", json=about)
            assert answer.status_code == 204, answer.text
        done = await client.post("/v1/uploads/complete", json={"asset_id": id_})
        assert done.status_code == 200, done.text
        return done.json().get("asset_id") or id_

    return send


@pytest.fixture
def states(TestSessionLocal):
    async def states(asset_id: str) -> dict[str, models.MetadataState]:
        async with TestSessionLocal() as db:
            rows = await db.execute(
                select(models.Project.title, models.MetadataState)
                .join(
                    models.ProjectAsset,
                    models.ProjectAsset.project_id == models.Project.id,
                )
                .join(
                    models.MetadataState,
                    models.MetadataState.link_id == models.ProjectAsset.id,
                )
                .where(models.ProjectAsset.asset_id == uuid.UUID(asset_id))
            )
            return {title: state for title, state in rows}

    return states


async def _match(client, move, *paths):
    answer = await client.post(f"/v1/moves/{move['id']}/match", json={"paths": paths})
    assert answer.status_code == 200, answer.text
    return answer.json()


@pytest.mark.asyncio
async def test_catalog_is_summed_up(add_catalog, client, tmp_path):
    move = await add_catalog(catalogs.lightroom(tmp_path / "a"))
    assert (move["state"], move["app"], move["arrived"]) == ("ready", "lightroom", 0)
    summary = move["summary"]
    assert (summary["photos"], summary["albums"], summary["edited"]) == (4, 1, 1)
    assert summary["folders"] == [{"path": "/Volumes/Photos", "photos": 3}]
    assert summary["left"]["masks"] == 1
    assert [entry["id"] for entry in (await client.get("/v1/moves")).json()] == [
        move["id"]
    ]


@pytest.mark.asyncio
async def test_a_photo_arrives_as_it_was_in_lightroom(
    add_catalog, client, send, states, tmp_path
):
    move = await add_catalog(catalogs.lightroom(tmp_path / "a"))
    (found,) = await _match(client, move, "Norway/Fjord.JPG")
    about = {"app": "lightroom", "photo_id": found["photo_id"]}
    data = jpeg()
    photo = await send(data, "Fjord.JPG", about)

    by_project = await states(photo)
    assert set(by_project) == {"Norway", "Virtual copies"}
    state = by_project["Norway"]
    assert (state.rating, state.color_label.value, state.picked) == (4, "Red", True)
    edits = state.edits["quick_fix"]
    assert edits["exposure"]["exposure"] == 0.5
    assert edits["crop"]["rect"] == {"x": 0.25, "y": 0.25, "width": 0.5, "height": 0.5}
    assert by_project["Virtual copies"].edits["quick_fix"]["color"]["saturation"] == -1

    details = (await client.get(f"/v1/assets/{photo}")).json()
    assert details["keywords"] == ["Oslo", "Norway"]
    assert details["description"] == "A boat on the water"
    hits = await client.get("/v1/image-hub/assets", params={"q": "oslo"})
    assert photo in hits.text
    (project,) = [
        p for p in (await client.get("/v1/projects")).json() if p["title"] == "Norway"
    ]
    assert project["tags"] == ["Travel"]

    # Once more: the photo is known, and what the user changed since then stays.
    (again,) = await _match(client, move, "Norway/Fjord.JPG")
    assert again["arrived"]
    await client.patch(
        f"/v1/projects/{project['id']}/assets/{photo}/quick-fix",
        json={"exposure": {"exposure": -1}},
    )
    assert await send(data, "Fjord.JPG", about) == photo
    by_project = await states(photo)
    assert set(by_project) == {"Norway", "Virtual copies"}
    assert by_project["Norway"].edits["quick_fix"]["exposure"]["exposure"] == -1


@pytest.mark.asyncio
async def test_a_known_photo_gets_what_it_lacks(client, send, states):
    data = jpeg()
    photo = await send(data, "a.jpg", None)
    assert await states(photo) == {}
    about = {
        "app": "lightroom",
        "folder": "Oslo",
        "sidecars": [{"name": "a.xmp", "text": XMP}],
    }
    assert await send(data, "a.jpg", about) == photo
    state = (await states(photo))["Oslo"]
    assert (state.rating, state.color_label.value) == (4, "Green")
    assert state.edits["quick_fix"]["exposure"]["exposure"] == 0.5
    # A photo that was there before is not turned.
    details = (await client.get(f"/v1/assets/{photo}")).json()
    assert (details["width"], details["height"]) == (600, 400)


@pytest.mark.asyncio
async def test_photos_of_an_album_share_one_project(client, send, states):
    about = {"app": "google-photos", "folder": "Summer"}
    photos = await asyncio.gather(*(send(jpeg(), f"{n}.jpg", about) for n in range(4)))
    assert [set(await states(photo)) for photo in photos] == [{"Summer"}] * 4
    titles = [p["title"] for p in (await client.get("/v1/projects")).json()]
    assert titles == ["Summer"]


@pytest.mark.asyncio
async def test_photos_without_album(send, states):
    google = {"name": "a.jpg.json", "text": '{"favorited": true}'}
    rated = await send(jpeg(), "a.jpg", {"app": "google-photos", "sidecars": [google]})
    assert (await states(rated))["From Google Photos"].picked
    # Nothing is known about it, so it needs no project.
    plain = await send(jpeg(), "b.jpg", {"app": "google-photos"})
    assert await states(plain) == {}
    broken = {"name": "c.xmp", "text": "<x"}
    assert await send(jpeg(), "c.jpg", {"app": "dxo", "sidecars": [broken]})


@pytest.mark.asyncio
async def test_a_photo_is_turned_with_its_crop(add_catalog, client, send, states):
    sidecar = XMP.replace('crs:HasCrop="False"', 'crs:HasCrop="True"').replace(
        'crs:CropLeft="0.1"', 'crs:CropLeft="0.2" crs:CropTop="0.1"'
    )
    about = {
        "app": "lightroom",
        "folder": "Turned",
        "sidecars": [{"name": "a.xmp", "text": sidecar}],
    }
    photo = await send(jpeg(), "a.jpg", about)
    details = (await client.get(f"/v1/assets/{photo}")).json()
    assert (details["width"], details["height"]) == (400, 600)
    crop = (await states(photo))["Turned"].edits["quick_fix"]["crop"]
    # What was cut off at the top is now missing on the right.
    assert crop["rect"] == pytest.approx(
        {"x": 0, "y": 0.2, "width": 0.9, "height": 0.8}
    )

    # The same if the file has this orientation itself.
    exif = Image.Exif()
    exif[274] = 6
    photo = await send(jpeg(exif=exif), "b.jpg", about)
    details = (await client.get(f"/v1/assets/{photo}")).json()
    assert (details["width"], details["height"]) == (400, 600)
    assert (await states(photo))["Turned"].edits["quick_fix"]["crop"] == crop


@pytest.mark.asyncio
async def test_white_balance_of_a_raw_file(send, states):
    import numpy as np

    colors = np.random.default_rng(7).uniform(0.2, 0.4, (400, 600, 3))
    sidecar = XMP.replace(
        "crs:Vibrance", 'crs:WhiteBalance="Custom" crs:Temperature="9000" crs:Vibrance'
    ).replace('tiff:Orientation="6"', "")
    about = {
        "app": "lightroom",
        "folder": "Raw",
        "sidecars": [{"name": "a.xmp", "text": sidecar}],
    }
    photo = await send(raw_files.dng(colors), "a.dng", about)
    color = (await states(photo))["Raw"].edits["quick_fix"]["color"]
    # The camera assumed daylight.
    assert 0.05 < color["temperature"] < 0.6
    assert color["vibrance"] == 0.2


@pytest.mark.asyncio
async def test_photos_are_told_apart_by_their_folders(add_catalog, client, tmp_path):
    move = await add_catalog(catalogs.lightroom(tmp_path / "a"))
    one, other, unclear, missing = await _match(
        client, move, "Norway/IMG_1.jpg", "2022\\IMG_1.JPG", "IMG_1.JPG", "x.jpg"
    )
    assert one["photo_id"] and other["photo_id"]
    assert one["photo_id"] != other["photo_id"]
    assert unclear == {"photo_id": None, "unclear": True, "arrived": False}
    assert missing == {"photo_id": None, "unclear": False, "arrived": False}


@pytest.mark.asyncio
async def test_catalog_of_capture_one(add_catalog, tmp_path):
    move = await add_catalog(catalogs.capture_one(tmp_path / "a"), "Studio.cocatalogdb")
    assert (move["state"], move["app"]) == ("ready", "capture-one")
    assert move["summary"]["copies"] == 1


@pytest.mark.asyncio
async def test_broken_and_large_catalogs(add_catalog, client, test_settings):
    move = await add_catalog(b"no catalog")
    assert move["state"] == "failed"
    assert "Lightroom" in move["problem"]
    answer = await client.post(f"/v1/moves/{move['id']}/match", json={"paths": ["a"]})
    assert answer.status_code == 409
    size = test_settings.max_catalog_mb * 1024 * 1024 + 1
    answer = await client.post(
        "/v1/moves/catalogs", params={"name": "a"}, content=b"x" * size
    )
    assert answer.status_code == 413
    from backend.app.storage import PosixStorage

    uploads = PosixStorage.from_env().uploads
    assert not [p for p in uploads.iterdir() if p.suffix in (".catalog", ".part")]


@pytest.mark.asyncio
async def test_a_stopped_server_does_not_read_forever(client, TestSessionLocal):
    id_ = uuid.uuid4()
    async with TestSessionLocal() as db:
        db.add(models.Move(id=id_, user_id=USER_ID, name="a", state="reading"))
        await db.commit()
    assert (await client.get(f"/v1/moves/{id_}")).json()["state"] == "failed"
    assert (await client.delete(f"/v1/moves/{id_}")).status_code == 204
    assert (await client.get(f"/v1/moves/{id_}")).status_code == 404


@pytest.mark.asyncio
async def test_catalogs_of_others_are_out_of_reach(
    add_catalog, client, TestSessionLocal
):
    other, move, photo, asset = (uuid.uuid4() for _ in range(4))
    async with TestSessionLocal() as db:
        db.add(models.User(id=other, email=f"{other}@example.com", password_hash="x"))
        await db.flush()
        db.add(models.Move(id=move, user_id=other, name="a", state="ready"))
        db.add(
            models.Asset(
                id=asset,
                user_id=other,
                original_filename="a.jpg",
                mime="image/jpeg",
                size_bytes=1,
            )
        )
        await db.flush()
        db.add(
            models.MovePhoto(
                id=photo, move_id=move, name="a.jpg", path="a.jpg", record={}
            )
        )
        await db.commit()

    assert (await client.get("/v1/moves")).json() == []
    assert (await client.get(f"/v1/moves/{move}")).status_code == 404
    assert (await client.delete(f"/v1/moves/{move}")).status_code == 404
    answer = await client.post(f"/v1/moves/{move}/match", json={"paths": ["a.jpg"]})
    assert answer.status_code == 404
    about = {"app": "lightroom"}
    answer = await client.put(f"/v1/moves/uploads/{asset}", json=about)
    assert answer.status_code == 404

    info = {"filename": "b.jpg", "size_bytes": 1, "mime": "image/jpeg"}
    own = (await client.post("/v1/uploads/init", json=info)).json()["asset_id"]
    answer = await client.put(
        f"/v1/moves/uploads/{own}", json=about | {"photo_id": str(photo)}
    )
    assert answer.status_code == 404
