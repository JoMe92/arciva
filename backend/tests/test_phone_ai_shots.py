"""What a photo shows protects the other files of its shot, and what was made of it, also
after it is gone."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, func, select, update

from backend.app import models
from backend.app.services import ai_consent, photo_kinds, recognition_settings
from backend.app.services import photo_analysis as pa
from backend.app.services.dedup import adopt_duplicate_asset
from backend.app.services.trash import delete_for_good
from backend.app.storage import PosixStorage

from test_phone_ai import (  # noqa: F401
    SHOT,
    USER,
    _allow,
    _change,
    _describe,
    _drain,
    _scene,
    _scenes,
    _suggested,
    _view,
    _with_preview,
    _work,
    add_photo,
    analysis,
    chat,
    claude,
    judged,
    pair,
    phone_photo,
    ready,
    seen,
    stored,
    switched_on,
)
from test_photo_kinds import PHOTO, look_like  # noqa: F401
from test_project_backup import (  # noqa: F401
    _changed,
    _download,
    _jpeg,
    _photos,
    _restore,
    second_account,
)

pytestmark = pytest.mark.asyncio


async def _purge(sessions, *ids):
    async with sessions() as db:
        photos = await db.scalars(
            select(models.Asset).where(models.Asset.id.in_(ids)),
            execution_options={"include_deleted": True},
        )
        await delete_for_good(db, photos.all(), PosixStorage.from_env())


async def _sources(ready):  # noqa: F811
    scene = _scene(next(_scenes))
    return [uuid.UUID(id_) for id_ in await ready(_view(scene, 0), _view(scene, 260))]


async def _panorama(client, ready, ids):  # noqa: F811
    body = {"kind": "panorama", "asset_ids": [str(id_) for id_ in ids]}
    answer = await client.post(ready.url, json=body)
    assert answer.status_code == 201, answer.text
    assert (await _work(ready))["ok"]
    return uuid.UUID(answer.json()["asset_id"])


async def _say(client, photo, kind, by=None):
    body = {"asset_ids": [str(photo)], "kind": kind, "by": by}
    answer = await client.put("/v1/assets/kinds", json=body)
    assert answer.status_code == 200, answer.text
    return answer.json()["before"][str(photo)]


async def _ask(client, analysis, *photos, **options):  # noqa: F811
    await _describe(client, *photos, **options)
    await _drain(analysis)


@pytest.mark.parametrize("kind", ["screenshot", "document"])
async def test_a_merged_photo_outlives_what_it_shows(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    ready,  # noqa: F811
    look_like,  # noqa: F811
    TestSessionLocal,
    kind,
):
    ids = await _sources(ready)
    by = "rule" if kind == "screenshot" else "model"
    await _change(TestSessionLocal, *ids, source="phone", kind=kind, kind_by=by)
    merged = await _panorama(client, ready, ids)
    # The result has another name and no album, so the model says something else.
    await look_like(str(merged), PHOTO)
    async with TestSessionLocal() as db:
        await photo_kinds.after_look(db, await db.get(models.Asset, merged))
        await db.commit()
    await _allow(client, "photos")
    await _ask(client, analysis, merged)
    assert seen == []
    await _purge(TestSessionLocal, *ids)
    await _ask(client, analysis, merged)
    assert seen == []


async def test_a_document_that_is_gone_protects_its_raw_file(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    stored,  # noqa: F811
    TestSessionLocal,
):
    await _allow(client, "photos")
    document = {"kind": "document", "kind_by": "user"}
    jpeg = await phone_photo("IMG_21.jpg", **document, **SHOT)
    raw = await phone_photo("IMG_21.dng", format="RAW", **SHOT)
    await _purge(TestSessionLocal, jpeg)
    assert (await stored(raw))[0].needs_consent == "yes"
    await _ask(client, analysis, raw)
    assert seen == []
    # The user has looked at this file, and then takes it back.
    await _say(client, raw, "photo")
    async with TestSessionLocal() as db:
        assert await ai_consent.allows(db, await db.get(models.Asset, raw))
    await _say(client, raw, "photo", by="user")
    await _ask(client, analysis, raw)
    assert seen == []
    await _say(client, raw, "photo")
    await _ask(client, analysis, raw)
    assert len(seen) == 1


async def test_what_the_user_said_before_a_deletion_is_not_enough(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    TestSessionLocal,
):
    await _allow(client, "photos")
    document = {"kind": "document", "kind_by": "user"}
    jpeg = await phone_photo("IMG_27.jpg", **document, **SHOT)
    raw = await phone_photo("IMG_27.dng", format="RAW", kind_by="user", **SHOT)
    await _ask(client, analysis, raw)
    assert seen == []
    await _purge(TestSessionLocal, jpeg)
    await _ask(client, analysis, raw)
    assert seen == []


async def test_a_photo_of_the_phone_that_is_gone_protects_the_file_of_a_camera(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    add_photo,  # noqa: F811
    TestSessionLocal,
):
    await _allow(client, "no")
    jpeg = await phone_photo("IMG_25.jpg", kind="photo", kind_by="model", **SHOT)
    raw = (await _with_preview(add_photo, name="IMG_25.dng")).id
    await _change(TestSessionLocal, raw, format="RAW", **SHOT)
    await _purge(TestSessionLocal, jpeg)
    await _ask(client, analysis, raw)
    assert seen == []
    await _allow(client, "photos")
    await _ask(client, analysis, raw)
    assert len(seen) == 1


async def test_a_camera_photo_that_is_gone_demands_nothing(
    client,
    switched_on,  # noqa: F811
    phone_photo,  # noqa: F811
    add_photo,  # noqa: F811
    stored,  # noqa: F811
    TestSessionLocal,
):
    await phone_photo()
    raw = (await _with_preview(add_photo, name="IMG_26.dng")).id
    jpeg = (await _with_preview(add_photo, name="IMG_26.jpg")).id
    await _change(TestSessionLocal, raw, jpeg, **SHOT)
    await _purge(TestSessionLocal, jpeg)
    assert (await stored(raw))[0].needs_consent is None


async def test_a_new_date_does_not_free_the_raw_file(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
):
    await _allow(client, "photos")
    document = {"kind": "document", "kind_by": "user"}
    jpeg = await phone_photo("IMG_22.jpg", **document, **SHOT)
    raw = await phone_photo("IMG_22.dng", format="RAW", **SHOT)
    answer = await client.post(
        "/v1/image-hub/assets:date",
        json={"asset_ids": [str(jpeg)], "shift_seconds": 3600},
    )
    assert answer.status_code == 200
    await _ask(client, analysis, raw)
    assert seen == []


async def test_a_heic_file_protects_the_dng(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
):
    await _allow(client, "photos")
    document = {"kind": "document", "kind_by": "user"}
    await phone_photo("IMG_23.heic", format="HEIC", **document, **SHOT)
    raw = await phone_photo("IMG_23.dng", format="RAW", **SHOT)
    await _ask(client, analysis, raw)
    assert seen == []


async def test_a_raw_file_waits_until_its_jpeg_is_known(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    add_photo,  # noqa: F811
    TestSessionLocal,
):
    await _allow(client, "photos")
    jpeg = await phone_photo("IMG_24.jpg", kind="photo", kind_by="rule", **SHOT)
    raw = (await _with_preview(add_photo, name="IMG_24.dng")).id
    await _change(TestSessionLocal, raw, format="RAW", **SHOT)
    other = (await _with_preview(add_photo)).id
    async with TestSessionLocal() as db:
        await pa.queue_photos(db, USER, [raw, jpeg, other])
        await db.commit()
    paused: dict = {}
    for _ in range(6):
        await analysis.analyze_waiting(paused)
    # Only the photo without a doubt. The RAW file is not asked about again and again.
    assert len(seen) == 1 and raw in paused
    await _change(TestSessionLocal, jpeg, kind_by="model")
    await _drain(analysis)
    async with TestSessionLocal() as db:
        known = await db.get(models.PhotoAnalysis, raw)
    assert known.status == models.AnalysisStatus.DONE


async def test_an_unknown_photo_needs_yes_also_with_a_kind(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    add_photo,  # noqa: F811
    look_like,  # noqa: F811
    TestSessionLocal,
):
    await _allow(client, "photos")
    photo = (await _with_preview(add_photo)).id
    await _change(TestSessionLocal, photo, source="unknown")
    await look_like(str(photo), PHOTO)
    for source in ("phone", "unknown"):
        body = {"asset_ids": [str(photo)], "source": source}
        assert (await client.put("/v1/assets/source", json=body)).status_code == 200
    await _drain(analysis)
    assert seen == []


async def test_a_merged_photo_remembers_an_unknown_source(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    ready,  # noqa: F811
    TestSessionLocal,
):
    ids = await _sources(ready)
    looked = {"kind": "photo", "kind_by": "model"}
    await _change(TestSessionLocal, ids[0], source="phone", **looked)
    await _change(TestSessionLocal, ids[1], source="unknown")
    merged = await _panorama(client, ready, ids)
    await _change(TestSessionLocal, merged, **looked)
    await _allow(client, "photos")
    await _purge(TestSessionLocal, *ids)
    await _ask(client, analysis, merged)
    assert seen == []


async def test_an_account_does_not_forget_its_phone(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    ready,  # noqa: F811
    phone_photo,  # noqa: F811
    TestSessionLocal,
):
    async with TestSessionLocal() as db:
        key = f"{ai_consent.PREFIX}:{USER}"
        await db.execute(delete(models.AppSetting).where(models.AppSetting.key == key))
        await db.commit()
    ids = await _sources(ready)
    merged = await _panorama(client, ready, ids)
    await _drain(analysis)
    seen.clear()
    await _purge(TestSessionLocal, await phone_photo(), ids[0])
    await _ask(client, analysis, merged, again=True)
    assert seen == []


async def test_another_account_is_not_touched(
    switched_on,  # noqa: F811
    phone_photo,  # noqa: F811
    add_photo,  # noqa: F811
    stored,  # noqa: F811
    TestSessionLocal,
):
    document = {"kind": "document", "kind_by": "user"}
    jpeg = await phone_photo("IMG_27.jpg", **document, **SHOT)
    own = await phone_photo("IMG_27.dng", format="RAW", **SHOT)
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        foreign = models.Asset(
            user_id=other.id,
            original_filename="IMG_27.dng",
            mime="image/x-adobe-dng",
            size_bytes=1,
            format="RAW",
            status=models.AssetStatus.READY,
            **SHOT,
        )
        db.add(foreign)
        await db.commit()
        foreign_id = foreign.id
    await _purge(TestSessionLocal, jpeg)
    async with TestSessionLocal() as db:
        found = await db.get(models.Asset, foreign_id)
        assert found.needs_consent is None
        await db.delete(found)
        await db.commit()
    assert (await stored(own))[0].needs_consent == "yes"


async def test_times_of_a_shot_may_differ_a_little(
    client, pair, TestSessionLocal  # noqa: F811
):
    raw, jpeg = pair
    later = SHOT["taken_at"] + timedelta(milliseconds=430)
    await _change(TestSessionLocal, raw, taken_at=later)
    assert await _suggested(client, raw)
    await _change(TestSessionLocal, jpeg, edits_pending=True)
    assert not await _suggested(client, jpeg)
    assert not await _suggested(client, raw)


@pytest.mark.parametrize("raw_scan", ["none", "waiting", "own"])
async def test_a_name_in_one_file_counts_for_the_shot(
    client, pair, TestSessionLocal, raw_scan  # noqa: F811
):
    raw, jpeg = pair
    done = {
        "user_id": USER,
        "status": models.AnalysisStatus.DONE,
        "with_people": True,
        "with_things": True,
    }
    settings = recognition_settings.ScanSettings
    async with TestSessionLocal() as db:
        await recognition_settings.save_settings(db, USER, settings(people=True))
        person = models.Subject(user_id=USER, kind="person", name="Anna")
        db.add_all([person, models.PhotoScan(asset_id=jpeg, **done)])
        await db.flush()
        thing = {"kind": "person", "box": [0, 0, 1, 1], "subject_id": person.id}
        db.add(models.PhotoThing(asset_id=jpeg, user_id=USER, **thing))
        if raw_scan == "waiting":
            db.add(models.PhotoScan(asset_id=raw, user_id=USER))
        if raw_scan == "own":
            db.add(models.PhotoScan(asset_id=raw, **done))
        await db.commit()
    try:
        assert not await _suggested(client, jpeg)
        assert not await _suggested(client, raw)
    finally:
        async with TestSessionLocal() as db:
            await recognition_settings.save_settings(db, USER, settings())
            await db.commit()


async def test_stars_on_one_file_count_for_the_shot(
    client, pair, TestSessionLocal  # noqa: F811
):
    raw, jpeg = pair
    link, state = models.ProjectAsset, models.MetadataState
    async with TestSessionLocal() as db:
        await db.execute(delete(link).where(link.asset_id == raw))
        links = select(link.id).where(link.asset_id == jpeg)
        assert await db.scalar(select(func.count()).select_from(links.subquery()))
        await db.execute(update(state).where(state.link_id.in_(links)).values(rating=5))
        await db.commit()
    assert not await _suggested(client, jpeg)
    assert not await _suggested(client, raw)


async def test_another_photo_of_the_same_second_does_not_count(
    client, pair, phone_photo, TestSessionLocal  # noqa: F811
):
    """In a series, the good photos are no reason to keep the blurred one."""
    raw, jpeg = pair
    good = await phone_photo("IMG_other.jpg", **SHOT)
    await _change(TestSessionLocal, good, keep=True)
    assert await _suggested(client, raw) and await _suggested(client, jpeg)


@pytest.mark.parametrize("from_phone", [False, True])
async def test_a_move_takes_along_what_stays_behind(
    client,
    switched_on,  # noqa: F811
    phone_photo,  # noqa: F811
    second_account,  # noqa: F811
    TestSessionLocal,
    from_phone,
):
    """Only the RAW file is in the project, and its JPEG shows a document."""
    # What the first account allows does not count for the second one.
    await _allow(client, "yes")
    document = {"kind": "document", "kind_by": "user"}
    await phone_photo("IMG_41.jpg", **document, **SHOT)
    raw = await phone_photo("IMG_41.dng", format="RAW", **SHOT)
    alone = await phone_photo("IMG_42.jpg", _jpeg(color=(4, 2, 0)))
    if not from_phone:
        await _change(TestSessionLocal, raw, source=None, kind=None, kind_by=None)
    created = await client.post("/v1/projects", json={"title": "Moves away"})
    base = f"/v1/projects/{created.json()['id']}"
    body = {"asset_ids": [str(raw), str(alone)]}
    linked = await client.post(f"{base}/assets:link", json=body)
    assert linked.status_code < 300, linked.text
    data = (await _download(client, base)).content
    with second_account() as user_id:
        answer = await _restore(client, data)
        assert answer.status_code == 201, answer.text
        for consent, moved in (("no", False), ("photos", False), ("yes", True)):
            await _allow(client, consent)
            async with TestSessionLocal() as db:
                photos = await _photos(db, answer.json()["id"])
                there = photos["IMG_41.dng"][1]
                assert there.user_id == user_id and there.id != raw
                assert there.needs_consent == "yes"
                assert await ai_consent.allows(db, there) is moved
                # It needs nothing but the usual answer.
                other = photos["IMG_42.jpg"][1]
                assert other.needs_consent is None
                assert await ai_consent.allows(db, other) is (consent != "no")


async def test_a_copy_from_a_computer_does_not_free_a_photo(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    add_photo,  # noqa: F811
    stored,  # noqa: F811
    TestSessionLocal,
):
    """Two uploads of the same file end as one photo."""
    await _allow(client, "photos")
    letter = await phone_photo("IMG_43.jpg", kind="document", kind_by="user")
    copy = (await _with_preview(add_photo, name="IMG_43.jpg")).id
    # It came with an archive, and its own shot had shown a document, too.
    await _change(TestSessionLocal, copy, needs_consent="yes")
    async with TestSessionLocal() as db:
        await adopt_duplicate_asset(
            db,
            duplicate_asset=await db.get(models.Asset, copy),
            existing_asset=await db.get(models.Asset, letter),
            storage=PosixStorage.from_env(),
        )
    assert (await stored(copy))[0] is None
    await _ask(client, analysis, letter)
    assert seen == []
    photo = (await stored(letter))[0]
    assert (photo.source, photo.needs_consent) == ("phone", "yes")


async def test_archives_of_version_0_53_do_not_free_a_photo(
    client,
    switched_on,  # noqa: F811
    phone_photo,  # noqa: F811
    second_account,  # noqa: F811
    TestSessionLocal,
):
    """They name the source, but not what the JPEG file demands that stayed behind."""
    document = {"kind": "document", "kind_by": "user"}
    await phone_photo("IMG_51.jpg", **document, **SHOT)
    await phone_photo("IMG_52.jpg", **document, **SHOT)
    camera = await phone_photo("IMG_51.dng", format="RAW", **SHOT)
    await _change(TestSessionLocal, camera, source=None, kind=None, kind_by=None)
    phone = await phone_photo("IMG_52.dng", _jpeg(color=(4, 2, 0)), **SHOT)
    created = await client.post("/v1/projects", json={"title": "Of 0.53"})
    base = f"/v1/projects/{created.json()['id']}"
    body = {"asset_ids": [str(camera), str(phone)]}
    await client.post(f"{base}/assets:link", json=body)

    def as_before(manifest):
        for photo in manifest["photos"]:
            del photo["needs_consent"], photo["keep"]

    data = _changed((await _download(client, base)).content, as_before)
    with second_account():
        answer = await _restore(client, data)
        assert answer.status_code == 201, answer.text
        for consent, sent in (("no", False), ("photos", False), ("yes", True)):
            await _allow(client, consent)
            async with TestSessionLocal() as db:
                photos = await _photos(db, answer.json()["id"])
                for name, source in (("51", "unknown"), ("52", "phone")):
                    there = photos[f"IMG_{name}.dng"][1]
                    assert there.source == source
                    assert await ai_consent.allows(db, there) is sent
        # The model does not notice that it is a letter.
        await _allow(client, "photos")
        ids = [str(photos[f"IMG_{name}.dng"][1].id) for name in ("51", "52")]

        async def says(source):
            body = {"asset_ids": ids[:1], "source": source}
            answer = await client.put("/v1/assets/source", json=body)
            assert answer.status_code == 200, answer.text
            if source == "phone":
                values = {"kind": "photo", "kind_by": "model"}
                await _change(TestSessionLocal, uuid.UUID(ids[0]), **values)
            async with TestSessionLocal() as db:
                photo = await db.get(models.Asset, uuid.UUID(ids[0]))
                return await ai_consent.allows(db, photo)

        assert not await says("phone")
        await _say(client, ids[0], "photo")
        async with TestSessionLocal() as db:
            photo = await db.get(models.Asset, uuid.UUID(ids[0]))
            assert await ai_consent.allows(db, photo)


async def test_a_doubt_ends_when_the_user_says_it_is_not_from_a_phone(
    client, switched_on, phone_photo, TestSessionLocal  # noqa: F811
):
    await _allow(client, "no")
    photo = await phone_photo(
        source="unknown", kind=None, kind_by=None, needs_consent="doubt"
    )

    async def allowed_after(source):
        body = {"asset_ids": [str(photo)], "source": source}
        assert (await client.put("/v1/assets/source", json=body)).status_code == 200
        async with TestSessionLocal() as db:
            return await ai_consent.allows(db, await db.get(models.Asset, photo))

    assert await allowed_after("not-phone")
    assert not await allowed_after("unknown")
    assert not await allowed_after("phone")
    # What a file demands that is known does not end like this.
    await _change(TestSessionLocal, photo, needs_consent="yes")
    assert not await allowed_after("not-phone")
    # It is not offered for an analysis either.
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.PhotoAnalysis).where(models.PhotoAnalysis.asset_id == photo)
        )
        await db.commit()
    before = (await client.get("/v1/ai")).json()["new"]
    await _change(TestSessionLocal, photo, needs_consent=None)
    assert (await client.get("/v1/ai")).json()["new"] == before + 1


@pytest.mark.parametrize("way", ["archive", "duplicate"])
async def test_what_the_user_said_can_be_taken_back_after_a_move(
    client,
    switched_on,  # noqa: F811
    phone_photo,  # noqa: F811
    TestSessionLocal,
    way,
):
    await _allow(client, "photos")
    raw = await phone_photo("IMG_61.dng", needs_consent="yes")
    await _say(client, raw, "photo")
    if way == "duplicate":
        there = await phone_photo("IMG_62.dng", kind_by="user")
        async with TestSessionLocal() as db:
            await adopt_duplicate_asset(
                db,
                duplicate_asset=await db.get(models.Asset, raw),
                existing_asset=await db.get(models.Asset, there),
                storage=PosixStorage.from_env(),
            )
    else:
        created = await client.post("/v1/projects", json={"title": "Moves"})
        base = f"/v1/projects/{created.json()['id']}"
        await client.post(f"{base}/assets:link", json={"asset_ids": [str(raw)]})
        data = (await _download(client, base)).content
        # As in another account, which does not have the photo.
        await _purge(TestSessionLocal, raw)
        answer = await _restore(client, data)
        async with TestSessionLocal() as db:
            there = (await _photos(db, answer.json()["id"]))["IMG_61.dng"][1].id

    async def allowed():
        async with TestSessionLocal() as db:
            return await ai_consent.allows(db, await db.get(models.Asset, there))

    assert await allowed()
    await _say(client, there, None)
    await _change(TestSessionLocal, there, kind="photo", kind_by="model")
    assert not await allowed()


async def test_an_account_without_a_phone_keeps_what_a_moved_photo_demands(
    TestSessionLocal,
):
    async with TestSessionLocal() as db:
        user = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(user)
        await db.flush()
        values = {"mime": "image/jpeg", "size_bytes": 1, "format": "JPEG"}
        values |= {"user_id": user.id, "status": models.AssetStatus.READY}
        raw = models.Asset(
            original_filename="R.dng", needs_consent="yes", **SHOT, **values
        )
        merged = models.Asset(original_filename="R-Panorama.jpg", **values)
        db.add_all([raw, merged])
        await db.flush()
        db.add(
            models.PhotoMerge(
                asset_id=merged.id,
                user_id=user.id,
                kind="panorama",
                source_ids=[str(raw.id)],
            )
        )
        await db.commit()
        # It moves on to a third account.
        assert await ai_consent.demanded_by_others(db, [raw]) == {raw.id: "yes"}
        ids = raw.id, merged.id
    await _purge(TestSessionLocal, ids[0])
    async with TestSessionLocal() as db:
        assert not await ai_consent.allows(db, await db.get(models.Asset, ids[1]))


async def test_a_page_of_another_account_allows_nothing(
    client, switched_on, second_account  # noqa: F811
):
    """In another tab, somebody else has logged in since the page was opened."""
    page = {"account": str(USER)}
    with second_account():
        for path, body in (("", {"enabled": True}), ("/phone", {"consent": "yes"})):
            answer = await client.put(f"/v1/ai{path}", json={**body, **page})
            assert answer.status_code == 409
        state = (await client.get("/v1/ai")).json()
        assert (state["phone"], state["enabled"]) == ("no", False)
    answer = await client.put("/v1/ai/phone", json={"consent": "photos", **page})
    assert answer.status_code == 200 and answer.json()["phone"] == "photos"


PIXEL = {
    "jpeg": "PXL_20260503_101112131.RAW-01.COVER.jpg",
    "moving": "PXL_20260503_101112131.RAW-01.MP.COVER.jpg",
    "raw": "PXL_20260503_101112131.RAW-02.ORIGINAL.dng",
}


@pytest.mark.parametrize("jpeg", ["jpeg", "moving"])
@pytest.mark.parametrize("left_out", ["jpeg", "raw"])
async def test_both_files_of_a_pixel_protect_each_other(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    TestSessionLocal,
    jpeg,
    left_out,
):
    await _allow(client, "photos")
    document = {"kind": "document", "kind_by": "user"}
    files = {}
    for part, name in (("jpeg", PIXEL[jpeg]), ("raw", PIXEL["raw"])):
        files[part] = await phone_photo(name, **SHOT)
    await _change(TestSessionLocal, files["raw"], format="RAW")
    await _change(TestSessionLocal, files[left_out], **document)
    await _ask(client, analysis, *files.values())
    assert seen == []
    async with TestSessionLocal() as db:
        refused = await ai_consent.refused_by_others(db, USER, "photos")
    assert set(files.values()) - {files[left_out]} <= refused


@pytest.mark.parametrize("how", ["source", "kind"])
async def test_a_raw_file_that_is_left_out_protects_its_jpeg(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    how,
):
    await _allow(client, "photos")
    values = {
        "source": {"source": "unknown"},
        "kind": {"kind": "document", "kind_by": "user"},
    }[how]
    await phone_photo("IMG_31.dng", format="RAW", **SHOT, **values)
    jpeg = await phone_photo("IMG_31.jpg", **SHOT)
    await _ask(client, analysis, jpeg)
    assert seen == []


@pytest.mark.parametrize("source", ["phone", "unknown"])
async def test_a_raw_file_waits_for_a_jpeg_that_arrives(
    client,
    switched_on,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    second_account,  # noqa: F811
    TestSessionLocal,
    source,
):
    """Without its capture time, nobody knows that it belongs to the RAW file."""
    await _allow(client, "photos")
    status = models.AssetStatus
    raw = await phone_photo("IMG_32.dng", format="RAW", **SHOT)
    unread = {"source": source, "kind": None, "kind_by": None, "taken_at": None}
    jpeg = await phone_photo("IMG_32.jpg", status=status.QUEUED, **unread)
    await _describe(client, raw)
    paused: dict = {}
    for state in (status.QUEUED, status.PROCESSING, status.UPLOADING):
        await _change(TestSessionLocal, jpeg, status=state)
        paused.clear()
        await analysis.analyze_waiting(paused)
        assert seen == [] and raw in paused
    # It keeps its place, and an upload that broke off does not hold it up for ever.
    old = datetime.now(timezone.utc) - timedelta(days=2)
    await _change(TestSessionLocal, jpeg, created_at=old)
    await _drain(analysis)
    assert len(seen) == 1

    # Neither does a file that cannot be read, nor one of another account.
    await _change(TestSessionLocal, jpeg, status=status.ERROR)
    await _ask(client, analysis, raw, again=True)
    assert len(seen) == 2
    with second_account() as other:
        await _change(TestSessionLocal, jpeg, status=status.QUEUED, user_id=other)
    await _ask(client, analysis, raw, again=True)
    assert len(seen) == 3
