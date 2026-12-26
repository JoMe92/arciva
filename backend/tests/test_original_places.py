"""Originals in folders by year and month, with the names they had."""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import PurePosixPath

import pytest
from sqlalchemy import select, update

from backend.app import files, models
from backend.app.originals import OriginalsUnavailable
from backend.app.services import accounts, original_places, trash
from backend.app.services.annotations import sidecar_path
from backend.app.services.original_places import arrange, safe_name, store_new
from backend.app.storage import PosixStorage

from test_image_pipeline import _jpeg, add_photo  # noqa: F401
from test_originals_location import drive  # noqa: F401

JULY = datetime(2024, 7, 14, 12, 30, tzinfo=timezone.utc)


@pytest.fixture
def places(drive, monkeypatch, TestSessionLocal):  # noqa: F811
    monkeypatch.setattr(original_places, "SessionLocal", TestSessionLocal)
    return drive


@pytest.fixture
def account(TestSessionLocal):
    async def _account(name: str) -> uuid.UUID:
        async with TestSessionLocal() as db:
            email = f"{name}@{uuid.uuid4().hex}.example"
            user = models.User(email=email, password_hash="x")
            db.add(user)
            await db.commit()
            return user.id

    return _account


@pytest.fixture
def store(places, TestSessionLocal):
    """Bring a file to its place, the way an import does."""

    async def _store(user_id, name, taken_at=JULY, content=None) -> models.Asset:
        storage = PosixStorage.from_env()
        async with TestSessionLocal() as db:
            asset = models.Asset(
                user_id=user_id,
                original_filename=name,
                mime="image/jpeg",
                size_bytes=5,
                status=models.AssetStatus.READY,
                sha256=uuid.uuid4().hex * 2,
                taken_at=taken_at,
            )
            db.add(asset)
            await db.commit()
            received = storage.temp_path_for(str(asset.id))
            received.write_bytes(content or asset.id.bytes)
            await store_new(db, storage, asset, received, taken_at)
            assert not received.exists()
            return asset

    return _store


@pytest.fixture
def place(places, TestSessionLocal):
    """Account, folder and name of a photo, whose file has to be there."""

    async def _place(asset) -> str:
        async with TestSessionLocal() as db:
            key = await db.scalar(
                select(models.Asset.storage_uri).where(models.Asset.id == asset.id),
                execution_options={"include_deleted": True},
            )
        path = PosixStorage.from_env().path_from_key(key)
        assert path.read_bytes() == asset.id.bytes
        return str(PurePosixPath(key).relative_to("originals"))

    return _place


@pytest.fixture
def change(TestSessionLocal):
    async def _change(asset, **values):
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == asset.id)
                .values(**values)
                .execution_options(include_deleted=True)
            )
            await db.commit()

    return _change


@pytest.mark.parametrize(
    "name, expected",
    [
        ("DSCF1234.JPG", "DSCF1234.JPG"),
        ("Gr\u00f6\u00dfe 1.jpg", "Gr\u00f6\u00dfe 1.jpg"),
        # The same letter, written as two characters by macOS.
        ("Gro\u0308\u00dfe.jpg", "Gr\u00f6\u00dfe.jpg"),
        ("../../etc/passwd", "passwd"),
        ("C:\\photos\\a.jpg", "a.jpg"),
        ('a<b>:"|?*.jpg', "a_b______.jpg"),
        ("line\nbreak.jpg", "line_break.jpg"),
        (".hidden.jpg", "hidden.jpg"),
        ("CON.jpg", "_CON.jpg"),
        ("...", "photo"),
        ("", "photo"),
    ],
)
def test_names_that_every_drive_accepts(name, expected):
    assert safe_name(name) == expected


def test_long_names_keep_their_extension():
    name = safe_name("\u00fc" * 300 + ".jpg")
    assert name.endswith("\u00fc.jpg") and len(name.encode()) <= 180


@pytest.mark.asyncio
async def test_folders_and_numbers(store, place, account):
    user = await account("Jonas.Test")
    first = await store(user, "DSCF1.JPG")
    second = await store(user, "dscf1.jpg", datetime(2024, 7, 20, tzinfo=timezone.utc))
    undated = await store(user, "scan.jpg", None)
    folder = (await place(first)).split("/")[0]
    assert folder.startswith("jonas.test")
    assert await place(first) == f"{folder}/2024/07/DSCF1.JPG"
    # Many network drives cannot tell both apart.
    assert await place(second) == f"{folder}/2024/07/dscf1-1.jpg"
    assert await place(undated) == f"{folder}/undated/scan.jpg"


@pytest.mark.asyncio
async def test_files_of_a_shot_share_their_number(store, place, account):
    user = await account("pairs")
    later = datetime(2024, 7, 21, tzinfo=timezone.utc)
    first = await store(user, "DSCF7.RAF")
    # Another shot after the counter of the camera started again.
    jpeg = await store(user, "DSCF7.JPG", later)
    raw = await store(user, "DSCF7.RAF", later)
    partner = await store(user, "DSCF7.JPG")
    names = [PurePosixPath(await place(a)).name for a in (first, partner, raw, jpeg)]
    assert names == ["DSCF7.RAF", "DSCF7.JPG", "DSCF7-1.RAF", "DSCF7-1.JPG"]


@pytest.mark.asyncio
async def test_accounts_have_their_own_folders(store, place, account):
    one, two = await account("same.name"), await account("same.name")
    first = PurePosixPath(await place(await store(one, "a.jpg")))
    second = PurePosixPath(await place(await store(two, "a.jpg")))
    assert first.name == second.name == "a.jpg"
    assert first.parts[0] != second.parts[0]


@pytest.mark.asyncio
async def test_files_of_others_are_not_overwritten(store, place, places, account):
    user = await account("strangers")
    first = PurePosixPath(await place(await store(user, "a.jpg")))
    folder = places.folder / first.parent
    (folder / "b.jpg").write_text("from somewhere else")
    (folder / "c.raf.xmp").write_text("left over")
    assert (await place(await store(user, "b.jpg"))).endswith("/b-1.jpg")
    assert (await place(await store(user, "c.raf"))).endswith("/c-1.raf")
    assert (folder / "b.jpg").read_text() == "from somewhere else"


@pytest.mark.asyncio
async def test_photo_moves_with_its_date(store, place, change, account):
    user = await account("dates")
    raw = await store(user, "DSCF8.RAF")
    jpeg = await store(user, "DSCF8.JPG")
    march = datetime(2023, 3, 5, tzinfo=timezone.utc)
    await store(user, "DSCF8.JPG", march)
    storage = PosixStorage.from_env()
    sidecar_path(storage.path_from_key(raw.storage_uri)).write_text("stars")

    new = datetime(2023, 3, 9, tzinfo=timezone.utc)
    await change(raw, taken_at=new)
    # In the trash too, so that it is right when it comes back.
    await change(jpeg, taken_at=new, trashed_at=datetime.now(timezone.utc))
    assert await arrange(storage) >= 2
    assert (await place(raw)).endswith("/2023/03/DSCF8-1.RAF")
    assert (await place(jpeg)).endswith("/2023/03/DSCF8-1.JPG")
    moved = storage.path_from_key(f"originals/{await place(raw)}")
    assert sidecar_path(moved).read_text() == "stars"
    old = storage.path_from_key(raw.storage_uri)
    assert not old.exists() and not sidecar_path(old).exists()
    assert not list((storage.root / "moving").iterdir())
    assert await arrange(storage) == 0


@pytest.mark.asyncio
async def test_lost_files_are_not_looked_for_at_each_start(
    store, change, place, account, TestSessionLocal, monkeypatch
):
    asset = await store(await account("lost"), "gone.jpg")
    storage = PosixStorage.from_env()
    path = storage.path_from_key(asset.storage_uri)
    data = path.read_bytes()
    path.unlink()
    await change(asset, taken_at=datetime(2022, 1, 2, tzinfo=timezone.utc))
    await arrange(storage)

    async with TestSessionLocal() as db:
        look = original_places._misplaced
        assert asset.id not in await look(db, since=None, earlier_too=False)
        # What a user changes is always looked at.
        assert asset.id in await look(db, since=JULY, earlier_too=False)
    long_ago = datetime.now(timezone.utc) - timedelta(days=8)
    await change(asset, given_up_at=long_ago)
    path.write_bytes(data)
    await arrange(storage)
    assert (await place(asset)).endswith("/2022/01/gone.jpg")


@pytest.fixture
def earlier(places, TestSessionLocal, account):
    """A photo of an earlier version, named after its checksum."""

    async def _earlier(user_id, name="old.jpg"):
        storage = PosixStorage.from_env()
        async with TestSessionLocal() as db:
            asset = models.Asset(
                id=uuid.uuid4(),
                user_id=user_id,
                original_filename=name,
                mime="image/jpeg",
                size_bytes=16,
                status=models.AssetStatus.READY,
                sha256=uuid.uuid4().hex * 2,
                taken_at=JULY,
            )
            path = storage.original_path_for(asset.sha256, ".jpg")
            path.write_bytes(asset.id.bytes)
            asset.storage_uri = storage.storage_key_for(path)
            db.add(asset)
            await db.commit()
        return asset

    return _earlier


@pytest.mark.asyncio
async def test_earlier_photos_wait_for_the_command(earlier, place, account):
    asset = await earlier(await account("earlier"))
    storage = PosixStorage.from_env()
    await arrange(storage)
    assert await place(asset) == f"{asset.sha256}.jpg"
    assert await arrange(storage, earlier_too=True) >= 1
    assert (await place(asset)).endswith("/2024/07/old.jpg")


@pytest.mark.asyncio
@pytest.mark.parametrize("stopped", ["before", "after"])
async def test_interrupted_move_is_finished(
    earlier, place, account, monkeypatch, stopped
):
    asset = await earlier(await account("crash"))
    storage = PosixStorage.from_env()
    move_files = original_places._move_files

    def crash(*args):
        if stopped == "after":
            move_files(*args)
        raise RuntimeError("the computer is off")

    with monkeypatch.context() as patch:
        patch.setattr(original_places, "_move_files", crash)
        with pytest.raises(RuntimeError):
            await arrange(storage, earlier_too=True)
    await arrange(storage)
    assert (await place(asset)).endswith("/2024/07/old.jpg")
    assert not list((storage.root / "moving").iterdir())


@pytest.mark.asyncio
async def test_drive_disappears_during_a_move(
    earlier, place, places, account, monkeypatch
):
    asset = await earlier(await account("gone"))
    storage = PosixStorage.from_env()
    move_files = original_places._move_files

    def disconnect(*args):
        places.disconnect()
        return move_files(*args)

    with monkeypatch.context() as patch:
        patch.setattr(original_places, "_move_files", disconnect)
        with pytest.raises(OSError):
            await arrange(storage, earlier_too=True)
    assert not list(places.folder.iterdir())
    places.connect()
    await arrange(storage)
    assert (await place(asset)).endswith("/2024/07/old.jpg")


@pytest.mark.asyncio
async def test_lost_file_is_not_hidden_by_an_empty_one(earlier, account, places):
    asset = await earlier(await account("lost"))
    storage = PosixStorage.from_env()
    storage.path_from_key(asset.storage_uri).unlink()
    await arrange(storage, earlier_too=True)
    assert not [p for p in places.folder.rglob("old*.jpg") if not p.stat().st_size]


@pytest.mark.asyncio
async def test_deleting_after_a_move(store, change, account, TestSessionLocal):
    asset = await store(await account("deleted"), "gone.jpg")
    storage = PosixStorage.from_env()
    async with TestSessionLocal() as db:
        known = await db.get(models.Asset, asset.id)
        march = datetime(2023, 3, 5, tzinfo=timezone.utc)
        await change(asset, taken_at=march, trashed_at=march)
        await arrange(storage)
        async with TestSessionLocal() as other:
            key = (
                await other.scalars(
                    select(models.Asset.storage_uri).where(models.Asset.id == asset.id),
                    execution_options={"include_deleted": True},
                )
            ).one()
        assert key != known.storage_uri and storage.has_original(key)
        # It was read before the photo moved.
        await trash.delete_for_good(db, [known], storage)
    assert not storage.has_original(key)


@pytest.mark.asyncio
async def test_import(places, add_photo, db_session):  # noqa: F811
    from backend.worker import worker

    data = _jpeg(color=(61, 122, 33))
    asset = await add_photo(data, "Urlaub.jpg", imported=False)
    assert (await worker.ingest_asset({}, str(asset.id))).get("ok")
    stored = await db_session.get(models.Asset, asset.id, populate_existing=True)
    assert PurePosixPath(stored.storage_uri).name == "Urlaub.jpg"
    # Processing again reads the file from there and leaves it.
    assert (await worker.ingest_asset({}, str(asset.id))).get("ok")
    again = await db_session.get(models.Asset, asset.id, populate_existing=True)
    assert again.storage_uri == stored.storage_uri
    assert places.storage.has_original(again.storage_uri)


@pytest.mark.asyncio
async def test_failed_copy_can_be_repeated(
    places, add_photo, db_session, monkeypatch  # noqa: F811
):
    from backend.worker import worker

    def full(*_args):
        raise OSError("No space left")

    asset = await add_photo(_jpeg(color=(9, 22, 133)), "full.jpg", imported=False)
    with monkeypatch.context() as patch:
        patch.setattr(PosixStorage, "move_to_originals", full)
        assert "error" in await worker.ingest_asset({}, str(asset.id))
    assert places.storage.temp_path_for(str(asset.id)).exists()
    assert (await worker.ingest_asset({}, str(asset.id))).get("ok")
    stored = await db_session.get(models.Asset, asset.id, populate_existing=True)
    assert PurePosixPath(stored.storage_uri).name == "full.jpg"
    assert places.storage.has_original(stored.storage_uri)


@pytest.mark.asyncio
async def test_deleted_account_leaves_no_folder(
    store, place, places, account, TestSessionLocal
):
    gone, kept = await account("anna"), await account("ben")
    photo, other = await store(gone, "a.jpg"), await store(kept, "a.jpg")
    folder = places.folder / (await place(photo)).split("/")[0]

    async def delete() -> None:
        async with TestSessionLocal() as db:
            await accounts.delete_marked(db, PosixStorage.from_env())

    async with TestSessionLocal() as db:
        await accounts.mark_deleted(db, await db.get(models.User, gone))
        await db.commit()
    places.disconnect()
    with pytest.raises(OriginalsUnavailable):
        await delete()
    places.connect()
    assert folder.is_dir()
    await delete()
    assert not folder.exists()
    await place(other)


def test_a_virus_scanner_looks_at_the_file(tmp_path, monkeypatch):
    """Windows refuses to move a file that somebody else has open."""
    source, target = tmp_path / "a", tmp_path / "b"
    source.write_bytes(b"photo")
    replace, refusals = os.replace, [1, 2]

    def _replace(*paths):
        if refusals:
            refusals.pop()
            raise PermissionError(13, "in use")
        replace(*paths)

    monkeypatch.setattr(files.os, "replace", _replace)
    monkeypatch.setattr(files, "REPLACE_ATTEMPTS", 2)
    with pytest.raises(PermissionError):
        files.replace_patiently(source, target)
    refusals.append(1)
    files.replace_patiently(source, target)
    assert target.read_bytes() == b"photo"
