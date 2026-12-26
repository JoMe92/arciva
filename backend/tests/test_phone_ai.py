"""What the AI may see of a phone, and what it suggests to delete."""

import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import delete, select, update

from backend.app import models
from backend.app.services import photo_discard, recognition_settings
from backend.app.services.photo_opinion import SCORES, PhotoOpinion, Worth

from test_agent_tools import chat  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401
from test_photo_analysis import analysis, claude, import_photo  # noqa: F401
from test_project_backup import second_account  # noqa: F401
from test_object_tools import _with_preview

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
        await db.execute(delete(models.Asset).where(models.Asset.source == "phone"))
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

    async def look_at(jpeg, *, user_id, of_phone=False):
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

    async def _add(name="p.jpg", **values):
        asset = await _with_preview(add_photo, name=name)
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
        assert (await client.get("/v1/ai")).json()["phone"] == "no"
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
