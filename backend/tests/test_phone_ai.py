"""What the AI may see of a phone, and what it suggests to delete."""

import itertools
import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import delete, select, update

from backend.app import models
from backend.app.services import (
    agent_tools,
    ai_consent,
    photo_discard,
    recognition_settings,
)
from backend.app.services.photo_opinion import SCORES, PhotoOpinion, Worth

from test_agent_tools import chat  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401
from test_photo_analysis import analysis, claude, import_photo  # noqa: F401
from test_project_backup import second_account  # noqa: F401
from test_object_tools import _with_preview
from test_photo_merges import _scene, _view, _work, ready  # noqa: F401

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
PHONE = {"source": "phone", "kind": "photo", "kind_by": "model"}
WAITING = models.AnalysisStatus.WAITING


async def _allow(client, consent):
    answer = await client.put("/v1/ai/phone", json={"consent": consent})
    assert answer.status_code == 200, answer.text
    return answer.json()


@pytest_asyncio.fixture
async def switched_on(client, claude, analysis, TestSessionLocal):  # noqa: F811
    # Photos of other tests would wait, too.
    async with TestSessionLocal() as db:
        await db.execute(delete(models.PhotoAnalysis))
        marked = models.Asset.source.in_(("phone", "unknown"))
        await db.execute(delete(models.Asset).where(marked))
        await db.commit()
    state = await _allow(client, "no")
    assert (await client.put("/v1/ai", json={"enabled": True})).status_code == 200
    yield state
    await _allow(client, "no")
    await client.put("/v1/ai", json={"enabled": False})


@pytest.fixture
def seen(analysis, monkeypatch):  # noqa: F811
    """How often the AI got a photo, and what it answers."""

    class Seen(list):
        worth = Worth("photo", 60, None, "A walk with friends.")

    calls = Seen()

    async def look_at(jpeg, *, user_id, of_phone=False, program=None):
        calls.append(of_phone)
        return PhotoOpinion(
            "A thing.",
            ["thing"],
            0,
            *(80, 70, 60),
            intent="A note.",
            reasons={name: f"{name}!" for name in SCORES},
            worth=calls.worth if of_phone else None,
        )

    monkeypatch.setattr(analysis, "look_at", look_at)
    return calls


@pytest.fixture
def phone_photo(add_photo, TestSessionLocal):  # noqa: F811
    """A photo with a file, as the backup of a phone sent it."""

    async def _add(name="p.jpg", data=None, **values):
        asset = await _with_preview(add_photo, data, name)
        async with TestSessionLocal() as db:
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == asset.id)
                .values(**{**PHONE, **values})
            )
            await db.commit()
        return asset.id

    return _add


@pytest.fixture
def stored(TestSessionLocal):
    async def _stored(asset_id):
        async with TestSessionLocal() as db:
            return (
                await db.get(models.Asset, asset_id),
                await db.get(models.PhotoAnalysis, asset_id),
            )

    return _stored


async def _describe(client, *ids, again=False):
    body = {"asset_ids": [str(id_) for id_ in ids], "again": again}
    answer = await client.post("/v1/ai/photos", json=body)
    assert answer.status_code == 202, answer.text
    return answer.json()


# What the AI may see


@pytest.mark.asyncio
async def test_nothing_of_a_phone_is_sent_before_the_user_allows_it(
    client, switched_on, analysis, seen, phone_photo, add_photo  # noqa: F811
):
    assert switched_on["phone"] == "no"
    photo = await phone_photo()
    camera = (await _with_preview(add_photo)).id
    for again in (False, True):
        await _describe(client, photo, camera, again=again)
        while await analysis.analyze_waiting({}):
            pass
    assert seen == [False, False]
    assert (await client.get("/v1/ai")).json()["waiting"] == 0
    assert (await _allow(client, "photos"))["phone"] == "photos"
    # Only those the user asks about from now on.
    assert not await analysis.analyze_waiting({})
    await _describe(client, photo)
    assert await analysis.analyze_waiting({})
    assert seen == [False, False, True]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "values, sent",
    [
        ({"kind": "photo", "kind_by": "model"}, True),
        ({"kind": "note", "kind_by": "user"}, True),
        ({"kind": "received", "kind_by": "ai"}, True),
        # Nobody has looked at it.
        ({"kind": "photo", "kind_by": "rule"}, False),
        ({"kind": None, "kind_by": None}, False),
        ({"kind": "document", "kind_by": "model"}, False),
        ({"kind": "screenshot", "kind_by": "rule"}, False),
        ({"kind": "document", "kind_by": "user"}, False),
    ],
)
async def test_screenshots_documents_and_the_unknown_are_left_out(
    client, switched_on, analysis, seen, phone_photo, values, sent  # noqa: F811
):
    photo = await phone_photo(**values)
    await _allow(client, "photos")
    state = await _describe(client, photo)
    assert state["waiting"] == sent
    assert await analysis.analyze_waiting({}) is sent
    assert len(seen) == sent
    await _allow(client, "yes")
    await _describe(client, photo)
    await analysis.analyze_waiting({})
    assert len(seen) == 1


@pytest.mark.asyncio
async def test_a_photo_waits_until_its_kind_is_known(
    client,
    switched_on,
    analysis,  # noqa: F811
    seen,
    phone_photo,
    TestSessionLocal,
):
    await _allow(client, "photos")
    ids = [await phone_photo(kind_by="rule") for _ in range(2)]
    async with TestSessionLocal() as db:
        for id_ in ids:
            await analysis.queue_imported(db, await db.get(models.Asset, id_))
    assert (await client.get("/v1/ai")).json()["waiting"] == 0
    assert not await analysis.analyze_waiting({})
    # The model of the look has its say.
    async with TestSessionLocal() as db:
        for id_, kind in zip(ids, ("photo", "document")):
            await db.execute(
                update(models.Asset)
                .where(models.Asset.id == id_)
                .values(kind=kind, kind_by="model")
            )
        await db.commit()
    assert (await client.get("/v1/ai")).json()["waiting"] == 1
    assert await analysis.analyze_waiting({})
    assert not await analysis.analyze_waiting({})
    assert seen == [True]


@pytest.mark.asyncio
async def test_a_smaller_consent_counts_at_once(
    client, switched_on, analysis, seen, phone_photo, stored  # noqa: F811
):
    await _allow(client, "yes")
    photo = await phone_photo()
    screenshot = await phone_photo(kind="screenshot", kind_by="rule")
    await _describe(client, photo, screenshot)
    await _allow(client, "photos")
    assert (await stored(screenshot))[1] is None
    assert (await stored(photo))[1].status == WAITING
    await _allow(client, "no")
    assert (await stored(photo))[1] is None
    assert not await analysis.analyze_waiting({})
    # What the AI said before stays.
    await _allow(client, "yes")
    await _describe(client, photo)
    await analysis.analyze_waiting({})
    await _describe(client, photo, again=True)
    await _allow(client, "no")
    row = (await stored(photo))[1]
    assert (row.status, row.description) == (models.AnalysisStatus.DONE, "A thing.")


@pytest.mark.asyncio
async def test_a_consent_that_ends_while_the_photo_is_prepared(
    client, switched_on, analysis, seen, phone_photo, stored, monkeypatch  # noqa: F811
):
    await _allow(client, "yes")
    photo = await phone_photo()
    await _describe(client, photo)

    async def turn(*_):
        await _allow(client, "no")

    monkeypatch.setattr(analysis, "turn_unchecked", turn)
    assert await analysis.analyze_waiting({})
    assert seen == []
    assert (await stored(photo))[1] is None


@pytest.mark.asyncio
async def test_a_consent_that_ends_while_a_photo_is_sent(
    client, switched_on, analysis, seen, phone_photo, stored, monkeypatch  # noqa: F811
):
    await _allow(client, "yes")
    photos = [await phone_photo() for _ in range(12)]
    await _describe(client, *photos)
    look_at, sent = analysis.look_at, []

    async def ends(jpeg, **values):
        opinion = await look_at(jpeg, **values)
        if not sent:
            await _allow(client, "no")
            # Several are sent at once, so another one may have been on its way.
            sent.append(len(seen))
        return opinion

    monkeypatch.setattr(analysis, "look_at", ends)
    while await analysis.analyze_waiting({}):
        pass
    assert sent[0] == len(seen) < len(photos)
    assert [(await stored(photo))[1] for photo in photos] == [None] * 12


@pytest.mark.asyncio
async def test_the_other_file_of_a_document_is_not_sent_either(
    client, switched_on, analysis, seen, phone_photo, stored  # noqa: F811
):
    await _allow(client, "photos")
    shot = {"taken_at": datetime(2026, 5, 1, 12, tzinfo=timezone.utc)}
    # Somebody said so for one of the files.
    await phone_photo("IMG_1.jpg", kind="document", kind_by="user", **shot)
    raw = await phone_photo("IMG_1.dng", format="RAW", **shot)
    await _describe(client, raw)
    while await analysis.analyze_waiting({}):
        pass
    assert seen == []


@pytest.mark.asyncio
async def test_the_consent_belongs_to_one_account(
    client, switched_on, second_account  # noqa: F811
):
    await _allow(client, "yes")
    with second_account():
        other = (await client.get("/v1/ai")).json()
        assert (other["phone"], other["phone_answered"]) == ("no", False)
        # Also a "no" is an answer, after which the app does not ask any more.
        assert (await _allow(client, "no"))["phone_answered"]
        await _allow(client, "photos")
    assert (await client.get("/v1/ai")).json()["phone"] == "yes"
    # The switch for all photos does not change it.
    await client.put("/v1/ai", json={"enabled": False})
    state = (await client.put("/v1/ai", json={"enabled": True})).json()
    assert state["phone"] == "yes"
    wrong = await client.put("/v1/ai/phone", json={"consent": "maybe"})
    assert wrong.status_code == 422


@pytest.mark.asyncio
async def test_photos_of_a_phone_wait_behind_all_others(
    client,
    switched_on,
    analysis,  # noqa: F811
    seen,
    phone_photo,
    add_photo,  # noqa: F811
    test_settings,
    monkeypatch,
):
    monkeypatch.setattr(test_settings, "ai_photos_at_once", 1)
    await _allow(client, "yes")
    now = datetime.now(timezone.utc)
    old = await phone_photo(taken_at=now - timedelta(days=9))
    new = await phone_photo(taken_at=now)
    camera = (await _with_preview(add_photo)).id
    for id_ in (old, new, camera):
        await _describe(client, id_)
    order = []
    while True:
        chosen = await analysis._next_photos((), {})
        if not chosen:
            break
        order.append(chosen[0][1])
        await analysis.analyze_waiting({})
    assert order == [camera, new, old]


@pytest.mark.asyncio
async def test_the_assistant_only_sees_what_is_allowed(
    client, switched_on, chat, phone_photo, add_photo  # noqa: F811
):
    call = await chat()
    photo, other = await phone_photo(), await phone_photo()
    camera = (await _with_preview(add_photo)).id

    async def look(*ids):
        return getattr(await call("look", photos=call.n(*ids)), "type", "text")

    with pytest.raises(Exception, match="not allowed"):
        await look(photo)
    with pytest.raises(Exception, match="not allowed"):
        await look(photo, other)
    assert await look(camera) == "image"
    # The others stay empty.
    assert await look(camera, photo) == "image"
    # A change happens, but its picture is not shown.
    said = await call("adjust_photos", photos=call.n(photo), exposure=0.5)
    assert "Adjusted" in said and "not allowed" in said
    await _allow(client, "photos")
    assert await look(photo) == "image"
    # Nobody has noted who found the kind, so nobody may have looked.
    nobody = await phone_photo(kind="photo", kind_by=None)
    with pytest.raises(Exception, match="not allowed"):
        await look(nobody)


# What the AI suggests to delete


@pytest.fixture
def judged(client, switched_on, analysis, seen, phone_photo):  # noqa: F811
    async def _judged(worth, **values):
        await _allow(client, "yes")
        seen.worth = worth
        photo = await phone_photo(**values)
        await _describe(client, photo)
        assert await analysis.analyze_waiting({})
        return photo

    return _judged


async def _suggested(client, photo):
    """The same everywhere."""
    detail = (await client.get(f"/v1/assets/{photo}")).json()["ai_discard"]
    opinion = (await client.get(f"/v1/ai/photos/{photo}")).json()["worth"]
    filters = json.dumps({"aiDiscards": True, "ids": [str(photo)]})
    params = {"mode": "all", "filters": filters}
    listed = (await client.get("/v1/image-hub/assets", params=params)).json()
    assert detail == opinion["suggested"] == bool(listed["assets"])
    params = {"mode": "all", "filters": json.dumps({"ids": [str(photo)]})}
    listed = (await client.get("/v1/image-hub/assets", params=params)).json()
    for project in listed["assets"][0]["projects"] if listed["assets"] else ():
        params = {"project_id": project["project_id"]}
        in_project = (await client.get("/v1/ai/suggestions", params=params)).json()
        assert in_project.get(str(photo), {}).get("discard", False) == detail
    return detail


GONE = Worth("screenshot", 5, "outdated", "The parcel arrived long ago.")
POCKET = Worth("photo", 1, "accident", "It is black.")


@pytest.mark.asyncio
async def test_a_photo_nobody_needs_is_suggested(client, judged, stored):
    photo = await judged(GONE)
    assert await _suggested(client, photo)
    asset, analysis_ = await stored(photo)
    assert (asset.kind, asset.kind_by) == ("screenshot", "ai")
    assert (analysis_.discard, analysis_.details["discard"]["reason"]) == (
        5,
        "outdated",
    )
    worth = (await client.get(f"/v1/ai/photos/{photo}")).json()["worth"]
    assert worth["sentence"] == GONE.sentence
    # Nothing speaks against these two.
    assert not await _suggested(
        client, await judged(Worth("photo", 60, "accident", "x"))
    )
    assert not await _suggested(client, await judged(Worth("photo", 5, None, "x")))


@pytest.mark.asyncio
async def test_documents_are_only_suggested_after_an_accident(client, judged):
    assert not await _suggested(client, await judged(GONE._replace(kind="document")))
    assert await _suggested(client, await judged(POCKET._replace(kind="document")))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "values, kind",
    [
        ({"kind": "screenshot", "kind_by": "rule"}, "screenshot"),
        ({"kind": "received", "kind_by": "rule"}, "received"),
        ({"kind": "note", "kind_by": "user"}, "note"),
        ({"kind": "note", "kind_by": "model"}, "photo"),
    ],
)
async def test_the_ai_does_not_replace_what_is_known_better(
    judged, stored, values, kind
):
    asset, _ = await stored(await judged(POCKET, **values))
    assert asset.kind == kind


@pytest.mark.asyncio
async def test_photos_of_a_camera_are_never_suggested(
    client, judged, stored, TestSessionLocal
):
    photo = await judged(GONE)
    body = {"asset_ids": [str(photo)], "source": "not-phone"}
    assert (await client.put("/v1/assets/source", json=body)).status_code == 200
    assert not (await client.get(f"/v1/assets/{photo}")).json()["ai_discard"]
    assert (await client.get(f"/v1/ai/photos/{photo}")).json()["worth"] is None


@pytest.mark.asyncio
@pytest.mark.parametrize("said", [{"rating": 1}, {"picked": True}, {"rejected": True}])
async def test_a_decision_of_the_user_ends_it(
    client, judged, add_photo, said, TestSessionLocal  # noqa: F811
):
    photo = await judged(GONE)
    async with TestSessionLocal() as db:
        link = select(models.ProjectAsset.id).where(
            models.ProjectAsset.asset_id == photo
        )
        state = models.MetadataState
        await db.execute(
            update(state)
            .where(state.link_id.in_(link))
            .values(**said)
            .execution_options(synchronize_session=False)
        )
        await db.commit()
    assert not await _suggested(client, photo)


@pytest.mark.asyncio
async def test_kept_photos_stay_so_after_another_look(
    client, judged, analysis, second_account  # noqa: F811
):
    photo = await judged(GONE)
    body = {"asset_ids": [str(photo)]}
    with second_account():
        answer = await client.put("/v1/assets/keep", json=body)
        assert answer.json() == {"changed": []}
    assert await _suggested(client, photo)
    answer = await client.put("/v1/assets/keep", json=body)
    assert answer.json() == {"changed": [str(photo)]}
    assert (await client.put("/v1/assets/keep", json=body)).json() == {"changed": []}
    await _describe(client, photo, again=True)
    assert await analysis.analyze_waiting({})
    assert not await _suggested(client, photo)
    await client.put("/v1/assets/keep", json={**body, "keep": False})
    assert await _suggested(client, photo)


@pytest.mark.asyncio
async def test_both_files_of_a_shot_are_kept(client, switched_on, phone_photo, stored):
    shot = {"taken_at": datetime(2026, 6, 1, 12, tzinfo=timezone.utc)}
    raw = await phone_photo("IMG_2.dng", format="RAW", **shot)
    jpeg = await phone_photo("IMG_2.jpg", **shot)
    for keep in (True, False):
        body = {"asset_ids": [str(raw)], "keep": keep}
        changed = (await client.put("/v1/assets/keep", json=body)).json()["changed"]
        assert set(changed) == {str(raw), str(jpeg)}
        assert bool((await stored(jpeg))[0].keep) is keep


@pytest.mark.asyncio
async def test_both_files_of_a_shot_have_one_suggestion(
    client, switched_on, analysis, seen, phone_photo  # noqa: F811
):
    await _allow(client, "yes")
    seen.worth = GONE
    shot = {"taken_at": datetime(2026, 7, 1, 12, tzinfo=timezone.utc)}
    raw = await phone_photo("IMG_3.dng", format="RAW", **shot)
    jpeg = await phone_photo("IMG_3.jpg", **shot)
    await _describe(client, raw, jpeg)
    while await analysis.analyze_waiting({}):
        pass
    assert seen == [True]
    assert await _suggested(client, raw) and await _suggested(client, jpeg)


@pytest.mark.asyncio
async def test_no_suggestion_before_the_edits_have_arrived(client, judged):
    photo = await judged(GONE, edits_pending=True)
    assert not await _suggested(client, photo)


@pytest.mark.asyncio
async def test_people_are_not_suggested(client, judged, TestSessionLocal):
    unclear, accident = await judged(GONE._replace(kind="photo")), await judged(POCKET)

    async def recognise(people):
        async with TestSessionLocal() as db:
            wanted = recognition_settings.ScanSettings(people=people)
            await recognition_settings.save_settings(db, USER, wanted)
            await db.commit()

    async with TestSessionLocal() as db:
        subject = models.Subject(user_id=USER, kind="person")
        db.add(subject)
        await db.flush()
        for id_ in (unclear, accident):
            thing = models.PhotoThing(
                asset_id=id_,
                user_id=USER,
                kind="person",
                box=[0, 0, 1, 1],
                subject_id=subject.id,
            )
            db.add(thing)
        await db.commit()
    await recognise(False)
    # Nobody can say who it is.
    assert not await _suggested(client, unclear)
    assert await _suggested(client, accident)
    await recognise(True)
    assert await _suggested(client, unclear)
    async with TestSessionLocal() as db:
        (await db.get(models.Subject, subject.id)).name = "Anna"
        await db.commit()
    assert not await _suggested(client, unclear)
    assert not await _suggested(client, accident)
    await recognise(False)


@pytest.mark.asyncio
async def test_the_assistant_can_say_why(client, judged, chat):  # noqa: F811
    photo = await judged(GONE)
    call = await chat()
    said = await call("photo_details", photo=call.n(photo))
    assert GONE.sentence in said and "suggested_to_delete" in said


@pytest.mark.asyncio
async def test_groups_to_sort_out(client, judged, phone_photo, second_account):  # noqa
    await judged(GONE)
    await phone_photo(kind=None, kind_by=None)
    await phone_photo(kind="note")
    found = (await client.get("/v1/assets/sort-out")).json()
    assert found["everything"]["photos"] == 3
    assert found["suggested"]["photos"] == 1
    assert {kind: group["photos"] for kind, group in found["kinds"].items()} == {
        "photo": 1,
        "screenshot": 1,
        "note": 1,
    }
    assert found["everything"]["bytes"] == sum(
        group["bytes"] for group in found["kinds"].values()
    )
    with second_account():
        found = (await client.get("/v1/assets/sort-out")).json()
    assert found["everything"] == found["suggested"] == {"photos": 0, "bytes": 0}


@pytest.mark.asyncio
async def test_a_suggestion_ends_in_the_trash_and_comes_back(client, judged):
    photo = await judged(GONE)
    body = {"asset_ids": [str(photo)]}
    assert (await client.post("/v1/trash", json=body)).status_code == 200
    found = (await client.get("/v1/assets/sort-out")).json()
    assert found["everything"]["photos"] == 0
    await client.post("/v1/trash/restore", json=body)
    assert await _suggested(client, photo)


@pytest.mark.asyncio
async def test_answers_about_a_phone_need_a_reason(claude):  # noqa: F811
    from backend.app.services.photo_opinion import look_at

    extra = {
        "kind": "note",
        "why_delete": "short-lived",
        "delete_reason": "A parking place.",
        "would_miss": 130,
    }
    claude.answer(**extra)
    opinion = await look_at(b"jpeg", user_id=USER, of_phone=True)
    assert opinion.worth == Worth("note", 100, "short-lived", "A parking place.")
    call = (claude.folder / "call.json").read_text()
    assert "would_miss" in call
    # Not a word about it for the photos of a camera.
    assert (await look_at(b"jpeg", user_id=USER)).worth is None
    assert "would_miss" not in (claude.folder / "call.json").read_text()
    for wrong in ({"kind": "cat"}, {"why_delete": "ugly"}, {"delete_reason": " "}):
        claude.answer(**{**extra, **wrong})
        with pytest.raises(ValueError):
            await look_at(b"jpeg", user_id=USER, of_phone=True)


def test_the_limit_is_careful():
    # The lowest number of a measured photo worth keeping was 30, and it moved by 5.
    assert photo_discard.MISSED_FROM <= 25


# What one photo tells about others

# The same picture twice would be one photo, so each test has its own.
_scenes = itertools.count(70)
SHOT = {"taken_at": datetime(2026, 9, 1, 12, tzinfo=timezone.utc)}


async def _change(sessions, *ids, **values):
    async with sessions() as db:
        await db.execute(
            update(models.Asset).where(models.Asset.id.in_(ids)).values(**values)
        )
        await db.commit()


async def _drain(analysis):  # noqa: F811
    for _ in range(6):
        if not await analysis.analyze_waiting({}):
            return


@pytest.mark.asyncio
@pytest.mark.parametrize("source", ["phone", None])
async def test_a_merged_photo_is_as_private_as_what_it_shows(
    client,
    switched_on,
    analysis,  # noqa: F811
    seen,
    ready,  # noqa: F811
    chat,  # noqa: F811
    stored,
    TestSessionLocal,
    source,
):
    scene = _scene(next(_scenes))
    ids = await ready(_view(scene, 0), _view(scene, 260))
    first, second = map(uuid.UUID, ids)
    await _change(TestSessionLocal, first, second, source="phone", kind="photo")
    await _change(TestSessionLocal, second, kind="document", kind_by="user")
    body = {"kind": "panorama", "asset_ids": ids}
    made = await client.post(ready.url, json=body)
    assert made.status_code == 201, made.text
    merged = uuid.UUID(made.json()["asset_id"])
    photo = (await stored(merged))[0]
    assert (photo.source, photo.kind, photo.keep) == ("phone", "document", True)
    assert (await _work(ready))["ok"]
    if not source:
        # As earlier versions made it.
        await _change(TestSessionLocal, merged, source=None, kind=None, kind_by=None)
    for consent in ("no", "photos"):
        await _allow(client, consent)
        await _describe(client, merged)
        await _drain(analysis)
        call = await chat()
        with pytest.raises(Exception, match="not allowed"):
            await call("look", photos=call.n(merged))
        assert seen == []


@pytest.mark.asyncio
async def test_a_merged_photo_whose_sources_were_deleted_for_good(
    client,
    switched_on,
    analysis,  # noqa: F811
    seen,
    ready,  # noqa: F811
    phone_photo,
    stored,
    TestSessionLocal,
):
    scene = _scene(next(_scenes))
    ids = await ready(_view(scene, 0), _view(scene, 260))
    first, second = map(uuid.UUID, ids)
    # One photo of a phone is enough, and it is the one that shows a document.
    await _change(TestSessionLocal, second, source="phone", kind="document")
    body = {"kind": "panorama", "asset_ids": ids}
    merged = uuid.UUID((await client.post(ready.url, json=body)).json()["asset_id"])
    assert (await _work(ready))["ok"]
    async with TestSessionLocal() as db:
        await db.execute(delete(models.Asset).where(models.Asset.id == second))
        await db.commit()

    # The files of a camera were sent as they came.
    await _drain(analysis)

    async def is_sent():
        before = len(seen)
        await _describe(client, merged, again=True)
        await _drain(analysis)
        return len(seen) > before

    for consent in ("no", "photos"):
        await _allow(client, consent)
        assert not await is_sent()
    # Earlier versions did not note where it came from. The user can still say so.
    await _change(TestSessionLocal, merged, source=None, kind=None, kind_by=None)
    assert not await is_sent()
    answer = await client.put(
        "/v1/assets/source", json={"asset_ids": [str(merged)], "source": "not-phone"}
    )
    assert answer.status_code == 200, answer.text
    assert await is_sent()


@pytest.mark.asyncio
async def test_a_merged_photo_of_a_camera_in_an_account_without_a_phone(
    client, switched_on, analysis, seen, ready, stored, TestSessionLocal  # noqa: F811
):
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.AppSetting).where(
                models.AppSetting.key == f"{ai_consent.PREFIX}:{USER}"
            )
        )
        await db.execute(
            update(models.Asset)
            .where(models.Asset.user_id == USER)
            .values(source=None),
            execution_options={"include_deleted": True},
        )
        await db.commit()
    scene = _scene(next(_scenes))
    ids = await ready(_view(scene, 0), _view(scene, 260))
    body = {"kind": "panorama", "asset_ids": ids}
    merged = uuid.UUID((await client.post(ready.url, json=body)).json()["asset_id"])
    assert (await _work(ready))["ok"]
    assert (await stored(merged))[0].source is None
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.Asset).where(models.Asset.id == uuid.UUID(ids[0]))
        )
        await db.commit()
    await _describe(client, merged)
    await _drain(analysis)
    assert seen


@pytest.mark.asyncio
async def test_a_photo_that_nobody_knows_any_more(
    client, switched_on, analysis, seen, add_photo, TestSessionLocal  # noqa: F811
):
    """As the restore of a backup finds it on the drive."""
    photo = (await _with_preview(add_photo)).id
    await _change(TestSessionLocal, photo, source="unknown")
    for consent, sent in (("no", False), ("photos", False), ("yes", True)):
        await _allow(client, consent)
        await _describe(client, photo)
        assert (await client.get("/v1/ai")).json()["waiting"] == sent
        await _drain(analysis)
        assert bool(seen) is sent


@pytest.mark.asyncio
@pytest.mark.parametrize("answer, sent", [("not-phone", 1), ("phone", 0), (None, 1)])
async def test_the_user_says_where_unknown_photos_are_from(
    client,
    switched_on,
    analysis,  # noqa: F811
    seen,
    add_photo,  # noqa: F811
    second_account,  # noqa: F811
    TestSessionLocal,
    answer,
    sent,
):
    await _allow(client, "photos")
    ids = [(await _with_preview(add_photo)).id for _ in range(2)]
    known = (await _with_preview(add_photo)).id
    await _change(TestSessionLocal, *ids, source="unknown")

    async def found(source):
        filters = json.dumps({"source": source})
        params = {"filters": filters, "limit": 200}
        page = (await client.get("/v1/image-hub/assets", params=params)).json()
        return {asset["asset_id"] for asset in page["assets"]}

    async def groups():
        answer = (await client.get("/v1/assets/sort-out")).json()
        return answer["unknown"]["photos"], answer["everything"]["photos"]

    both = {str(id_) for id_ in ids}
    assert await found("unknown") == both
    # Like all others that nobody has marked.
    assert both <= await found("not-phone") and not both & await found("phone")
    before = await groups()
    assert before[0] == 2
    body = {"asset_ids": sorted([*both, str(known)]), "source": answer}
    with second_account():
        assert not await found("unknown")
        assert await groups() == (0, 0)
        assert (await client.put("/v1/assets/source", json=body)).json()["before"] == {}
    said = (await client.put("/v1/assets/source", json=body)).json()["before"]
    assert {id_ for id_, source in said.items() if source == "unknown"} == both
    assert await groups() == (0, before[1] + (3 if answer == "phone" else 0))
    # The AI looks at once at what it may see. The other one was not waiting for this.
    await _drain(analysis)
    assert len(seen) == 2 * sent
    body = {"asset_ids": [str(ids[0])], "source": "unknown"}
    assert (await client.put("/v1/assets/source", json=body)).status_code == 200
    assert await found("unknown") == {str(ids[0])}


@pytest.mark.asyncio
@pytest.mark.parametrize("phone_file", ["jpeg", "raw"])
async def test_one_file_of_the_phone_is_enough_for_both(
    client,
    switched_on,
    analysis,  # noqa: F811
    seen,
    phone_photo,
    add_photo,  # noqa: F811
    TestSessionLocal,
    phone_file,
):
    await _allow(client, "no")
    names = {"jpeg": "IMG_7.jpg", "raw": "IMG_7.dng"}
    phone = await phone_photo(names.pop(phone_file), **SHOT)
    (other,) = names.values()
    camera = (await _with_preview(add_photo, name=other)).id
    for id_, is_raw in ((phone, phone_file == "raw"), (camera, phone_file != "raw")):
        await _change(TestSessionLocal, id_, format="RAW" if is_raw else "JPEG", **SHOT)
    await _describe(client, phone, camera)
    await _drain(analysis)
    assert seen == []


@pytest.mark.asyncio
async def test_a_file_of_a_camera_does_not_speak_for_that_of_the_phone(
    client,
    switched_on,
    analysis,  # noqa: F811
    seen,
    phone_photo,
    add_photo,  # noqa: F811
    TestSessionLocal,
):
    await _allow(client, "photos")
    jpeg = await phone_photo("IMG_9.jpg", kind="photo", kind_by="rule", **SHOT)
    raw = (await _with_preview(add_photo, name="IMG_9.dng")).id
    await _change(TestSessionLocal, raw, format="RAW", **SHOT)
    await _describe(client, raw)
    await _drain(analysis)
    assert seen == []
    await _change(TestSessionLocal, jpeg, kind_by="model")
    await _describe(client, raw)
    await _drain(analysis)
    assert len(seen) == 1


@pytest.mark.asyncio
async def test_a_document_in_the_trash_still_protects_its_other_file(
    client, switched_on, analysis, seen, phone_photo  # noqa: F811
):
    await _allow(client, "photos")
    jpeg = await phone_photo("IMG_8.jpg", kind="document", kind_by="user", **SHOT)
    raw = await phone_photo("IMG_8.dng", format="RAW", **SHOT)
    answer = await client.post("/v1/trash", json={"asset_ids": [str(jpeg)]})
    assert answer.status_code == 200
    await _describe(client, raw)
    await _drain(analysis)
    assert seen == []


@pytest.mark.asyncio
async def test_two_files_with_the_same_ending_protect_each_other(
    client, switched_on, analysis, seen, phone_photo  # noqa: F811
):
    await _allow(client, "photos")
    await phone_photo("IMG_5.jpg", kind="document", kind_by="user", **SHOT)
    copy = await phone_photo("IMG_5.jpeg", **SHOT)
    await _describe(client, copy)
    await _drain(analysis)
    assert seen == []


@pytest.mark.asyncio
@pytest.mark.parametrize("tool", ["look", "compare_photos"])
async def test_no_sheet_is_sent_after_the_consent_has_ended(
    client, switched_on, chat, phone_photo, monkeypatch, tool  # noqa: F811
):
    await _allow(client, "yes")
    ids = [await phone_photo() for _ in range(3)]
    call = await chat()
    make = agent_tools.contact_sheet

    def contact_sheet(cells, *cell):
        sheets.append([bool(file) for _, file in cells])
        return make(cells, *cell)

    allows, answers, sheets = ai_consent.allows_picture, [], []

    async def allows_picture(user_id, asset_id):
        answers.append(await allows(user_id, asset_id))
        if len(answers) == 2:
            await _allow(client, "no")
        return answers[-1]

    monkeypatch.setattr(ai_consent, "allows_picture", allows_picture)
    monkeypatch.setattr(agent_tools, "contact_sheet", contact_sheet)
    result = await call.server.call_tool(tool, {"photos": call.n(*ids)})
    content = getattr(result, "content", result)
    assert sheets == [[True, True, False]]
    assert [part.type for part in content if part.type == "image"] == []
    assert "not allowed" in content[-1].text


# Whom a suggestion has to respect


@pytest.mark.asyncio
async def test_a_person_in_the_photo_of_somebody_else_changes_nothing(
    client, judged, add_photo, TestSessionLocal  # noqa: F811
):
    photo = await judged(GONE)
    camera = (await _with_preview(add_photo)).id
    other = uuid.uuid4()
    async with TestSessionLocal() as db:
        await db.execute(delete(models.PhotoThing))
        settings = recognition_settings.ScanSettings(people=False)
        await recognition_settings.save_settings(db, USER, settings)
        email = f"{other}@example.com"
        db.add(models.User(id=other, email=email, password_hash="x"))
        await db.commit()
    assert await _suggested(client, photo)
    for owner in (USER, other):
        await _change(TestSessionLocal, camera, user_id=owner)
        async with TestSessionLocal() as db:
            await db.execute(delete(models.PhotoThing))
            person = {"kind": "person", "box": [0, 0, 1, 1]}
            db.add(models.PhotoThing(asset_id=camera, user_id=owner, **person))
            await db.commit()
        assert await _suggested(client, photo)
    async with TestSessionLocal() as db:
        await db.execute(delete(models.PhotoThing))
        db.add(models.PhotoThing(asset_id=photo, user_id=USER, **person))
        await db.commit()
    assert not await _suggested(client, photo)
    async with TestSessionLocal() as db:
        await db.execute(delete(models.PhotoThing))
        await db.commit()


@pytest_asyncio.fixture
async def pair(client, switched_on, analysis, seen, phone_photo):  # noqa: F811
    """The RAW file and the JPEG of a shot that nobody will miss."""
    await _allow(client, "yes")
    seen.worth = GONE._replace(kind="photo")
    name = f"IMG_{uuid.uuid4().hex[:6]}"
    raw = await phone_photo(f"{name}.dng", format="RAW", **SHOT)
    jpeg = await phone_photo(f"{name}.jpg", **SHOT)
    await _describe(client, raw, jpeg)
    await _drain(analysis)
    assert await _suggested(client, raw) and await _suggested(client, jpeg)
    return raw, jpeg


@pytest.mark.asyncio
async def test_a_person_with_a_name_protects_both_files(client, pair, TestSessionLocal):
    raw, jpeg = pair
    done = {
        "user_id": USER,
        "status": models.AnalysisStatus.DONE,
        "with_people": True,
        "with_things": True,
    }
    async with TestSessionLocal() as db:
        person = models.Subject(user_id=USER, kind="person", name="Anna")
        db.add_all([person, models.PhotoScan(asset_id=jpeg, **done)])
        await db.flush()
        thing = {"kind": "person", "box": [0, 0, 1, 1], "subject_id": person.id}
        db.add(models.PhotoThing(asset_id=jpeg, user_id=USER, **thing))
        db.add(models.PhotoScan(asset_id=raw, same_as=jpeg, **done))
        await db.commit()
    assert not await _suggested(client, jpeg)
    assert not await _suggested(client, raw)


@pytest.mark.asyncio
async def test_edits_on_their_way_protect_both_files(client, pair, TestSessionLocal):
    raw, jpeg = pair
    await _change(TestSessionLocal, jpeg, edits_pending=True)
    assert not await _suggested(client, jpeg)
    assert not await _suggested(client, raw)


@pytest.mark.asyncio
async def test_nothing_is_suggested_without_the_ai(client, judged):
    photo = await judged(GONE)
    assert await _suggested(client, photo)
    await client.put("/v1/ai", json={"enabled": False})
    assert not await _suggested(client, photo)


@pytest.mark.asyncio
@pytest.mark.parametrize("number", [float("inf"), float("nan"), True])
async def test_a_strange_number_counts_as_an_attempt(
    client, switched_on, analysis, claude, phone_photo, stored, number  # noqa: F811
):
    await _allow(client, "yes")
    claude.answer(
        kind="note", why_delete="outdated", delete_reason="Old.", would_miss=number
    )
    photo = await phone_photo()
    await _describe(client, photo)
    paused = {}
    await analysis.analyze_waiting(paused)
    assert (await stored(photo))[1].attempts == 1 and not paused
