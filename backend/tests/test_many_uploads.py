"""Large imports announce many files at once, and finish each with its bytes."""

import asyncio
import hashlib
import uuid
from io import BytesIO

import pytest
from PIL import Image
from sqlalchemy import select

from backend.app import models
from backend.app.services import dedup, jobs
from backend.app.storage import PosixStorage

from test_broken_uploads import space_left  # noqa: F401

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


def _photo() -> bytes:
    with BytesIO() as buffer:
        Image.frombytes("RGB", (8, 8), uuid.uuid4().bytes * 12).save(buffer, "JPEG")
        return buffer.getvalue()


def _info(data: bytes, name: str = "p.jpg", **more) -> dict:
    return {
        "filename": name,
        "size_bytes": len(data),
        "mime": "image/jpeg",
        "sha256": hashlib.sha256(data).hexdigest(),
        **more,
    }


@pytest.fixture
def queued(monkeypatch) -> list[str]:
    photos = []

    async def enqueue(_function, asset_id, **_):
        photos.append(asset_id)

    monkeypatch.setattr(jobs, "enqueue", enqueue)
    return photos


@pytest.fixture
def begin(client):
    async def _begin(files: list[dict], project: str | None = None) -> list[dict]:
        body = {"files": files, "project_id": project}
        response = await client.post("/v1/uploads/begin", json=body)
        assert response.status_code == 201, response.text
        return response.json()["files"]

    return _begin


@pytest.fixture
def put(client):
    async def _put(upload: dict, data: bytes, **headers: str) -> dict:
        response = await client.put(
            f"/v1/uploads/{upload['asset_id']}",
            content=data,
            headers={
                "X-Upload-Token": upload["upload_token"],
                "Upload-Finish": "true",
                **headers,
            },
        )
        assert response.is_success, response.text
        return response.json()

    return _put


@pytest.mark.asyncio
async def test_both_files_of_a_shot_in_one_request(client, begin):
    project = (await client.post("/v1/projects", json={"title": "Pairs"})).json()["id"]
    files = [_info(_photo(), name) for name in ("A.JPG", "A.RAF", "B.JPG")]
    ids = [file["upload"]["asset_id"] for file in await begin(files, project)]
    photos = (await client.get(f"/v1/projects/{project}/assets")).json()
    pairs = {photo["id"]: photo["pair_id"] for photo in photos if photo.get("pair_id")}
    assert set(pairs) == set(ids[:2])
    assert len(set(pairs.values())) == 1


@pytest.mark.asyncio
async def test_many_files_with_one_request_each(
    client, begin, put, queued, TestSessionLocal
):
    project = (await client.post("/v1/projects", json={"title": "Event"})).json()["id"]
    photos = [_photo(), _photo()]
    answers = await begin(
        [_info(data, f"{n}.jpg", folder="2026/05") for n, data in enumerate(photos)],
        project,
    )
    for answer, data in zip(answers, photos, strict=True):
        assert (await put(answer["upload"], data))["status"] == "QUEUED"
    ids = [answer["upload"]["asset_id"] for answer in answers]
    assert queued == ids

    async with TestSessionLocal() as db:
        assets = [await db.get(models.Asset, uuid.UUID(one)) for one in ids]
        assert [asset.original_filename for asset in assets] == ["0.jpg", "1.jpg"]
        links = (
            await db.scalars(
                select(models.ProjectAsset).where(
                    models.ProjectAsset.project_id == uuid.UUID(project)
                )
            )
        ).all()
        assert {str(link.asset_id) for link in links} == set(ids)
        states = await db.scalars(
            select(models.MetadataState).where(
                models.MetadataState.link_id.in_([link.id for link in links])
            )
        )
        assert len(states.all()) == 2
        paths = await db.scalars(
            select(models.AssetFolder.path).where(
                models.AssetFolder.asset_id.in_([asset.id for asset in assets])
            )
        )
        assert paths.all() == ["2026/05", "2026/05"]
    # The upload is over.
    response = await client.post("/v1/uploads/complete", json={"asset_id": ids[0]})
    assert response.status_code == 400


@pytest.mark.asyncio
async def test_known_files_are_finished_and_large_ones_named(
    client, begin, put, queued, TestSessionLocal
):
    known, new = _photo(), _photo()
    [first] = await begin([_info(known)])
    await put(first["upload"], known)
    asset_id = uuid.UUID(first["upload"]["asset_id"])
    async with TestSessionLocal() as db:
        # What the worker does with it.
        asset = await db.get(models.Asset, asset_id)
        storage = PosixStorage.from_env()
        path = storage.originals / f"{asset_id}.jpg"
        path.write_bytes(known)
        asset.storage_uri = str(path)
        asset.status = models.AssetStatus.READY
        await db.commit()

    project = (await client.post("/v1/projects", json={"title": "Again"})).json()["id"]
    huge = {**_info(b""), "size_bytes": 10**12}
    answers = await begin([huge, _info(known), _info(new)], project)
    assert "larger than" in answers[0]["error"] and answers[0]["status"] == 413
    assert answers[1]["existing_id"] == str(asset_id)
    assert answers[1]["upload"] is None
    assert answers[2]["upload"]["known"] is False
    async with TestSessionLocal() as db:
        links = await db.scalars(
            select(models.ProjectAsset.asset_id).where(
                models.ProjectAsset.project_id == uuid.UUID(project)
            )
        )
        assert set(links) == {asset_id, uuid.UUID(answers[2]["upload"]["asset_id"])}


@pytest.mark.asyncio
async def test_what_fits_into_the_space_of_the_account_arrives(
    client, begin, put, queued, space_left  # noqa: F811
):
    photos = [_photo() for _ in range(3)]
    size = max(len(data) for data in photos)
    video = {**_info(b"", "a.mp4"), "size_bytes": 10 * size}
    video.pop("sha256")
    await space_left(2 * size)

    answers = await begin([video, *map(_info, photos)])
    # Neither a file that is too large stops the others, nor the last of the photos.
    assert [answer["status"] for answer in answers] == [507, None, None, 507]
    assert "space for this account is used up" in answers[0]["error"]
    for answer, data in zip(answers[1:3], photos, strict=False):
        assert (await put(answer["upload"], data))["status"] == "QUEUED"

    body = {"files": [_info(photos[2])]}
    assert (await client.post("/v1/uploads/begin", json=body)).status_code == 507


@pytest.mark.asyncio
async def test_known_files_need_no_space(begin, put, queued, space_left):  # noqa: F811
    known = _photo()
    [first] = await begin([_info(known)])
    await put(first["upload"], known)
    await space_left(-1)
    answers = await begin([_info(_photo()), _info(known)])
    assert answers[0]["status"] == 507
    assert answers[1]["existing_id"] == first["upload"]["asset_id"]


@pytest.mark.asyncio
async def test_only_the_last_part_finishes_a_file(begin, put, queued):
    data = _photo()
    [answer] = await begin([_info(data)])
    part = await put(answer["upload"], data[:100], **{"Upload-Offset": "0"})
    assert part["complete"] is False and "status" not in part and not queued
    rest = await put(answer["upload"], data[100:], **{"Upload-Offset": "100"})
    assert rest["status"] == "QUEUED" and len(queued) == 1


@pytest.mark.asyncio
async def test_not_with_the_project_or_files_of_another_account(
    client, begin, TestSessionLocal
):
    data = _photo()
    async with TestSessionLocal() as db:
        other = models.User(
            email=f"{uuid.uuid4().hex}@example.com", password_hash="mock"
        )
        db.add(other)
        await db.flush()
        project = models.Project(title="Private", user_id=other.id)
        db.add(project)
        db.add(
            models.Asset(
                user_id=other.id,
                original_filename="a.jpg",
                mime="image/jpeg",
                size_bytes=len(data),
                status=models.AssetStatus.READY,
                sha256=hashlib.sha256(data).hexdigest(),
            )
        )
        await db.commit()
        project_id = str(project.id)
    response = await client.post(
        "/v1/uploads/begin", json={"files": [_info(data)], "project_id": project_id}
    )
    assert response.status_code == 404
    [answer] = await begin([_info(data)])
    assert answer["existing_id"] is None and answer["upload"]


@pytest.mark.asyncio
async def test_a_photo_that_is_known_is_never_listed_twice(client, begin, put, queued):
    project = (await client.post("/v1/projects", json={"title": "A"})).json()["id"]
    url = f"/v1/projects/{project}/assets"
    data = _photo()
    [answer] = await begin([_info(data)], project)
    first = answer["upload"]["asset_id"]

    async def shown() -> tuple[list[str], list[str], int]:
        since = {"since": "2020-01-01T00:00:00Z"}
        changes = (await client.get(f"{url}/changes", params=since)).json()
        listed = [photo["id"] for photo in (await client.get(url)).json()]
        return listed, [photo["id"] for photo in changes["items"]], changes["total"]

    # A photo on its way is listed. One that only stands in for it is not.
    assert await shown() == ([first], [first], 1)
    await put(answer["upload"], data)
    again = await client.post(f"/v1/projects/{project}/uploads/init", json=_info(data))
    upload = again.json()
    assert upload["known"] and upload["asset_id"] != first
    assert await shown() == ([first], [first], 1)

    done = await client.post(
        "/v1/uploads/complete",
        json={"asset_id": upload["asset_id"]},
        headers={"X-Upload-Token": upload["upload_token"]},
    )
    assert done.json()["asset_id"] == first
    assert await shown() == ([first], [first], 1)


async def _counted(client, project: str) -> set[int]:
    """How many photos a project has, wherever that is said."""
    cards = {one["id"]: one for one in (await client.get("/v1/projects")).json()}
    hub = (await client.get("/v1/image-hub/projects")).json()["projects"]
    return {
        cards[project]["asset_count"],
        (await client.get(f"/v1/projects/{project}")).json()["asset_count"],
        *(one["asset_count"] for one in hub if one["project_id"] == project),
    }


async def _numbers(client, project: str) -> set[int]:
    """Also in the list, which has the same number if all photos were uploaded."""
    photos = (await client.get(f"/v1/projects/{project}/assets")).json()
    changes = (await client.get(f"/v1/projects/{project}/assets/changes")).json()
    return {len(photos), changes["total"], *await _counted(client, project)}


@pytest.mark.asyncio
async def test_two_copies_of_a_known_file_at_the_same_moment(
    client, begin, put, queued, monkeypatch
):
    data = _photo()
    [answer] = await begin([_info(data)])
    first = answer["upload"]["asset_id"]
    await put(answer["upload"], data)

    # Over plain HTTP, the browser cannot make checksums.
    copies = [_info(data, name, folder="Trip") for name in ("a.jpg", "b.jpg")]
    for copy in copies:
        del copy["sha256"]
    project = (await client.post("/v1/projects", json={"title": "Two"})).json()["id"]
    answers = await begin(copies, project)
    demand, both, waiting = dedup.ai_consent.demand, asyncio.Event(), []

    async def together(*args):
        waiting.append(args)
        if len(waiting) == 2:
            both.set()
        try:
            # The second one does not come if it has to wait for the first one.
            await asyncio.wait_for(both.wait(), 1)
        except TimeoutError:
            pass
        return await demand(*args)

    monkeypatch.setattr(dedup.ai_consent, "demand", together)
    done = await asyncio.gather(*(put(one["upload"], data) for one in answers))
    assert [one["asset_id"] for one in done] == [first, first]
    assert len(waiting) == 2
    photos = (await client.get(f"/v1/projects/{project}/assets")).json()
    assert [photo["id"] for photo in photos] == [first]
    assert await _numbers(client, project) == {1}


@pytest.mark.asyncio
async def test_cards_do_not_count_a_photo_that_only_stands_in(
    client, begin, put, queued
):
    data = _photo()
    project = (await client.post("/v1/projects", json={"title": "One"})).json()["id"]
    [answer] = await begin([_info(data)], project)
    await put(answer["upload"], data)
    # Its upload never ends.
    await client.post(f"/v1/projects/{project}/uploads/init", json=_info(data))
    assert await _numbers(client, project) == {1}

    # A project with nothing else still has its card.
    empty = (await client.post("/v1/projects", json={"title": "None"})).json()["id"]
    await client.post(f"/v1/projects/{empty}/uploads/init", json=_info(data))
    assert await _numbers(client, empty) == {0}
