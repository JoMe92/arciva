"""People and things in photos. The models are replaced, as they are large."""

import asyncio
import uuid
from datetime import datetime, timedelta, timezone
from io import BytesIO

import numpy as np
import pytest
import pytest_asyncio
from PIL import Image
from sqlalchemy import delete, func, select, update

from backend.app import models
from backend.app.services import (
    object_tools,
    photo_scan,
    recognition_models,
    subjects,
    thing_kinds,
    trash,
)
from backend.app.services.derivatives import LARGE_PREVIEW_VARIANT, file_variant
from backend.app.services.model_files import ModelUnavailable
from backend.app.services.recognition_models import Face, Found
from backend.app.storage import PosixStorage

from test_image_pipeline import USER_ID, add_photo  # noqa: F401

NOON = datetime(2026, 5, 1, 12, tzinfo=timezone.utc)
BIKE_BOX = (0.1, 0.5, 0.4, 0.4)
PERSON_BOX = (0.5, 0.1, 0.4, 0.8)
FACE_BOX = (0.6, 0.15, 0.2, 0.2)


def _jpeg(size=(800, 400)) -> bytes:
    with BytesIO() as buffer:
        Image.new("RGB", size, (90, 90, 90)).save(buffer, format="JPEG")
        return buffer.getvalue()


def _towards(first: int, second: int, closeness: float, size: int) -> np.ndarray:
    """A vector with this closeness to the one of `first`."""
    vector = np.zeros(size, np.float32)
    vector[first] = closeness
    vector[second] = (1 - closeness**2) ** 0.5
    return vector


class FakeModels:
    """Finds in each photo what the test says is there."""

    def __init__(self):
        self.found: list[Found] = []
        self.faces: list[Face] = []
        self.look = _towards(0, 1, 1, 768)
        self.whose = _towards(0, 1, 1, 128)
        self.error: Exception | None = None

    def find_things(self, image):
        if self.error:
            raise self.error
        return self.found

    def find_faces(self, image):
        # Only in the whole photo, and not in a part of it.
        return self.faces if image.width == 800 else []

    def describe(self, image):
        return self.look

    def describe_face(self, image, face):
        return self.whose


BIKE = Found(BIKE_BOX, "Bicycle", 0.9)
PERSON = Found(PERSON_BOX, "Person", 0.9)
FACE = Face(FACE_BOX, np.zeros((5, 2), np.float32), 0.95)


@pytest.fixture
def seen(monkeypatch):
    fake = FakeModels()
    for name in ("find_things", "find_faces", "describe", "describe_face"):
        monkeypatch.setattr(recognition_models, name, getattr(fake, name))
    return fake


@pytest_asyncio.fixture
async def scan(client, add_photo, seen, monkeypatch, TestSessionLocal):  # noqa: F811
    """Adds a photo and looks at it."""
    monkeypatch.setattr(photo_scan, "SessionLocal", TestSessionLocal)
    async with TestSessionLocal() as db:
        await photo_scan.forget_all(db, USER_ID)
        await db.commit()

    async def _scan(look=None, whose=None, name="photo.jpg", **values):
        asset = await add_photo(_jpeg(), name)
        if look is not None:
            seen.look = _towards(0, 1, look, 768)
        if whose is not None:
            seen.whose = whose
        async with TestSessionLocal() as db:
            row = await db.get(models.Asset, asset.id)
            for key, value in values.items():
                setattr(row, key, value)
            variant = file_variant(LARGE_PREVIEW_VARIANT, row.turn, row.developed)
            path = PosixStorage.from_env().derivative_path(row.sha256, variant, "jpg")
            path.write_bytes(_jpeg())
            await photo_scan.queue_imported(db, row)
        while await photo_scan.scan_next():
            pass
        return asset

    yield _scan
    async with TestSessionLocal() as db:
        await photo_scan.save_settings(db, USER_ID, photo_scan.ScanSettings())
        await photo_scan.forget_all(db, USER_ID)
        await db.commit()


async def _switch(client, things=True, people=False):
    body = {"things": things, "people": people}
    response = await client.put("/v1/recognition", json=body)
    assert response.status_code == 200, response.text
    return response.json()


async def _things(client, asset):
    response = await client.get(f"/v1/assets/{asset.id}/things")
    assert response.status_code == 200, response.text
    return response.json()["things"]


async def _library(client, filters: str) -> set[str]:
    response = await client.get(
        "/v1/image-hub/assets", params={"mode": "all", "filters": filters}
    )
    assert response.status_code == 200, response.text
    return {asset["asset_id"] for asset in response.json()["assets"]}


async def _matches(client, thing, **params):
    url = f"/v1/things/{thing['id']}/matches"
    response = await client.get(url, params=params)
    assert response.status_code == 200, response.text
    return {match["asset"]["asset_id"]: match for match in response.json()["matches"]}


async def _count(TestSessionLocal, table, *where) -> int:
    async with TestSessionLocal() as db:
        return await db.scalar(select(func.count()).select_from(table).where(*where))


@pytest_asyncio.fixture
async def as_other(app, TestSessionLocal):
    """Lets the requests of the client come from another account."""
    from backend.app import security

    other = models.User(
        id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
    )
    async with TestSessionLocal() as db:
        db.add(other)
        await db.commit()

    def _become():
        app.dependency_overrides[security.get_current_user] = lambda: other
        return other

    yield _become
    app.dependency_overrides.pop(security.get_current_user, None)


# --- looking at photos ---


@pytest.mark.asyncio
async def test_off_until_turned_on(client, scan, seen, TestSessionLocal):
    seen.found = [BIKE, PERSON]
    state = (await client.get("/v1/recognition")).json()
    assert (state["things"], state["people"]) == (False, False)
    photo = await scan()
    assert await _things(client, photo) == []
    assert not await _count(
        TestSessionLocal, models.PhotoThing, models.PhotoThing.asset_id == photo.id
    )
    assert (await client.post("/v1/recognition/photos")).status_code == 409


@pytest.mark.asyncio
async def test_things_without_people(client, scan, seen, TestSessionLocal):
    await _switch(client)
    seen.found, seen.faces = [BIKE, PERSON], [FACE]
    photo = await scan()
    (bike,) = await _things(client, photo)
    assert (bike["label"], bike["kind"]) == ("Bicycle", "thing")
    assert bike["box"] == pytest.approx(BIKE_BOX)
    assert bike["subject"] is None
    # Without the consent, there is nothing that recognises a person.
    people = select(models.PhotoThing.id).where(models.PhotoThing.kind == "person")
    vector = models.ThingVector
    assert not await _count(TestSessionLocal, vector, vector.thing_id.in_(people))
    assert not await _count(
        TestSessionLocal, vector, vector.model == recognition_models.FACE_MODEL
    )
    # That there is somebody can still be found.
    assert await _library(client, '{"things": ["person"]}') == {str(photo.id)}


@pytest.mark.asyncio
async def test_older_photos(client, scan, seen, TestSessionLocal):
    seen.found = [BIKE]
    photo = await scan()
    before = await _switch(client)
    assert before["new"] >= 1 and before["done"] == before["waiting"] == 0
    state = (await client.post("/v1/recognition/photos")).json()
    assert (state["new"], state["waiting"]) == (0, before["new"])
    async with TestSessionLocal() as db:
        waiting = await db.get(models.PhotoScan, photo.id)
        assert waiting.status == models.AnalysisStatus.WAITING
    state = (await client.delete("/v1/recognition/photos")).json()
    assert (state["new"], state["waiting"]) == (before["new"], 0)
    # With people, all have to be looked at again.
    photo = await scan()
    assert (await client.get("/v1/recognition")).json()["done"] == 1
    assert (await _switch(client, people=True))["done"] == 0


@pytest.mark.asyncio
async def test_turned_photo(client, scan, seen):
    """The place stays right, whenever the photo is turned."""
    await _switch(client)
    seen.found = [BIKE]
    photo = await scan(turn=1)
    assert (await _things(client, photo))[0]["box"] == pytest.approx(BIKE_BOX)
    x, y, width, height = BIKE_BOX
    for quarters in range(1, 5):
        assert photo_scan.turned(
            photo_scan.turned(BIKE_BOX, quarters), -quarters
        ) == pytest.approx(BIKE_BOX)
    # Clockwise, what was at the bottom is on the left.
    assert photo_scan.turned(BIKE_BOX, 1) == pytest.approx(
        (1 - y - height, x, height, width)
    )


@pytest.mark.asyncio
async def test_errors(client, scan, seen, monkeypatch, TestSessionLocal):
    await _switch(client)
    seen.error = ValueError("broken")
    photo = await scan()
    async with TestSessionLocal() as db:
        row = await db.get(models.PhotoScan, photo.id)
        assert (row.status, row.attempts) == (models.AnalysisStatus.FAILED, 3)
    assert (await client.get("/v1/recognition")).json()["failed"] == 1

    # Without the models, photos wait and the user learns why.
    seen.error = ModelUnavailable("offline")
    with pytest.raises(ModelUnavailable):
        await scan()
    state = (await client.get("/v1/recognition")).json()
    assert state["waiting"] == 1 and "internet" in state["problem"]
    seen.error = None
    await photo_scan.scan_next()
    state = (await client.get("/v1/recognition")).json()
    assert (state["waiting"], state["problem"]) == (0, None)


@pytest.mark.asyncio
async def test_pair_has_things_once(client, scan, seen, TestSessionLocal):
    await _switch(client)
    seen.found = [BIKE]
    raw = await scan(name="IMG_1.CR2", taken_at=NOON, format="RAW")
    jpeg = await scan(name="IMG_1.JPG", taken_at=NOON)
    thing = models.PhotoThing
    assert not await _count(TestSessionLocal, thing, thing.asset_id == jpeg.id)
    (bike,) = await _things(client, jpeg)
    assert [bike] == await _things(client, raw)
    both = {str(raw.id), str(jpeg.id)}
    assert await _library(client, '{"things": ["bicycle"]}') == both

    # One is deleted for good. The other one keeps what the user said.
    await client.put(f"/v1/things/{bike['id']}/name", json={"name": "Rosi"})
    async with TestSessionLocal() as db:
        await trash.move_to_trash(db, [raw.id], USER_ID)
        await trash.empty_trash(
            db, PosixStorage.from_env(), user_id=USER_ID, asset_ids=[raw.id]
        )
    (kept,) = await _things(client, jpeg)
    assert (kept["id"], kept["subject"]["name"]) == (bike["id"], "Rosi")


@pytest.mark.asyncio
async def test_looking_again_keeps_decisions(client, scan, seen, TestSessionLocal):
    await _switch(client)
    dog = Found((0.6, 0.6, 0.3, 0.3), "Dog", 0.8)
    seen.found = [BIKE, dog]
    photo = await scan()
    things = {thing["label"]: thing for thing in await _things(client, photo)}
    url = f"/v1/things/{things['Bicycle']['id']}/name"
    assert (await client.put(url, json={"name": "Rosi"})).status_code == 200
    response = await client.delete(f"/v1/things/{things['Dog']['id']}")
    assert response.status_code == 204
    async with TestSessionLocal() as db:
        row = await db.get(models.PhotoScan, photo.id)
        row.status = models.AnalysisStatus.WAITING
        await db.commit()
    # A little different, as another model would say.
    seen.found = [BIKE._replace(box=(0.12, 0.5, 0.4, 0.4)), dog]
    assert await photo_scan.scan_next()
    (bike,) = await _things(client, photo)
    assert bike["id"] == things["Bicycle"]["id"]
    assert bike["subject"]["name"] == "Rosi" and bike["confirmed"]


# --- the same thing ---


@pytest.mark.asyncio
async def test_where_else(client, scan, seen):
    await _switch(client)
    seen.found = [BIKE]
    first = await scan(look=1)
    same = await scan(look=subjects.SAME_THING + 0.02)
    similar = await scan(look=subjects.SIMILAR_THING + 0.02)
    await scan(look=subjects.SIMILAR_THING - 0.1)
    seen.found = [Found(BIKE_BOX, "Dog", 0.9)]
    dog = await scan(look=1)

    (bike,) = await _things(client, first)
    matches = await _matches(client, bike)
    assert list(matches) == [str(same.id), str(similar.id)]
    assert matches[str(same.id)]["probable"]
    assert not matches[str(similar.id)]["probable"]
    # The detector may have been wrong about the kind.
    assert str(dog.id) in await _matches(client, bike, everything=True)

    # Nothing is assigned without the user.
    assert (await client.get("/v1/subjects")).json() == []
    answer = {
        "same": [matches[str(similar.id)]["thing_id"]],
        "different": [matches[str(same.id)]["thing_id"]],
    }
    response = await client.post(f"/v1/things/{bike['id']}/same", json=answer)
    assert response.status_code == 200, response.text
    matches = await _matches(client, bike)
    assert matches[str(similar.id)]["confirmed"]
    assert str(same.id) not in matches

    # The next shot looks more like the refused one, so it is not suggested.
    seen.found = [BIKE]
    refused = await scan(look=subjects.SAME_THING + 0.02)
    assert str(refused.id) not in await _matches(client, bike)


@pytest.mark.asyncio
async def test_names_and_filters(client, scan, seen):
    await _switch(client)
    seen.found = [BIKE]
    first, second = await scan(look=1), await scan(look=0.9)
    seen.found = [BIKE, Found((0.6, 0.6, 0.3, 0.3), "Dog", 0.8)]
    third = await scan(look=0.2)
    ids = [str(photo.id) for photo in (first, second, third)]
    (one,), (two,) = await _things(client, first), await _things(client, second)
    dog = next(t for t in await _things(client, third) if t["label"] == "Dog")

    async def name(thing, text):
        response = await client.put(
            f"/v1/things/{thing['id']}/name", json={"name": text}
        )
        assert response.status_code == 200, response.text
        return response.json()["subject"]

    red = await name(one, " Red one ")
    assert red["name"] == "Red one"
    # The same name means the same bicycle.
    assert (await name(two, "red ONE"))["id"] == red["id"]
    rex = await name(dog, "Rex")

    assert await _library(client, '{"things": ["bicycle"]}') == set(ids)
    assert await _library(client, '{"things": ["bicycle", "dog"]}') == {ids[2]}
    only = '{"subjects": ["%s"]}'
    assert await _library(client, only % red["id"]) == set(ids[:2])
    both = '{"subjects": ["%s", "%s"]}' % (red["id"], rex["id"])
    assert await _library(client, both) == set()
    assert await _library(client, '{"search": "fahrrad"}') == set(ids)
    assert await _library(client, '{"search": "Rex bicycle"}') == {ids[2]}
    response = await client.get(
        "/v1/image-hub/assets", params={"filters": '{"subjects": ["x"]}'}
    )
    assert response.status_code == 422
    facets = (await client.get("/v1/image-hub/facets")).json()["things"]
    assert facets[0] == {"key": "bicycle", "name": "Bicycle", "asset_count": 3}

    album = {
        "name": "Rex",
        "filters": {"things": ["bicycle"], "subjects": [rex["id"]]},
    }
    response = await client.put("/v1/smart-albums", json=album)
    assert response.json()["filters"] == album["filters"]
    await client.delete(f"/v1/smart-albums/{response.json()['id']}")

    # Another name says that the first one was wrong.
    blue = await name(two, "Blue one")
    assert await _library(client, only % red["id"]) == {ids[0]}
    listed = (await client.get("/v1/subjects")).json()
    assert {s["name"]: s["asset_count"] for s in listed} == {
        "Red one": 1,
        "Rex": 1,
        "Blue one": 1,
    }
    # Both are the same after all.
    response = await client.patch(
        f"/v1/subjects/{blue['id']}", json={"name": "red one"}
    )
    assert response.json() == {"id": red["id"], "name": "Red one"}
    assert await _library(client, only % red["id"]) == set(ids[:2])

    # A name can be changed, hidden and deleted.
    url = f"/v1/subjects/{red['id']}"
    response = await client.patch(url, json={"name": "Rosi", "hidden": True})
    assert response.json()["name"] == "Rosi"
    assert await _library(client, '{"search": "rosi"}') == set()
    assert (await client.delete(url)).status_code == 204
    assert (await _things(client, first))[0]["subject"] is None


@pytest.mark.asyncio
async def test_mark_by_hand(client, scan, seen, monkeypatch):
    photo = await scan()
    url = f"/v1/assets/{photo.id}/things"
    body = {"x": 0.25, "y": 0.5}
    assert (await client.post(url, json=body)).status_code == 409
    await _switch(client)

    async def find_object(key, preview, points):
        assert points == [(0.25, 0.5, True)]
        mask = np.zeros((256, 256), np.uint8)
        mask[64:192, 32:96] = 255
        return [0.2, 0.9, 0.5], [bytes(65536), mask.tobytes(), bytes(65536)]

    monkeypatch.setattr(object_tools, "find_object", find_object)
    seen.look = _towards(0, 1, 1, 768)
    response = await client.post(url, json=body)
    assert response.status_code == 201, response.text
    marked = response.json()
    assert marked["marked"] and marked["label"] is None
    assert marked["box"] == pytest.approx([0.125, 0.25, 0.25, 0.5])
    # The same place again is the same thing.
    assert (await client.post(url, json=body)).json()["id"] == marked["id"]

    # It is found inside of other photos, whatever the detector sees there.
    seen.found = [BIKE]
    other = await scan(look=0.95)
    assert list(await _matches(client, marked)) == [str(other.id)]

    picture = await client.get(f"/v1/things/{marked['id']}/picture")
    assert Image.open(BytesIO(picture.content)).format == "JPEG"
    assert "private" in picture.headers["cache-control"]

    assert (await client.post(url, json={"box": [0, 0, 0.5, 0.5]})).status_code == 201
    for wrong in ({}, {"x": 0.5}, {**body, "box": [0, 0, 1, 1]}, {"box": [0, 0, 2, 1]}):
        assert (await client.post(url, json=wrong)).status_code == 422
    # For people, there is no consent.
    person = {**body, "kind": "person"}
    assert (await client.post(url, json=person)).status_code == 409


# --- people ---


@pytest.fixture
def people(seen):
    seen.found, seen.faces = [PERSON], [FACE]
    return [_towards(0, 1, 1, 128), _towards(2, 3, 1, 128)]


@pytest.mark.asyncio
async def test_people_become_groups(client, scan, seen, people):
    await _switch(client, people=True)
    anna, ben = people
    # So far apart in time that clothes do not count.
    days = iter(NOON + timedelta(days=n) for n in range(100))
    photos = [await scan(whose=anna, taken_at=next(days)) for _ in range(2)]
    assert (await client.get("/v1/subjects")).json() == []
    photos.append(await scan(whose=anna, taken_at=next(days)))
    (group,) = (await client.get("/v1/subjects")).json()
    assert (group["name"], group["asset_count"]) == (None, 3)

    # A new photo joins, and somebody else does not.
    photos.append(await scan(whose=_towards(0, 1, 0.6, 128), taken_at=next(days)))
    stranger = await scan(whose=ben, taken_at=next(days))
    (group,) = (await client.get("/v1/subjects")).json()
    assert group["asset_count"] == 4
    assert (await _things(client, stranger))[0]["subject"] is None

    # A name for one of them is the name of all.
    (person,) = await _things(client, photos[0])
    assert person["has_face"] and not person["confirmed"]
    url = f"/v1/things/{person['id']}"
    named = (await client.put(f"{url}/name", json={"name": "Anna"})).json()
    assert named["subject"] == {"id": group["id"], "name": "Anna"}
    all_of_them = {str(photo.id) for photo in photos}
    assert await _library(client, '{"search": "anna"}') == all_of_them
    assert len(await _matches(client, person)) == 3

    # One was wrong. It is not suggested again, also not after another look.
    (last,) = await _things(client, photos[-1])
    refused = (await client.post(f"/v1/things/{last['id']}/wrong")).json()
    assert refused["subject"] is None
    assert str(photos[-1].id) not in await _matches(client, person)
    other = await scan(whose=anna, taken_at=next(days))
    assert (await _things(client, other))[0]["subject"]["name"] == "Anna"
    assert (await _things(client, photos[-1]))[0]["subject"] is None


@pytest.mark.asyncio
async def test_a_name_gathers_faces(client, scan, seen, people):
    await _switch(client, people=True)
    first, second = await scan(whose=people[0]), await scan(whose=people[0])
    (person,) = await _things(client, first)
    await client.put(f"/v1/things/{person['id']}/name", json={"name": "Anna"})
    (other,) = await _things(client, second)
    assert other["subject"]["name"] == "Anna" and not other["confirmed"]


async def _mark_person(client, asset):
    body = {"box": list(PERSON_BOX), "kind": "person"}
    return await client.post(f"/v1/assets/{asset.id}/things", json=body)


@pytest.mark.asyncio
async def test_a_marked_face_joins(client, scan, seen, people):
    await _switch(client, people=True)
    for _ in range(2):
        await scan(whose=people[0])
    seen.found, seen.faces = [], []
    overlooked = await scan()
    seen.faces = [FACE]
    marked = await _mark_person(client, overlooked)
    assert marked.status_code == 201, marked.text
    (group,) = (await client.get("/v1/subjects")).json()
    assert marked.json()["subject"]["id"] == group["id"]
    assert group["asset_count"] == 3


@pytest.mark.asyncio
async def test_no_face_is_kept_if_the_consent_ends_meanwhile(
    client, scan, seen, people, monkeypatch, TestSessionLocal
):
    await _switch(client, people=True)
    seen.found, seen.faces = [], []
    photo = await scan(whose=people[0])
    seen.faces = [FACE]
    loop = asyncio.get_running_loop()

    def describe_face(_image, _face):
        # While the photo is looked at, in a thread of its own.
        ending = _switch(client, people=False)
        asyncio.run_coroutine_threadsafe(ending, loop).result(30)
        return people[0]

    monkeypatch.setattr(recognition_models, "describe_face", describe_face)
    assert (await _mark_person(client, photo)).status_code == 409
    thing = models.PhotoThing
    marked = (thing.asset_id == photo.id, thing.kind == thing_kinds.PERSON)
    assert not await _count(TestSessionLocal, thing, *marked)


async def _waiting(TestSessionLocal) -> int:
    """How many photos have faces that nobody has compared yet."""
    scan = models.PhotoScan
    own = (scan.user_id == USER_ID, scan.faces_wait_since.is_not(None))
    return await _count(TestSessionLocal, scan, *own)


@pytest.fixture
def while_comparing(monkeypatch):
    """Lets something else happen once, while faces are compared in a thread."""
    compare = subjects._find_owners

    def _during(work):
        loop, waiting = asyncio.get_running_loop(), [work]

        def _compare(*args):
            if waiting:
                asyncio.run_coroutine_threadsafe(waiting.pop()(), loop).result(30)
            return compare(*args)

        monkeypatch.setattr(subjects, "_find_owners", _compare)

    return _during


@pytest.mark.asyncio
async def test_nobody_is_grouped_if_the_consent_ends_meanwhile(
    client, scan, seen, people, while_comparing, TestSessionLocal
):
    await _switch(client, people=True)
    for _ in range(2):
        await scan(whose=people[0])
    while_comparing(lambda: _switch(client, people=False))
    await scan(whose=people[0])
    subject = models.Subject
    assert not await _count(TestSessionLocal, subject, subject.user_id == USER_ID)
    thing = models.PhotoThing
    grouped = (thing.user_id == USER_ID, thing.subject_id.is_not(None))
    assert not await _count(TestSessionLocal, thing, *grouped)
    assert not await _waiting(TestSessionLocal)


@pytest.mark.asyncio
async def test_the_consent_ends_after_what_is_just_being_stored(
    client, scan, TestSessionLocal
):
    await _switch(client, people=True)
    subject = models.Subject
    async with TestSessionLocal() as db:
        assert (await photo_scan.hold_settings(db, USER_ID)).people
        ending = asyncio.create_task(_switch(client, people=False))
        await asyncio.sleep(0.3)
        assert not ending.done()
        db.add(subject(user_id=USER_ID, kind=thing_kinds.PERSON, name="Anna"))
        await db.commit()
    await ending
    assert not await _count(TestSessionLocal, subject, subject.user_id == USER_ID)


@pytest.mark.asyncio
async def test_nobody_gets_a_name_without_consent(client, scan, seen, people):
    await _switch(client, people=True)
    photo = await scan(whose=people[0])
    (person,) = await _things(client, photo)
    await _switch(client, people=False)
    url = f"/v1/things/{person['id']}"
    assert (await client.put(f"{url}/name", json={"name": "Anna"})).status_code == 409
    answers = {"same": [], "different": []}
    assert (await client.post(f"{url}/same", json=answers)).status_code == 409
    assert (await client.get("/v1/subjects")).json() == []


@pytest.mark.asyncio
async def test_a_problem_of_the_models_does_not_bring_the_consent_back(
    client, scan, seen, people, monkeypatch, TestSessionLocal
):
    await _switch(client, people=True)
    hold = photo_scan.hold_settings

    async def _hold(db, user_id):
        # After it was read for the first time.
        monkeypatch.setattr(photo_scan, "hold_settings", hold)
        await _switch(client, people=False)
        return await hold(db, user_id)

    monkeypatch.setattr(photo_scan, "hold_settings", _hold)
    await photo_scan._set_problem(USER_ID, "Not loaded.")
    async with TestSessionLocal() as db:
        settings = await photo_scan.load_settings(db, USER_ID)
    assert settings == photo_scan.ScanSettings(things=True, problem="Not loaded.")


@pytest.mark.asyncio
async def test_photos_stored_at_the_same_time_become_one_person(
    client, scan, seen, people, monkeypatch, while_comparing, TestSessionLocal
):
    await _switch(client, people=True)
    photos = [await scan(whose=people[0]) for _ in range(2)]

    async def not_yet(*_args):
        return False

    with monkeypatch.context() as patch:
        patch.setattr(subjects, "group_faces", not_yet)
        photos.append(await scan(whose=people[0]))

    async def group_the_others():
        """By somebody who has begun before the fourth photo was stored."""
        thing = models.PhotoThing
        async with TestSessionLocal() as db:
            group = models.Subject(user_id=USER_ID, kind=thing_kinds.PERSON)
            db.add(group)
            await db.flush()
            await db.execute(
                update(thing)
                .where(
                    thing.asset_id.in_([photo.id for photo in photos]),
                    thing.kind == thing_kinds.PERSON,
                )
                .values(subject_id=group.id)
            )
            await db.commit()

    while_comparing(group_the_others)
    await scan(whose=people[0])
    (group,) = (await client.get("/v1/subjects")).json()
    assert group["asset_count"] == 4
    subject = models.Subject
    assert await _count(TestSessionLocal, subject, subject.user_id == USER_ID) == 1


@pytest.mark.asyncio
async def test_faces_are_grouped_after_an_interruption(
    client, scan, seen, people, monkeypatch, as_other, TestSessionLocal
):
    await _switch(client, people=True)
    for _ in range(2):
        await scan(whose=people[0])

    async def end(*_args):
        raise asyncio.CancelledError

    with monkeypatch.context() as patch:
        patch.setattr(subjects, "group_faces", end)
        with pytest.raises(asyncio.CancelledError):
            await scan(whose=people[0])
    assert await _waiting(TestSessionLocal) == 1

    # Somebody may still be busy with it.
    await photo_scan.group_waiting()
    assert (await client.get("/v1/subjects")).json() == []
    monkeypatch.setattr(photo_scan, "GROUPED_WITHIN", timedelta(seconds=-1))
    await photo_scan.group_waiting()
    (group,) = (await client.get("/v1/subjects")).json()
    assert group["asset_count"] == 3
    assert not await _waiting(TestSessionLocal)
    as_other()
    assert (await client.get("/v1/subjects")).json() == []


def test_faces_find_the_closest_person():
    """Compared with a search that looks at everybody."""
    random = np.random.default_rng(7)
    centers = random.normal(size=(12, 128))
    whose = random.integers(0, 12, 160)
    vectors = centers[whose] + random.normal(scale=0.85, size=(160, 128))
    vectors = (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).astype("f4")
    ids = sorted(uuid.uuid4().hex for _ in range(160))
    photos = [uuid.UUID(int=n // 3).hex for n in range(160)]
    subject_ids = [uuid.uuid4() for _ in range(12)]
    # Half of the people are known, by some of their faces.
    owners = [
        subject_ids[who].hex if who < 6 and n % 3 == 0 else None
        for n, who in enumerate(whose)
    ]
    refused = {subject_ids[0]: {uuid.UUID(id_) for id_ in ids[::2]}}
    faces = subjects._Faces(ids, photos, owners, [True] * 160, vectors)
    joined = subjects._find_owners(faces, refused, [uuid.UUID(id_) for id_ in ids])

    known = {place: UUID_ for place, UUID_ in enumerate(owners) if UUID_}
    for index in range(160):
        if owners[index]:
            continue
        scores = vectors @ vectors[index]
        best = (0.0, None)
        for owner in dict.fromkeys(known.values()):
            theirs = [i for i, one in known.items() if one == owner]
            if any(photos[i] == photos[index] for i in theirs):
                continue
            if uuid.UUID(ids[index]) in refused.get(uuid.UUID(owner), ()):
                continue
            best = max(best, (float(np.sort(scores[theirs])[-3:].mean()), owner))
        if index in known:
            continue
        found = [s for s, own in joined.items() if uuid.UUID(ids[index]) in own]
        if best[0] >= subjects.JOIN_FACE:
            assert found == [uuid.UUID(best[1])]
            known[index] = best[1]
        elif found:
            # The first face of a new group brings the others.
            for face in joined[found[0]]:
                known.setdefault(ids.index(face.hex), found[0].hex)
    assert len(joined) > 6
    for subject_id, own in joined.items():
        assert len(own) == len(set(own))
        everywhere = [photos[ids.index(face.hex)] for face in own]
        assert len(everywhere) == len(set(everywhere)), subject_id


@pytest.mark.asyncio
async def test_unclear_faces_start_no_group(client, scan, seen, people):
    await _switch(client, people=True)
    seen.faces = [FACE._replace(score=0.7)]
    for _ in range(4):
        await scan(whose=people[0])
    assert (await client.get("/v1/subjects")).json() == []


def test_each_face_belongs_to_one_person(monkeypatch):
    """Of two people behind each other, only one face can be seen."""
    front, behind = Found((0.3, 0.2, 0.3, 0.6), "Person", 0.9), Found(
        (0.35, 0.1, 0.4, 0.65), "Person", 0.8
    )
    face = Face((0.4, 0.22, 0.1, 0.12), np.zeros((5, 2), np.float32), 0.95)

    def find_faces(image):
        if image.width == 800:
            return [face]
        # A closer look at the one behind shows the same face again.
        assert image.width == 320
        return [face._replace(box=(0.125, 0.31, 0.25, 0.31))]

    monkeypatch.setattr(recognition_models, "find_faces", find_faces)
    image = Image.new("RGB", (800, 800))
    people = photo_scan._find_people(image, [behind, front])
    assert [own for _, own in people] == [None, face]


def test_faces_go_to_the_right_people(monkeypatch):
    """The largest face in the box of a person can be that of a neighbour."""
    left = Found((0.1, 0.2, 0.4, 0.6), "Person", 0.9)
    right = Found((0.4, 0.15, 0.4, 0.65), "Person", 0.9)
    points = np.zeros((5, 2), np.float32)
    small = Face((0.25, 0.22, 0.1, 0.12), points, 0.9)
    large = Face((0.42, 0.3, 0.14, 0.16), points, 0.95)
    large = large._replace(box=(0.4, 0.3, 0.14, 0.16))
    own = Face((0.55, 0.17, 0.12, 0.14), points, 0.9)
    monkeypatch.setattr(
        recognition_models, "find_faces", lambda image: [large, own, small]
    )
    people = photo_scan._find_people(Image.new("RGB", (800, 800)), [left, right])
    assert [face for _, face in people[:2]] == [small, own]
    # Nobody was found for the third face, so it is a person of its own.
    assert people[2][1] == large and len(people) == 3


def test_small_faces_are_found_in_parts(monkeypatch):
    """At the right place, once, and not where a part cuts them off."""
    small, place = (40, 48), (1300, 700)

    def find_faces(image):
        if image.width == 2048:
            return []
        dots = np.argwhere(np.asarray(image)[..., 0] > 200)
        if not len(dots):
            return []
        (top, left), (bottom, right) = dots.min(0), dots.max(0) + 1
        size = np.array(image.size, np.float32)
        points = np.full((5, 2), (left, top), np.float32) / size
        box = (left, top, right - left, bottom - top)
        box = tuple(float(v) for v in np.array(box) / np.tile(size, 2))
        return [Face(box, points, 0.9)]

    monkeypatch.setattr(recognition_models, "find_faces", find_faces)
    image = Image.new("RGB", (2048, 1365))
    image.paste((255, 255, 255), (*place, place[0] + small[0], place[1] + small[1]))
    (face,) = recognition_models.find_all_faces(image)
    whole = np.array(image.size)
    assert np.allclose(np.array(face.box[:2]) * whole, place, atol=0.1)
    assert np.allclose(np.array(face.box[2:]) * whole, small, atol=0.1)
    assert np.allclose(face.points[0] * whole, place, atol=0.1)


def test_waiting_faces_join_later():
    """One is close to nobody until the photos between them are there."""
    angles = np.radians([0, 5, 10, 55, 100])
    vectors = np.zeros((5, 128), np.float32)
    vectors[:, 0], vectors[:, 1] = np.cos(angles), np.sin(angles)
    ids = [uuid.UUID(int=n + 1) for n in range(5)]
    anna = uuid.uuid4()
    owners = [anna.hex] * 3 + [None] * 2
    photos = [str(n) for n in range(5)]
    faces = subjects._Faces([i.hex for i in ids], photos, owners, [True] * 5, vectors)
    # Only the one in the middle is new, and the last one is close to it.
    scores = vectors @ vectors[4]
    assert scores[3] >= subjects.JOIN_FACE > scores[:3].max()
    joined = subjects._find_owners(faces, {}, [ids[3]])
    assert joined[anna][0] == ids[3]
    # It is looked at again, but one close face is not enough to join.
    assert joined == {anna: [ids[3]]}
    vectors[1:3] = vectors[3]
    faces = faces._replace(owners=[anna.hex, None, None, None, None])
    joined = subjects._find_owners(faces, {}, [ids[3]])
    assert set(joined[anna]) == {ids[1], ids[2], ids[3], ids[4]}


@pytest.mark.asyncio
async def test_older_photos_are_looked_at_in_the_new_way(
    client, scan, seen, people, TestSessionLocal
):
    await _switch(client, people=True)
    seen.faces = [FACE]
    photos = [await scan(whose=people[0]) for _ in range(3)]
    named = (await _things(client, photos[0]))[0]
    await client.patch(f"/v1/subjects/{named['subject']['id']}", json={"name": "Anna"})
    async with TestSessionLocal() as db:
        await db.execute(update(models.PhotoScan).values(people_look=None))
        await db.commit()
    assert (await client.get("/v1/recognition")).json()["done"] == 0

    # Now another face is found for the same person, which is not the one of Anna.
    seen.faces = [FACE._replace(box=(0.8, 0.4, 0.1, 0.1))]
    seen.whose = people[1]
    ids = [photo.id for photo in photos]
    async with TestSessionLocal() as db:
        assert await photo_scan.queue_photos(db, USER_ID, ids) == 3
        await db.commit()
    while await photo_scan.scan_next():
        pass
    async with TestSessionLocal() as db:
        assert await photo_scan.queue_photos(db, USER_ID, ids) == 0
    assert (await client.get("/v1/recognition")).json()["done"] == 3
    # Only where the user has said so: in the photo that was shown for the name.
    seen_things = [thing for p in photos for thing in await _things(client, p)]
    anna = [t for t in seen_things if (t["subject"] or {}).get("name") == "Anna"]
    assert [thing["confirmed"] for thing in anna] == [True]


@pytest.mark.asyncio
async def test_the_face_of_a_dog_is_no_person(client, scan, seen, people):
    await _switch(client, people=True)
    seen.found = [Found(PERSON_BOX, "Dog", 0.9)]
    photo = await scan()
    assert [t["kind"] for t in await _things(client, photo)] == ["animal"]
    # Without a dog, it is a portrait from close by.
    seen.found = []
    photo = await scan()
    assert [t["kind"] for t in await _things(client, photo)] == ["person"]


@pytest.mark.asyncio
async def test_clothes_count_for_one_event(client, scan, seen, people):
    await _switch(client, things=False, people=True)
    first = await scan(look=1, whose=people[0], taken_at=NOON)
    seen.faces = []
    behind = await scan(look=1, taken_at=NOON + timedelta(hours=2))
    await scan(look=1, taken_at=NOON + timedelta(days=2))
    (person,) = await _things(client, first)
    matches = await _matches(client, person)
    assert list(matches) == [str(behind.id)]
    assert not matches[str(behind.id)]["probable"]


@pytest.mark.asyncio
async def test_a_person_is_no_thing(client, scan, seen, people):
    await _switch(client, people=True)
    seen.found = [BIKE, PERSON]
    photo = await scan()
    person, bike = await _things(client, photo)
    assert (person["kind"], bike["kind"]) == ("person", "thing")
    response = await client.post(
        f"/v1/things/{person['id']}/same", json={"same": [bike["id"]]}
    )
    assert response.status_code == 422
    # Both may have the same name.
    names = [
        (await client.put(f"/v1/things/{t['id']}/name", json={"name": "Max"})).json()
        for t in (person, bike)
    ]
    assert names[0]["subject"]["id"] != names[1]["subject"]["id"]


@pytest.mark.asyncio
async def test_consent_ends(client, scan, seen, people, TestSessionLocal):
    await _switch(client, people=True)
    seen.found = [BIKE, PERSON]
    photos = [await scan(whose=people[0]) for _ in range(3)]
    person, bike = await _things(client, photos[0])
    await client.put(f"/v1/things/{person['id']}/name", json={"name": "Anna"})
    await client.put(f"/v1/things/{bike['id']}/name", json={"name": "Rosi"})
    await _switch(client, people=False)
    vector, thing = models.ThingVector, models.PhotoThing
    ids = select(thing.id).where(thing.kind == "person", thing.user_id == USER_ID)
    assert await _count(TestSessionLocal, thing, thing.id.in_(ids))
    assert not await _count(TestSessionLocal, vector, vector.thing_id.in_(ids))
    assert not await _count(TestSessionLocal, thing, thing.face_box.is_not(None))
    assert [s["name"] for s in (await client.get("/v1/subjects")).json()] == ["Rosi"]
    assert [t["kind"] for t in await _things(client, photos[0])] == ["thing"]

    # Only things, or everything.
    await _switch(client, things=False, people=True)
    assert (await client.get("/v1/subjects")).json() == []
    await _switch(client, things=False)
    for table in (thing, models.Subject, models.PhotoScan):
        assert not await _count(TestSessionLocal, table, table.user_id == USER_ID)
    assert not await _count(TestSessionLocal, models.ThingRefusal)


# --- accounts ---


@pytest.mark.asyncio
async def test_things_of_others(client, scan, seen, as_other, TestSessionLocal):
    await _switch(client)
    seen.found = [BIKE]
    photo = await scan(look=1)
    (bike,) = await _things(client, photo)
    url = f"/v1/things/{bike['id']}"
    subject = (await client.put(f"{url}/name", json={"name": "Rosi"})).json()["subject"]

    other = as_other()
    await _switch(client)
    async with TestSessionLocal() as db:
        own = models.PhotoThing(
            asset_id=photo.id, user_id=other.id, kind="thing", box=[0, 0, 1, 1]
        )
        db.add(own)
        await db.flush()
        data = recognition_models.as_bytes(_towards(0, 1, 1, 768))
        model = recognition_models.LOOK_MODEL
        db.add(models.ThingVector(thing_id=own.id, model=model, vector=data))
        await db.commit()
        own_url = f"/v1/things/{own.id}"

    group = f"/v1/subjects/{subject['id']}"
    for method, path, body in (
        ("GET", f"/v1/assets/{photo.id}/things", None),
        ("POST", f"/v1/assets/{photo.id}/things", {"x": 0.5, "y": 0.5}),
        ("GET", f"{url}/picture", None),
        ("GET", f"{url}/matches", None),
        ("POST", f"{url}/same", {}),
        ("PUT", f"{url}/name", {"name": "Mine"}),
        ("POST", f"{url}/wrong", None),
        ("DELETE", url, None),
        ("PATCH", group, {"name": "Mine"}),
        ("DELETE", group, None),
        ("POST", f"{own_url}/same", {"same": [bike["id"]]}),
        ("POST", f"{own_url}/same", {"different": [bike["id"]]}),
    ):
        response = await client.request(method, path, json=body)
        assert response.status_code == 404, (method, path, response.text)
    assert (await client.get("/v1/subjects")).json() == []
    assert (await client.get("/v1/image-hub/facets")).json()["things"] == []
    assert (await client.get("/v1/recognition")).json()["done"] == 0
    assert (await client.get(f"{own_url}/matches")).json()["matches"] == []
    # The same name is another one here.
    named = (await client.put(f"{own_url}/name", json={"name": "Rosi"})).json()
    assert named["subject"]["id"] != subject["id"]
    for filters in (
        '{"subjects": ["%s"]}' % subject["id"],
        '{"things": ["bicycle"]}',
        '{"search": "rosi"}',
    ):
        assert await _library(client, filters) == set()

    # They do not wait for a look by mistake either.
    async with TestSessionLocal() as db:
        assert await photo_scan.queue_photos(db, other.id, [photo.id]) == 0
        assert await photo_scan.queue_photos(db, other.id) == 0

    # Turning it off deletes nothing of others.
    await _switch(client, things=False)
    async with TestSessionLocal() as db:
        assert await db.get(models.PhotoThing, uuid.UUID(bike["id"]))
        assert not await db.get(models.PhotoThing, own.id)
        await db.execute(delete(models.User).where(models.User.id == other.id))
        await db.commit()


def test_words():
    assert thing_kinds.mentioned("my Bicycle")["bicycle"] == {"bicycle"}
    assert "bicycle" in thing_kinds.mentioned("rotes Fahrrad")["fahrrad"]
    assert thing_kinds.kind_of("Dog") == "animal"
    assert thing_kinds.kind_of("Person") == "person"
    assert all(thing_kinds.group_of(label) for label in thing_kinds.DETECTED[1:])


# --- correcting who somebody is ---


def _apart(seed: int, center: np.ndarray, closeness: float) -> np.ndarray:
    """A face with this closeness to `center`, in a direction of its own."""
    other = np.random.default_rng(seed).normal(size=128)
    other -= (other @ center) * center
    other /= np.linalg.norm(other)
    return (closeness * center + (1 - closeness**2) ** 0.5 * other).astype("f4")


def _group_of(vectors, owners, clear=None, confirmed=None) -> subjects._Faces:
    count = len(vectors)
    return subjects._Faces(
        [uuid.UUID(int=n + 1).hex for n in range(count)],
        [str(n) for n in range(count)],
        owners,
        clear or [True] * count,
        np.array(vectors, np.float32),
        confirmed or [False] * count,
    )


def test_a_large_group_does_not_take_in_strangers():
    """With all faces as examples, three of them are close to nearly everybody."""
    random = np.random.default_rng(3)
    anna = _towards(0, 1, 1, 128)
    crowd = random.normal(size=(1500, 128))
    crowd /= np.linalg.norm(crowd, axis=1, keepdims=True)
    # Somebody new, and three odd faces in the group that look like them.
    stranger = _towards(5, 6, 1, 128)
    odd = [_apart(n, stranger, 0.7) for n in range(3)]
    group = [_apart(n, anna, 0.8) for n in range(40)] + [*crowd, *odd]
    owner = uuid.uuid4()
    faces = _group_of(
        [*group, stranger, _apart(99, anna, 0.8)], [owner.hex] * len(group) + [None] * 2
    )
    new = [uuid.UUID(id_) for id_ in faces.ids[-2:]]
    assert subjects._find_owners(faces, {}, new) == {owner: [new[1]]}


def test_unclear_faces_are_no_examples():
    anna, ben = _towards(0, 1, 1, 128), _towards(2, 3, 1, 128)
    owner = uuid.uuid4()
    vectors = [anna, anna, anna, ben, ben, ben, ben]
    clear = [True] * 3 + [False] * 3 + [True]
    owners = [owner.hex] * 6 + [None]
    new = [uuid.UUID(int=7)]
    faces = _group_of(vectors, owners, clear)
    assert not subjects._find_owners(faces, {}, new)
    # Unless the user said that it is the same person.
    said = [False] * 3 + [True] * 3 + [False]
    faces = _group_of(vectors, owners, clear, said)
    assert subjects._find_owners(faces, {}, new) == {owner: new}


def test_what_looks_like_a_refused_face_does_not_join():
    anna = _towards(0, 1, 1, 128)
    sister = _apart(1, anna, 0.6)
    owner = uuid.uuid4()
    faces = _group_of([anna] * 3 + [sister] * 2, [owner.hex] * 3 + [None] * 2)
    new = [uuid.UUID(int=5)]
    # She brings the other one like her along.
    joined = subjects._find_owners(faces, {}, new)
    assert set(joined[owner]) == {uuid.UUID(int=4), *new}
    assert not subjects._find_owners(faces, {owner: {uuid.UUID(int=4)}}, new)


async def _group(client, name=None) -> dict:
    groups = (await client.get("/v1/subjects")).json()
    return next(group for group in groups if group["name"] == name)


async def _photos(client, subject_id, **params) -> dict:
    response = await client.get(f"/v1/subjects/{subject_id}/photos", params=params)
    assert response.status_code == 200, response.text
    return response.json()


@pytest_asyncio.fixture
async def mixed(client, scan, seen, people):
    """Anna in four photos, and somebody who looks like her in three."""
    await _switch(client, people=True)
    anna = people[0]
    sister = _apart(1, anna, 0.62)
    days = iter(NOON + timedelta(days=n) for n in range(100))
    own = [await scan(whose=anna, taken_at=next(days)) for _ in range(4)]
    # Less clear, so that the picture of the group is one of Anna.
    seen.found = [PERSON._replace(score=0.8)]
    others = [
        await scan(whose=_apart(n, sister, 0.97), taken_at=next(days)) for n in range(3)
    ]
    return own, others


@pytest.mark.asyncio
async def test_all_photos_of_somebody(client, mixed):
    own, others = mixed
    group = await _group(client)
    page = await _photos(client, group["id"])
    assert (page["total"], page["confirmed"], page["next_cursor"]) == (7, 0, None)
    # The least certain first, so that mistakes are found at once.
    first = [photo["asset"]["asset_id"] for photo in page["photos"][:3]]
    assert set(first) == {str(photo.id) for photo in others}
    part = await _photos(client, group["id"], limit=5)
    rest = await _photos(client, group["id"], cursor=part["next_cursor"])
    assert part["photos"] + rest["photos"] == page["photos"]


@pytest.mark.asyncio
async def test_a_refused_face_takes_similar_ones_along(
    client, mixed, monkeypatch, TestSessionLocal
):
    own, _ = mixed
    group = await _group(client)
    named = await client.patch(f"/v1/subjects/{group['id']}", json={"name": "Anna"})
    assert named.status_code == 200
    page = await _photos(client, group["id"])
    # The one whose picture the user saw is who is meant.
    assert page["confirmed"] == 1
    assert page["photos"][-1]["asset"]["asset_id"] in {str(photo.id) for photo in own}

    url = f"/v1/subjects/{group['id']}/answers"
    wrong = page["photos"][0]["thing_id"]
    taken = await client.post(url, json={"different": [wrong]})
    assert taken.json() == {"others": 2}
    page = await _photos(client, group["id"])
    left = {photo["asset"]["asset_id"] for photo in page["photos"]}
    assert left == {str(photo.id) for photo in own}
    unknown = (await client.get("/v1/subjects/unknown")).json()
    assert unknown["total"] == 3 and unknown["subject"] is None

    # The worker finds out who the others are. They do not come back.
    assert await _waiting(TestSessionLocal) == 3
    await photo_scan.group_waiting()
    assert (await _group(client))["asset_count"] == 3
    assert (await _group(client, "Anna"))["asset_count"] == 4


@pytest.mark.asyncio
async def test_several_faces_get_a_name(client, mixed):
    group = await _group(client)
    await client.patch(f"/v1/subjects/{group['id']}", json={"name": "Anna"})
    page = await _photos(client, group["id"])
    body = {"things": [p["thing_id"] for p in page["photos"][:3]], "name": "Eva"}
    eva = await client.put("/v1/things/name", json=body)
    assert eva.status_code == 200, eva.text
    page = await _photos(client, eva.json()["id"])
    assert (page["total"], page["confirmed"]) == (3, 3)
    assert (await _group(client, "Anna"))["asset_count"] == 4


@pytest.mark.asyncio
async def test_asks_whether_two_groups_are_the_same(client, scan, seen, people):
    await _switch(client, people=True)
    days = iter(NOON + timedelta(days=n) for n in range(100))
    front = people[0]
    side = _apart(1, front, 0.42)
    for whose in (front, side):
        for _ in range(3):
            await scan(whose=whose, taken_at=next(days))
    url = "/v1/subjects/questions"
    (question,) = (await client.get(url)).json()
    known, other = question["known"]["id"], question["other"]["id"]

    # No: it is not asked again.
    body = {"different": [question["other_thing_id"]]}
    assert (
        await client.post(f"/v1/subjects/{known}/answers", json=body)
    ).status_code == 200
    assert (await client.get(url)).json() == []
    assert len((await client.get("/v1/subjects")).json()) == 2

    # Yes, after all.
    seen_faces = [question["known_thing_id"], question["other_thing_id"]]
    body = {"other": other, "seen": seen_faces}
    merged = await client.post(f"/v1/subjects/{known}/merge", json=body)
    assert merged.status_code == 200, merged.text
    page = await _photos(client, known)
    assert (page["total"], page["confirmed"]) == (6, 2)
    # Both sides are examples now.
    await scan(whose=_apart(7, side, 0.9), taken_at=next(days))
    assert (await _photos(client, known))["total"] == 7


@pytest.mark.asyncio
async def test_groups_of_an_earlier_version_are_made_anew(
    client, scan, seen, people, TestSessionLocal
):
    await _switch(client, people=True)
    days = iter(NOON + timedelta(days=n) for n in range(100))
    for whose in people:
        for _ in range(3):
            await scan(whose=whose, taken_at=next(days))
    thing = models.PhotoThing
    groups = (await client.get("/v1/subjects")).json()
    async with TestSessionLocal() as db:
        # Everybody in one group, as it happened before.
        await db.execute(
            update(thing)
            .where(thing.user_id == USER_ID, thing.subject_id.is_not(None))
            .values(subject_id=uuid.UUID(groups[0]["id"]))
        )
        await db.commit()
    assert (await _group(client))["asset_count"] == 6
    await photo_scan.rebuild_old_groups()
    after = (await client.get("/v1/subjects")).json()
    assert [group["asset_count"] for group in after] == [3, 3]

    # Only once, and a name keeps its person.
    await client.patch(f"/v1/subjects/{after[0]['id']}", json={"name": "Anna"})
    async with TestSessionLocal() as db:
        settings = await photo_scan.load_settings(db, USER_ID)
        assert settings.grouping == photo_scan.GROUPING
        await photo_scan.save_settings(db, USER_ID, settings._replace(grouping=0))
        await db.commit()
    await photo_scan.rebuild_old_groups()
    assert (await _group(client, "Anna"))["asset_count"] == 3
    assert (await _group(client))["asset_count"] == 3


@pytest.mark.asyncio
async def test_nobody_else_corrects_people(client, mixed, as_other):
    group = await _group(client)
    page = await _photos(client, group["id"])
    face = page["photos"][0]["thing_id"]
    as_other()
    await _switch(client, people=True)
    url = f"/v1/subjects/{group['id']}"
    assert (await client.get(f"{url}/photos")).status_code == 404
    body = {"different": [face]}
    assert (await client.post(f"{url}/answers", json=body)).status_code == 404
    body = {"other": group["id"]}
    assert (await client.post(f"{url}/merge", json=body)).status_code == 404
    body = {"things": [face], "name": "Eva"}
    assert (await client.put("/v1/things/name", json=body)).status_code == 404
    assert (await client.get("/v1/subjects/unknown")).json()["total"] == 0
    assert (await client.get("/v1/subjects/questions")).json() == []
