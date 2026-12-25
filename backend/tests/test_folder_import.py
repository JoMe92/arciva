"""Folders with photos and videos, imported with the folders they were in."""

import uuid
from datetime import datetime
from io import BytesIO
from types import SimpleNamespace

import av
import numpy as np
import pytest
from PIL import Image
from sqlalchemy import select

from backend.app import models
from backend.app.decoding import films
from backend.app.services import jobs, videos
from backend.app.services.folders import clean_folder, is_export_folder
from backend.app.services.pairing import sync_project_pairs

from test_image_pipeline import USER_ID, _export  # noqa: F401


def _jpeg(color) -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (64, 48), color).save(buffer, "JPEG")
    return buffer.getvalue()


def _video(color=(200, 30, 30), seconds=3, suffix="mp4") -> bytes:
    """Black for half a second, then one color."""
    buffer = BytesIO()
    with av.open(buffer, "w", format=suffix) as file:
        stream = file.add_stream("mpeg4", rate=10)
        stream.width, stream.height, stream.pix_fmt = 320, 240, "yuv420p"
        for number in range(seconds * 10):
            pixels = np.full(
                (240, 320, 3), color if number >= 5 else (0, 0, 0), np.uint8
            )
            for packet in stream.encode(av.VideoFrame.from_ndarray(pixels, "rgb24")):
                file.mux(packet)
        for packet in stream.encode():
            file.mux(packet)
    return buffer.getvalue()


@pytest.fixture
def upload(client, monkeypatch, app):
    """Uploads a file like the browser and processes it like the worker."""
    from backend.worker import worker

    async def later(*_):
        return None

    monkeypatch.setattr(jobs, "enqueue", later)

    async def _upload(name, data, folder=None, project=None):
        path = f"/v1/projects/{project}/uploads/init" if project else "/v1/uploads/init"
        body = {
            "filename": name,
            "size_bytes": len(data),
            "mime": "application/octet-stream",
            "folder": folder,
        }
        begun = await client.post(path, json=body)
        assert begun.status_code == 201, begun.text
        asset_id = begun.json()["asset_id"]
        headers = {"X-Upload-Token": begun.json()["upload_token"]}
        sent = await client.put(
            f"/v1/uploads/{asset_id}", content=data, headers=headers
        )
        assert sent.status_code == 200, sent.text
        done = await client.post("/v1/uploads/complete", json={"asset_id": asset_id})
        assert done.status_code == 200, done.text
        if done.json()["status"] == "DUPLICATE":
            return done.json()["asset_id"]
        result = await worker.ingest_asset({}, asset_id)
        return result.get("duplicate_of", asset_id)

    return _upload


def _root() -> str:
    # The tests share a library.
    return f"Shoot {uuid.uuid4().hex[:8]}"


async def _names(client, **params):
    page = (await client.get("/v1/image-hub/assets", params=params)).json()
    return {asset["original_filename"] for asset in page["assets"]}


def test_folder_names():
    assert clean_folder("2026\\05_May\\") == "2026/05_May"
    assert clean_folder("/../a//./b\n") == "a/b"
    assert clean_folder("") is clean_folder(None) is clean_folder("../") is None
    assert len(clean_folder("x" * 900)) == 500
    for name in ("a/Export", "03_Exports", "Delivery 2026", "x/bearbeitet/web"):
        assert is_export_folder(name), name
    for name in ("2026/05", "Original", "Videos", "Exportmesse", "Final"):
        assert not is_export_folder(name), name


@pytest.mark.asyncio
async def test_library_keeps_the_folders(client, upload):
    root = _root()
    one = await upload("one.jpg", _jpeg("red"), f"{root}\\05")
    await upload("two.jpg", _jpeg("green"), f"{root}/05/Trip")
    await upload("three.jpg", _jpeg("blue"), f"{root}/06")
    await upload("other.jpg", _jpeg("navy"), f"{root} 2")

    folders = (await client.get("/v1/image-hub/folders")).json()
    counts = {f["path"]: f["asset_count"] for f in folders if root in f["path"]}
    assert counts == {
        root: 3,
        f"{root}/05": 2,
        f"{root}/05/Trip": 1,
        f"{root}/06": 1,
        f"{root} 2": 1,
    }
    shown = await _names(client, mode="folder", folder=root)
    assert shown == {"one.jpg", "two.jpg", "three.jpg"}
    assert await _names(client, mode="folder", folder=f"{root}/05/Trip") == {"two.jpg"}
    # The search knows the names of folders.
    search = f'{{"search": "{root.split()[1]} trip"}}'
    assert await _names(client, mode="all", filters=search) == {"two.jpg"}
    detail = (await client.get(f"/v1/assets/{one}")).json()
    assert detail["folders"] == [f"{root}/05"]


@pytest.mark.asyncio
async def test_same_file_in_two_folders(client, upload):
    root, data = _root(), _jpeg("orange")
    first = await upload("a.jpg", data, f"{root}/Export")
    assert await upload("a.jpg", data, f"{root}/Delivery") == first
    detail = (await client.get(f"/v1/assets/{first}")).json()
    assert detail["folders"] == [f"{root}/Delivery", f"{root}/Export"]
    assert detail["exported"]
    # It is no export any more once the same file is among the originals.
    assert await upload("a.jpg", data, f"{root}/Original") == first
    detail = (await client.get(f"/v1/assets/{first}")).json()
    assert detail["folders"][0] == f"{root}/Original"
    assert not detail["exported"]
    folders = (await client.get("/v1/image-hub/folders")).json()
    assert {f["asset_count"] for f in folders if root in f["path"]} == {1}


@pytest.mark.asyncio
async def test_exports_are_told_apart(client, upload):
    root = _root()
    await upload("IMG_1.jpg", _jpeg("teal"), f"{root}/Original")
    await upload("IMG_1.jpg", _jpeg("pink"), f"{root}/Export")

    async def exported(origin):
        params = {"folder": root, "filters": f'{{"origin": "{origin}"}}'}
        page = (await client.get("/v1/image-hub/assets", params=params)).json()
        return [asset["exported"] for asset in page["assets"]]

    assert await exported("export") == [True]
    assert await exported("original") == [False]
    params = {"filters": '{"origin": "x"}'}
    assert (await client.get("/v1/image-hub/assets", params=params)).status_code == 422


@pytest.mark.asyncio
async def test_pairs_stay_in_their_folder(client, upload, TestSessionLocal):
    response = await client.post("/v1/projects", json={"title": "Folders"})
    project = response.json()["id"]
    root = _root()
    places = [
        ("IMG_1.CR3", f"{root}/05/Original"),
        ("IMG_1.jpg", f"{root}/05/Export"),
        ("IMG_1.CR3", f"{root}/06/RAW"),
        ("IMG_1.jpg", f"{root}/06/JPEG"),
        ("IMG_1.jpg", f"{root}/07"),
        # Without folders, as before.
        ("IMG_1.CR3", None),
        ("IMG_1.jpg", None),
    ]
    ids = []
    async with TestSessionLocal() as db:
        from backend.app.services.folders import remember_folder

        for name, folder in places:
            asset = models.Asset(
                user_id=USER_ID,
                original_filename=name,
                mime="image/jpeg",
                size_bytes=1,
                status=models.AssetStatus.READY,
            )
            db.add(asset)
            await db.flush()
            if entry := remember_folder(asset, folder):
                db.add(entry)
            db.add(
                models.ProjectAsset(
                    user_id=USER_ID, project_id=uuid.UUID(project), asset_id=asset.id
                )
            )
            ids.append(str(asset.id))
        await db.commit()
        await sync_project_pairs(db, uuid.UUID(project))

    photos = (await client.get(f"/v1/projects/{project}/assets")).json()
    by_id = {photo["id"]: photo for photo in photos}
    partner = [by_id[id_].get("paired_asset_id") for id_ in ids]
    assert partner == [None, None, ids[3], ids[2], None, ids[6], ids[5]]
    assert [by_id[id_]["exported"] for id_ in ids] == [False, True] + [False] * 5
    assert {photo["basename"] for photo in photos} == {"IMG_1"}


@pytest.mark.asyncio
async def test_folders_of_another_account(client, app, upload, TestSessionLocal):
    from backend.app.security import get_current_user

    root, data = _root(), _jpeg("purple")
    mine = await upload("mine.jpg", data, f"{root}/Mine")
    video = await upload("mine.mp4", _video((30, 30, 200)), root)
    other = models.User(id=uuid.uuid4(), email=f"{uuid.uuid4()}@x.de", password_hash="")
    async with TestSessionLocal() as db:
        db.add(other)
        await db.commit()
    app.dependency_overrides[get_current_user] = lambda: other
    try:
        assert (await client.get("/v1/image-hub/folders")).json() == []
        assert not await _names(client, mode="folder", folder=root)
        assert (await client.get(f"/v1/assets/{video}/video")).status_code == 404
        theirs = await upload("theirs.jpg", data, f"{root}/Theirs")
        assert theirs != mine
        assert await _names(client, mode="folder", folder=root) == {"theirs.jpg"}
        search = '{"search": "mine"}'
        assert not await _names(client, mode="all", filters=search)
    finally:
        del app.dependency_overrides[get_current_user]
    assert await _names(client, mode="folder", folder=root) == {"mine.jpg", "mine.mp4"}


@pytest.mark.asyncio
async def test_video(client, upload, TestSessionLocal):
    root, data = _root(), _video()
    response = await client.post("/v1/projects", json={"title": "Videos"})
    project = response.json()["id"]
    video = await upload("Clip.MP4", data, f"{root}/Videos", project)

    page = (await client.get("/v1/image-hub/assets", params={"folder": root})).json()
    (shown,) = page["assets"]
    assert (shown["type"], shown["width"], shown["height"]) == ("VIDEO", 320, 240)
    # Not the black beginning.
    preview = await client.get(shown["preview_url"])
    red, green, _ = Image.open(BytesIO(preview.content)).getpixel((160, 120))
    assert red > 150 and green < 90

    for kinds, count in (('["VIDEO"]', 1), ('["JPEG"]', 0), ('["RAW", "VIDEO"]', 1)):
        params = {"folder": root, "filters": f'{{"types": {kinds}}}'}
        page = (await client.get("/v1/image-hub/assets", params=params)).json()
        assert page["total"] == count, kinds

    whole = await client.get(f"/v1/assets/{video}/video")
    assert whole.content == data
    assert whole.headers["content-type"] == "video/mp4"
    part = await client.get(
        f"/v1/assets/{video}/video", headers={"Range": "bytes=10-19"}
    )
    assert (part.status_code, part.content) == (206, data[10:20])

    turned = await client.post(
        "/v1/image-hub/assets:turn", json={"asset_ids": [video], "quarters": 1}
    )
    assert turned.json() == []

    async with TestSessionLocal() as db:
        asset = await db.scalar(
            select(models.Asset).where(models.Asset.id == uuid.UUID(video))
        )
    job = await client.post(
        "/v1/export-jobs",
        json={
            "project_id": project,
            "photo_ids": [str(asset.id)],
            "settings": {"include_location": True},
        },
    )
    job = (await client.get(f"/v1/export-jobs/{job.json()['id']}")).json()
    assert job["status"] == "completed", job
    download = await client.get(job["download_url"])
    assert download.content == data
    assert download.headers["content-type"] == "video/mp4"
    assert "clip.mp4" in download.headers["content-disposition"].lower()


@pytest.mark.asyncio
async def test_videos_that_begin_alike_are_kept(upload):
    root = _root()
    first = await upload("1.mp4", _video(seconds=3), root)
    assert await upload("2.mp4", _video(seconds=4), root) != first


@pytest.mark.asyncio
async def test_damaged_video_is_kept(client, upload):
    video = await upload("broken.mov", b"no video at all", _root())
    detail = (await client.get(f"/v1/assets/{video}")).json()
    assert detail["status"] == "READY"
    assert "DERIVATIVES_FAILED" in detail["metadata_warnings"]


def test_picture_is_upright(tmp_path):
    path = tmp_path / "phone.mp4"
    with av.open(str(path), "w") as file:
        stream = file.add_stream("mpeg4", rate=10)
        stream.width, stream.height, stream.pix_fmt = 320, 240, "yuv420p"
        pixels = np.zeros((240, 320, 3), np.uint8)
        pixels[:, :160] = 255
        for packet in stream.encode(av.VideoFrame.from_ndarray(pixels, "rgb24")):
            file.mux(packet)
        for packet in stream.encode():
            file.mux(packet)
    data = path.read_bytes()
    # The matrix of the track: a quarter clockwise, like a phone held upright.
    one = (1 << 16).to_bytes(4, "big")
    minus, zero = (-(1 << 16)).to_bytes(4, "big", signed=True), bytes(4)
    plain = one + zero * 3 + one
    turned = zero + one + zero + minus + zero
    place = data.index(plain, data.index(b"tkhd"))
    path.write_bytes(data[:place] + turned + data[place + len(plain) :])

    image = Image.open(BytesIO(videos.picture(path)))
    assert image.size == (240, 320)
    # What was on the left is at the top.
    assert image.getpixel((120, 40))[0] > 200 > 60 > image.getpixel((120, 280))[0]


@pytest.mark.asyncio
async def test_too_large_file_is_refused_at_once(client, monkeypatch):
    from backend.app.routers import uploads

    settings = SimpleNamespace(max_upload_mb=1)
    monkeypatch.setattr(uploads, "get_settings", lambda: settings)
    body = {"filename": "a.mp4", "size_bytes": 2_000_000, "mime": "video/mp4"}
    response = await client.post("/v1/uploads/init", json=body)
    assert response.status_code == 413
    assert response.json()["detail"] == "The file is larger than 1 MB."


@pytest.mark.asyncio
async def test_what_needs_photos_refuses_videos(client, upload):
    root = _root()
    response = await client.post("/v1/projects", json={"title": "Videos"})
    project = response.json()["id"]
    ids = [
        await upload("clip.mp4", _video(), root, project),
        await upload("photo.jpg", _jpeg((9, 90, 200)), root, project),
    ]
    for path, body in (
        ("/v1/galleries", {"title": "Mine", "photo_ids": ids}),
        (
            "/v1/export-jobs",
            {"photo_ids": ids, "settings": {"print_pages": {}}},
        ),
        (
            f"/v1/projects/{project}/merges",
            {"kind": "hdr", "asset_ids": ids},
        ),
    ):
        refused = await client.post(path, json=body)
        assert refused.status_code == 422, refused.text
        assert "Videos" in refused.text or "videos" in refused.text


@pytest.mark.asyncio
async def test_album_of_originals_and_videos(client):
    filters = {"types": ["VIDEO"], "origin": "original"}
    body = {"name": "Clips", "filters": filters}
    saved = await client.put("/v1/smart-albums", json=body)
    assert saved.status_code == 200, saved.text
    assert saved.json()["filters"] == filters
    # The tests share an account.
    path = f"/v1/smart-albums/{saved.json()['id']}"
    assert (await client.delete(path)).status_code == 204


@pytest.mark.asyncio
async def test_library_pairs_leave_out_exports(client, TestSessionLocal):
    from backend.app.services.pairing import library_pairs

    taken_at = datetime(2025, 7, 1, 12)
    name = uuid.uuid4().hex
    ids = []
    async with TestSessionLocal() as db:
        for extension, folder in (("jpg", "a"), ("raf", "a"), ("jpg", "a/Export")):
            asset = models.Asset(
                user_id=USER_ID,
                original_filename=f"{name}.{extension}",
                format="RAW" if extension == "raf" else "JPEG",
                mime="image/jpeg",
                size_bytes=1,
                status=models.AssetStatus.READY,
                taken_at=taken_at,
            )
            db.add(asset)
            await db.flush()
            db.add(
                models.AssetFolder(
                    asset_id=asset.id,
                    user_id=USER_ID,
                    path=folder,
                    exported=folder.endswith("Export"),
                )
            )
            ids.append(asset.id)
        await db.flush()
        jpeg, raw, _ = ids
        pairs = await library_pairs(db, USER_ID, ids)
        assert pairs == {jpeg: raw, raw: raw}
        await db.rollback()


@pytest.mark.parametrize(
    "suffix", ["mp4", "mov", "3gp", "matroska", "avi", "mpegts", "asf"]
)
def test_formats_of_videos(suffix):
    assert films.picture(BytesIO(_video(suffix=suffix)), 10**6)[:2] == b"\xff\xd8"


def test_other_formats_with_the_name_of_a_video_are_refused():
    with pytest.raises(av.error.FFmpegError):
        films.picture(BytesIO(_video(suffix="nut")), 10**6)
