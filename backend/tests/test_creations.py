"""Drafts: saving them, and drawing their pages."""

from __future__ import annotations

import random
import uuid
from datetime import datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import pytest
import pytest_asyncio
from PIL import Image
from pydantic import ValidationError

from backend.app import models, schemas, security
from backend.app.services import creation_pages, creations
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401  fixture
from backend.tests.test_print_pages import _page_sizes

URL = "/v1/creations"


def _photo(asset_id, x=0, y=0, width=100, height=100, **more) -> dict:
    place = {"x": x, "y": y, "width": width, "height": height}
    return {"type": "photo", "asset_id": str(asset_id), **place, **more}


def _text(text: str, **more) -> dict:
    place = {"x": 0, "y": 0, "width": 200, "height": 50, "size": 40}
    return {"type": "text", "text": text, **place, **more}


def _draft(*pages: list[dict], size=(200, 200, "px"), **more) -> dict:
    width, height, unit = size
    return {
        "kind": "collage",
        "title": "Summer",
        "document": {
            "size": {"width": width, "height": height, "unit": unit},
            "pages": [{"items": items} for items in pages],
        },
        **more,
    }


async def _create(client, draft: dict) -> dict:
    response = await client.post(URL, json=draft)
    assert response.status_code == 201, response.text
    return response.json()


async def _export(
    client, draft: dict, output_format: str, **more
) -> tuple[dict, bytes]:
    made = await _create(client, draft)
    response = await client.post(
        f"{URL}/{made['id']}/exports", json={"format": output_format, **more}
    )
    assert response.status_code == 201, response.text
    job = (await client.get(f"/v1/export-jobs/{response.json()['job_id']}")).json()
    assert job["status"] == "completed", job["error_message"]
    return job, (await client.get(job["download_url"])).content


@pytest_asyncio.fixture
async def as_other_user(client, TestSessionLocal):
    """Switches the client to a second account."""
    overrides = client._transport.app.dependency_overrides
    other = models.User(
        id=uuid.uuid4(), email=f"{uuid.uuid4().hex}@example.com", password_hash="x"
    )
    async with TestSessionLocal() as db:
        db.add(other)
        await db.commit()

    def switch() -> uuid.UUID:
        overrides[security.get_current_user] = lambda: other
        return other.id

    yield switch
    overrides.pop(security.get_current_user, None)


@pytest.mark.asyncio
async def test_draft_is_saved(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    draft = _draft([_photo(asset.id, -5, 10.5, zoom=2), _text("Hi\nyou")])
    made = await _create(client, draft)
    assert made["revision"] == 1
    assert made["missing"] == []
    assert [photo["id"] for photo in made["photos"]] == [str(asset.id)]
    photo, text = made["document"]["pages"][0]["items"]
    assert (photo["x"], photo["y"], photo["zoom"]) == (-5, 10.5, 2)
    assert text["text"] == "Hi\nyou"
    assert (await client.get(f"{URL}/{made['id']}")).json() == made

    listed = next(d for d in (await client.get(URL)).json() if d["id"] == made["id"])
    assert (listed["page_count"], listed["photo_count"]) == (1, 1)
    assert list(listed["thumbs"]) == [str(asset.id)]


@pytest.mark.asyncio
async def test_drafts_of_a_project(client, add_photo, as_other_user):  # noqa: F811
    project = str(add_photo.project_id)
    inside = await _create(client, _draft([], project_id=project))
    outside = await _create(client, _draft([]))
    assert (inside["project_title"], outside["project_title"]) == ("Pipeline", None)

    listed = (await client.get(URL, params={"project_id": project})).json()
    assert [draft["id"] for draft in listed] == [inside["id"]]
    assert listed[0]["project_title"] == "Pipeline"
    everywhere = {draft["id"] for draft in (await client.get(URL)).json()}
    assert {inside["id"], outside["id"]} <= everywhere

    # Another account learns nothing about the project, not even with its id.
    as_other_user()
    assert (await client.get(URL, params={"project_id": project})).json() == []


@pytest.mark.asyncio
async def test_two_devices_do_not_overwrite_each_other(client):
    made = await _create(client, _draft([]))
    url = f"{URL}/{made['id']}"
    change = {"revision": 1, "title": "One", "document": made["document"]}
    first = await client.put(url, json=change)
    assert (first.status_code, first.json()["revision"]) == (200, 2)
    second = await client.put(url, json={**change, "title": "Two"})
    assert second.status_code == 409
    assert (await client.get(url)).json()["title"] == "One"


@pytest.mark.asyncio
async def test_trash(client, TestSessionLocal):
    made = await _create(client, _draft([]))
    url = f"{URL}/{made['id']}"
    assert (await client.post(f"{url}/restore")).status_code == 404
    assert (await client.delete(url)).status_code == 204
    assert (await client.get(url)).status_code == 404
    assert made["id"] not in [d["id"] for d in (await client.get(URL)).json()]
    assert (await client.post(f"{url}/restore")).status_code == 204
    assert (await client.get(url)).status_code == 200

    await client.delete(url)
    id_ = uuid.UUID(made["id"])
    async with TestSessionLocal() as db:
        await creations.delete_expired(db, 30)
        kept = await db.get(models.Creation, id_)
        kept.trashed_at = datetime.now(timezone.utc) - timedelta(days=31)
        await db.commit()
        await creations.delete_expired(db, 30)
    async with TestSessionLocal() as db:
        assert await db.get(models.Creation, id_) is None


@pytest.mark.asyncio
async def test_other_account(client, add_photo, as_other_user):  # noqa: F811
    asset = await add_photo(_jpeg())
    made = await _create(client, _draft([_photo(asset.id)]))
    url = f"{URL}/{made['id']}"
    as_other_user()
    assert (await client.get(URL)).json() == []
    change = {"revision": 1, "title": "Mine", "document": made["document"]}
    for answer in (
        await client.get(url),
        await client.put(url, json=change),
        await client.delete(url),
        await client.post(f"{url}/restore"),
        await client.post(f"{url}/exports", json={}),
        await client.post(URL, json=_draft([], project_id=str(add_photo.project_id))),
    ):
        assert answer.status_code == 404
    # The photo of the first account neither shows nor can be exported.
    own = await _create(client, _draft([_photo(asset.id)]))
    assert (own["photos"], own["missing"]) == ([], [str(asset.id)])
    export = await client.post(f"{URL}/{own['id']}/exports", json={})
    assert export.status_code == 409


@pytest.mark.asyncio
async def test_what_cannot_be_exported(
    client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_jpeg())

    async def refused(*items: dict) -> str:
        made = await _create(client, _draft(list(items)))
        answer = await client.post(f"{URL}/{made['id']}/exports", json={})
        assert answer.status_code == 409
        return answer.json()["detail"]

    assert "Add a photo" in await refused(_text("Only text"))
    assert "characters" in await refused(_photo(asset.id), _text("漢"))
    assert "1 photo is" in await refused(_photo(uuid.uuid4()))
    async with TestSessionLocal() as db:
        (await db.get(models.Asset, asset.id)).format = "MP4"
        await db.commit()
    assert "Videos can only be in films" in await refused(_photo(asset.id))


@pytest.mark.asyncio
async def test_drafts_are_not_exported_as_photos(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    document = _draft([_photo(asset.id)])["document"]
    creation = {"title": "x", "format": "PNG", "document": document}
    body = {"photo_ids": [str(asset.id)], "settings": {"creation": creation}}
    assert (await client.post("/v1/export-jobs", json=body)).status_code == 422


@pytest.mark.asyncio
async def test_export_of_one_page(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    job, data = await _export(client, _draft([_photo(asset.id, 50, 20)]), "PNG")
    assert job["artifact_filename"] == "Summer.png"
    page = np.asarray(Image.open(BytesIO(data)))
    assert page.shape == (200, 200, 3)
    drawn = (page != 255).any(axis=2)
    assert drawn[25:115, 55:145].all()
    drawn[20:120, 50:150] = False
    assert not drawn.any()


@pytest.mark.asyncio
async def test_a_damaged_photo_leaves_no_hole_in_a_page(
    client, add_photo  # noqa: F811
):
    broken = await add_photo(b"damaged", "broken.jpg")
    good = await add_photo(_jpeg(), "good.jpg")
    draft = await _create(client, _draft([_photo(broken.id), _photo(good.id)]))
    answer = await client.post(f"{URL}/{draft['id']}/exports", json={})
    assert answer.status_code == 201, answer.text
    job = (await client.get(f"/v1/export-jobs/{answer.json()['job_id']}")).json()
    assert job["status"] == "failed"
    assert job["error_message"].startswith("Could not be read: broken.jpg.")


@pytest.mark.asyncio
async def test_export_of_several_pages(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    pages = [[_photo(asset.id, width=20, height=20)]] * 2
    size = (100, 150, "mm")
    job, data = await _export(client, _draft(*pages, size=size), "JPEG")
    assert job["artifact_filename"] == "Summer.zip"
    with ZipFile(BytesIO(data)) as archive:
        assert sorted(archive.namelist()) == ["Summer-1.jpg", "Summer-2.jpg"]
        with Image.open(BytesIO(archive.read("Summer-1.jpg"))) as image:
            assert image.size == (1181, 1772)
            assert round(image.info["dpi"][0]) == 300

    job, data = await _export(client, _draft(*pages, size=size), "PDF")
    assert job["artifact_filename"] == "Summer.pdf"
    assert set(_page_sizes(data)) == {(100, 150)}

    job, _ = await _export(client, _draft(*pages, size=size), "JPEG", page=2)
    assert job["artifact_filename"] == "Summer-2.jpg"


@pytest.mark.asyncio
async def test_edits_of_the_project(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    url = f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/quick-fix"
    square = {"crop": {"aspect_ratio": 1.0}}
    assert (await client.patch(url, json=square)).status_code == 200
    whole = _photo(asset.id, width=200, height=200, fill=False)
    draft = _draft([whole], project_id=str(add_photo.project_id))
    made = await _create(client, draft)
    assert made["photos"][0]["edits"]["quick_fix"]["crop"]["aspect_ratio"] == 1.0
    _, data = await _export(client, draft, "PNG")
    page = np.asarray(Image.open(BytesIO(data)))
    # A square fills the square page. The photo itself would leave stripes.
    assert (page != 255).any(axis=2)[3:-3, 3:-3].all()


def _page(size: tuple[int, int], items: list[dict], photos: dict) -> np.ndarray:
    document = schemas.CreationDocument.model_validate(
        _draft(items, size=(*size, "px"))["document"]
    )
    page = creation_pages.draw_page(document.size, document.pages[0], photos)
    return np.asarray(page).astype(int)


def test_part_of_a_photo(tmp_path: Path):
    """Left half red, right half blue."""
    image = Image.new("RGB", (400, 200), "red")
    image.paste("blue", (200, 0, 400, 200))
    id_, path = uuid.uuid4(), tmp_path / "a.png"
    image.save(path)
    red, blue, white = [255, 0, 0], [0, 0, 255], [255, 255, 255]

    def page(**place) -> np.ndarray:
        return _page((200, 200), [_photo(id_, **place)], {id_: path})

    full = {"width": 200, "height": 200}
    middle = page(**full)
    assert middle[100, 50].tolist() == red and middle[100, 150].tolist() == blue
    assert (page(**full, focus_x=0) == red).all()
    assert (page(**full, focus_x=1) == blue).all()
    # Zoomed in at the middle, the border between the colors stays there.
    near = page(**full, zoom=4)
    assert near[100, 90].tolist() == red and near[100, 110].tolist() == blue
    whole = page(**full, fill=False)
    assert whole[40, 100].tolist() == white and whole[60, 50].tolist() == red
    # Half of the place is left of the page: only the right half of the photo shows.
    outside = page(x=-200, width=400, height=200)
    assert (outside == blue).all()
    assert (page(x=300) == white).all()


def test_photos_of_any_size_in_places_of_any_size():
    """Rounding must not make the part that is shown larger than the photo."""
    numbers = random.Random(1)
    paper = Image.new("RGB", (60, 60))
    photos = [
        Image.new("RGB", (numbers.randint(20, 300), numbers.randint(20, 300)))
        for _ in range(60)
    ]
    for _ in range(3000):
        photo = numbers.choice(photos)
        width, height = numbers.uniform(20, 500), numbers.uniform(20, 500)
        item = schemas.CreationPhoto(
            asset_id=uuid.uuid4(),
            x=numbers.uniform(-10, 300),
            y=numbers.uniform(-10, 300),
            width=width,
            height=height,
            focus_x=numbers.choice([0, 0.5, 1, numbers.random()]),
            focus_y=numbers.choice([0, 0.5, 1, numbers.random()]),
            zoom=numbers.choice([1, 1, numbers.uniform(1, 8)]),
        )
        part = creation_pages._shown_part(photo, item, (0, 0, width, height))
        assert 0 <= part[0] < part[2] <= photo.width, (photo.size, item)
        assert 0 <= part[1] < part[3] <= photo.height, (photo.size, item)
        creation_pages.draw_photo(paper, photo, item, 0.12)


def test_text_lies_in_its_lines():
    def rows(text: str, **more) -> tuple[int, int, int, int]:
        page = _page((200, 200), [_text(text, color="#000000", **more)], {})
        y, x = np.where(page.min(axis=2) < 128)
        return x.min(), x.max(), y.min(), y.max()

    left, right, top, bottom = rows("H")
    assert left < 10 and 0 < top < bottom < 50
    # The second line is 1.25 times the size lower.
    assert rows("\nH")[2] == top + 50
    assert rows("H", align="right")[1] > 190
    middle = rows("H", align="center")
    assert abs(middle[0] + middle[1] - 200) <= 3


def test_more_paper_for_the_printer():
    left, inner = uuid.uuid4(), uuid.uuid4()
    draft = _draft(
        [
            _photo(left, width=100, height=150),
            _photo(inner, x=20, y=20, width=60, height=40),
            _photo(inner, width=100, height=150, fill=False),
            _text("Title", x=10, y=100, width=80, height=10, size=8),
            _photo(inner, x=-1, y=50, width=40, height=40),
        ],
        size=(100, 150, "mm"),
    )
    document = schemas.CreationDocument.model_validate(draft["document"])
    larger = creation_pages.with_bleed(document, 3)
    assert (larger.size.width, larger.size.height) == (106, 156)
    places = [(i.x, i.y, i.width, i.height) for i in larger.pages[0].items]
    # What fills the page goes on to the new edge. All others stay on the page.
    assert places[0] == (0, 0, 106, 156)
    assert places[1] == (23, 23, 60, 40)
    assert places[2] == (3, 3, 100, 150)
    assert places[3] == (13, 103, 80, 10)
    assert places[4] == (0, 53, 42, 40)
    assert document.size.width == 100


@pytest.mark.asyncio
async def test_export_with_more_paper(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    printed = _draft([_photo(asset.id)], size=(100, 150, "mm"), kind="book")
    _, content = await _export(client, printed, "PDF", bleed=3)
    assert _page_sizes(content) == [(106, 156)]
    screen = await _create(client, _draft([_photo(asset.id)]))
    answer = await client.post(f"{URL}/{screen['id']}/exports", json={"bleed": 3})
    assert answer.status_code == 409


def test_photos_are_only_as_large_as_needed():
    small, large = uuid.uuid4(), uuid.uuid4()
    draft = _draft(
        [_photo(small, width=10, fill=False, height=10), _photo(large, zoom=8)],
        [_photo(small, width=40, height=20, fill=False)],
        size=(254, 254, "mm"),
    )
    document = schemas.CreationDocument.model_validate(draft["document"])
    assert creation_pages.long_edges(document) == {small: 472, large: 12000}


@pytest.mark.parametrize(
    "size, items",
    [
        ((5, 100, "mm"), []),
        ((9000, 100, "px"), []),
        ((200, 200, "px"), [_text("x", color="red")]),
        ((200, 200, "px"), [_photo(uuid.uuid4(), width=0)]),
        ((200, 200, "px"), [_photo(uuid.uuid4(), rotation=3)]),
        ((200, 200, "px"), [_text("x")] * 61),
    ],
)
def test_impossible_documents(size, items):
    with pytest.raises(ValidationError):
        schemas.CreationIn.model_validate(_draft(items, size=size))


@pytest.mark.asyncio
async def test_font(client):
    response = await client.get(f"{URL}/font.ttf")
    assert response.status_code == 200
    assert response.headers["content-type"] == "font/ttf"
