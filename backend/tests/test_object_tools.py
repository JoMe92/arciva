"""Finding and removing objects. The models are replaced, as they are large."""

import asyncio
import base64
import hashlib
import os
import shutil
import threading
import time
import uuid
from io import BytesIO

import httpx
import numpy as np
import pytest
from fastapi import HTTPException
from PIL import Image, ImageCms

from backend.app import models
from backend.app.leaving import unless_left
from backend.app.services import (
    edit_images,
    edit_models,
    model_files,
    object_tools,
    object_views,
)
from backend.app.services.edit_models import ModelFile
from backend.app.services.derivatives import LARGE_PREVIEW_VARIANT, THUMB_VARIANT
from backend.app.storage import PosixStorage

from test_image_pipeline import add_photo  # noqa: F401


def _photo(size=(600, 400)) -> bytes:
    with BytesIO() as buffer:
        Image.new("RGB", size, (90, 90, 90)).save(buffer, format="JPEG", quality=95)
        return buffer.getvalue()


def _png(image: Image.Image) -> bytes:
    with BytesIO() as buffer:
        image.save(buffer, format="PNG")
        return buffer.getvalue()


async def _with_preview(add_photo, data=None, name="photo.jpg"):  # noqa: F811
    data = data or _photo()
    asset = await add_photo(data, name)
    storage = PosixStorage.from_env()
    for variant in (LARGE_PREVIEW_VARIANT, THUMB_VARIANT):
        storage.derivative_path(asset.sha256, variant, "jpg").write_bytes(data)
    return asset


class FakeModel:
    """Remembers what it was asked."""

    asked: list[tuple[str, dict]] = []

    def __init__(self, name):
        self.name = name

    def run(self, outputs, inputs, options=None):
        self.asked.append((self.name, inputs))
        if self.name == "vision_encoder.onnx":
            return [np.zeros((1, 2, 2, 2), np.float32)] * 3
        if self.name == "migan.onnx":
            image, keep = inputs["image"], inputs["mask"]
            return [np.where(keep == 0, 7, image).astype(np.uint8)]
        masks = np.full((1, 1, 3, 256, 256), -20, np.float32)
        masks[..., :128] = 4
        return [np.array([[[0.5, 0.9, 0.7]]], np.float32), masks]


@pytest.fixture
def no_views(client):
    """All tests share a folder."""
    for file in PosixStorage.from_env().object_views.glob("*"):
        file.unlink()


@pytest.fixture
def model(monkeypatch, no_views):
    monkeypatch.setattr(object_tools, "open_model", FakeModel)
    monkeypatch.setattr(FakeModel, "asked", [])
    object_tools._seen.clear()
    return FakeModel


class SlowModel:
    """Calculates until it is told to stop, like a real one."""

    def __init__(self):
        self.started = threading.Event()
        self.stopped = threading.Event()

    def run(self, outputs, inputs, options):
        self.started.set()
        for _ in range(1000):
            if options.terminate:
                self.stopped.set()
                raise RuntimeError("Exiting due to terminate flag being set to true.")
            time.sleep(0.01)
        raise AssertionError("nobody has stopped it")


@pytest.mark.asyncio
async def test_find_object(client, add_photo, model):  # noqa: F811
    asset = await _with_preview(add_photo)
    url = f"/v1/assets/{asset.id}/objects"
    points = [{"x": 0.25, "y": 0.5}, {"x": 1, "y": 0, "keep": False}]
    response = await client.post(url, json={"points": points})
    assert response.status_code == 200, response.text
    found = response.json()
    assert found["scores"] == pytest.approx([0.5, 0.9, 0.7])
    assert len(found["masks"]) == 3
    mask = np.frombuffer(base64.b64decode(found["masks"][0]), np.uint8)
    mask = mask.reshape(256, 256)
    assert (mask[0, 0], mask[0, 255]) == (191, 0)
    (_, seen), (_, asked) = model.asked
    assert seen["pixel_values"].shape == (1, 3, 1024, 1024)
    assert asked["input_points"].tolist() == [[[[256, 512], [1024, 0]]]]
    assert asked["input_labels"].tolist() == [[[1, 0]]]

    # The next click does not look at the whole photo again.
    await client.post(url, json={"points": points[:1]})
    assert [name for name, _ in model.asked].count("vision_encoder.onnx") == 1

    for wrong in ([], [{"x": 1.5, "y": 0}], points * 21):
        assert (await client.post(url, json={"points": wrong})).status_code == 422


@pytest.mark.asyncio
async def test_prepare_before_the_first_tap(client, add_photo, model):  # noqa: F811
    asset = await _with_preview(add_photo)
    url = f"/v1/assets/{asset.id}/objects"
    assert (await client.post(f"{url}/prepare")).status_code == 204
    body = {"points": [{"x": 0.5, "y": 0.5}]}
    assert (await client.post(url, json=body)).status_code == 200
    assert [name for name, _ in model.asked].count("vision_encoder.onnx") == 1


@pytest.mark.asyncio
async def test_a_photo_is_looked_at_once(client, add_photo, model):  # noqa: F811
    asset = await _with_preview(add_photo)
    url = f"/v1/assets/{asset.id}/objects"
    looked = lambda: [name for name, _ in model.asked].count(  # noqa: E731
        "vision_encoder.onnx"
    )
    body = {"points": [{"x": 0.5, "y": 0.5}]}
    first = (await client.post(url, json=body)).json()

    # After a restart, or when other photos needed the room.
    object_tools._seen.clear()
    assert (await client.post(url, json=body)).json() == first
    assert looked() == 1

    # A file that was cut off is no reason to fail.
    (file,) = PosixStorage.from_env().object_views.iterdir()
    file.write_bytes(file.read_bytes()[:100])
    object_tools._seen.clear()
    assert (await client.post(url, json=body)).json() == first
    assert looked() == 2

    # It goes with the photo.
    PosixStorage.from_env().remove_derivatives(asset.sha256)
    assert not list(PosixStorage.from_env().object_views.iterdir())


def test_only_the_last_views_are_kept(no_views, monkeypatch):
    monkeypatch.setattr(object_views, "KEEP", 2)
    seen = [np.arange(4, dtype=np.float32), np.ones((2, 2), np.float32)]
    for age, name in enumerate(("a", "b")):
        object_views.save(f"{name}/preview.jpg", seen)
        file = object_views._file(f"{name}/preview.jpg")
        os.utime(file, (1000 + age, 1000 + age))
    loaded = object_views.load("a/preview.jpg")
    assert loaded and all(np.array_equal(*pair) for pair in zip(loaded, seen))
    object_views.save("c/preview.jpg", seen)
    # "a" was used after "b".
    assert object_views.load("b/preview.jpg") is None
    assert object_views.load("a/preview.jpg") and object_views.load("c/preview.jpg")


def test_a_full_disk_only_costs_time(no_views, monkeypatch):
    usage = shutil.disk_usage("/")._replace(free=1)
    monkeypatch.setattr(object_views.shutil, "disk_usage", lambda _: usage)
    object_views.save("full/preview.jpg", [np.ones(3, np.float32)])
    assert object_views.load("full/preview.jpg") is None


@pytest.mark.asyncio
async def test_model_stops_when_nobody_waits(monkeypatch):
    slow = SlowModel()
    monkeypatch.setattr(object_tools, "open_model", lambda name: slow)
    image = Image.new("RGBA", (40, 30), (0, 0, 0, 0))
    work = asyncio.create_task(object_tools.fill(_png(image)))
    assert await asyncio.to_thread(slow.started.wait, 5)
    # What waits behind it does not begin at all.
    waiting = asyncio.create_task(object_tools.fill(_png(image)))
    await asyncio.sleep(0)
    waiting.cancel()
    work.cancel()
    for task in (work, waiting):
        with pytest.raises(asyncio.CancelledError):
            await task
    assert await asyncio.to_thread(slow.stopped.wait, 5)


@pytest.mark.asyncio
async def test_work_ends_with_the_request():
    class Leaving:
        async def is_disconnected(self):
            return True

    class Staying:
        async def is_disconnected(self):
            return False

    ended = asyncio.Event()

    async def work():
        try:
            await asyncio.sleep(60)
        finally:
            ended.set()

    async def broken():
        raise ValueError("no image")

    async def quick():
        return 7

    with pytest.raises(HTTPException):
        await unless_left(Leaving(), work())
    assert ended.is_set()
    assert await unless_left(Staying(), quick()) == 7
    with pytest.raises(ValueError):
        await unless_left(Staying(), broken())


@pytest.mark.asyncio
async def test_objects_of_others(
    client, add_photo, model, TestSessionLocal  # noqa: F811
):
    asset = await _with_preview(add_photo)
    async with TestSessionLocal() as session:
        user = models.User(
            id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
        )
        session.add(user)
        await session.flush()
        (await session.get(models.Asset, asset.id)).user_id = user.id
        await session.commit()
    body = {"points": [{"x": 0.5, "y": 0.5}]}
    response = await client.post(f"/v1/assets/{asset.id}/objects", json=body)
    assert response.status_code == 404
    response = await client.post(f"/v1/assets/{asset.id}/objects/prepare")
    assert response.status_code == 404
    assert not model.asked


@pytest.mark.asyncio
async def test_fill(client, model):
    image = Image.new("RGBA", (40, 30), (100, 110, 120, 255))
    image.paste((1, 2, 3, 0), (10, 10, 20, 20))
    response = await client.post("/v1/edit-tools/fill", content=_png(image))
    assert response.status_code == 200, response.text
    filled = Image.open(BytesIO(response.content))
    assert (filled.mode, filled.size) == ("RGB", (40, 30))
    assert filled.getpixel((5, 5)) == (100, 110, 120)
    assert filled.getpixel((15, 15)) == (7, 7, 7)

    for wrong in (
        b"text",
        _png(Image.new("RGB", (40, 30))),
        _png(Image.new("RGBA", (1025, 10))),
    ):
        response = await client.post("/v1/edit-tools/fill", content=wrong)
        assert response.status_code == 422


@pytest.mark.asyncio
async def test_model_files(client, monkeypatch, tmp_path):
    content = b"a model"
    requests = []

    def answer(request):
        requests.append(request)
        return httpx.Response(200, content=content)

    class Loading:
        HTTPError = httpx.HTTPError

        @staticmethod
        def stream(method, url, **options):
            loader = httpx.Client(transport=httpx.MockTransport(answer))
            return loader.stream(method, url)

    monkeypatch.setattr(edit_models, "folder", lambda: tmp_path / "models")
    monkeypatch.setattr(model_files, "httpx", Loading)
    good = ModelFile("https://example.com/a", hashlib.sha256(content).hexdigest())
    monkeypatch.setitem(edit_models.FILES, "migan.onnx", good)
    for _ in range(2):
        response = await client.get("/v1/edit-models/migan.onnx")
        assert (response.status_code, response.content) == (200, content)
    assert len(requests) == 1

    # Something else than expected is not kept.
    name = "vision_encoder.onnx"
    response = await client.get(f"/v1/edit-models/{name}")
    assert response.status_code == 503
    assert [path.name for path in (tmp_path / "models").iterdir()] == ["migan.onnx"]
    assert (await client.get("/v1/edit-models/other.onnx")).status_code == 404


def test_colors_for_the_screen():
    """Parts of a photo look like its preview, which browsers turn into sRGB."""
    # Has red and blue the other way round.
    profile = bytearray(
        ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    )
    red, blue = profile.index(b"rXYZ"), profile.index(b"bXYZ")
    profile[red : red + 4], profile[blue : blue + 4] = b"bXYZ", b"rXYZ"
    storage, asset_id = PosixStorage.from_env(), uuid.uuid4()

    def shown(image, **options):
        with BytesIO() as buffer:
            image.save(buffer, "PNG", **options)
            name = edit_images.store(storage, asset_id, buffer.getvalue())
        path = storage.edit_images(asset_id) / f"{name}.png"
        with Image.open(path) as kept:
            # Exports use the values of the photo.
            assert kept.getpixel((1, 1)) == image.getpixel((1, 1))
        return Image.open(BytesIO(edit_images.for_screen(path))).getpixel((1, 1))

    # Transparent places keep their colors, as soft edges need them.
    part = Image.new("RGBA", (4, 4), (200, 60, 30, 0))
    changed = shown(part, icc_profile=bytes(profile))
    assert changed == pytest.approx((30, 60, 200, 0), abs=3)
    assert shown(part) == (200, 60, 30, 0)
    mask = Image.new("L", (4, 4), 99)
    assert shown(mask, icc_profile=bytes(profile)) == 99
