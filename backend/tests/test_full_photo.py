import asyncio
import json
import uuid
from io import BytesIO

import pytest
from PIL import Image

from backend.app import models
from backend.app.services import full_photo
from backend.app.services.full_photo import FullPhotos, PhotoKey

from test_image_pipeline import add_photo  # noqa: F401


@pytest.fixture(autouse=True)
def stable_memory(monkeypatch):
    monkeypatch.setattr(full_photo.render_slots, "has_pressure", lambda: False)


def _photo(size=(1200, 800)):
    """Dark, but bright in the right lower quarter."""
    width, height = size
    image = Image.new("RGB", size, (40, 40, 40))
    image.paste((200, 200, 200), (width // 2, height // 2, width, height))
    data = BytesIO()
    image.save(data, "JPEG", quality=95)
    return data.getvalue()


def _region(response):
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "image/jpeg"
    return Image.open(BytesIO(response.content))


@pytest.mark.asyncio
async def test_parts_of_a_photo(client, add_photo, TestSessionLocal):  # noqa: F811
    photo = await add_photo(_photo())
    url = f"/v1/assets/{photo.id}/region"
    part = {"x": 0.55, "y": 0.6, "width": 0.4, "height": 0.3, "photo_width": 9000}

    image = _region(await client.post(url, json=part))
    assert image.size == (480, 240)
    plain = image.getpixel((100, 100))[0]
    assert abs(plain - 200) < 5
    small = _region(await client.post(url, json={**part, "photo_width": 600}))
    assert small.size == (240, 120)

    brighter = {"exposure": {"exposure": 0.3}, "crop": {"rect": None}}
    image = _region(await client.post(url, json={**part, "adjustments": brighter}))
    assert image.getpixel((100, 100))[0] > plain + 10

    async with TestSessionLocal() as db:
        (await db.get_one(models.Asset, photo.id)).turn = 1
        await db.commit()
    # The bright quarter is at the lower left now.
    image = _region(await client.post(url, json=part))
    assert image.size == (320, 360)
    assert image.getpixel((100, 100))[0] < 60

    for wrong in ({"x": 1}, {"width": 0}, {"photo_width": 0}):
        response = await client.post(url, json={**part, **wrong})
        assert response.status_code == 422

    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Asset, photo.id)).user_id = other.id
        await db.commit()
    assert (await client.post(url, json=part)).status_code == 404


@pytest.mark.asyncio
async def test_a_photo_is_read_once_and_forgotten(tmp_path, monkeypatch):
    read = []
    finished = full_photo.arciva_imaging.FinishedPhoto

    def _read(source, *args):
        read.append(source)
        return finished(source, *args)

    monkeypatch.setattr(full_photo.arciva_imaging, "FinishedPhoto", _read)
    keys = []
    for name in "abc":
        path = tmp_path / name
        path.write_bytes(_photo((300, 200)))
        keys.append(PhotoKey(path, None, 0))
    a, b, c = keys
    monkeypatch.setattr(full_photo, "MAX_PHOTOS", 2)
    photos, part = FullPhotos(), (0.0, 0.0, 0.5, 0.5)
    await asyncio.gather(*(photos.region(a, part, 300) for _ in range(5)))
    assert len(read) == 1
    # Only the last two stay.
    for key in (b, a, c, a):
        await photos.region(key, part, 300)
    assert len(read) == 3
    await photos.region(b, part, 300)
    assert len(read) == 4
    monkeypatch.setattr(full_photo, "MAX_PIXELS", 60_000)
    await photos.region(a, part, 300)
    assert list(photos._photos) == [a]
    # And no photo stays for long.
    monkeypatch.setattr(full_photo, "KEEP_SECONDS", 0.01)
    await photos.region(a, part, 300)
    await asyncio.sleep(0.05)
    assert not photos._photos and not photos._timers

    broken = tmp_path / "broken"
    broken.write_bytes(b"no photo")
    with pytest.raises(ValueError):
        await photos.region(PhotoKey(broken, None, 0), part, 300)
    assert not photos._photos


@pytest.mark.asyncio
async def test_other_grain_does_not_need_the_photo_again(tmp_path, monkeypatch):
    read = []
    finished = full_photo.arciva_imaging.FinishedPhoto

    def _read(source, *args):
        read.append(source)
        return finished(source, *args)

    path = tmp_path / "photo"
    path.write_bytes(_photo((900, 600)))
    part = (0.2, 0.3, 0.5, 0.4)
    edits = {
        "crop": {"rect": {"x": 0.1, "y": 0.1, "width": 0.8, "height": 0.8}},
        "look": {
            "strength": 1,
            "adjustments": {"grain": {"amount": 1, "size": "coarse"}},
        },
    }

    def with_grain(**grain):
        grain = {"size": "medium", "profile": "bw-classic-400", "seed": 5, **grain}
        return json.dumps({**edits, "grain": grain})

    wanted = [with_grain(amount=0), with_grain(amount=0.4), with_grain(amount=0.9)]
    whole = [finished(str(path), x, 0, None).region(part, 720) for x in wanted]
    monkeypatch.setattr(full_photo.arciva_imaging, "FinishedPhoto", _read)
    photos = FullPhotos()
    found = [await photos.region(PhotoKey(path, x, 0), part, 720) for x in wanted]
    assert found == whole and len(set(found)) == 3
    assert len(read) == 1
    # The simple grain counts from the corner of the finished photo, as before.
    simple = json.dumps({"grain": {"amount": 0.5, "size": "fine"}})
    assert full_photo.without_film_grain(simple) == (simple, None)


@pytest.mark.asyncio
async def test_a_photo_that_nobody_waits_for_is_not_rendered(monkeypatch):
    rendered, gone = [], set()
    begin = asyncio.Event()
    loop = asyncio.get_running_loop()

    class Finished:
        size = (100, 100)

        def region(self, *_):
            return b"part"

    def finish(key):
        rendered.append(key.adjustments)
        asyncio.run_coroutine_threadsafe(begin.wait(), loop).result()
        return Finished()

    monkeypatch.setattr(full_photo, "LOOK_SECONDS", 0.01)
    monkeypatch.setattr(FullPhotos, "_finish", staticmethod(finish))
    photos = FullPhotos()
    monkeypatch.setattr(
        full_photo.render_slots, "one_photo", full_photo.render_slots.FairLimit(1)
    )

    def ask(value, who):
        async def is_gone():
            return who in gone

        key = PhotoKey("photo.jpg", json.dumps({"value": value}), 0)
        return asyncio.create_task(photos.region(key, (0, 0, 1, 1), 100, is_gone))

    first, second, third = ask(1, "a"), ask(2, "b"), ask(3, "c")
    also_third, last = ask(3, "d"), ask(4, "e")
    await asyncio.sleep(0.05)
    gone |= {"a", "b", "c"}
    for cancelled in (first, second, third):
        with pytest.raises(full_photo.NobodyWaits):
            await cancelled
    begin.set()
    # The other one that waits for the third gets it.
    assert await also_third == await last == b"part"
    values = [json.loads(edits)["value"] for edits in rendered]
    # The first had begun. The second is rendered once somebody asks for it again.
    assert values == [1, 3, 4]
    assert await ask(2, "f") == b"part"
    assert len(rendered) == 4 and not photos._waiting and not photos._started


def _large(path):
    return PhotoKey(
        path, None, 0, owner=uuid.uuid4(), pixels=11520 * 8640, jpeg_width=11520
    )


@pytest.mark.asyncio
async def test_large_jpeg_uses_native_regions_and_shares_only_the_same_result(
    monkeypatch, tmp_path
):
    calls = []

    def read(source, edits, turn, part, width):
        calls.append((source, edits, turn, part, width))
        return str(len(calls)).encode()

    limit = full_photo.render_slots.FairLimit(1)
    monkeypatch.setattr(full_photo.render_slots, "one_photo", limit)
    monkeypatch.setattr(
        full_photo.arciva_imaging, "try_jpeg_region", read, raising=False
    )
    photos = FullPhotos()
    key = _large(tmp_path / "source.jpg")
    part = (0.25, 0.25, 0.1, 0.1)
    request = photos.region
    assert (
        await asyncio.gather(*[request(key, part, 11520) for _ in range(5)])
        == [b"1"] * 5
    )
    assert await request(key, part, 11520) == b"1"
    assert calls == [(str(key.source), None, 0, part, 11520)]
    other = key._replace(owner=uuid.uuid4())
    assert await request(other, part, 11520) == b"2"
    edited = key._replace(adjustments='{"exposure":{"exposure":0.3}}')
    assert await request(edited, part, 11520) == b"3"
    assert calls[-1][1] == edited.adjustments
    monkeypatch.setattr(full_photo, "PART_BYTES", 1)
    assert await request(key, (0.5, 0.25, 0.1, 0.1), 11520) == b"4"
    assert len(photos._recent) == 1
    assert await request(key, part, 11520) == b"5"
    assert not photos._photos and not photos._parts


@pytest.mark.asyncio
async def test_large_jpeg_warms_only_after_moving_and_keeps_serving_parts(
    monkeypatch, tmp_path
):
    start, release = asyncio.Event(), asyncio.Event()
    loop = asyncio.get_running_loop()
    limit = full_photo.render_slots.FairLimit(2, budget=4 * 1024**3)
    monkeypatch.setattr(full_photo.render_slots, "one_photo", limit)
    monkeypatch.setattr(full_photo, "MAX_PIXELS", 100_000_000)
    monkeypatch.setattr(
        full_photo.arciva_imaging,
        "try_jpeg_region",
        lambda *args: b"part",
        raising=False,
    )

    class Finished:
        size = (11520, 8640)

        def region(self, *_):
            return b"warm"

    def finish(key):
        loop.call_soon_threadsafe(start.set)
        asyncio.run_coroutine_threadsafe(release.wait(), loop).result()
        return Finished()

    monkeypatch.setattr(FullPhotos, "_finish", staticmethod(finish))
    photos, key = FullPhotos(), _large(tmp_path / "source.jpg")

    async def at(x):
        return await photos.region(key, (x, 0.1, 0.1, 0.1), 11520)

    assert await at(0.1) == await at(0.1) == b"part"
    assert not photos._photos
    try:
        assert await at(0.2) == b"part"
        await start.wait()
        assert await at(0.3) == b"part"
    finally:
        release.set()
    await photos._photos[key]
    assert await at(0.4) == b"warm"
    assert photos._warming is None


@pytest.mark.asyncio
async def test_native_decline_and_non_jpegs_use_the_full_render(monkeypatch, tmp_path):
    tried = []
    monkeypatch.setattr(
        full_photo.arciva_imaging,
        "try_jpeg_region",
        lambda *args: tried.append(args),
        raising=False,
    )
    path = tmp_path / "source.jpg"
    path.write_bytes(_photo((300, 200)))
    key = _large(path)
    part = (0, 0, 0.2, 0.2)
    for variant, width in (
        (key._replace(jpeg_width=None), 11520),
        (key._replace(turn=1), 11520),
        (key._replace(pixels=60_000_000), 11520),
        (key, 6000),
        (key, 11520),
    ):
        photos = FullPhotos()
        first = await photos.region(variant, part, width)
        second = await photos.region(variant, part, width)
        assert first == second and first.startswith(b"\xff\xd8")
    assert len(tried) == 1


@pytest.mark.asyncio
async def test_region_shortcut_is_after_account_check(
    client, add_photo, TestSessionLocal, monkeypatch  # noqa: F811
):
    photo = await add_photo(_photo())
    url = f"/v1/assets/{photo.id}/region"
    async with TestSessionLocal() as db:
        asset = await db.get_one(models.Asset, photo.id)
        asset.width, asset.height = 11520, 8640
        await db.commit()
    body = {"x": 0.25, "y": 0.25, "width": 0.1, "height": 0.1, "photo_width": 11520}

    class Reader:
        def __init__(self, *args):
            pass

        def region(self, *args):
            return b"part", True

    monkeypatch.setattr(full_photo, "WINDOW_BYTES", 72 * 1024**2)
    monkeypatch.setattr(full_photo.arciva_imaging, "JpegWindow", Reader)
    response = await client.post(url, json=body)
    assert response.content == b"part"
    assert response.headers["cache-control"] == "no-store"
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Asset, photo.id)).user_id = other.id
        await db.commit()
    assert (await client.post(url, json=body)).status_code == 404


@pytest.mark.asyncio
async def test_plain_jpeg_near_the_bottom_prefers_a_full_decode_when_it_fits(
    monkeypatch, tmp_path
):
    """Scanlines still have to process every stripe above the visible area."""
    limit = full_photo.render_slots.FairLimit(2, budget=4 * 1024**3)
    monkeypatch.setattr(full_photo.render_slots, "one_photo", limit)
    monkeypatch.setattr(full_photo, "MAX_PIXELS", 100_000_000)
    calls = []

    def read(*args):
        calls.append(args)
        return b"part"

    monkeypatch.setattr(full_photo.arciva_imaging, "try_jpeg_region", read)
    path = tmp_path / "source.jpg"
    path.write_bytes(_photo((300, 200)))
    key = _large(path)
    low = (0.25, 0.8, 0.1, 0.1)
    photos = FullPhotos()
    assert (await photos.region(key, low, 11520)).startswith(b"\xff\xd8")
    assert not calls and key in photos._photos
    assert await FullPhotos().region(key, (0.25, 0.0, 0.1, 0.1), 11520) == b"part"
    adjusted = key._replace(adjustments='{"exposure":{"exposure":0.3}}')
    assert await FullPhotos().region(adjusted, low, 11520) == b"part"
    busy = FullPhotos()
    with limit.reserve():
        assert await busy.region(key, low, 11520) == b"part"
    # Now the pool has room, but an identical request already has its response.
    assert await busy.region(key, low, 11520) == b"part"
    assert len(calls) == 3
    monkeypatch.setattr(full_photo, "MAX_PIXELS", 50_000_000)
    assert await FullPhotos().region(key, low, 11520) == b"part"


@pytest.mark.asyncio
async def test_window_reuses_rows_only_for_the_same_version_and_view(
    monkeypatch, tmp_path
):
    opened = []
    calls = []

    class Reader:
        def __init__(self, path, budget):
            opened.append((path, budget))

        def region(self, edits, part, width):
            calls.append(part)
            return b"part", len(calls) == 1

    monkeypatch.setattr(full_photo.arciva_imaging, "JpegWindow", Reader)
    monkeypatch.setattr(full_photo, "WINDOW_BYTES", 72 * 1024**2)
    photos = FullPhotos()
    key = _large(tmp_path / "photo")._replace(version="v1")
    part = (0.25, 0.25, 0.1, 0.1)
    assert (
        await asyncio.gather(*[photos.region(key, part, 11520) for _ in range(3)])
        == [b"part"] * 3
    )
    assert await photos.region(key, (0.35, 0.25, 0.1, 0.1), 11520) == b"part"
    assert len(calls) == 2 and opened == [(str(key.source), full_photo.WINDOW_BYTES)]
    assert photos.warmups == 0
    for changed in (
        key._replace(owner=uuid.uuid4()),
        key._replace(version="v2"),
        key._replace(version="v2", adjustments="{}"),
    ):
        assert await photos.region(changed, part, 11520) == b"part"
    assert len(opened) == 4
    monkeypatch.setattr(full_photo, "WINDOW_SECONDS", 0)
    await photos.region(key, (0, 0, 0.1, 0.1), 11520)
    await asyncio.sleep(0)
    assert photos._window is None


@pytest.mark.asyncio
async def test_repeated_restarts_and_pressure(monkeypatch, tmp_path):
    class Reader:
        def __init__(self, *args):
            pass

        def region(self, edits, part, width):
            return b"scan", True

    class Finished:
        size = (11520, 8640)

    limit = full_photo.render_slots.FairLimit(2, budget=4 * 1024**3)
    monkeypatch.setattr(full_photo.render_slots, "one_photo", limit)
    monkeypatch.setattr(full_photo, "MAX_PIXELS", 100_000_000)
    monkeypatch.setattr(full_photo, "WINDOW_BYTES", 72 * 1024**2)
    monkeypatch.setattr(full_photo.arciva_imaging, "JpegWindow", Reader)
    monkeypatch.setattr(
        full_photo.arciva_imaging, "try_jpeg_region", lambda *args: b"single"
    )
    monkeypatch.setattr(FullPhotos, "_finish", staticmethod(lambda key: Finished()))
    photos = FullPhotos()
    key = _large(tmp_path / "photo")._replace(version="v1")

    async def at(y):
        return await photos.region(key, (0, y, 0.1, 0.1), 11520)

    assert await at(0.6) == await at(0.4) == b"scan"
    assert photos.warmups == 0
    # A third scan near the top is still cheap. Only a deeper miss merits a warmup.
    assert await at(0.2) == b"scan"
    assert photos.warmups == 0
    assert await at(0.65) == b"scan"
    assert photos.warmups == 1 and photos._window is None
    await photos._photos[key]
    assert photos.unused_warmups == 0
    monkeypatch.setattr(full_photo.render_slots, "has_pressure", lambda: True)
    assert await at(0.2) == b"single"
    assert not photos._photos and not photos._recent and not photos._window
    assert photos.unused_warmups == 1


@pytest.mark.asyncio
async def test_busy_reader_is_not_reused_or_replaced_after_switch(
    monkeypatch, tmp_path
):
    loop = asyncio.get_running_loop()
    started, release = asyncio.Event(), asyncio.Event()

    class Reader:
        def __init__(self, *args):
            pass

        def region(self, *args):
            loop.call_soon_threadsafe(started.set)
            asyncio.run_coroutine_threadsafe(release.wait(), loop).result()
            return b"first", True

    monkeypatch.setattr(
        full_photo.render_slots,
        "one_photo",
        full_photo.render_slots.FairLimit(2, budget=4 * 1024**3),
    )
    monkeypatch.setattr(full_photo, "WINDOW_BYTES", 72 * 1024**2)
    monkeypatch.setattr(full_photo.arciva_imaging, "JpegWindow", Reader)
    monkeypatch.setattr(
        full_photo.arciva_imaging, "try_jpeg_region", lambda *args: b"single"
    )
    photos = FullPhotos()
    key = _large(tmp_path / "photo")._replace(version="v1")
    part = (0.1, 0.1, 0.1, 0.1)
    first = asyncio.create_task(photos.region(key, part, 11520))
    try:
        await started.wait()
        first.cancel()
        with pytest.raises(asyncio.CancelledError):
            await first
        assert (
            await photos.region(key._replace(owner=uuid.uuid4()), part, 11520)
            == b"single"
        )
    finally:
        release.set()
    await asyncio.gather(*photos._parts.values())
    assert photos._window is None and not photos._reading
    assert len(photos._recent) == 1
