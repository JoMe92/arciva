"""Backups of the database, and another computer that takes over with one."""

from __future__ import annotations

import asyncio
import shutil
import sqlite3
import uuid
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest
import pytest_asyncio
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from backend.app import models, storage as storage_module
from backend.app.db import configure_sqlite
from backend.app.originals import LocationState
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import (
    ai_consent,
    backup_copy,
    backup_restore,
    backups,
    lost_previews,
    original_places,
    photo_analysis,
    photo_source,
    sounds,
)
from backend.app.services.app_settings import get_app_setting, set_app_setting
from backend.app.services.derivatives import find_preview
from backend.app.storage import PosixStorage
from backend.tools import restore_backup

from test_accounts import _login, account, browser, owner  # noqa: F401
from test_fast_import import _raw
from test_image_pipeline import _jpeg

NOON = datetime(2026, 12, 20, 12, tzinfo=timezone.utc)
DAY = timedelta(days=1)


class Server:
    """A computer with its own database and previews, and a drive like that of others."""

    def __init__(self, name: str, root: Path, drive: Path, monkeypatch) -> None:
        media = root / name / "media"
        for folder in ("uploads", "originals", "derivatives", "exports"):
            (media / folder).mkdir(parents=True)
        self.database = root / name / "arciva.db"
        self.engine = create_async_engine(f"sqlite+aiosqlite:///{self.database}")
        configure_sqlite(self.engine)
        self.session = async_sessionmaker(
            self.engine, expire_on_commit=False, class_=AsyncSession
        )
        self.settings = SimpleNamespace(
            fs_root=str(media),
            fs_uploads_dir=str(media / "uploads"),
            fs_originals_dir=str(drive),
            fs_derivatives_dir=str(media / "derivatives"),
            fs_exports_dir=str(media / "exports"),
            originals_dir=str(drive),
            backup_dir="",
            backup_interval_hours=24,
            secret_key="the same on all of them",
            redis_url="",
        )
        self._monkeypatch = monkeypatch

    def use(self) -> "Server":
        """From here on, the code runs on this computer."""
        for module in (storage_module, backups, restore_backup):
            self._monkeypatch.setattr(module, "get_settings", lambda: self.settings)
        for module in (backups, lost_previews):
            self._monkeypatch.setattr(module, "SessionLocal", self.session)
        self._monkeypatch.setattr(backups, "own_engine", self.engine)
        self._monkeypatch.setattr(restore_backup, "engine", self.engine)
        return self

    @property
    def storage(self) -> PosixStorage:
        return PosixStorage.from_env()

    def state(self) -> LocationState:
        return self.storage.location._look_and_note()

    async def photo(self, user_id: uuid.UUID, name: str, data: bytes) -> models.Asset:
        sha = backup_restore.sha256_file
        key = f"originals/anna/2026/12/{name}"
        path = self.storage.path_from_key(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        async with self.session() as db:
            photo = models.Asset(
                user_id=user_id,
                original_filename=name,
                mime="image/jpeg",
                size_bytes=len(data),
                sha256=sha(path),
                storage_uri=key,
                status=models.AssetStatus.READY,
                metadata_json={"Make": "Ünï"},
            )
            db.add(photo)
            await db.commit()
        return photo


@pytest_asyncio.fixture
async def servers(app, tmp_path, monkeypatch):
    drive = tmp_path / "nas"
    drive.mkdir()
    pair = [Server(name, tmp_path, drive, monkeypatch) for name in ("old", "new")]
    # The test runs on one disk, which would keep fewer backups.
    monkeypatch.setattr(backups, "_is_same_disk", lambda *_: False)
    old = pair[0].use()
    await ensure_base_schema(old.engine)
    old.storage.location.mark()
    async with old.session() as db:
        anna = models.User(
            email="anna@example.com", password_hash="x", originals_folder="anna"
        )
        db.add(anna)
        await db.commit()
    old.anna = anna.id
    yield pair
    for server in pair:
        await server.engine.dispose()


# --- when, and which ones stay ---


def test_old_backups_become_fewer():
    dates = [NOON - n * DAY for n in range(400)]
    kept = sorted(backups.to_keep(dates, same_disk=False), reverse=True)
    assert kept[:7] == dates[:7]
    assert 12 <= len(kept) <= 17
    assert NOON - kept[-1] < timedelta(days=31 * backups.MONTHS)
    assert backups.to_keep(dates, same_disk=True) == set(dates[:3])
    assert backups.to_keep([], same_disk=False) == set()


@pytest.mark.parametrize(
    ("hour", "age", "due"),
    [(3, 20, True), (3, 10, False), (12, 30, False), (12, 37, True)],
)
def test_backups_are_made_at_night(hour, age, due):
    at = NOON.replace(hour=hour)
    state = {"made_at": (at - timedelta(hours=age)).isoformat()}
    assert backups.is_due(state, at, DAY) is due


def test_a_failure_is_not_repeated_at_once():
    assert backups.is_due({}, NOON, DAY)
    state = {"problem": "full", "tried_at": (NOON - timedelta(minutes=5)).isoformat()}
    assert not backups.is_due(state, NOON, DAY)
    assert backups.is_due(state, NOON + timedelta(hours=1), DAY)
    hourly = {"made_at": (NOON - timedelta(minutes=61)).isoformat()}
    assert backups.is_due(hourly, NOON, timedelta(hours=1))


def test_nothing_is_copied_that_does_not_fit(tmp_path, monkeypatch):
    here, there = tmp_path / "here", tmp_path / "there"
    here.mkdir(), there.mkdir()
    (here / "song.flac").write_bytes(b"music")
    # Somebody uploads it at the moment.
    (here / "next.part").write_bytes(b"mus")
    space = SimpleNamespace(free=backups.RESERVED_BYTES + 4)
    monkeypatch.setattr(backups.shutil, "disk_usage", lambda _: space)
    with pytest.raises(backups.BackupProblem, match="too little free space"):
        backups.copy_files(here, there, NOON)
    space.free += 1
    assert backups.copy_files(here, there, NOON) == 1
    assert [path.name for path in there.iterdir()] == ["song.flac"]
    # The space is only needed for what is new.
    space.free = 0
    assert backups.copy_files(here, there, NOON) == 0


def test_masks_stay_as_long_as_a_backup_may_need_them(tmp_path):
    here, there = tmp_path / "here", tmp_path / "there"
    (here / "a").mkdir(parents=True)
    there.mkdir()
    (here / "a" / "one.png").write_bytes(b"one")
    (here / "a" / "two.png").write_bytes(b"two")
    assert backups.copy_files(here, there, NOON) == 2
    assert backups.copy_files(here, there, NOON) == 0
    (here / "a" / "one.png").unlink()
    backups.copy_files(here, there, NOON)
    backups.copy_files(here, there, NOON + 100 * DAY)
    assert (there / "a" / "one.png").read_bytes() == b"one"
    backups.copy_files(here, there, NOON + 200 * DAY)
    assert not (there / "a" / "one.png").exists()
    assert (there / "a" / "two.png").exists()


# --- making one ---


@pytest.mark.asyncio
async def test_a_backup_is_complete(servers):
    old, _ = servers
    await old.photo(old.anna, "one.jpg", _jpeg())
    mask = old.storage.root / "edits" / str(uuid.uuid4()) / "mask.png"
    mask.parent.mkdir(parents=True)
    mask.write_bytes(b"mask")
    async with old.session() as db:
        now = datetime.now(timezone.utc)
        times = dict(started_at=now, expires_at=now, ends_at=now)
        db.add(models.Lease(kind="develop", subject_id=uuid.uuid4(), **times))
        await db.commit()
    assert await backups.back_up()
    seen = await backups.overview()
    assert (seen.photos, seen.problem, seen.running, seen.late) == (1, None, False, 0)
    folder = Path(old.settings.originals_dir) / backups.FOLDER
    assert seen.folder == str(folder)
    [backup] = backups.found_in(folder)
    assert backup.rows["assets"] == 1
    assert "leases" not in backup.rows
    assert (folder / "edits" / mask.parent.name / "mask.png").read_bytes() == b"mask"
    assert not (old.storage.root / "backup-in-work").exists()
    assert not list(folder.glob("*.part"))


@pytest.mark.asyncio
async def test_no_second_copy_of_music_on_the_same_disk(servers, monkeypatch):
    old, _ = servers
    song = old.storage.root / "sounds" / str(old.anna) / "song.flac"
    song.parent.mkdir(parents=True)
    song.write_bytes(b"music")
    folder = Path(old.settings.originals_dir) / backups.FOLDER
    monkeypatch.setattr(backups, "_is_same_disk", lambda *_: True)
    assert await backups.back_up()
    assert not (folder / "sounds").exists()
    monkeypatch.setattr(backups, "_is_same_disk", lambda *_: False)
    assert await backups.back_up()
    assert (folder / "sounds" / str(old.anna) / "song.flac").is_file()


@pytest.mark.asyncio
async def test_a_damaged_copy_does_not_count(servers, monkeypatch):
    old, _ = servers
    assert await backups.back_up()
    copy = backup_copy.copy_database

    async def one_row_less(engine, target):
        rows = await copy(engine, target)
        with closing(sqlite3.connect(target)) as db:
            db.execute("DELETE FROM users")
            db.commit()
        return rows

    monkeypatch.setattr(backup_copy, "copy_database", one_row_less)
    assert not await backups.back_up()
    seen = await backups.overview()
    assert "0 rows of users instead of 1" in seen.problem
    assert seen.made_at is not None
    assert len(backups.found_in(Path(seen.folder))) == 1


@pytest.mark.asyncio
async def test_no_backup_without_the_drive(servers):
    old, _ = servers
    drive = Path(old.settings.originals_dir)
    drive.rename(drive.with_name("away"))
    drive.mkdir()
    assert not await backups.back_up()
    assert "not connected" in (await backups.overview()).problem
    # Nothing was written to the disk behind the mount point.
    assert not list(drive.iterdir())


@pytest.mark.asyncio
async def test_a_folder_of_its_own_must_stay_the_same(servers, tmp_path):
    old, _ = servers
    usb = tmp_path / "usb"
    old.settings.backup_dir = str(usb)
    assert not await backups.back_up()
    assert "does not exist" in (await backups.overview()).problem
    usb.mkdir()
    assert await backups.back_up()
    assert (await backups.overview()).folder == str(usb)
    usb.rename(tmp_path / "away")
    usb.mkdir()
    assert not await backups.back_up()
    assert not list(usb.iterdir())


@pytest.mark.asyncio
async def test_too_little_space(servers, monkeypatch):
    monkeypatch.setattr(
        backups.shutil, "disk_usage", lambda _: SimpleNamespace(free=1024**3)
    )
    assert not await backups.back_up()
    assert "too little free space" in (await backups.overview()).problem


@pytest.mark.asyncio
async def test_the_owner_asks_for_one(servers):
    old, _ = servers
    old.settings.backup_interval_hours = 0
    await backups._look(lambda: True)
    assert (await backups.overview()).made_at is None
    await backups.ask_for_one()
    assert (await backups.overview()).running
    # Even while photos arrive.
    await backups._look(lambda: False)
    seen = await backups.overview()
    assert seen.made_at and not seen.running


@pytest.mark.asyncio
async def test_a_long_import_does_not_put_it_off_for_ever(servers):
    async def look_during_import() -> datetime | None:
        await backups._look(lambda: False)
        return (await backups.overview()).made_at

    async def note(age: timedelta) -> datetime:
        made = backups.now() - age
        await backups._note(made_at=made.isoformat(), problem=None)
        return made

    assert await look_during_import() is None
    recent = await note(timedelta(days=1.6))
    assert await look_during_import() == recent
    old = await note(timedelta(days=3.1))
    assert await look_during_import() > old


# --- another computer takes over ---


@pytest.mark.asyncio
async def test_another_computer_takes_over(servers):
    old, new = servers
    photo = await old.photo(old.anna, "one.jpg", _jpeg())
    moved = await old.photo(old.anna, "moved.jpg", _jpeg(color=(9, 9, 9)))
    lost = await old.photo(old.anna, "lost.jpg", _jpeg(color=(1, 9, 1)))
    raw = await old.photo(old.anna, "raw.DNG", _raw(0.3))
    mask = old.storage.root / "edits" / str(photo.id) / "mask.png"
    mask.parent.mkdir(parents=True)
    mask.write_bytes(b"mask")
    table = old.storage.lookup_table("0" * 64)
    table.parent.mkdir()
    table.write_bytes(b"table")
    song = models.Sound(
        id=uuid.uuid4(),
        user_id=old.anna,
        title="Song",
        seconds=1,
        suffix=".flac",
        sha256="1" * 64,
        size_bytes=5,
    )
    music = sounds.path_of(old.storage, song)
    music.parent.mkdir(parents=True)
    music.write_bytes(b"music")
    # Deleted before the backup, but an earlier one may need it.
    deleted = Path(old.settings.originals_dir, backups.FOLDER, backups.MUSIC)
    deleted = deleted / str(old.anna) / f"{uuid.uuid4()}.mp3"
    deleted.parent.mkdir(parents=True)
    deleted.write_bytes(b"deleted")
    async with old.session() as db:
        db.add(song)
        # Not the same as no value at all.
        await set_app_setting(db, "nothing", None)
        await set_app_setting(db, "number", 5)
        await db.commit()
    assert await backups.back_up()

    # Since the backup, a photo came, one moved and one was deleted.
    drive = Path(old.settings.originals_dir)
    (drive / "anna" / "2027").mkdir()
    (drive / "anna" / "2027" / "new.jpg").write_bytes(_jpeg(color=(200, 0, 0)))
    (drive / "anna/2026/12/moved.jpg").rename(drive / "anna/2027/moved.jpg")
    (drive / "anna/2026/12/lost.jpg").unlink()
    (drive / "holiday.jpg").write_bytes(_jpeg(color=(0, 0, 200)))

    new.use()
    [backup] = backups.found_in(drive / backups.FOLDER)
    result = await backup_restore.restore(backup, new.engine, tell=lambda _: None)
    assert result == (1, 1, 1, ["lost.jpg"], {"anna@example.com": 1})
    assert new.state() == LocationState.CONNECTED
    assert (new.storage.edit_images(photo.id) / "mask.png").read_bytes() == b"mask"
    assert new.storage.lookup_table("0" * 64).read_bytes() == b"table"
    [found] = (new.storage.root / "sounds" / str(old.anna)).iterdir()
    assert (found.name, found.read_bytes()) == (music.name, b"music")
    async with new.session() as db:
        found = await db.get(models.Asset, photo.id)
        assert found.metadata_json == {"Make": "Ünï"}
        assert (await db.get(models.Asset, moved.id)).storage_uri.endswith(
            "2027/moved.jpg"
        )
        assert await get_app_setting(db, "number") == 5
        [added] = await db.scalars(
            select(models.Asset).where(models.Asset.status == "QUEUED")
        )
        assert (added.user_id, added.original_filename) == (old.anna, "new.jpg")

    # All previews come back. The RAW photo is also developed again.
    await lost_previews.make_all_again(lambda: True)
    async with new.session() as db:
        assert find_preview(await db.get(models.Asset, photo.id), new.storage)
        assert not find_preview(await db.get(models.Asset, lost.id), new.storage)
        assert (await db.get(models.Asset, raw.id)).developed is False
        assert await get_app_setting(db, lost_previews.WANTED) is False

    # The earlier server comes back, and does not write any more.
    old.use()
    assert old.state() == LocationState.TAKEN_OVER
    assert not await backups.back_up()
    assert "taken over" in (await backups.overview()).problem
    drive.rename(drive.with_name("away"))
    assert old.state() == LocationState.TAKEN_OVER
    drive.with_name("away").rename(drive)

    # The new one goes on with backups, and the old one can take over again.
    new.use()
    assert await backups.back_up()
    old.use()
    newest = backups.found_in(drive / backups.FOLDER)[0]
    with pytest.raises(backup_restore.RestoreError, match="--replace"):
        await backup_restore.restore(newest, old.engine)
    await backup_restore.restore(newest, old.engine, replace=True, tell=lambda _: None)
    assert old.state() == LocationState.CONNECTED
    assert list(old.storage.root.glob("before-restore-*.db"))
    async with old.session() as db:
        assert await db.scalar(select(func.count(models.Asset.id))) == 5
    new.use()
    assert new.state() == LocationState.TAKEN_OVER


@pytest.mark.asyncio
@pytest.mark.parametrize("source", [None, "phone"])
async def test_a_photo_that_is_found_again_may_be_from_a_phone(servers, source):
    old, new = servers
    photo = await old.photo(old.anna, "one.jpg", _jpeg())
    async with old.session() as db:
        (await db.get(models.Asset, photo.id)).source = source
        await db.commit()
    assert await backups.back_up()
    drive = Path(old.settings.originals_dir)
    (drive / "anna/2026/12/new.jpg").write_bytes(_jpeg(color=(200, 0, 0)))
    new.use()
    [backup] = backups.found_in(drive / backups.FOLDER)
    result = await backup_restore.restore(backup, new.engine, tell=lambda _: None)
    async with new.session() as db:
        [found] = await db.scalars(
            select(models.Asset).where(models.Asset.status == "QUEUED")
        )
        assert found.original_filename == "new.jpg"
        # The AI asks before it sees such a photo.
        # On a new computer also without a trace of a phone, as it could have come later.
        assert found.source == "unknown"
        found.status = models.AssetStatus.READY
        await db.commit()
        assert await photo_analysis.queue_photos(db, old.anna, [found.id]) == 0
        # One answer for all of them.
        await photo_source.set_source(db, old.anna, [found.id], "not-phone")
        assert await photo_analysis.queue_photos(db, old.anna, [found.id]) == 1
    assert result.in_doubt == {"anna@example.com": 1}


@pytest.mark.asyncio
async def test_a_second_attempt_on_a_new_computer_still_doubts(servers):
    """The drive was not connected the first time."""
    old, new = servers
    assert await backups.back_up()
    originals = Path(old.settings.originals_dir)
    [backup] = backups.found_in(originals / backups.FOLDER)
    (originals / "anna/2026/12").mkdir(parents=True, exist_ok=True)
    (originals / "anna/2026/12/new.jpg").write_bytes(_jpeg(color=(200, 0, 0)))
    new.use()
    first = await backup_restore.restore(backup, new.engine, tell=lambda _: None)
    assert first.in_doubt == {"anna@example.com": 1}
    async with new.session() as db:
        await db.execute(delete(models.Asset))
        await ai_consent.doubt_others(db, None)
        await db.commit()
    again = await backup_restore.restore(
        backup, new.engine, replace=True, tell=lambda _: None
    )
    assert again.in_doubt == {"anna@example.com": 1}


@pytest.mark.asyncio
async def test_a_backup_that_is_up_to_date_leaves_no_question(servers):
    old, new = servers
    await old.photo(old.anna, "one.jpg", _jpeg())
    assert await backups.back_up()
    new.use()
    [backup] = backups.found_in(Path(old.settings.originals_dir) / backups.FOLDER)
    result = await backup_restore.restore(backup, new.engine, tell=lambda _: None)
    assert (result.added, result.in_doubt) == (0, {})
    async with new.session() as db:
        assert await db.scalar(select(models.Asset.source)) is None


@pytest.mark.asyncio
@pytest.mark.parametrize("version", ["this one", "without photos of a phone"])
async def test_a_backup_can_be_older_than_the_phone(servers, version):
    """The server that is replaced knows more about the phone, and the last answer."""
    old, _ = servers
    assert await backups.back_up()
    drive = Path(old.settings.originals_dir)
    [backup] = backups.found_in(drive / backups.FOLDER)
    photo = await old.photo(old.anna, "new.jpg", _jpeg(color=(200, 0, 0)))
    async with old.session() as db:
        if version == "this one":
            (await db.get(models.Asset, photo.id)).source = "phone"
        await db.commit()
    await backup_restore.restore(backup, old.engine, replace=True, tell=lambda _: None)
    async with old.session() as db:
        [found] = await db.scalars(
            select(models.Asset).where(models.Asset.status == "QUEUED")
        )
        assert found.source == ("unknown" if version == "this one" else None)
        found.status = models.AssetStatus.READY
        await db.commit()
        queued = await photo_analysis.queue_photos(db, old.anna, [found.id])
        assert queued == (0 if version == "this one" else 1)


PHOTO = {"source": "phone", "kind": "photo", "kind_by": "model"}
LETTER = {"source": "phone", "kind": "document", "kind_by": "user"}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "consent, in_backup, now, after",
    [
        ("no", {}, PHOTO, PHOTO),
        ("photos", PHOTO, LETTER, LETTER),
        ("photos", LETTER, PHOTO, LETTER),
        ("photos", PHOTO, {"needs_consent": "yes"}, {"needs_consent": "yes"}),
        ("photos", PHOTO, {"source": "unknown"}, {"source": "unknown"}),
        # The user has taken back what the backup says.
        (
            "photos",
            {**PHOTO, "kind_by": "user"},
            {**PHOTO, "kind_by": "rule"},
            {**PHOTO, "kind_by": "rule"},
        ),
        ("no", {}, {"source": "not-phone"}, {}),
    ],
)
async def test_what_was_said_about_a_photo_survives_a_restore(
    servers, consent, in_backup, now, after
):
    old, _ = servers
    photo = await old.photo(old.anna, "one.jpg", _jpeg())

    async def change(values):
        async with old.session() as db:
            row = await db.get(models.Asset, photo.id)
            for name, value in values.items():
                setattr(row, name, value)
            await ai_consent.save(db, old.anna, consent)
            await db.commit()

    await change(in_backup)
    assert await backups.back_up()
    [backup] = backups.found_in(Path(old.settings.originals_dir) / backups.FOLDER)
    await change(now)
    await backup_restore.restore(backup, old.engine, replace=True, tell=lambda _: None)
    async with old.session() as db:
        row = await db.get(models.Asset, photo.id)
        assert {name: getattr(row, name) for name in after} == after
        # Only the last one says nothing of a phone.
        assert await ai_consent.allows(db, row) is (not after)


@pytest.mark.asyncio
@pytest.mark.parametrize("raw_from_phone", [False, True])
async def test_a_file_that_is_newer_than_the_backup_still_protects(
    servers, raw_from_phone
):
    """The JPEG comes back without a capture time, and nobody knows what it shows."""
    old, _ = servers
    taken = datetime(2026, 9, 1, 12, tzinfo=timezone.utc)
    raw = await old.photo(old.anna, "S1.dng", _jpeg())

    async def change(photo, **values):
        async with old.session() as db:
            row = await db.get(models.Asset, photo.id)
            for name, value in values.items():
                setattr(row, name, value)
            await ai_consent.save(db, old.anna, "photos")
            await db.commit()

    await change(raw, taken_at=taken, **(PHOTO if raw_from_phone else {}))
    assert await backups.back_up()
    [backup] = backups.found_in(Path(old.settings.originals_dir) / backups.FOLDER)
    jpeg = await old.photo(old.anna, "S1.jpg", _jpeg(color=(200, 0, 0)))
    await change(jpeg, taken_at=taken, needs_consent="yes", **LETTER)
    await backup_restore.restore(backup, old.engine, replace=True, tell=lambda _: None)
    async with old.session() as db:
        assert not await ai_consent.allows(db, await db.get(models.Asset, raw.id))
        [found] = await db.scalars(
            select(models.Asset).where(models.Asset.original_filename != "S1.dng")
        )
        assert (found.source, found.needs_consent) == ("unknown", "yes")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "in_backup, now, after",
    [("yes", "no", "no"), ("no", "yes", "no"), ("yes", "photos", "photos")],
)
async def test_the_more_careful_answer_survives_a_restore(
    servers, in_backup, now, after
):
    old, _ = servers
    async with old.session() as db:
        await ai_consent.save(db, old.anna, in_backup)
        await db.commit()
    assert await backups.back_up()
    [backup] = backups.found_in(Path(old.settings.originals_dir) / backups.FOLDER)
    async with old.session() as db:
        await ai_consent.save(db, old.anna, now)
        await db.commit()
    await backup_restore.restore(backup, old.engine, replace=True, tell=lambda _: None)
    async with old.session() as db:
        assert await ai_consent.load(db, old.anna) == after


@pytest.mark.asyncio
async def test_a_restore_that_fails_changes_nothing(servers):
    old, new = servers
    assert await backups.back_up()
    drive = Path(old.settings.originals_dir)
    [backup] = backups.found_in(drive / backups.FOLDER)
    new.use()

    async def refuses(which, words):
        with pytest.raises(backup_restore.RestoreError, match=words):
            await backup_restore.restore(which, new.engine, tell=lambda _: None)
        assert not await backup_restore.has_accounts(new.engine)

    newer = backups.Backup(**{**backup.__dict__, "version": "99.0.0"})
    await refuses(newer, "Update this Arciva")
    packed = backup.folder / backups.DATABASE
    data = packed.read_bytes()
    packed.write_bytes(data[:-20] + bytes(20))
    await refuses(backup, "damaged")
    packed.write_bytes(data)
    # An empty mount point: the new server would write to its own disk.
    away = drive.rename(drive.with_name("away"))
    drive.mkdir()
    elsewhere = backups.read(away / backups.FOLDER / backup.folder.name)
    await refuses(elsewhere, "not connected")
    assert not list(drive.iterdir())
    drive.rmdir()
    away.rename(drive)
    old.use()
    assert old.state() == LocationState.CONNECTED


@pytest.mark.asyncio
async def test_a_running_server_is_not_replaced(servers):
    old, _ = servers
    assert await backups.back_up()
    [backup] = backups.found_in(Path(old.settings.originals_dir) / backups.FOLDER)
    other = await asyncio.to_thread(
        sqlite3.connect, old.database, check_same_thread=False
    )
    other.execute("SELECT count(*) FROM users").fetchone()
    with pytest.raises(backup_restore.RestoreError, match="running"):
        await backup_restore.restore(
            backup, old.engine, replace=True, tell=lambda _: None
        )
    other.close()
    assert old.state() == LocationState.CONNECTED


@pytest.mark.asyncio
async def test_the_command(servers, capsys):
    old, new = servers
    assert await restore_backup.bring_back(_options()) == 1
    assert "There is no backup" in capsys.readouterr().err
    await old.photo(old.anna, "one.jpg", _jpeg())
    assert await backups.back_up()
    new.use()
    assert await restore_backup.bring_back(_options(list=True)) == 0
    assert "1 photos" in capsys.readouterr().out
    new.settings.secret_key = "another one"
    assert await restore_backup.bring_back(_options()) == 0
    said = capsys.readouterr().out
    assert "SECRET_KEY" in said and "You can start Arciva" in said


def _options(**changes) -> SimpleNamespace:
    return SimpleNamespace(
        **{"source": None, "list": False, "replace": False} | changes
    )


@pytest.mark.asyncio
async def test_nobody_gets_the_folder_of_the_backups(servers):
    old, _ = servers
    async with old.session() as db:
        user = models.User(email="arciva-backups@example.com", password_hash="x")
        db.add(user)
        await db.flush()
        folder = await original_places.account_folder(db, user.id)
    assert folder == "arciva-backups-2"


# --- requests ---


@pytest.mark.asyncio
async def test_only_the_owner_sees_backups(
    owner, account, browser, monkeypatch  # noqa: F811
):
    asked = []

    async def ask() -> None:
        asked.append(True)

    monkeypatch.setattr(backups, "ask_for_one", ask)
    assert (await owner.get("/v1/backup")).status_code == 200
    assert (await owner.post("/v1/backup")).status_code == 202
    other = browser()
    assert (await _login(other, account)).status_code == 200
    assert (await other.get("/v1/backup")).status_code == 403
    assert (await other.post("/v1/backup")).status_code == 403
    assert len(asked) == 1


@pytest.mark.asyncio
async def test_the_earlier_server_refuses_changes(client, monkeypatch):
    place = PosixStorage.from_env().location
    monkeypatch.setattr(place, "state", lambda: LocationState.TAKEN_OVER)
    answer = await client.post("/v1/projects", json={"title": "Too late"})
    assert answer.status_code == 409
    assert "taken over" in answer.json()["detail"]
    assert (await client.post("/v1/helper/claim", json={})).status_code in (401, 503)
    assert (await client.get("/v1/projects")).status_code == 200
    assert (await client.get("/v1/processing")).json()["originals"] == "taken_over"


@pytest.mark.asyncio
async def test_two_backups_in_the_same_second(servers, monkeypatch):
    moment = backups.now()
    monkeypatch.setattr(backups, "now", lambda: moment)
    first, _ = await backups.make()
    second, _ = await backups.make()
    assert second.made_at > first.made_at


@pytest.mark.asyncio
async def test_a_backup_from_a_raspberry_pi(servers):
    """CI runs this on x64, Windows and macOS. The backup was made on ARM."""
    _, new = servers
    drive = Path(new.settings.originals_dir)
    shutil.rmtree(drive)
    shutil.copytree(Path(__file__).parent / "fixtures/drive-of-an-arm-server", drive)
    new.use()
    [backup] = backups.found_in(drive / backups.FOLDER)
    result = await backup_restore.restore(backup, new.engine, tell=lambda _: None)
    assert result == (0, 0, 0, [], {})
    assert new.state() == LocationState.CONNECTED
    async with new.session() as db:
        [photo] = await db.scalars(select(models.Asset))
        assert photo.metadata_json == {"Make": "Ünï"}
        user = await db.get(models.User, photo.user_id)
        assert user.email == "anna@example.com"
        assert await lost_previews.make_again(db, photo, new.storage)
    original = new.storage.path_from_key(photo.storage_uri)
    assert backup_restore.sha256_file(original) == photo.sha256
    assert (new.storage.edit_images(photo.id) / "mask.png").read_bytes() == b"mask"
