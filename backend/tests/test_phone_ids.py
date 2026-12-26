"""Uploads that bring the ID, the marks and the note about edits from a phone."""

import asyncio
import hashlib
import os
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from io import BytesIO

import pytest
import pytest_asyncio
from PIL import Image
from sqlalchemy import select, update

from backend.app import models
from backend.app.services import dedup, jobs, trash, turning, uploads
from backend.app.storage import PosixStorage

from test_agent_orders import EDIT, FOUR_STARS, chat, library  # noqa: F401
from test_broken_uploads import space_left  # noqa: F401
from test_moving_formats import XMP

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
BRIGHT = {"exposure": {"exposure": 0.5}}
DELETED = {"include_deleted": True}


def _photo() -> bytes:
    with BytesIO() as buffer:
        Image.frombytes("RGB", (8, 8), uuid.uuid4().bytes * 12).save(buffer, "JPEG")
        return buffer.getvalue()


def _id() -> str:
    return str(uuid.uuid4())


def _info(data: bytes, asset_id: str | None = None, **more) -> dict:
    return {
        "filename": "PXL_1.jpg",
        "size_bytes": len(data),
        "mime": "image/jpeg",
        "sha256": hashlib.sha256(data).hexdigest(),
        "source": "phone",
        **({"asset_id": asset_id} if asset_id else {}),
        **more,
    }


def _time(minutes: float = 0) -> str:
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()


def _marks(rating=0, color_label="None", flag="none", minutes=0.0) -> dict:
    return {
        "rating": rating,
        "color_label": color_label,
        "flag": flag,
        "at": _time(minutes),
    }


@pytest.fixture(autouse=True)
def queued(monkeypatch) -> list[str]:
    photos = []

    async def enqueue(_function, asset_id, **_):
        photos.append(asset_id)

    monkeypatch.setattr(jobs, "enqueue", enqueue)
    return photos


@pytest_asyncio.fixture
async def second_account(app, TestSessionLocal):
    # Not at the top: the app must get the login of the tests.
    from backend.app import security

    user_id = uuid.uuid4()
    async with TestSessionLocal() as db:
        db.add(
            models.User(id=user_id, email=f"{user_id}@example.com", password_hash="x")
        )
        await db.commit()

    @contextmanager
    def use():
        async def current():
            return models.User(id=user_id, email="second@example.com")

        app.dependency_overrides[security.get_current_user] = current
        try:
            yield user_id
        finally:
            del app.dependency_overrides[security.get_current_user]

    return use


class Phone:
    def __init__(self, client, sessions):
        self.client, self.sessions = client, sessions

    async def project(self) -> str:
        made = await self.client.post("/v1/projects", json={"title": "Phone"})
        return made.json()["id"]

    async def init(self, info: dict, project: str | None = None) -> dict:
        place = f"/projects/{project}" if project else ""
        answer = await self.client.post(f"/v1{place}/uploads/init", json=info)
        assert answer.status_code == 201, answer.text
        return answer.json()

    async def begin(self, *files: dict, project: str | None = None) -> list[dict]:
        body = {"files": files, "project_id": project}
        answer = await self.client.post("/v1/uploads/begin", json=body)
        assert answer.status_code == 201, answer.text
        return answer.json()["files"]

    async def put(self, upload: dict, data: bytes, **headers):
        return await self.client.put(
            f"/v1/uploads/{upload['asset_id']}",
            content=data,
            headers={"X-Upload-Token": upload["upload_token"], **headers},
        )

    async def end(self, upload: dict, data: bytes) -> str:
        """Returns the ID that counts, and processes the photo as the worker does."""
        if not upload["known"]:
            sent = await self.put(upload, data)
            assert sent.status_code == 200, sent.text
        body = {"asset_id": upload["asset_id"]}
        done = await self.client.post("/v1/uploads/complete", json=body)
        assert done.status_code == 200, done.text
        return str(done.json().get("asset_id") or upload["asset_id"])

    async def send(self, data, asset_id=None, project=None, **more) -> str:
        info = _info(data, asset_id, **more)
        return await self.end(await self.init(info, project), data)

    async def asset(self, asset_id: str) -> models.Asset | None:
        async with self.sessions() as db:
            return await db.get(
                models.Asset, uuid.UUID(asset_id), execution_options=DELETED
            )

    async def pending(self, asset_id: str) -> bool:
        return bool((await self.asset(asset_id)).edits_pending)

    async def ids(self, data: bytes) -> set[str]:
        """All photos that wait for a file, in all accounts."""
        checksum = hashlib.sha256(data).hexdigest()
        async with self.sessions() as db:
            upload = models.Upload
            query = select(upload.asset_id).where(upload.sha256 == checksum)
            return {str(id_) for id_ in await db.scalars(query)}

    async def marks(self, asset_id: str, project: str) -> tuple[int, str, str]:
        listed = (await self.client.get(f"/v1/projects/{project}/assets")).json()
        [item] = [item for item in listed if item["id"] == asset_id]
        flag = "picked" if item["picked"] else "none"
        flag = "rejected" if item["rejected"] else flag
        return item["rating"], item["color_label"], flag

    async def rate(self, asset_id: str, project: str, **values) -> None:
        answer = await self.client.post(
            f"/v1/projects/{project}/assets/interactions:apply",
            json={"asset_ids": [asset_id], **values},
        )
        assert answer.status_code == 200, answer.text


@pytest.fixture
def phone(client, TestSessionLocal):
    return Phone(client, TestSessionLocal)


@pytest.fixture
def at_once(monkeypatch):
    """Two requests that both have looked at the IDs before one of them goes on."""
    check, waiting = uploads.check_files, []
    both = asyncio.Event()

    async def wait(*args):
        if len(waiting) < 2:
            waiting.append(args)
            if len(waiting) == 2:
                both.set()
            await asyncio.wait_for(both.wait(), 20)
        return await check(*args)

    monkeypatch.setattr(uploads, "check_files", wait)


@pytest.mark.asyncio
async def test_server_says_that_it_takes_ids(client):
    features = (await client.get("/v1/features")).json()["features"]
    assert "phone-ids" in features


# --- the ID ---


@pytest.mark.asyncio
async def test_each_way_to_begin_takes_the_id(phone):
    project = await phone.project()
    first, second, third = _photo(), _photo(), _photo()
    wishes = [_id(), _id(), _id()]
    assert await phone.send(first, wishes[0]) == wishes[0]
    assert await phone.send(second, wishes[1], project) == wishes[1]
    [begun] = await phone.begin(_info(third, wishes[2]), project=project)
    assert begun["upload"]["asset_id"] == wishes[2]
    assert await phone.end(begun["upload"], third) == wishes[2]
    assert (await phone.asset(wishes[0])).source == "phone"


@pytest.mark.asyncio
async def test_without_the_new_fields_all_is_as_before(phone):
    asset = await phone.asset(await phone.send(_photo()))
    assert asset.edits_pending is None


@pytest.mark.asyncio
async def test_an_upload_goes_on_with_a_new_token(phone):
    data, wish = _photo(), _id()
    first = await phone.init(_info(data, wish))
    half = len(data) // 2
    assert (await phone.put(first, data[:half], **{"Upload-Offset": "0"})).is_success

    project = await phone.project()
    second = await phone.init(_info(data, wish), project)
    assert (second["asset_id"], second["known"]) == (wish, False)
    assert (await phone.put(first, data)).status_code == 403

    headers = {"X-Upload-Token": second["upload_token"]}
    state = (await phone.client.get(f"/v1/uploads/{wish}", headers=headers)).json()
    assert state == {"received": half, "complete": False}
    rest = await phone.put(second, data[half:], **{"Upload-Offset": str(half)})
    assert rest.json()["complete"]
    body = {"asset_id": wish}
    done = await phone.client.post("/v1/uploads/complete", json=body)
    assert done.json() == {"status": "QUEUED"}
    assert await phone.marks(wish, project) == (0, "None", "none")


@pytest.mark.asyncio
async def test_goes_on_after_all_bytes_have_arrived(phone):
    data, wish = _photo(), _id()
    assert (await phone.put(await phone.init(_info(data, wish)), data)).is_success
    again = await phone.init(_info(data, wish))
    assert again["asset_id"] == wish
    headers = {"X-Upload-Token": again["upload_token"]}
    state = (await phone.client.get(f"/v1/uploads/{wish}", headers=headers)).json()
    assert state["complete"]


@pytest.mark.asyncio
async def test_an_upload_that_goes_on_needs_no_space_twice(
    phone, space_left  # noqa: F811
):
    data, wish = _photo(), _id()
    await phone.init(_info(data, wish))
    await space_left(0)
    other = _info(_photo(), _id())
    begun, refused = await phone.begin(_info(data, wish), other)
    assert begun["upload"]["asset_id"] == wish
    assert refused["status"] == 507


@pytest.mark.asyncio
async def test_only_the_answer_got_lost(phone):
    data, wish = _photo(), _id()
    await phone.send(data, wish)
    again = await phone.init(_info(data, wish))
    assert again["known"]
    assert await phone.end(again, data) == wish
    [begun] = await phone.begin(_info(data, wish))
    assert begun["existing_id"] == wish


@pytest.mark.asyncio
async def test_an_id_with_other_content_stays_with_its_photo(phone):
    first, second, wish = _photo(), _photo(), _id()
    await phone.init(_info(first, wish))
    # On its way, without a checksum, and complete.
    for changed in ({}, {"sha256": None}):
        begun = await phone.init({**_info(second, wish), **changed})
        assert begun["asset_id"] != wish and not begun["known"]
    await phone.send(first, wish)
    begun = await phone.init(_info(second, wish))
    assert begun["asset_id"] != wish and not begun["known"]
    assert await phone.end(begun, second) == begun["asset_id"]


@pytest.mark.asyncio
async def test_the_same_id_twice_in_one_request(phone):
    wish = _id()
    first, second = await phone.begin(_info(_photo(), wish), _info(_photo(), wish))
    assert first["upload"]["asset_id"] == wish
    assert second["upload"]["asset_id"] != wish


@pytest.mark.asyncio
@pytest.mark.parametrize("complete", [True, False])
async def test_an_id_of_another_account(phone, second_account, complete):
    data, wish = _photo(), _id()
    if complete:
        await phone.send(data, wish)
    else:
        first = await phone.init(_info(data, wish))
    other = _photo()
    with second_account() as user_id:
        # Also with the very same file, nothing of the first account is in the answer.
        for file in (data, other):
            begun = await phone.init(_info(file, wish, edits_follow=True))
            assert begun["asset_id"] != wish and not begun["known"]
            [listed] = await phone.begin(_info(file, wish))
            assert listed["upload"]["asset_id"] != wish
            new = await phone.end(begun, file)
            assert new == begun["asset_id"]
            assert (await phone.asset(new)).user_id == user_id
        # The answer to an ID that the own account has taken looks the same.
        mine = _id()
        await phone.send(_photo(), mine)
        taken = await phone.init(_info(_photo(), mine))
        assert taken.keys() == begun.keys()
        assert taken["asset_id"] != mine and not taken["known"]
    asset = await phone.asset(wish)
    assert asset.user_id == USER and not asset.edits_pending
    if not complete:
        # The token of the first account is still good.
        assert (await phone.put(first, data)).status_code == 200


@pytest.mark.asyncio
async def test_two_requests_at_once_give_one_photo(phone, at_once):
    data, wish = _photo(), _id()
    both = await asyncio.gather(
        phone.init(_info(data, wish)), phone.init(_info(data, wish))
    )
    assert [one["asset_id"] for one in both] == [wish, wish]
    assert await phone.ids(data) == {wish}
    # One token replaced the other.
    codes = [(await phone.put(one, data)).status_code for one in both]
    assert sorted(codes) == [200, 403]


@pytest.mark.asyncio
async def test_two_files_at_once_with_the_same_id(phone, at_once):
    wish = _id()
    both = await asyncio.gather(
        phone.init(_info(_photo(), wish)), phone.init(_info(_photo(), wish))
    )
    ids = [one["asset_id"] for one in both]
    assert ids.count(wish) == 1 and len(set(ids)) == 2


@pytest.mark.asyncio
async def test_an_upload_ends_while_it_is_announced_again(
    phone, monkeypatch, test_engine
):
    if test_engine.dialect.name != "sqlite":
        pytest.skip("PostgreSQL lets the second request wait")
    data, wish = _photo(), _id()
    first = await phone.init(_info(data, wish))
    check, ended = uploads.check_files, []

    async def end_first(*args):
        found = await check(*args)
        if not ended:
            ended.append(True)
            await phone.end(first, data)
        return found

    monkeypatch.setattr(uploads, "check_files", end_first)
    again = await phone.init(_info(data, wish))
    assert again["known"]
    assert await phone.end(again, data) == wish


@pytest.mark.asyncio
async def test_the_same_file_from_two_devices(phone):
    """Both announce it before one of them has sent it."""
    data, one, two = _photo(), _id(), _id()
    project = await phone.project()
    first = await phone.init(
        _info(data, one, marks=_marks(3, "Red", minutes=-20)), project
    )
    second = await phone.init(
        _info(data, two, marks=_marks(5, minutes=-10), edits_follow=True), project
    )
    assert (first["asset_id"], second["asset_id"]) == (one, two)
    assert await phone.end(first, data) == one
    assert await phone.end(second, data) == one
    assert await phone.asset(two) is None
    # The later stars, and the label that only one of them has.
    assert await phone.marks(one, project) == (5, "Red", "none")
    assert await phone.pending(one)


@pytest.mark.asyncio
async def test_another_device_sends_the_rest(phone):
    data, wish = _photo(), _id()
    first = await phone.init(_info(data, wish))
    assert (await phone.put(first, data[:9], **{"Upload-Offset": "0"})).is_success
    computer = await phone.send(data)
    again = await phone.init(_info(data, wish))
    assert again["known"]
    assert await phone.end(again, data) == computer
    assert await phone.asset(wish) is None
    assert not PosixStorage.from_env().part_path_for(wish).exists()


# --- photos that were deleted ---


@pytest.mark.asyncio
async def test_a_photo_in_the_trash_comes_back(phone, TestSessionLocal):
    data, wish = _photo(), _id()
    project = await phone.project()
    await phone.send(data, wish, project)
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(wish)], USER)
    begun = await phone.init(_info(data, wish, marks=_marks(4)), project)
    assert begun["known"]
    assert (await phone.asset(wish)).trashed_at is not None
    assert await phone.end(begun, data) == wish
    assert (await phone.asset(wish)).trashed_at is None
    assert await phone.marks(wish, project) == (4, "None", "none")


@pytest.mark.asyncio
async def test_an_upload_in_the_trash_does_not_go_on(phone, TestSessionLocal):
    data, wish = _photo(), _id()
    await phone.init(_info(data, wish))
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(wish)], USER)
    begun = await phone.init(_info(data, wish))
    assert begun["asset_id"] != wish
    assert await phone.end(begun, data) == begun["asset_id"]


@pytest.mark.asyncio
async def test_a_photo_that_was_deleted_for_good_is_new(phone, TestSessionLocal):
    data, wish = _photo(), _id()
    await phone.send(data, wish)
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(wish)], USER)
        await trash.empty_trash(db, PosixStorage.from_env(), user_id=USER)
    checksum = hashlib.sha256(data).hexdigest()
    body = {"checksums": [checksum]}
    [known] = (await phone.client.post("/v1/uploads/check", json=body)).json()["files"]
    assert known["state"] == "deleted"
    # Its files may still be on their way out, see the next test.
    assert await phone.send(data, wish) != wish


@pytest.fixture
def slow_drive(monkeypatch):
    """The files of deleted photos are removed only when the test says so."""
    remove, later = trash._remove_files, []
    monkeypatch.setattr(trash, "_remove_files", lambda *args: later.append(args))

    def go_on():
        assert later
        for args in later:
            remove(*args)

    return go_on


@pytest.mark.asyncio
async def test_a_deletion_does_not_take_the_next_file(
    phone, TestSessionLocal, slow_drive
):
    data, wish = _photo(), _id()
    storage = PosixStorage.from_env()
    await phone.send(data, wish)
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(wish)], USER)
        await trash.empty_trash(db, storage, user_id=USER)
    again = await phone.send(data, wish)
    slow_drive()
    assert storage.temp_path_for(again).read_bytes() == data


@pytest.mark.asyncio
async def test_a_deletion_does_not_take_another_file_with_its_id(
    phone, TestSessionLocal, slow_drive
):
    """A phone should not do this. But no original may depend on that."""
    wish, other = _id(), _photo()
    storage = PosixStorage.from_env()
    await phone.send(_photo(), wish)
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [uuid.UUID(wish)], USER)
        await trash.empty_trash(db, storage, user_id=USER)
    new = await phone.send(other, wish)
    assert new != wish
    slow_drive()
    assert storage.temp_path_for(new).read_bytes() == other
    without = {**_info(_photo(), wish), "sha256": None}
    assert (await phone.init(without))["asset_id"] != wish


@pytest.mark.asyncio
async def test_the_id_of_a_merged_photo_is_not_free(phone, TestSessionLocal):
    wish = _id()
    first = await phone.send(_photo())
    await phone.send(_photo(), wish)
    async with TestSessionLocal() as db:
        photos = [await db.get(models.Asset, uuid.UUID(id_)) for id_ in (first, wish)]
        await dedup.adopt_duplicate_asset(
            db,
            existing_asset=photos[0],
            duplicate_asset=photos[1],
            storage=PosixStorage.from_env(),
        )
    assert await phone.send(_photo(), wish) != wish


@pytest.mark.asyncio
async def test_tidying_does_not_take_the_next_file(phone, TestSessionLocal, slow_drive):
    """The phone begins a broken upload again, right when the server gives it up."""
    data, wish = _photo(), _id()
    storage = PosixStorage.from_env()
    await phone.init(_info(data, wish))
    storage.part_path_for(wish).write_bytes(data[:5])
    long_ago = datetime.now(timezone.utc) - timedelta(days=9)
    os.utime(storage.part_path_for(wish), (long_ago.timestamp(),) * 2)
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, uuid.UUID(wish))
        asset.created_at = long_ago
        await db.commit()
        await trash.tidy_unfinished_uploads(db, storage)
    assert not storage.part_path_for(wish).exists()
    assert await phone.send(data, wish) == wish
    slow_drive()
    assert storage.temp_path_for(wish).read_bytes() == data


@pytest.mark.asyncio
async def test_nothing_is_left_of_a_photo_that_had_the_id(phone):
    """Otherwise a leftover file of another account would be the photo."""
    data, wish = _photo(), _id()
    storage = PosixStorage.from_env()
    storage.temp_path_for(wish).write_bytes(_photo())
    storage.part_path_for(wish).write_bytes(b"part")
    storage.edit_images(uuid.UUID(wish)).mkdir(parents=True)
    begun = await phone.init(_info(data, wish))
    headers = {"X-Upload-Token": begun["upload_token"]}
    state = (await phone.client.get(f"/v1/uploads/{wish}", headers=headers)).json()
    assert state == {"received": 0, "complete": False}
    assert not storage.edit_images(uuid.UUID(wish)).exists()


# --- marks ---


@pytest.mark.asyncio
async def test_marks_are_there_at_once(phone):
    project = await phone.project()
    wishes = [_id(), _id()]
    marks = _marks(4, "Green", "picked", minutes=-60)
    await phone.init(_info(_photo(), wishes[0], marks=marks), project)
    marks = {"flag": "rejected", "at": _time()}
    await phone.begin(_info(_photo(), wishes[1], marks=marks), project=project)
    assert await phone.marks(wishes[0], project) == (4, "Green", "picked")
    assert await phone.marks(wishes[1], project) == (0, "None", "rejected")


@pytest.mark.asyncio
async def test_marks_need_a_project(phone, TestSessionLocal):
    wish = _id()
    await phone.send(_photo(), wish, marks=_marks(4))
    async with TestSessionLocal() as db:
        links = select(models.ProjectAsset).where(
            models.ProjectAsset.asset_id == uuid.UUID(wish)
        )
        assert (await db.scalars(links)).all() == []


@pytest.mark.asyncio
async def test_wrong_marks_are_refused(phone):
    for wrong in ({"rating": 6}, {"flag": "maybe"}, {"at": "2026-01-01T00:00:00"}):
        info = _info(_photo(), marks={**_marks(), **wrong})
        answer = await phone.client.post("/v1/uploads/init", json=info)
        assert answer.status_code == 422
    # Before the first year, once it is in UTC.
    info = _info(_photo(), marks={**_marks(), "at": "0001-01-01T00:00:00+14:00"})
    answer = await phone.client.post("/v1/uploads/init", json=info)
    assert answer.status_code == 422


@pytest.mark.asyncio
async def test_a_repeated_upload_keeps_later_marks_of_the_server(phone):
    data, wish = _photo(), _id()
    project = await phone.project()
    info = _info(data, wish, marks=_marks(4, "Red", minutes=-10))
    begun = await phone.init(info, project)
    await phone.rate(wish, project, rating=0)
    begun = await phone.init(info, project)
    assert await phone.marks(wish, project) == (0, "Red", "none")
    await phone.end(begun, data)
    # Also if only the answer at the end got lost.
    for _ in range(2):
        assert await phone.send(data, wish, project, marks=info["marks"]) == wish
        assert await phone.marks(wish, project) == (0, "Red", "none")


@pytest.mark.asyncio
async def test_a_repeated_upload_brings_later_marks(phone):
    data, wish = _photo(), _id()
    project = await phone.project()
    info = _info(data, wish, marks=_marks(4, "Red", minutes=-10))
    await phone.init(info, project)
    # Taken back on the phone.
    begun = await phone.init({**info, "marks": _marks(0, "Red", minutes=-5)}, project)
    assert await phone.marks(wish, project) == (0, "Red", "none")
    await phone.end(begun, data)
    await phone.send(data, wish, project, marks=_marks(2, "Red", minutes=-1))
    assert await phone.marks(wish, project) == (2, "Red", "none")


@pytest.mark.asyncio
@pytest.mark.parametrize("minutes, stars", [(-60, 2), (60, 5)])
async def test_marks_meet_those_of_a_computer(phone, minutes, stars):
    """A time in the future counts as now, as the clock of a phone can be wrong."""
    data = _photo()
    project = await phone.project()
    computer = await phone.send(data, project=project)
    await phone.rate(computer, project, rating=2, color_label="Blue")
    marks = _marks(5, flag="picked", minutes=minutes)
    assert await phone.send(data, _id(), project, marks=marks) == computer
    assert await phone.marks(computer, project) == (stars, "Blue", "picked")


@pytest.mark.asyncio
async def test_a_known_photo_comes_into_the_project_with_its_marks(phone):
    data = _photo()
    computer = await phone.send(data)
    project = await phone.project()
    [begun] = await phone.begin(
        _info(data, _id(), marks=_marks(3, minutes=-60)), project=project
    )
    assert begun["existing_id"] == computer
    assert await phone.marks(computer, project) == (3, "None", "none")
    # The time came along: an earlier change of another device does not win.
    marks = _marks(1, minutes=-90)
    assert await phone.send(data, _id(), project, marks=marks) == computer
    assert await phone.marks(computer, project) == (3, "None", "none")
    marks = _marks(5, minutes=-30)
    assert await phone.send(data, _id(), project, marks=marks) == computer
    assert await phone.marks(computer, project) == (5, "None", "none")


@pytest.mark.asyncio
@pytest.mark.parametrize("minutes, stars", [(-60, 0), (60, 5)])
async def test_marks_that_were_taken_away_do_not_come_back(
    phone, TestSessionLocal, minutes, stars
):
    data = _photo()
    project = await phone.project()
    computer = await phone.send(data, project=project)
    async with TestSessionLocal() as db:
        # Else, the change would belong to the moment in which the photo came.
        day = timedelta(days=1)
        await db.execute(
            update(models.MetadataState).values(
                created_at=(
                    models.MetadataState.created_at - day
                    if db.bind.dialect.name == "postgresql"
                    else datetime.now(timezone.utc) - day
                )
            )
        )
        await db.commit()
    await phone.rate(computer, project, rating=2)
    await phone.rate(computer, project, rating=0)
    marks = _marks(5, minutes=minutes)
    assert await phone.send(data, _id(), project, marks=marks) == computer
    assert await phone.marks(computer, project) == (stars, "None", "none")


@pytest.mark.asyncio
async def test_an_untouched_photo_of_an_older_version_takes_marks(
    phone, TestSessionLocal
):
    data = _photo()
    project = await phone.project()
    computer = await phone.send(data, project=project)
    async with TestSessionLocal() as db:
        # Up to version 0.52.0, each photo had this time from the start.
        await db.execute(
            update(models.MetadataState).values(marked_at=datetime.now(timezone.utc))
        )
        await db.commit()
    marks = _marks(4, minutes=-60)
    assert await phone.send(data, _id(), project, marks=marks) == computer
    assert await phone.marks(computer, project) == (4, "None", "none")


@pytest.mark.asyncio
async def test_a_restored_project_says_when_marks_were_given(
    client, announced, worker_photo, TestSessionLocal
):
    _, project = await worker_photo(announced)
    backup = await client.get(f"/v1/projects/{project}/backup.zip")
    answer = await client.post("/v1/projects/backups", content=backup.content)
    assert answer.status_code == 201, answer.text
    async with TestSessionLocal() as db:
        [state] = await db.scalars(
            select(models.MetadataState)
            .join(models.ProjectAsset)
            .where(models.ProjectAsset.project_id == uuid.UUID(answer.json()["id"]))
        )
        assert state.marked_at is None


@pytest.mark.asyncio
async def test_a_pair_keeps_the_time_of_its_marks(phone):
    """The RAW file comes later than a change that the phone sends even later."""
    project = await phone.project()
    jpeg, raw = _photo(), _photo()
    first = await phone.send(
        jpeg, _id(), project, filename="a.jpg", marks=_marks(2, minutes=-120)
    )
    second = await phone.send(raw, _id(), project, filename="a.dng")
    await phone.send(
        jpeg, _id(), project, filename="a.jpg", marks=_marks(5, minutes=-60)
    )
    assert await phone.marks(first, project) == (5, "None", "none")
    assert await phone.marks(second, project) == (5, "None", "none")


@pytest.mark.asyncio
async def test_raw_and_jpeg_keep_the_same_marks(phone):
    """During the upload there are two JPEG files of that name, and so no pair."""
    data, project = _photo(), await phone.project()
    jpeg = await phone.end(
        await phone.init({**_info(data), "filename": "PXL_1.jpg"}, project), data
    )
    other = _photo()
    raw = await phone.end(
        await phone.init({**_info(other), "filename": "PXL_1.dng"}, project), other
    )
    for photo in (jpeg, raw):
        await phone.rate(photo, project, rating=2)
    info = {**_info(data, _id(), marks=_marks(5, minutes=1)), "filename": "PXL_1.jpg"}
    assert await phone.end(await phone.init(info, project), data) == jpeg
    assert await phone.marks(jpeg, project) == (5, "None", "none")
    assert await phone.marks(raw, project) == (5, "None", "none")


@pytest.mark.asyncio
async def test_the_same_file_twice_in_one_request(phone):
    """One of them has the ID that the server knows. The later marks count."""
    data, project, wish = _photo(), await phone.project(), _id()
    await phone.send(data, wish, project)
    first = _info(data, wish, marks=_marks(1, minutes=-10))
    second = _info(data, _id(), marks=_marks(5, "Red", "picked", minutes=1))
    await phone.begin(first, second, project=project)
    assert await phone.marks(wish, project) == (5, "Red", "picked")


@pytest.mark.asyncio
async def test_marks_do_not_reach_another_account(phone, second_account):
    data, wish = _photo(), _id()
    project = await phone.project()
    await phone.send(data, wish, project, marks=_marks(2, minutes=-60))
    with second_account():
        info = _info(data, wish, marks=_marks(5))
        url = f"/v1/projects/{project}/uploads/init"
        assert (await phone.client.post(url, json=info)).status_code == 404
        own = await phone.project()
        begun = await phone.init(info, own)
        assert begun["asset_id"] != wish
        assert await phone.marks(begun["asset_id"], own) == (5, "None", "none")
    assert await phone.marks(wish, project) == (2, "None", "none")


# --- edits that follow ---


@pytest_asyncio.fixture
async def announced(phone):
    """A photo in a project whose edits are still on the phone."""
    project, wish = await phone.project(), _id()
    assert await phone.send(_photo(), wish, project, edits_follow=True) == wish
    assert await phone.pending(wish)
    return wish, project


async def _change(client, project, asset_id, now, base=None, minutes=0.0):
    edits = {"base": base, "now": now, "changed_at": _time(minutes)}
    photo = {"project_id": project, "asset_id": asset_id, "edits": edits}
    body = {"device": "Pixel 8", "sent_at": _time(), "photos": [photo]}
    answer = await client.post("/v1/device-changes", json=body)
    assert answer.status_code == 200, answer.text
    return answer.json()[0]["result"]


@pytest.mark.asyncio
@pytest.mark.parametrize("edits", [BRIGHT, {}])
@pytest.mark.parametrize("way", ["single", "many", "version", "device"])
async def test_the_first_edits_end_the_waiting(client, phone, announced, way, edits):
    asset_id, project = announced
    url = f"/v1/projects/{project}/assets"
    if way == "single":
        answer = await client.patch(f"{url}/{asset_id}/quick-fix", json=edits)
        assert answer.status_code == 200, answer.text
    elif way == "many":
        body = {"items": [{"asset_id": asset_id, "adjustments": edits}]}
        answer = await client.post(f"{url}/quick-fix:batch", json=body)
        assert answer.json()["refused"] == []
    elif way == "version":
        body = {"name": "Mono", "adjustments": edits}
        answer = await client.put(f"{url}/{asset_id}/versions", json=body)
        assert answer.status_code == 200, answer.text
    else:
        assert await _change(client, project, asset_id, edits or None) == "saved"
    assert not await phone.pending(asset_id)


@pytest.mark.asyncio
async def test_edits_that_lose_have_arrived_as_well(client, phone):
    data, wish = _photo(), _id()
    project = await phone.project()
    computer = await phone.send(data, project=project)
    url = f"/v1/projects/{project}/assets/{computer}/quick-fix"
    assert (await client.patch(url, json=BRIGHT)).status_code == 200
    # The edits of the computer were there before the phone said that its own follow.
    assert await phone.send(data, wish, project, edits_follow=True) == computer
    assert await phone.pending(computer)
    dark = {"exposure": {"exposure": -0.5}}
    assert await _change(client, project, computer, dark, minutes=-60) == "saved"
    assert not await phone.pending(computer)


@pytest.mark.asyncio
async def test_edits_in_another_project_count(client, phone, announced):
    asset_id, _ = announced
    other = await phone.project()
    url = f"/v1/projects/{other}/assets"
    linked = await client.post(f"{url}:link", json={"asset_ids": [asset_id]})
    assert linked.is_success, linked.text
    assert await phone.pending(asset_id)
    saved = await client.patch(f"{url}/{asset_id}/quick-fix", json=BRIGHT)
    assert saved.status_code == 200
    assert not await phone.pending(asset_id)


@pytest.mark.asyncio
async def test_what_is_no_edit_leaves_it_waiting(
    client, phone, announced, second_account
):
    asset_id, project = announced
    await phone.rate(asset_id, project, rating=3)
    mask = {"image": "0" * 64 + ".png"}
    layer = {"id": "a", "name": "A", "mask": {"type": "image", **mask}}
    url = f"/v1/projects/{project}/assets/{asset_id}/quick-fix"
    refused = await client.patch(url, json={"layers": [layer]})
    assert refused.status_code == 422
    with second_account():
        assert (await client.patch(url, json=BRIGHT)).status_code == 404
        assert await _change(client, project, asset_id, BRIGHT) == "gone"
    assert await phone.pending(asset_id)


@pytest.mark.asyncio
async def test_turning_a_photo_is_no_edit(phone, announced, worker_photo):
    asset_id, _ = await worker_photo(announced)
    async with phone.sessions() as db:
        turned = await turning.turn_photos(db, [uuid.UUID(asset_id)], 1, user_id=USER)
    assert turned == [uuid.UUID(asset_id)]
    assert await phone.pending(asset_id)


@pytest.fixture
def worker_photo(monkeypatch, TestSessionLocal):
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)

    async def process(announced):
        assert "duplicate_of" not in await worker.ingest_asset({}, announced[0])
        return announced

    return process


@pytest.mark.asyncio
async def test_edits_of_a_restored_project_count(
    client, phone, announced, worker_photo, TestSessionLocal
):
    asset_id, project = await worker_photo(announced)
    url = f"/v1/projects/{project}"

    async def restore():
        backup = await client.get(f"{url}/backup.zip")
        assert backup.status_code == 200, backup.text
        answer = await client.post("/v1/projects/backups", content=backup.content)
        assert answer.status_code == 201, answer.text

    await restore()
    assert await phone.pending(asset_id)
    await client.patch(f"{url}/assets/{asset_id}/quick-fix", json=BRIGHT)
    async with TestSessionLocal() as db:
        (await db.get(models.Asset, uuid.UUID(asset_id))).edits_pending = True
        await db.commit()
    await restore()
    assert not await phone.pending(asset_id)


@pytest.mark.asyncio
async def test_edits_of_another_program_count(client, phone, announced, worker_photo):
    asset_id, _ = await worker_photo(announced)
    storage = PosixStorage.from_env()
    original = storage.path_from_key((await phone.asset(asset_id)).storage_uri)
    data = original.read_bytes()
    begun = await phone.init(_info(data))
    record = await client.put(
        f"/v1/moves/uploads/{begun['asset_id']}",
        json={
            "app": "lightroom",
            "folder": "Oslo",
            "sidecars": [{"name": "PXL_1.xmp", "text": XMP}],
        },
        headers={"X-Upload-Token": begun["upload_token"]},
    )
    assert record.is_success, record.text
    assert await phone.end(begun, data) == asset_id
    assert not await phone.pending(asset_id)


@pytest.mark.asyncio
async def test_a_repeated_upload_can_still_announce_edits(phone):
    data, wish = _photo(), _id()
    await phone.init(_info(data, wish))
    assert not await phone.pending(wish)
    await phone.init(_info(data, wish, edits_follow=True))
    assert await phone.pending(wish)


@pytest.mark.asyncio
async def test_edits_of_the_assistant_count(
    phone, chat, library, TestSessionLocal  # noqa: F811
):
    async with TestSessionLocal() as db:
        for asset in await db.scalars(select(models.Asset)):
            asset.edits_pending = True
        await db.commit()
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    assert (await chat.end(path))["changed"] == 60
    async with TestSessionLocal() as db:
        pending = select(models.Asset.id).where(models.Asset.edits_pending.is_(True))
        waiting = set(await db.scalars(pending))
    # Those that it did not edit.
    assert len(waiting) == 5 and waiting.isdisjoint(library.photos)
