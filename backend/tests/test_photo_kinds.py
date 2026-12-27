"""What photos of a phone show: found by rules and by their look, or said by hand."""

import json
import uuid

import numpy as np
import pytest
from sqlalchemy import select

from backend.app import models
from backend.app.services import photo_kinds, recognition_models

from test_image_pipeline import add_photo  # noqa: F401
from test_known_files import _photo as _new_file, send, worker  # noqa: F401
from test_phone_photos import HUB, USER, _file, add, three  # noqa: F401
from test_project_backup import second_account  # noqa: F401
from test_things import _switch, scan, seen  # noqa: F401

KINDS = "/v1/assets/kinds"
DOCUMENT = photo_kinds._sentences()["document"][2]
PHOTO = photo_kinds._sentences()["photo"][1]


@pytest.fixture
def kind_of(TestSessionLocal):
    async def _kind_of(asset_id):
        async with TestSessionLocal() as db:
            row = await db.execute(
                select(models.Asset.kind, models.Asset.kind_by).where(
                    models.Asset.id == uuid.UUID(str(asset_id))
                ),
                execution_options={"include_deleted": True},
            )
            return tuple(row.one())

    return _kind_of


@pytest.fixture
def look_like(TestSessionLocal):
    """Stores what the recognition would keep about a photo."""

    async def _look_like(asset_id, vector, user_id=USER):
        async with TestSessionLocal() as db:
            thing = models.PhotoThing(
                asset_id=uuid.UUID(asset_id),
                user_id=user_id,
                kind="photo",
                box=[0, 0, 1, 1],
            )
            db.add(models.PhotoScan(asset_id=uuid.UUID(asset_id), user_id=user_id))
            db.add(thing)
            await db.flush()
            db.add(
                models.ThingVector(
                    thing_id=thing.id,
                    model=recognition_models.LOOK_MODEL,
                    vector=recognition_models.as_bytes(vector),
                )
            )
            await db.commit()

    return _look_like


@pytest.mark.parametrize(
    ("name", "folder", "size", "camera", "kind"),
    [
        ("a.jpg", "Pictures/Screenshots", (1080, 2400), None, "screenshot"),
        ("Screenshot_2026-12-26.jpg", "DCIM", None, None, "screenshot"),
        ("Bildschirmfoto 3.png", None, None, None, "screenshot"),
        ("a.mp4", "Movies/ScreenRecordings", (1080, 2400), None, "screenshot"),
        # The size of a screen, and nobody has photographed it.
        ("IMG_0001.PNG", None, (2556, 1179), None, "screenshot"),
        ("IMG_0001.PNG", None, (1179, 2556), "iPhone 15", None),
        ("IMG_0001.PNG", None, (1000, 1000), None, None),
        ("IMG_0001.JPG", None, (1179, 2556), None, None),
        (
            "IMG-1-WA0001.jpg",
            "Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images",
            (900, 1600),
            None,
            "received",
        ),
        ("a.jpg", "Pictures/Telegram", None, None, "received"),
        ("a.jpg", "Download", None, None, "received"),
        # An own photo that came back this way.
        ("a.jpg", "Download/trip", None, "Pixel 8", None),
        ("PXL_1.jpg", "DCIM/Camera", (4000, 3000), "Pixel 8", None),
        ("a.jpg", "DCIM/Downloads of Eva", None, None, None),
    ],
)
def test_rules(name, folder, size, camera, kind):
    asset_format = {"PNG": "PNG", "MP4": "MP4"}.get(name[-3:].upper(), "JPEG")
    folders = [folder] if folder else []
    assert photo_kinds.by_rule(name, folders, asset_format, size, camera) == kind


def test_vectors_belong_to_the_sentences_and_the_model():
    """Otherwise `tools/kind_sentences.py` has to run again."""
    with np.load(photo_kinds.SENTENCES_FILE) as file:
        assert str(file["model"]) == recognition_models.LOOK_MODEL
        written = [text for texts in photo_kinds.SENTENCES.values() for text in texts]
        assert file["sentences"].tolist() == written


def test_a_look_has_to_be_clear():
    between = DOCUMENT + PHOTO * (1 - photo_kinds.MARGIN / 2)
    between /= np.linalg.norm(between)
    found = photo_kinds.by_look(np.array([DOCUMENT, PHOTO, between]))
    assert found == ["document", "photo", "photo"]


@pytest.mark.asyncio
async def test_the_import_sorts_photos_of_a_phone(
    client, worker, kind_of  # noqa: F811
):
    async def bring(**values):
        data = _new_file()
        body = _file(data, **values)
        begun = (await client.post("/v1/uploads/init", json=body)).json()
        url = f"/v1/uploads/{begun['asset_id']}"
        headers = {"X-Upload-Token": begun["upload_token"]}
        assert (await client.put(url, content=data, headers=headers)).is_success
        done = {"asset_id": begun["asset_id"]}
        assert (await client.post("/v1/uploads/complete", json=done)).is_success
        await worker.ingest_asset({}, begun["asset_id"])
        return await kind_of(begun["asset_id"])

    album = {"folder": "Pictures/Screenshots"}
    assert await bring(source="phone", **album) == ("screenshot", "rule")
    assert await bring(source="phone", folder="DCIM/Camera") == ("photo", "rule")
    # A computer may have such a folder as well.
    assert await bring(**album) == (None, None)


@pytest.mark.asyncio
async def test_the_recognition_finds_documents(
    client, scan, seen, kind_of, monkeypatch  # noqa: F811
):
    await _switch(client)

    async def look(vector, **values):
        seen.look = vector
        return await kind_of((await scan(**values)).id)

    phone = {"source": "phone", "kind": "photo", "kind_by": "rule"}
    assert await look(DOCUMENT, **phone) == ("document", "model")
    assert await look(PHOTO, **phone) == ("photo", "model")
    assert await look(DOCUMENT) == (None, None)
    # The picture of a letter on the screen is still a screenshot.
    ruled = {"name": "Screenshot_1.jpg", "source": "phone"}
    assert await look(DOCUMENT, **ruled) == ("screenshot", "rule")
    # Somebody has sent a letter, or something else.
    received = {**phone, "kind": "received"}
    monkeypatch.setattr(photo_kinds, "by_rule", lambda *_: "received")
    assert await look(DOCUMENT, **received) == ("document", "model")
    assert await look(PHOTO, **received) == ("received", "model")
    for by in ("ai", "user"):
        said = {"source": "phone", "kind": "note", "kind_by": by}
        assert await look(DOCUMENT, **said) == ("note", by)


@pytest.mark.asyncio
async def test_photos_from_before_are_sorted_by_request(
    client, add, look_like, kind_of, worker, second_account, monkeypatch  # noqa: F811
):
    letter = (await add(source="phone"))[0]
    await look_like(letter, DOCUMENT)
    screenshot = (await add("Screenshot_9.png", source="phone"))[0]
    camera = (await add("Screenshot_8.png"))[0]
    with second_account() as user_id:
        other = (await add("Screenshot_7.png", source="phone", user_id=user_id))[0]
    asked = []

    async def enqueue(function, *args, **_):
        asked.append((function, *args))

    monkeypatch.setattr("backend.app.services.jobs.enqueue", enqueue)
    before = (await client.get(KINDS)).json()["unsorted"]
    assert before >= 2
    answer = await client.post(KINDS)
    assert answer.status_code == 202
    assert asked == [("sort_phone_photos", str(USER))]
    assert await kind_of(letter) == (None, None)
    await worker.sort_phone_photos({}, str(USER))
    assert await kind_of(letter) == ("document", "model")
    assert await kind_of(screenshot) == ("screenshot", "rule")
    assert await kind_of(camera) == await kind_of(other) == (None, None)
    assert (await client.get(KINDS)).json()["unsorted"] == 0
    # Nothing is left to do.
    await client.post(KINDS)
    assert len(asked) == 1


@pytest.mark.asyncio
async def test_a_user_has_the_last_word(
    client, add, look_like, kind_of, TestSessionLocal  # noqa: F811
):
    letter = (await add(source="phone", kind="document", kind_by="model"))[0]
    await look_like(letter, DOCUMENT)
    camera = (await add())[0]

    async def say(kind):
        body = {"asset_ids": [letter, camera], "kind": kind}
        answer = await client.put(KINDS, json=body)
        assert answer.status_code == 200, answer.text
        return answer.json()["before"]

    # That of a camera has no kind.
    assert await say("note") == {letter: {"kind": "document", "by": "model"}}
    async with TestSessionLocal() as db:
        await photo_kinds.sort_photos(db, USER, [uuid.UUID(letter)])
        await db.commit()
    assert await kind_of(letter) == ("note", "user")
    # Arciva finds it out again, which is also how the change is taken back.
    assert await say(None) == {letter: {"kind": "note", "by": "user"}}
    assert await kind_of(letter) == ("document", "model")
    wrong = {"asset_ids": [letter], "kind": "meme"}
    assert (await client.put(KINDS, json=wrong)).status_code == 422


@pytest.mark.asyncio
async def test_photos_of_others_stay_as_they_are(
    client, add, kind_of, second_account  # noqa: F811
):
    with second_account() as user_id:
        theirs = await add(source="phone", kind="photo", user_id=user_id)
    body = {"asset_ids": [theirs[0]], "kind": "note"}
    assert (await client.put(KINDS, json=body)).json() == {"before": {}}
    assert await kind_of(theirs[0]) == ("photo", None)


@pytest.mark.asyncio
async def test_a_photo_marked_by_hand_gets_a_kind(client, add, kind_of):  # noqa: F811
    asset = (await add("Screenshot_5.png"))[0]
    body = {"asset_ids": [asset], "source": "phone"}
    assert (await client.put("/v1/assets/source", json=body)).status_code == 200
    assert await kind_of(asset) == ("screenshot", "rule")


@pytest.mark.asyncio
async def test_lists_and_searches_by_kind(client, add):  # noqa: F811
    camera = f"Camera {uuid.uuid4().hex}"
    ids = {
        kind: (await add(f"{i}.jpg", source="phone", kind=kind, camera=camera))[0]
        for i, kind in enumerate(("screenshot", "document", "note", "received", None))
    }
    # Whoever takes the mark back does not see it among the screenshots.
    unmarked = await add("x.jpg", source="not-phone", kind="screenshot", camera=camera)
    others = {unmarked[0], (await add("y.jpg", camera=camera))[0]}

    async def find(**filters):
        filters = json.dumps({"cameras": [camera], **filters})
        params = {"mode": "all", "filters": filters}
        page = (await client.get(f"{HUB}/assets", params=params)).json()
        return {photo["asset_id"] for photo in page["assets"]}

    for kind, id_ in ids.items():
        assert await find(source=f"phone:{kind or 'photo'}") == {id_}
        params = {"source": f"phone:{kind or 'photo'}"}
        facets = (await client.get(f"{HUB}/facets", params=params)).json()["cameras"]
        assert {f["name"]: f["asset_count"] for f in facets}[camera] == 1
    others |= {ids[kind] for kind in ("note", "received", None)}
    assert await find(source="no-screenshots-or-documents") == others
    for word, kind in (
        ("Screenshots", "screenshot"),
        ("Bildschirmfoto", "screenshot"),
        ("Dokumente", "document"),
        ("receipts", "document"),
        ("Notiz", "note"),
    ):
        assert await find(search=word) == {ids[kind]}, word
    album = {"name": "Papers", "filters": {"source": "phone:document"}}
    saved = await client.put("/v1/smart-albums", json=album)
    assert saved.json()["filters"] == album["filters"]
    await client.delete(f"/v1/smart-albums/{saved.json()['id']}")


@pytest.mark.asyncio
async def test_undo_keeps_what_the_ai_had_found(
    client, add, look_like, kind_of, TestSessionLocal, second_account  # noqa: F811
):
    """The model sees a photo here, so only the AI knows that it is a letter."""
    letter = (await add(source="phone"))[0]
    await look_like(letter, PHOTO)
    with second_account() as user_id:
        other = (await add("IMG_2.jpg", source="phone", user_id=user_id))[0]
    async with TestSessionLocal() as db:
        for id_ in (letter, other):
            asset = await db.get(models.Asset, uuid.UUID(id_))
            asset.kind, asset.kind_by = "document", "ai"
        await db.commit()
    body = {"asset_ids": [letter, other], "kind": "note"}
    before = (await client.put(KINDS, json=body)).json()["before"]
    assert before == {letter: {"kind": "document", "by": "ai"}}
    assert await kind_of(letter) == ("note", "user")
    # What another account has is not changed by it either.
    await client.put(KINDS, json={**body, "kind": "photo", "by": "ai"})
    assert await kind_of(other) == ("document", "ai")
    await client.put(KINDS, json={**body, **before[letter]})
    assert await kind_of(letter) == ("document", "ai")
    # Nobody can say that the rules or the model have found something.
    answer = await client.put(KINDS, json={**body, "by": "model"})
    assert answer.status_code == 422
