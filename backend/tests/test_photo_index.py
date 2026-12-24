import json
import uuid
from datetime import datetime

import pytest
import pytest_asyncio
from sqlalchemy import update

from backend.app import models
from backend.app.services.photo_index import build_index, index_photo

USER_ID = uuid.UUID("12345678-1234-5678-1234-567812345678")
URL = "/v1/image-hub/assets"


@pytest.mark.parametrize(
    ("make", "model", "camera"),
    [
        ("FUJIFILM", "X-T5", "FUJIFILM X-T5"),
        ("Canon", "Canon EOS R5", "Canon EOS R5"),
        ("NIKON CORPORATION", "NIKON D750", "NIKON D750"),
        ("Apple", None, "Apple"),
        (None, None, None),
    ],
)
def test_camera_names(make, model, camera):
    assert (
        build_index("a.jpg", {"EXIF:Make": make, "EXIF:Model": model}).camera == camera
    )


def test_index_of_a_photo():
    index = build_index(
        "Gru\u0308n.JPG",
        {
            "MakerNotes:LensType": 61182,
            "Composite:LensID": "XF35mmF2 R WR",
            "IPTC:Keywords": ["Forest", "Autumn"],
            "XMP:Subject": ["Forest", "Autumn"],
            "XMP:Title": 2024,
        },
    )
    assert index.lens == "XF35mmF2 R WR"
    assert index.search_terms == "gr\u00fcn.jpg\nxf35mmf2 r wr\nforest autumn\n2024"
    assert build_index("a.jpg", None) == (
        None,
        None,
        "a.jpg",
        None,
        None,
    )


@pytest_asyncio.fixture
async def photos(client, TestSessionLocal):
    """Three photos of an own project, so that other photos do not matter."""
    # Only 0 and 1, as the title would otherwise sometimes contain a year or number
    # that a test searches for.
    word = f"zebra{uuid.uuid4().int % 2**32:b}"
    project = await client.post(
        "/v1/projects", json={"title": f"{word} trip", "tags": ["Wedding", "Été"]}
    )
    async with TestSessionLocal() as db:
        for name, make, model, lens, taken_at in (
            ("a.jpg", "FUJIFILM", "X-T5", "XF 35mm", datetime(2024, 5, 31, 23)),
            ("b.jpg", "FUJIFILM", "X-T5", "XF 90mm", datetime(2023, 5, 1)),
            ("c.jpg", "Canon", "Canon EOS R5", None, datetime(2024, 5, 2)),
        ):
            photo = models.Asset(
                id=uuid.uuid4(),
                user_id=USER_ID,
                original_filename=name,
                mime="image/jpeg",
                size_bytes=1,
                format="JPEG",
                status=models.AssetStatus.READY,
                taken_at=taken_at,
                metadata_json={
                    "EXIF:Make": make,
                    "EXIF:Model": model,
                    "EXIF:LensModel": lens,
                    "IPTC:Keywords": f"100%{name[0]} \u00c4pfel{name[0]}",
                },
            )
            index_photo(photo)
            db.add(photo)
            await db.flush()
            db.add(
                models.ProjectAsset(
                    project_id=uuid.UUID(project.json()["id"]),
                    asset_id=photo.id,
                    user_id=USER_ID,
                )
            )
        await db.commit()

    async def find(search="", **filters):
        filters["search"] = f"{word} {search}"
        params = {"mode": "all", "filters": json.dumps(filters)}
        response = await client.get(URL, params=params)
        assert response.status_code == 200, response.text
        return {photo["original_filename"][0] for photo in response.json()["assets"]}

    find.word = word
    return find


@pytest.mark.asyncio
async def test_search(photos):
    assert await photos() == {"a", "b", "c"}
    assert await photos("fujifilm") == {"a", "b"}
    assert await photos("x-t5 May 2024") == {"a"}
    assert await photos("2024") == {"a", "c"}
    assert await photos("dec") == set()
    assert await photos("canon c.jpg") == {"c"}
    assert await photos("wedding 90mm") == {"b"}
    assert await photos("0%b") == {"b"}
    assert await photos("canon fujifilm") == set()
    assert await photos("\u00e4pfelb") == await photos("A\u0308PFELB") == {"b"}


@pytest.mark.asyncio
async def test_search_in_projects(client, photos):
    assert await photos("été") == await photos("ÉTÉ wedding") == {"a", "b", "c"}

    params = {"mode": "all", "filters": json.dumps({"search": photos.word})}
    found = await client.get(URL, params=params)
    ids = {p["original_filename"]: p["asset_id"] for p in found.json()["assets"]}
    other = (await client.post("/v1/projects", json={"title": "Größe"})).json()["id"]
    body = {"asset_ids": [ids["a.jpg"]]}
    await client.post(f"/v1/projects/{other}/assets:link", json=body)
    assert await photos("trip GRÖSSE") == {"a"}

    await client.post(f"/v1/projects/{other}/assets:remove", json=body)
    assert await photos("größe") == set()


@pytest.mark.asyncio
async def test_filters_and_facets(client, photos):
    assert await photos(cameras=["FUJIFILM X-T5"]) == {"a", "b"}
    assert await photos(cameras=["FUJIFILM X-T5"], lenses=["XF 90mm"]) == {"b"}
    facets = (await client.get("/v1/image-hub/facets")).json()
    cameras = {item["name"]: item["asset_count"] for item in facets["cameras"]}
    assert cameras["FUJIFILM X-T5"] >= 2
    assert "XF 35mm" in {item["name"] for item in facets["lenses"]}


@pytest.mark.asyncio
async def test_worker_indexes_photos_of_earlier_versions(
    photos, TestSessionLocal, monkeypatch
):
    from backend.worker import worker

    async with TestSessionLocal() as db:
        await db.execute(
            update(models.Asset).values(camera=None, lens=None, search_terms=None)
        )
        # What the user wrote belongs to the search as well.
        await db.execute(
            update(models.Asset)
            .where(models.Asset.original_filename == "b.jpg")
            .values(texts={"title": "Lighthouse"})
        )
        await db.commit()
    assert await photos("canon") == set()

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(worker, "INDEX_BATCH", 2)
    await worker.index_photos({})
    assert await photos("canon") == {"c"}
    assert await photos("lighthouse") == {"b"}


def test_description_survives_a_new_reading_of_the_file():
    from backend.app.services.photo_index import DESCRIPTION_TAG, keep_description

    known = {DESCRIPTION_TAG: "A bridge"}
    assert keep_description({"EXIF:Make": "Canon"}, known) == {
        "EXIF:Make": "Canon",
        **known,
    }
    assert keep_description({DESCRIPTION_TAG: "New"}, known) == {DESCRIPTION_TAG: "New"}
    assert keep_description(None, None) is None
