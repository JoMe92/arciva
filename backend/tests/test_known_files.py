"""Devices ask which files they still have to send."""

import hashlib
import uuid
from io import BytesIO
from unittest.mock import AsyncMock

import pytest
from PIL import Image

from backend.app import models
from backend.app.services import jobs, trash
from backend.app.services.known_files import (
    check_files,
    content_keys,
    remember_files,
)
from backend.app.storage import PosixStorage

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


def _photo(comment: bytes = b"") -> bytes:
    """A new picture. The comment changes the file, not the picture."""
    noise = Image.frombytes("RGB", (8, 8), uuid.uuid4().bytes * 12)
    return _with_comment(noise, comment)


def _with_comment(image: Image.Image, comment: bytes) -> bytes:
    with BytesIO() as buffer:
        image.save(buffer, format="JPEG", comment=comment)
        return buffer.getvalue()


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


@pytest.fixture(autouse=True)
def worker(monkeypatch, TestSessionLocal):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(jobs, "create_pool", AsyncMock())
    return worker


@pytest.fixture
def send(client, worker):
    async def _send(data: bytes, *, finish: bool = True, process: bool = True) -> str:
        body = {"filename": "p.jpg", "size_bytes": len(data), "mime": "image/jpeg"}
        start = (await client.post("/v1/uploads/init", json=body)).json()
        url = f"/v1/uploads/{start['asset_id']}"
        headers = {"X-Upload-Token": start["upload_token"]}
        assert (await client.put(url, content=data, headers=headers)).is_success
        if not finish:
            return start["asset_id"]
        body = {"asset_id": start["asset_id"]}
        done = (await client.post("/v1/uploads/complete", json=body)).json()
        asset_id = done.get("asset_id") or start["asset_id"]
        if process:
            result = await worker.ingest_asset({}, asset_id)
            return result.get("duplicate_of", asset_id)
        return asset_id

    return _send


@pytest.fixture
def check(client):
    async def _check(*files: bytes) -> list[tuple[str, str | None]]:
        checksums = [_sha(data) for data in files]
        response = await client.post("/v1/uploads/check", json={"checksums": checksums})
        assert response.status_code == 200, response.text
        found = response.json()["files"]
        assert [file["sha256"] for file in found] == checksums
        return [(file["state"], file["asset_id"]) for file in found]

    return _check


@pytest.mark.asyncio
async def test_only_new_files_have_to_be_sent(send, check):
    known, waiting, new = _photo(), _photo(), _photo()
    ready = await send(known)
    queued = await send(waiting, process=False)

    assert await check(new, known, waiting, known) == [
        ("new", None),
        ("present", ready),
        ("present", queued),
        ("present", ready),
    ]
    assert await check() == []


@pytest.mark.asyncio
async def test_broken_upload_is_sent_again(send, check):
    data = _photo()
    await send(data, finish=False)
    assert await check(data) == [("new", None)]


@pytest.mark.asyncio
async def test_lost_file_is_sent_again(send, check, TestSessionLocal):
    data = _photo()
    asset_id = await send(data)
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(asset_id))
    PosixStorage.from_env().remove_original(asset.storage_uri)
    assert await check(data) == [("new", None)]


@pytest.mark.asyncio
async def test_deleted_files_stay_known(send, check, TestSessionLocal):
    data = _photo()
    asset_id = await send(data)
    storage = PosixStorage.from_env()
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(asset_id)], USER)
    assert await check(data) == [("trashed", asset_id)]

    async def delete(photo: str) -> None:
        async with TestSessionLocal() as db:
            await trash.move_to_trash(db, [uuid.UUID(photo)], USER)
            await trash.empty_trash(
                db, storage, user_id=USER, asset_ids=[uuid.UUID(photo)]
            )

    await delete(asset_id)
    assert await check(data) == [("deleted", None)]

    # The user can still import it on purpose, and delete it once more.
    again = await send(data)
    assert await check(data) == [("present", again)]
    await delete(again)
    assert await check(data) == [("deleted", None)]


@pytest.mark.asyncio
async def test_merged_copy_is_known(send, check, TestSessionLocal):
    picture = Image.frombytes("RGB", (8, 8), uuid.uuid4().bytes * 12)
    first, copy = _with_comment(picture, b"a"), _with_comment(picture, b"b")
    asset_id = await send(first)
    assert await send(copy) == asset_id
    assert await check(first, copy) == [("present", asset_id)] * 2

    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(asset_id)], USER)
        assert await check(copy) == [("trashed", asset_id)]
        await trash.empty_trash(
            db,
            PosixStorage.from_env(),
            user_id=USER,
            asset_ids=[uuid.UUID(asset_id)],
        )
    assert await check(first, copy) == [("deleted", None)] * 2


@pytest.mark.asyncio
async def test_changed_original_is_known_as_it_was_sent(
    send, check, worker, TestSessionLocal
):
    data = _photo()
    asset_id = await send(data)
    storage = PosixStorage.from_env()
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(asset_id))
    changed = _photo(b"written by another program")
    storage.path_from_key(asset.storage_uri).write_bytes(changed)
    assert (await worker.ingest_asset({}, asset_id)).get("ok")

    assert await check(data, changed) == [("present", asset_id)] * 2


@pytest.mark.asyncio
async def test_accounts_learn_nothing_about_each_other(send, check, TestSessionLocal):
    mine, theirs, deleted = _photo(), _photo(), _photo()
    storage = PosixStorage.from_env()
    asset_id = await send(mine)
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="-")
        db.add(other)
        await db.flush()
        path = storage.original_path_for(_sha(theirs), ".jpg")
        path.write_bytes(theirs)
        photo = models.Asset(
            user_id=other.id,
            sha256=_sha(theirs),
            original_filename="other.jpg",
            mime="image/jpeg",
            size_bytes=len(theirs),
            storage_uri=storage.storage_key_for(path),
            status=models.AssetStatus.READY,
        )
        db.add(photo)
        await remember_files(db, other.id, [_sha(deleted)], None)
        await db.commit()

        checksums = [_sha(mine), _sha(theirs), _sha(deleted)]
        found = await check_files(db, storage, other.id, checksums)
        assert [file.state for file in found] == ["new", "present", "deleted"]

    assert await check(mine, theirs, deleted) == [
        ("present", asset_id),
        ("new", None),
        ("new", None),
    ]
    # Both have the file now, and each account finds its own photo.
    own = await send(theirs)
    assert own != str(photo.id)
    assert await check(theirs) == [("present", own)]
    # Nor does the photo tell whether another account has the file, too.
    async with TestSessionLocal() as db:
        for data, id_ in ((mine, asset_id), (theirs, own)):
            asset = await db.get(models.Asset, uuid.UUID(id_))
            assert asset.sha256 == content_keys(_sha(data), asset.user_id)[1]


@pytest.mark.asyncio
async def test_a_photo_deleted_by_another_account_is_not_deleted_here(
    send, check, TestSessionLocal
):
    """The phone deletes what is `deleted`, so this must only be said to who did it."""
    kept, gone = _photo(), _photo()
    storage = PosixStorage.from_env()
    asset_id = await send(kept)
    mine = await send(gone)
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="-")
        db.add(other)
        await db.flush()
        # The other account has deleted the first one, and never had the second one.
        await remember_files(db, other.id, content_keys(_sha(kept), other.id), None)
        await db.commit()
        await trash.move_to_trash(db, [uuid.UUID(mine)], USER)
        await trash.empty_trash(db, storage, user_id=USER, asset_ids=[uuid.UUID(mine)])
        theirs = await check_files(db, storage, other.id, [_sha(kept), _sha(gone)])
        assert [file.state for file in theirs] == ["deleted", "new"]
    assert await check(kept, gone) == [("present", asset_id), ("deleted", None)]


@pytest.mark.asyncio
async def test_many_files_and_wrong_checksums(client):
    async def status(*checksums: str) -> int:
        body = {"checksums": list(checksums)}
        return (await client.post("/v1/uploads/check", json=body)).status_code

    many = [_sha(str(number).encode()) for number in range(1001)]
    assert await status(*many[:1000]) == 200
    assert await status(*many) == 422
    assert await status("abc") == 422
    assert await status(many[0].upper()) == 422
