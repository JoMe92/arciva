"""Films made of the pages of a draft."""

from __future__ import annotations

from io import BytesIO
from pathlib import Path
from uuid import uuid4

import av
import numpy as np
import pytest
from PIL import Image

from backend.app import schemas
from backend.app.services import creation_film
from backend.tests.test_creations import URL, _create, _draft, _export, _photo
from backend.tests.test_image_pipeline import _jpeg, add_photo  # noqa: F401  fixture

RED, BLUE = (200, 30, 30), (30, 30, 200)


def _frames(film) -> list[np.ndarray]:
    with av.open(film) as video:
        return [frame.to_ndarray(format="rgb24") for frame in video.decode(video=0)]


def _middle(frame: np.ndarray) -> np.ndarray:
    height, width = frame.shape[:2]
    return frame[height // 2, width // 2].astype(int)


@pytest.mark.asyncio
async def test_film_of_a_draft(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    draft = _draft(
        [_photo(asset.id, width=2160, height=1131)], [], size=(2160, 1131, "px")
    )
    draft["kind"] = "film"
    draft["document"]["film"] = {"seconds": 1, "transition": "none", "motion": False}
    draft["document"]["pages"][1]["seconds"] = 1.5
    job, content = await _export(client, draft, "MP4")
    assert (job["artifact_filename"], job["progress"]) == ("Summer.mp4", 100)
    with av.open(BytesIO(content)) as video:
        stream = video.streams.video[0]
        assert stream.codec_context.name == "h264"
        # Full HD at most, and both sides even.
        assert (stream.width, stream.height) == (1920, 1006)
        assert stream.pix_fmt == "yuv420p"
    frames = _frames(BytesIO(content))
    assert len(frames) == 75
    # The second page is empty.
    assert _middle(frames[-1]).min() > 250 > _middle(frames[0]).min()


def _two_colors(tmp_path: Path, **film) -> list[np.ndarray]:
    ids = [uuid4(), uuid4()]
    photos = {}
    for id_, color in zip(ids, (RED, BLUE)):
        photos[id_] = tmp_path / f"{id_}.png"
        Image.new("RGB", (320, 200), color).save(photos[id_])
    pages = [[_photo(id_, x=40, y=40, width=240, height=120)] for id_ in ids]
    draft = _draft(*pages, size=(320, 200, "px"))["document"]
    document = schemas.CreationDocument.model_validate(
        {**draft, "film": {"seconds": 2, **film}}
    )
    steps = list(creation_film.write_film(document, photos, tmp_path, "film"))
    # While something moves, it can also be stopped in the middle of a page.
    moves = film.get("motion", True)
    assert [step.pages for step in steps] == ([0, 1, 1, 2] if moves else [1, 2])
    assert [step.share for step in steps][-2:] == [0.75 if moves else 0.5, 1]
    return _frames(str(steps[-1].path))


def test_pages_fade_into_each_other(tmp_path: Path):
    frames = _two_colors(tmp_path, motion=False)
    assert len(frames) == 120
    # The colours stay what they are.
    assert np.abs(_middle(frames[59]) - RED).max() < 8
    assert np.abs(_middle(frames[-1]) - BLUE).max() < 8
    between = _middle(frames[60 + 12])
    assert 90 < between[0] < 140 and 90 < between[2] < 140


def test_pages_move_slowly(tmp_path: Path):
    frames = _two_colors(tmp_path, transition="none")

    def width(frame: np.ndarray) -> int:
        return int((frame[100, :, 1] < 120).sum())

    assert abs(width(frames[0]) - 240) <= 2
    assert 248 <= width(frames[59]) <= 258
    # The next one goes the other way.
    assert width(frames[60]) > width(frames[-1]) + 6


@pytest.mark.asyncio
async def test_a_film_has_an_end(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    draft = _draft(*[[_photo(asset.id)]] * 20)
    draft["document"]["film"] = {"seconds": 60}
    made = await _create(client, draft)
    response = await client.post(f"{URL}/{made['id']}/exports", json={"format": "MP4"})
    assert response.status_code == 409
    assert "20 minutes" in response.json()["detail"]
