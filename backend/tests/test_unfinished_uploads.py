"""Photos whose import was left: what is said about them, and how they are filled."""

import os
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import select, update

from backend.app import models
from backend.app.services import trash, unfinished_uploads
from backend.app.storage import PosixStorage

from test_many_uploads import _counted, _info, _photo, begin, put, queued  # noqa: F401
from test_phone_ids import second_account  # noqa: F401

LONG_AGO = timedelta(minutes=11)


@pytest_asyncio.fixture
async def project(client) -> str:
    return (await client.post("/v1/projects", json={"title": "Left"})).json()["id"]


@pytest.fixture
def listed(client, project):
    async def _listed() -> dict[str, list[str]]:
        photos = (await client.get(f"/v1/projects/{project}/assets")).json()
        return {photo["id"]: photo.get("metadata_warnings", []) for photo in photos}

    return _listed


@pytest.fixture
def leave(client):
    async def _leave(*asset_ids: str) -> None:
        body = {"asset_ids": asset_ids}
        response = await client.post("/v1/uploads/left", json=body)
        assert response.status_code == 204, response.text

    return _leave


@pytest.fixture
def grow_old(TestSessionLocal):
    """As if the photo had been announced some time ago."""

    async def _grow_old(asset_id: str, by: timedelta = LONG_AGO) -> None:
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == uuid.UUID(asset_id))
                .values(created_at=datetime.now(timezone.utc) - by)
            )
            await db.commit()

    return _grow_old


async def _announce(begin, project, *files) -> list[dict]:  # noqa: F811
    return [one["upload"] for one in await begin(list(files), project)]


@pytest.mark.asyncio
async def test_a_photo_that_nobody_sends_says_so_everywhere(
    client, begin, project, listed, grow_old  # noqa: F811
):
    old, new = await _announce(begin, project, _info(_photo()), _info(_photo()))
    old, new = old["asset_id"], new["asset_id"]
    since = datetime.now(timezone.utc).isoformat()
    assert await listed() == {old: [], new: []}
    sending = (await client.get("/v1/processing")).json()["uploading"]

    await grow_old(old)
    assert await listed() == {old: ["NOT_UPLOADED"], new: []}
    for id_, said in ((old, ["NOT_UPLOADED"]), (new, [])):
        detail = (await client.get(f"/v1/assets/{id_}")).json()
        assert detail["metadata_warnings"] == said
    # Other windows do not say that photos are on their way.
    after = (await client.get("/v1/processing")).json()["uploading"]
    assert after == sending - 1
    # Rating it brings the same answer.
    rated = await client.post(
        f"/v1/projects/{project}/assets/interactions:apply",
        json={"asset_ids": [old], "rating": 3},
    )
    assert rated.json()["items"][0]["metadata_warnings"] == ["NOT_UPLOADED"]

    # An open page hears of it, although nothing changed the photo.
    changes = await client.get(
        f"/v1/projects/{project}/assets/changes", params={"since": since}
    )
    items = {one["id"]: one for one in changes.json()["items"]}
    assert items[old]["metadata_warnings"] == ["NOT_UPLOADED"]


@pytest.mark.asyncio
async def test_the_same_file_fills_the_place(
    client, begin, put, queued, project, listed, leave  # noqa: F811
):
    data = _photo()
    [first] = await _announce(begin, project, _info(data))
    await leave(first["asset_id"])
    assert await listed() == {first["asset_id"]: ["NOT_UPLOADED"]}

    [again] = await _announce(begin, project, _info(data, "other-name.jpg"))
    assert again["asset_id"] == first["asset_id"]
    assert await listed() == {first["asset_id"]: []}
    assert (await put(again, data))["status"] == "QUEUED"
    assert queued == [first["asset_id"]]
    assert await listed() == {first["asset_id"]: []}


@pytest.mark.asyncio
async def test_each_file_fills_only_one_place(begin, project, leave):  # noqa: F811
    data = _photo()
    first, second = await _announce(begin, project, _info(data), _info(data))
    assert first["asset_id"] != second["asset_id"]
    await leave(first["asset_id"], second["asset_id"])
    again = await _announce(begin, project, _info(data), _info(data), _info(_photo()))
    ids = [one["asset_id"] for one in again]
    assert set(ids[:2]) == {first["asset_id"], second["asset_id"]}
    assert ids[2] not in ids[:2]


@pytest.mark.asyncio
async def test_a_place_beside_the_photo_disappears(
    begin, put, queued, project, listed, leave, TestSessionLocal  # noqa: F811
):
    """Before, the same file made a second photo, and the first one stayed empty."""
    data = _photo()
    left, sent = await _announce(begin, project, _info(data), _info(data))
    await put(sent, data)
    await leave(left["asset_id"])
    assert len(await listed()) == 2
    [answer] = await begin([_info(data)], project)
    assert answer["existing_id"] == sent["asset_id"]
    assert await listed() == {sent["asset_id"]: []}


@pytest.mark.asyncio
async def test_without_a_checksum_the_folder_has_to_be_the_same(
    begin, project, leave  # noqa: F811
):
    data = _photo()

    def info(folder: str | None = None) -> dict:
        file = _info(data, "DSC_0001.JPG", folder=folder)
        del file["sha256"]
        return file

    [left] = await _announce(begin, project, info("Card A"))
    left = left["asset_id"]
    # Another page may still send it.
    [other] = await _announce(begin, project, info("Card A"))
    assert other["asset_id"] != left
    await leave(left)
    for folder in ("Card B", None):
        [other] = await _announce(begin, project, info(folder))
        assert other["asset_id"] != left
    # What arrived of it could be of another file.
    part = PosixStorage.from_env().part_path_for(left)
    part.write_bytes(b"abc")
    [again] = await _announce(begin, project, info("Card A"))
    assert again["asset_id"] == left
    assert not part.exists()


@pytest.mark.asyncio
async def test_without_a_checksum_an_arrived_file_stays(
    client, begin, project, leave  # noqa: F811
):
    data = _photo()
    file = _info(data, "DSC_0002.JPG")
    del file["sha256"]
    [first] = await _announce(begin, project, file)
    url = f"/v1/uploads/{first['asset_id']}"
    headers = {"X-Upload-Token": first["upload_token"]}
    # The page is closed before it says that the file is complete.
    assert (await client.put(url, content=data, headers=headers)).is_success
    await leave(first["asset_id"])
    # Two photos of a camera that does not compress them can have the same size.
    [second] = await _announce(begin, project, file)
    assert second["asset_id"] != first["asset_id"]


@pytest.mark.asyncio
async def test_a_file_that_is_arriving_is_not_taken_over(
    begin, project, listed, leave, monkeypatch  # noqa: F811
):
    data = _photo()
    [first] = await _announce(begin, project, _info(data))
    await leave(first["asset_id"])
    writers = {uuid.UUID(first["asset_id"]): object()}
    monkeypatch.setattr(unfinished_uploads, "writers", writers)
    assert await listed() == {first["asset_id"]: []}
    [again] = await _announce(begin, project, _info(data))
    assert again["asset_id"] != first["asset_id"]


@pytest.mark.asyncio
async def test_what_another_page_waits_to_send_is_not_taken_over(
    begin, project  # noqa: F811
):
    data = _photo()
    [first] = await _announce(begin, project, _info(data))
    [second] = await _announce(begin, project, _info(data))
    assert second["asset_id"] != first["asset_id"]


@pytest.mark.asyncio
async def test_a_large_file_in_parts_stays_on_its_way(
    client, begin, project, listed, grow_old  # noqa: F811
):
    data = _photo()
    [upload] = await _announce(begin, project, _info(data))
    await grow_old(upload["asset_id"])
    headers = {"X-Upload-Token": upload["upload_token"], "Upload-Offset": "0"}
    url = f"/v1/uploads/{upload['asset_id']}"
    assert (await client.put(url, content=data[:9], headers=headers)).is_success
    assert await listed() == {upload["asset_id"]: []}
    # The rest as well: other tests look for files that were left behind.
    headers["Upload-Offset"] = "9"
    rest = await client.put(url, content=data[9:], headers=headers)
    assert rest.json()["complete"]


@pytest.mark.asyncio
@pytest.mark.parametrize("end", ["a day later", "trash", "the photo is there"])
async def test_what_arrived_does_not_stay_forever(
    client,
    begin,  # noqa: F811
    put,  # noqa: F811
    queued,  # noqa: F811
    project,
    leave,
    grow_old,
    TestSessionLocal,
    end,
):
    data, storage = _photo(), PosixStorage.from_env()
    files = [_info(data)] * (2 if end == "the photo is there" else 1)
    left, *sent = await _announce(begin, project, *files)
    id_ = left["asset_id"]
    headers = {"X-Upload-Token": left["upload_token"], "Upload-Offset": "0"}
    url = f"/v1/uploads/{id_}"
    assert (await client.put(url, content=data[:9], headers=headers)).is_success
    await leave(id_)
    async with TestSessionLocal() as db:
        await trash.tidy_unfinished_uploads(db, storage)
    # The same file goes on from there, so it stays at first.
    part = storage.part_path_for(id_)
    assert part.stat().st_size == 9

    if end == "a day later":
        await grow_old(id_, timedelta(days=2))
        then = datetime.now(timezone.utc) - timedelta(days=2)
        os.utime(part, (then.timestamp(), then.timestamp()))
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Upload)
                .where(models.Upload.asset_id == uuid.UUID(id_))
                .values(arriving_until=then)
            )
            await db.commit()
            await trash.tidy_unfinished_uploads(db, storage)
    elif end == "trash":
        await client.post("/v1/trash", json={"asset_ids": [id_]})
        async with TestSessionLocal() as db:
            await trash.empty_trash(db, storage, asset_ids=[uuid.UUID(id_)])
    else:
        await put(sent[0], data)
        [answer] = await begin([_info(data)], project)
        assert answer["existing_id"] == sent[0]["asset_id"]
    assert not part.exists()


@pytest.mark.asyncio
async def test_it_fills_the_place_in_all_projects(
    client, begin, put, queued, project, listed, leave  # noqa: F811
):
    data = _photo()
    [first] = await _announce(begin, project, _info(data))
    await leave(first["asset_id"])
    other = (await client.post("/v1/projects", json={"title": "B"})).json()["id"]
    [again] = await _announce(begin, other, _info(data))
    await put(again, data)
    photos = (await client.get(f"/v1/projects/{other}/assets")).json()
    assert [one["id"] for one in photos] == [first["asset_id"]]
    assert list(await listed()) == [first["asset_id"]]


@pytest.mark.asyncio
async def test_it_can_be_removed(client, begin, project, listed, leave):  # noqa: F811
    [upload] = await _announce(begin, project, _info(_photo()))
    id_ = upload["asset_id"]
    await leave(id_)
    moved = await client.post("/v1/trash", json={"asset_ids": [id_]})
    assert moved.json()["changed"] == 1
    assert await listed() == {}
    bin_ = (await client.get("/v1/trash")).json()["assets"]
    assert {one["asset_id"]: one["not_uploaded"] for one in bin_}[id_]


@pytest.mark.asyncio
async def test_tidying_waits_for_a_file_that_comes_again(
    begin, project, listed, grow_old, TestSessionLocal  # noqa: F811
):
    data, storage = _photo(), PosixStorage.from_env()
    [upload] = await _announce(begin, project, _info(data))
    await grow_old(upload["asset_id"], timedelta(days=2))
    await _announce(begin, project, _info(data))
    async with TestSessionLocal() as db:
        await trash.tidy_unfinished_uploads(db, storage)
    assert list(await listed()) == [upload["asset_id"]]


@pytest.mark.asyncio
async def test_other_accounts_are_left_alone(
    client,
    begin,  # noqa: F811
    project,
    listed,
    leave,
    second_account,  # noqa: F811
    TestSessionLocal,
):
    data = _photo()
    [upload] = await _announce(begin, project, _info(data))
    id_ = upload["asset_id"]
    with second_account() as other:
        # Neither can another account give it up ...
        await leave(id_)
        async with TestSessionLocal() as db:
            assert not await unfinished_uploads.not_uploaded(db, other)
    assert await listed() == {id_: []}
    await leave(id_)
    with second_account() as other:
        # ... nor fill its place, or learn of it.
        [answer] = await begin([_info(data)])
        assert answer["upload"]["asset_id"] != id_
        assert (await client.get("/v1/processing")).json()["uploading"] == 1
        async with TestSessionLocal() as db:
            assert not await unfinished_uploads.not_uploaded(db, other)
            owners = await db.scalars(
                select(models.Asset.user_id).where(models.Asset.id == uuid.UUID(id_))
            )
            assert owners.one() != other
    assert await listed() == {id_: ["NOT_UPLOADED"]}


@pytest.mark.asyncio
async def test_the_number_of_photos_leaves_it_out(
    client,
    begin,  # noqa: F811
    put,  # noqa: F811
    queued,  # noqa: F811
    project,
    listed,
    leave,
    second_account,  # noqa: F811
):
    data, left_data = _photo(), _photo()
    here, left, coming = await _announce(
        begin, project, _info(data), _info(left_data), _info(_photo())
    )
    await put(here, data)
    # Photos on their way count, as somebody waits for them.
    assert await _counted(client, project) == {3}
    with second_account():
        # Another account cannot change the number ...
        await leave(left["asset_id"])
        theirs = await client.post("/v1/projects", json={"title": "Theirs"})
        theirs = theirs.json()["id"]
        [other] = await _announce(begin, theirs, _info(left_data))
        await leave(other["asset_id"])
        assert await _counted(client, theirs) == {0}
    assert await _counted(client, project) == {3}

    await leave(left["asset_id"])
    assert await _counted(client, project) == {2}
    with second_account():
        # ... nor see its projects.
        assert (await client.get(f"/v1/projects/{project}")).status_code == 404
    # Its place is still shown, and open pages compare their list with this number.
    assert len(await listed()) == 3
    changes = await client.get(
        f"/v1/projects/{project}/assets/changes",
        params={"since": datetime.now(timezone.utc).isoformat()},
    )
    assert changes.json()["total"] == 3

    [again] = await _announce(begin, project, _info(left_data))
    assert again["asset_id"] == left["asset_id"]
    assert await _counted(client, project) == {3}


@pytest.mark.asyncio
@pytest.mark.parametrize("still_sent", [False, True])
async def test_a_restored_place_goes_into_the_photo_that_has_the_file(
    client,
    begin,  # noqa: F811
    put,  # noqa: F811
    queued,  # noqa: F811
    project,
    listed,
    leave,
    TestSessionLocal,
    still_sent,
):
    data = _photo()
    [place] = await _announce(begin, project, _info(data))
    place = place["asset_id"]
    if not still_sent:
        await leave(place)
    await client.post("/v1/trash", json={"asset_ids": [place]})
    other = (await client.post("/v1/projects", json={"title": "B"})).json()["id"]
    [photo] = await _announce(begin, other, _info(data))
    assert photo["asset_id"] != place
    await put(photo, data)

    restored = await client.post("/v1/trash/restore", json={"asset_ids": [place]})
    assert restored.json()["changed"] == 1
    # What is still on its way is merged when it is complete.
    expected = place if still_sent else photo["asset_id"]
    assert list(await listed()) == [expected]
    bin_ = (await client.get("/v1/trash")).json()["assets"]
    assert place not in {one["asset_id"] for one in bin_}
    async with TestSessionLocal() as db:
        left = await db.get(models.Asset, uuid.UUID(place))
        assert (left is not None) == still_sent


@pytest.mark.asyncio
@pytest.mark.parametrize("why", ["not here", "no checksum", "other account"])
async def test_a_restored_place_stays_without_its_photo(
    client,
    begin,  # noqa: F811
    put,  # noqa: F811
    queued,  # noqa: F811
    project,
    listed,
    leave,
    second_account,  # noqa: F811
    why,
):
    data = _photo()
    info = _info(data)
    if why == "no checksum":
        info.pop("sha256")
    [place] = await _announce(begin, project, info)
    await leave(place["asset_id"])
    await client.post("/v1/trash", json={"asset_ids": [place["asset_id"]]})
    if why == "no checksum":
        [photo] = await _announce(begin, None, _info(data))
        await put(photo, data)
    if why == "other account":
        with second_account():
            [photo] = await _announce(begin, None, _info(data))
            await put(photo, data)
            # Nor can the other account restore it.
            body = {"asset_ids": [place["asset_id"]]}
            answer = await client.post("/v1/trash/restore", json=body)
            assert answer.json()["changed"] == 0
    await client.post("/v1/trash/restore", json={"asset_ids": [place["asset_id"]]})
    assert await listed() == {place["asset_id"]: ["NOT_UPLOADED"]}
