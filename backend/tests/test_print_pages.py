"""Pages for printing."""

from __future__ import annotations

import re
import uuid
from io import BytesIO
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageCms

from backend.app import models, schemas
from backend.app.services import print_pages
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401  fixture
from backend.tests.test_library_exports import _export


def _page_sizes(pdf: bytes) -> list[tuple[int, int]]:
    """In millimetres."""
    boxes = re.findall(rb"/MediaBox \[ 0 0 ([\d.]+) ([\d.]+) \]", pdf)
    return [
        (round(float(w) / 72 * 25.4), round(float(h) / 72 * 25.4)) for w, h in boxes
    ]


def _pages(pdf: bytes) -> list[np.ndarray]:
    """The pictures of the pages, which are the JPEG files in the PDF."""
    files = re.findall(rb"stream\r?\n(\xff\xd8.*?\xff\xd9)\s*endstream", pdf, re.S)
    return [np.asarray(Image.open(BytesIO(file)).convert("RGB")) for file in files]


def _photo(folder: Path, size: tuple[int, int], color, **options) -> Path:
    path = folder / f"{uuid.uuid4().hex}.jpg"
    Image.new("RGB", size, color).save(path, quality=95, **options)
    return path


def _drawn(page: np.ndarray) -> tuple[int, int]:
    """Width and height of what is not white, in millimetres."""
    rows, columns = np.where(page.min(axis=2) < 128)
    to_mm = 25.4 / print_pages.DPI
    return (
        round((np.ptp(columns) + 1) * to_mm),
        round((np.ptp(rows) + 1) * to_mm),
    )


@pytest.mark.asyncio
async def test_photos_become_one_pdf(client, add_photo):  # noqa: F811
    assets = [await add_photo(_jpeg(), f"{name}.jpg") for name in "abc"]
    job, data = await _export(
        client,
        *(asset.id for asset in assets),
        print_pages={"paper": "10x15", "per_page": 2, "caption": "name"},
    )
    assert job["artifact_filename"] == "library-print.pdf"
    assert data.startswith(b"%PDF")
    assert set(_page_sizes(data)) == {(100, 150)}
    # The last one counts: every new page adds another list to the file.
    assert re.findall(rb"/Count (\d+)", data)[-1] == b"2"
    assert len(_pages(data)) == 2


@pytest.mark.asyncio
async def test_photo_of_another_user(client, add_photo, TestSessionLocal):  # noqa: F811
    asset = await add_photo(_jpeg())
    async with TestSessionLocal() as db:
        other = models.User(id=uuid.uuid4(), email="b@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get(models.Asset, asset.id)).user_id = other.id
        await db.commit()
    response = await client.post(
        "/v1/export-jobs",
        json={"photo_ids": [str(asset.id)], "settings": {"print_pages": {}}},
    )
    assert response.status_code == 400


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "layout",
    [
        {"paper": "A0"},
        {"per_page": 5},
        {"margin": 90},
        {"caption": "place"},
        # No room for the photos.
        {"paper": "10x15", "per_page": 9, "margin": 30, "gap": 20},
    ],
)
async def test_refused_layouts(client, add_photo, layout):  # noqa: F811
    asset = await add_photo(_jpeg())
    response = await client.post(
        "/v1/export-jobs",
        json={"photo_ids": [str(asset.id)], "settings": {"print_pages": layout}},
    )
    assert response.status_code == 422


@pytest.mark.parametrize(
    "options, expected",
    [
        # Upright paper, so that the photo is turned.
        ({}, (80, 120)),
        ({"turn": False}, (80, 53)),
        ({"fill": True}, (80, 130)),
        ({"landscape": True}, (120, 80)),
    ],
)
def test_size_on_paper(tmp_path, options, expected):
    layout = schemas.ExportPrint(paper="10x15", margin=10, **options)
    pdf = tmp_path / "pages.pdf"
    print_pages.write_pdf([(_photo(tmp_path, (900, 600), "red"), "")], pdf, layout)
    (page,) = _pages(pdf.read_bytes())
    assert _drawn(page) == pytest.approx(expected, abs=1)


def test_every_place_is_on_the_paper():
    for paper in print_pages.PAPERS:
        for per_page in print_pages.GRIDS:
            layout = schemas.ExportPrint(
                paper=paper, per_page=per_page, margin=5, gap=3, caption="name"
            )
            assert print_pages.has_room(layout), (paper, per_page)
            page = print_pages.sheet(layout)
            assert len(page.places) == per_page
            for left, top, width, height in page.places:
                assert left + width <= page.width and top + height <= page.height


def test_caption_below_the_photo(tmp_path):
    layout = schemas.ExportPrint(paper="A5", caption="title", turn=False)
    pdf = tmp_path / "pages.pdf"
    photo = _photo(tmp_path, (900, 600), "white")
    print_pages.write_pdf([(photo, "Hügel im Nebel " * 20)], pdf, layout)
    (page,) = _pages(pdf.read_bytes())
    width, height = _drawn(page)
    assert 115 <= width <= 128, "as long as the photo is wide"
    assert 2 <= height <= 5


def test_colours_of_a_profile_are_converted(tmp_path):
    # Its red and blue are swapped compared to sRGB, which is easy to see.
    srgb = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    swapped = srgb.replace(b"rXYZ", b"tmp_").replace(b"bXYZ", b"rXYZ")
    swapped = swapped.replace(b"tmp_", b"bXYZ")
    photo = _photo(tmp_path, (300, 200), (255, 0, 0), icc_profile=swapped)
    pdf = tmp_path / "pages.pdf"
    print_pages.write_pdf([(photo, "")], pdf, schemas.ExportPrint(paper="10x15"))
    (page,) = _pages(pdf.read_bytes())
    red, _, blue = page[page.shape[0] // 2, page.shape[1] // 2]
    assert blue > 200 > 60 > red
