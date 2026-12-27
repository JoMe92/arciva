"""Photos that the backup of a phone sent."""

import hashlib
import json
import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import async_sessionmaker

from backend.app import models
from backend.app.services import library_lists, photo_source
from backend.app.services.known_files import content_keys

from test_known_files import _photo as _new_file, send, worker  # noqa: F401
from test_photo_date import _account, _plans, database  # noqa: F401
from test_project_backup import second_account  # noqa: F401

BY_HAND = "/v1/assets/source"
FROM_BEFORE = "/v1/uploads/from-phone"
HUB = "/v1/image-hub"

# The account of `mock_user` in conftest.py.
USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


@pytest_asyncio.fixture
async def photo(TestSessionLocal):
    """A photo of a phone in a project, with everything that a list says about it."""
    async with TestSessionLocal() as db:
        project = models.Project(user_id=USER, title="Phone photos")
        asset = models.Asset(
            user_id=USER,
            original_filename="Screenshot_1.png",
            mime="image/png",
            size_bytes=1,
            format="PNG",
            status=models.AssetStatus.READY,
            sha256=uuid.uuid4().hex * 2,
            source="phone",
            kind="screenshot",
            kind_by="rule",
            placeholder="1QcSHQRnh493V4dIh4eXh1h4kJUI",
        )
        db.add_all([project, asset])
        await db.flush()
        db.add(
            models.ProjectAsset(project_id=project.id, asset_id=asset.id, user_id=USER)
        )
        await db.commit()
        yield asset, project
        await db.delete(asset)
        await db.delete(project)
        await db.commit()


@pytest.mark.asyncio
async def test_lists_say_where_a_photo_comes_from(client, photo):
    asset, project = photo
    listed = (await client.get(f"/v1/projects/{project.id}/assets")).json()
    params = {"project_id": str(project.id)}
    library = (await client.get("/v1/image-hub/assets", params=params)).json()
    for [shown] in (listed, library["assets"]):
        assert shown["source"] == "phone"
        assert shown["kind"] == "screenshot"
        assert shown["placeholder"] == asset.placeholder


@pytest.mark.asyncio
async def test_server_says_what_it_can_do(client):
    answer = await client.get("/v1/features")
    assert answer.status_code == 200
    assert {"photo-source", "library-order"} <= set(answer.json()["features"])


@pytest.fixture
def add(TestSessionLocal):
    """Photos of an account that need no files, each with its checksum."""

    async def _add(name="p.jpg", *, user_id=None, own_key=False, **values):
        user_id = user_id or USER
        sha256 = hashlib.sha256(uuid.uuid4().bytes).hexdigest()
        async with TestSessionLocal() as db:
            asset = models.Asset(
                user_id=user_id,
                original_filename=name,
                mime="image/jpeg",
                size_bytes=1,
                **{
                    "format": "JPEG",
                    "status": models.AssetStatus.READY,
                    "sha256": content_keys(sha256, user_id)[own_key],
                    **values,
                },
            )
            db.add(asset)
            await db.commit()
        return str(asset.id), sha256

    return _add


@pytest.fixture
def source_of(TestSessionLocal):
    async def _source_of(asset_id):
        async with TestSessionLocal() as db:
            return await db.scalar(
                select(models.Asset.source).where(
                    models.Asset.id == uuid.UUID(str(asset_id))
                ),
                execution_options={"include_deleted": True},
            )

    return _source_of


def _file(data: bytes, name="p.jpg", **more) -> dict:
    return {
        "filename": name,
        "size_bytes": len(data),
        "mime": "image/jpeg",
        "sha256": hashlib.sha256(data).hexdigest(),
        **more,
    }


async def _mark(client, *photos) -> int:
    files = [{"asset_id": id_, "sha256": sha256} for id_, sha256 in photos]
    answer = await client.post(FROM_BEFORE, json={"files": files})
    assert answer.status_code == 200, answer.text
    return answer.json()["marked"]


async def _set(client, ids, source) -> dict:
    answer = await client.put(BY_HAND, json={"asset_ids": ids, "source": source})
    assert answer.status_code == 200, answer.text
    return answer.json()["before"]


# Uploads


@pytest.mark.asyncio
async def test_all_ways_to_begin_an_upload_take_the_source(client, source_of):
    project = (await client.post("/v1/projects", json={"title": "Phone"})).json()["id"]
    phone = {"source": "phone"}
    one = f"/v1/projects/{project}/uploads/init"
    for url in (one, "/v1/uploads/init"):
        begun = await client.post(url, json=_file(_new_file(), **phone))
        assert await source_of(begun.json()["asset_id"]) == "phone"
        # A computer.
        begun = await client.post(url, json=_file(_new_file()))
        assert await source_of(begun.json()["asset_id"]) is None

    names = ("A.JPG", "A.DNG", "from-a-card.jpg")
    files = [_file(_new_file(), name, **phone) for name in names]
    del files[2]["source"]
    begun = await client.post("/v1/uploads/begin", json={"files": files})
    ids = [file["upload"]["asset_id"] for file in begun.json()["files"]]
    assert [await source_of(id_) for id_ in ids] == ["phone", "phone", None]


DALVIK = "Dalvik/2.1.0 (Linux; U; Android 14; Phone Build/AP2A)"
BROWSER = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140"
IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "headers, said, stored",
    [
        # Versions 0.51.1 to 0.52, and those before them.
        ({"Sec-Arciva-Client": "android"}, None, "unknown"),
        ({"User-Agent": DALVIK}, None, "unknown"),
        # The new app says it for each file.
        ({"Sec-Arciva-Client": "android"}, "phone", "phone"),
        ({"Sec-Arciva-Client": "android"}, "not-phone", "not-phone"),
        ({"Sec-Arciva-Client": "android"}, "unknown", "unknown"),
        # The button in the library: the page sends it, also in the app of an iPhone.
        ({"User-Agent": f"{BROWSER} ArcivaApp"}, None, "unknown"),
        ({"User-Agent": f"{BROWSER} ArcivaApp"}, "not-phone", "not-phone"),
        ({"User-Agent": f"{IPHONE} ArcivaApp (iPhone)"}, None, "unknown"),
        # Pages in a browser, also on a phone, and other programs of Arciva.
        ({"User-Agent": BROWSER}, None, None),
        ({"User-Agent": IPHONE}, None, None),
        ({"Sec-Arciva-Client": "helper"}, None, None),
    ],
)
@pytest.mark.parametrize("many", [False, True])
async def test_an_app_that_says_nothing_is_not_a_camera(
    client, source_of, headers, said, stored, many
):
    body = _file(_new_file(), **({"source": said} if said else {}))
    if many:
        begun = await client.post(
            "/v1/uploads/begin", json={"files": [body]}, headers=headers
        )
        id_ = begun.json()["files"][0]["upload"]["asset_id"]
    else:
        begun = await client.post("/v1/uploads/init", json=body, headers=headers)
        id_ = begun.json()["asset_id"]
    assert await source_of(id_) == stored


@pytest.fixture
def earlier(TestSessionLocal):
    """Photos of an account from before, by folder. Returns their sources afterwards."""

    async def run(device, folders, *, event=False, source=None, **values):
        async with TestSessionLocal() as db:
            await db.execute(
                delete(models.AppSetting).where(
                    models.AppSetting.key == photo_source._DOUBTED
                )
            )
            user = models.User(
                email=f"{uuid.uuid4().hex}@example.com", password_hash="x"
            )
            db.add(user)
            await db.flush()
            if event:
                db.add(
                    models.SecurityEvent(user_id=user.id, kind="login", device=device)
                )
            else:
                db.add(
                    models.UserSession(
                        user_id=user.id,
                        token_hash=uuid.uuid4().hex,
                        expires_at=datetime.now(timezone.utc),
                        device=device,
                    )
                )
            ids = []
            for folder in folders:
                asset = models.Asset(
                    user_id=user.id,
                    original_filename="a.jpg",
                    mime="image/jpeg",
                    size_bytes=1,
                    format="JPEG",
                    status=models.AssetStatus.READY,
                    source=source,
                )
                for name, value in values.items():
                    setattr(asset, name, value)
                db.add(asset)
                await db.flush()
                ids.append(asset.id)
                if folder:
                    db.add(
                        models.AssetFolder(
                            asset_id=asset.id, user_id=user.id, path=folder
                        )
                    )
            await db.commit()
            # The server and the worker both do it, and only the first changes something.
            await photo_source.doubt_from_before(db)
            await db.commit()
            assert not await photo_source.doubt_from_before(db)
            db.expire_all()
            return [(await db.get(models.Asset, id_)).source for id_ in ids]

    return run


APP = "Arciva app on Android (Phone)"


@pytest.mark.asyncio
@pytest.mark.parametrize("event", [False, True])
async def test_photos_of_an_earlier_app_are_not_from_a_camera(earlier, event):
    of_the_phone = [
        *("DCIM/Camera", "DCIM", "Pictures", "Pictures/Screenshots", "WhatsApp Images"),
        *("WhatsApp/Media/WhatsApp Images", "Telegram/Telegram Images", "Instagram"),
        *("MIUI/Gallery/cloud", "Documents/Scans", "DCIM/Arcivat"),
        # Nobody can tell this one from an album.
        "2024/Trip",
    ]
    others = ["DCIM/Arciva/Party", "DCIM/Arciva", None]
    found = await earlier(APP, [*of_the_phone, *others], event=event)
    assert found == ["unknown"] * len(of_the_phone) + [None] * 3


@pytest.mark.asyncio
async def test_photos_of_a_computer_keep_no_source(earlier):
    folders = ["DCIM/Camera", "Pictures/2024"]
    assert await earlier("Firefox on Windows", folders) == [None, None]
    assert await earlier("Chrome on Android", folders) == [None, None]
    assert await earlier(APP, folders, source="not-phone") == ["not-phone"] * 2
    # From before there was an app, and from a folder of the drive of the user.
    before = datetime(2026, 12, 20, tzinfo=timezone.utc)
    assert await earlier(APP, folders, created_at=before) == [None, None]
    drive = "application/octet-stream"
    assert await earlier(APP, folders, mime=drive) == [None, None]


@pytest.mark.asyncio
async def test_the_doubt_ends_for_photos_that_the_new_app_marks(
    client, add, source_of, TestSessionLocal
):
    """Those of a computer can be released together. A second account keeps its own."""
    asset = models.Asset
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.AppSetting).where(
                models.AppSetting.key == photo_source._DOUBTED
            )
        )
        other = models.User(email=f"{uuid.uuid4().hex}@example.com", password_hash="x")
        db.add(other)
        db.add(models.SecurityEvent(user_id=USER, kind="login", device=APP))
        await db.commit()
    sent = [await add() for _ in range(3)]
    async with TestSessionLocal() as db:
        ids = [uuid.UUID(id_) for id_, _ in sent]
        await db.execute(
            update(asset).where(asset.id == ids[2]).values(user_id=other.id)
        )
        for id_, owner in zip(ids, (USER, USER, other.id)):
            db.add(
                models.AssetFolder(asset_id=id_, user_id=owner, path="Pictures/2026")
            )
        await db.commit()
    await photo_source.doubt_at_start()
    [phone, computer, foreign] = [id_ for id_, _ in sent]
    assert await source_of(phone) == await source_of(computer) == "unknown"
    assert await source_of(foreign) is None

    assert await _mark(client, sent[0]) == 1
    listed = await client.get(
        HUB + "/assets",
        params={"mode": "all", "filters": json.dumps({"source": "unknown"})},
    )
    assert computer in listed.text and phone not in listed.text
    await _set(client, [computer], "not-phone")
    assert await source_of(phone) == "phone"
    assert await source_of(computer) == "not-phone"
    # It runs once, so it never takes back what the user has said.
    await photo_source.doubt_at_start()
    assert await source_of(computer) == "not-phone"


@pytest.mark.asyncio
@pytest.mark.parametrize("source", ["camera", "Phone", ""])
async def test_an_upload_has_a_known_source(client, source):
    body = _file(_new_file(), source=source)
    assert (await client.post("/v1/uploads/init", json=body)).status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("trashed", [False, True])
@pytest.mark.parametrize("announced", [False, True])
async def test_a_file_that_is_there_keeps_its_source(
    client, send, source_of, trashed, announced  # noqa: F811
):
    data = _new_file()
    known = await send(data)
    if trashed:
        assert (await client.post("/v1/trash", json={"asset_ids": [known]})).is_success

    body = _file(data, source="phone")
    if not announced:
        del body["sha256"]
    begun = (await client.post("/v1/uploads/init", json=body)).json()
    assert begun["known"] is announced
    if not announced:
        headers = {"X-Upload-Token": begun["upload_token"]}
        url = f"/v1/uploads/{begun['asset_id']}"
        assert (await client.put(url, content=data, headers=headers)).is_success
    body = {"asset_id": begun["asset_id"]}
    done = (await client.post("/v1/uploads/complete", json=body)).json()

    assert done["asset_id"] == known
    assert await source_of(known) is None
    # Back from the trash, so that it is found again.
    assert (await client.get(f"/v1/assets/{known}")).status_code == 200


# Photos from before


@pytest.mark.asyncio
async def test_photos_from_before_are_marked(client, add, source_of):
    raw, jpeg = await add("A.DNG", format="RAW"), await add("A.JPG")
    # Another account had the file first, so this one has a key of its own.
    shared = await add(own_key=True)
    trashed = await add(trashed_at=datetime.now(timezone.utc))
    wrong = await add()
    gone = (str(uuid.uuid4()), "a" * 64)

    photos = [raw, jpeg, shared, trashed, (wrong[0], "b" * 64), gone]
    assert await _mark(client, *photos) == 4
    assert [await source_of(id_) for id_, _ in photos[:5]] == ["phone"] * 4 + [None]
    assert await _mark(client, *photos) == 0


@pytest.mark.asyncio
async def test_a_file_in_the_gallery_ends_a_doubt(
    client, add, source_of, second_account  # noqa: F811
):
    """After the app was installed again, it does not know what it has sent."""
    unknown = await add(source="unknown")
    shared = await add(source="unknown", own_key=True)
    trashed = await add(source="unknown", trashed_at=datetime.now(timezone.utc))
    # A computer can have brought the one, and the user has spoken about the other.
    others = [await add(), await add(source="not-phone")]
    photos = [unknown, shared, trashed, *others]
    seen = {"seen": [sha256 for _, sha256 in photos]}
    with second_account():
        answer = await client.post(FROM_BEFORE, json=seen)
        assert answer.json() == {"marked": 0}
    assert (await client.post(FROM_BEFORE, json=seen)).json() == {"marked": 3}
    sources = [await source_of(id_) for id_, _ in photos]
    assert sources == ["phone"] * 3 + [None, "not-phone"]


@pytest.mark.asyncio
async def test_photos_that_a_user_unmarked_stay_so(client, add, source_of):
    photo = await add(source="phone")
    assert await _set(client, [photo[0]], "not-phone") == {photo[0]: "phone"}
    assert await _mark(client, photo) == 0
    assert await source_of(photo[0]) == "not-phone"


@pytest.mark.asyncio
async def test_photos_of_others_are_not_marked(
    client, add, source_of, second_account  # noqa: F811
):
    mine = await add()
    with second_account() as other:
        theirs = await add(user_id=other)
        assert await _mark(client, mine, theirs) == 1
        assert await _set(client, [mine[0]], "phone") == {}
    assert await source_of(mine[0]) is None
    assert await _mark(client, theirs) == 0
    assert await _set(client, [theirs[0]], "not-phone") == {}
    assert await source_of(theirs[0]) == "phone"


@pytest.mark.asyncio
async def test_a_request_has_at_most_a_thousand_photos(client):
    file = {"asset_id": str(uuid.uuid4()), "sha256": "a" * 64}
    for count, status in ((0, 200), (1000, 200), (1001, 422)):
        answer = await client.post(FROM_BEFORE, json={"files": [file] * count})
        assert answer.status_code == status


# By hand


@pytest.mark.asyncio
async def test_a_change_by_hand_can_be_undone(client, add, source_of):
    # More than fit into one statement.
    raw, _ = await add("B.DNG", format="RAW", source="phone")
    jpeg, _ = await add("B.JPG", source="phone")
    other, _ = await add()
    unknown = [str(uuid.uuid4()) for _ in range(600)]

    before = await _set(client, [raw, *unknown, other], "not-phone")
    assert before == {raw: "phone", other: None}
    # Only what was chosen, not the other file of the pair.
    assert await source_of(jpeg) == "phone"
    for id_, source in before.items():
        await _set(client, [id_], source)
    assert [await source_of(id_) for id_ in (raw, other)] == ["phone", None]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "body",
    [
        {"asset_ids": [str(uuid.uuid4())], "source": "camera"},
        {"asset_ids": [str(uuid.uuid4())]},
        {"asset_ids": [], "source": "phone"},
    ],
)
async def test_wrong_changes_are_refused(client, body):
    assert (await client.put(BY_HAND, json=body)).status_code == 422


@pytest.mark.asyncio
async def test_open_pages_learn_of_a_change(client, add):
    long_ago = datetime.now(timezone.utc) - timedelta(days=9)
    marked, by_hand = [await add(changed_at=long_ago) for _ in range(2)]
    known = {"source": "phone", "kind": "photo", "kind_by": "user"}
    same = await add(changed_at=long_ago, **known)
    since = (datetime.now(timezone.utc) - timedelta(minutes=1)).isoformat()

    async def changed():
        answer = await client.get(f"{HUB}/changes", params={"since": since})
        return {marked[0], by_hand[0], same[0]} & set(answer.json()["ids"])

    assert await changed() == set()
    await _mark(client, marked, same)
    await _set(client, [by_hand[0], same[0]], "phone")
    assert await changed() == {marked[0], by_hand[0]}


# Filter


@pytest_asyncio.fixture
async def three(add):
    """One photo of each source, which nothing else in the library matches."""
    values = {
        "camera": f"Camera {uuid.uuid4().hex}",
        "latitude": 12.5,
        "longitude": uuid.uuid4().int % 100_000 / 1000,
        "taken_at": datetime(1987, 6, 5),
    }
    ids = {
        source: (await add(f"{source}.jpg", source=source, **values))[0]
        for source in ("phone", "not-phone", None)
    }
    return ids, values


@pytest.mark.asyncio
async def test_lists_are_filtered(client, three):
    ids, values = three
    wanted = {"phone": {ids["phone"]}, "not-phone": {ids["not-phone"], ids[None]}}
    for source, expected in wanted.items():
        # The filter alone is read in another way than with others.
        for more in ({}, {"cameras": [values["camera"]]}):
            filters = json.dumps({"source": source, **more})
            params = {"mode": "all", "filters": filters, "limit": 5000}
            page = (await client.get(f"{HUB}/assets", params=params)).json()
            found = {photo["asset_id"] for photo in page["assets"]}
            assert found & set(ids.values()) == expected
            assert len(found) == page["total"]
            compact = await client.get(f"{HUB}/assets/compact", params=params)
            assert compact.json()["total"] == page["total"]
        dated = {"mode": "date", "filters": json.dumps({"source": source, **more})}
        [bucket] = (await client.get(f"{HUB}/assets", params=dated)).json()["buckets"]
        assert (bucket["year"], bucket["asset_count"]) == (1987, len(expected))


@pytest.mark.asyncio
async def test_map_and_facets_are_filtered(client, three):
    _, values = three

    async def counts(**params):
        facets = (await client.get(f"{HUB}/facets", params=params)).json()["cameras"]
        cameras = {facet["name"]: facet["asset_count"] for facet in facets}
        places = (await client.get(f"{HUB}/places", params=params)).json()["places"]
        spots = {
            (place["latitude"], place["longitude"]): place["asset_count"]
            for place in places
        }
        spot = (values["latitude"], round(values["longitude"], 4))
        return cameras.get(values["camera"]), spots.get(spot)

    assert await counts() == (3, 3)
    assert await counts(source="phone") == (1, 1)
    assert await counts(source="not-phone") == (2, 2)


@pytest.mark.asyncio
async def test_photos_of_a_project_are_filtered(client, photo):
    asset, project = photo
    for source, expected in (("phone", [str(asset.id)]), ("not-phone", [])):
        params = {
            "project_id": str(project.id),
            "filters": json.dumps({"source": source}),
        }
        found = await client.get(f"{HUB}/matches", params=params)
        assert found.json() == expected


@pytest.mark.asyncio
async def test_other_values_are_refused(client):
    filters = {"filters": json.dumps({"source": "camera"})}
    for path in ("assets", "assets/compact"):
        answer = await client.get(f"{HUB}/{path}", params=filters)
        assert answer.status_code == 422
    alike = f"/v1/assets/{uuid.uuid4()}/alike"
    for url in (f"{HUB}/facets", f"{HUB}/places", f"{HUB}/similar", alike):
        answer = await client.get(url, params={"source": "camera"})
        assert answer.status_code == 422
    asked = {"question": "sea", "source": "camera"}
    assert (await client.post("/v1/ai/search", json=asked)).status_code == 422
    album = {"name": "Camera", "filters": {"source": "camera"}}
    assert (await client.put("/v1/smart-albums", json=album)).status_code == 422


@pytest.mark.asyncio
async def test_an_album_without_phone_photos(client):
    body = {"name": "No phone", "filters": {"source": "not-phone"}}
    album = (await client.put("/v1/smart-albums", json=body)).json()
    assert album["filters"] == {"source": "not-phone"}
    await client.delete(f"/v1/smart-albums/{album['id']}")


@pytest.mark.asyncio
async def test_words_find_photos_of_a_phone(client, three):
    ids, values = three
    for words in ("Handyfoto", "handyfotos", "Handy", "phone"):
        filters = {"search": words, "cameras": [values["camera"]]}
        params = {"mode": "all", "filters": json.dumps(filters)}
        page = (await client.get(f"{HUB}/assets", params=params)).json()
        found = {photo["asset_id"] for photo in page["assets"]}
        # "phone" is in the name of the second file, too.
        named = {ids["not-phone"]} if words == "phone" else set()
        assert found == {ids["phone"]} | named


@pytest.mark.asyncio
async def test_details_say_where_a_photo_comes_from(client, photo):
    asset, _ = photo
    details = (await client.get(f"/v1/assets/{asset.id}")).json()
    assert (details["source"], details["kind"]) == ("phone", "screenshot")
    assert details["placeholder"] == asset.placeholder


@pytest.mark.asyncio
@pytest.mark.parametrize("source", ["phone", "not-phone", "phone:document"])
async def test_sqlite_reads_no_rows_for_the_filter(database, source):  # noqa: F811
    if database.dialect.name != "sqlite":
        pytest.skip("PostgreSQL keeps large values out of the rows")
    async with async_sessionmaker(database)() as db:
        user, _ = await _account(db, "one@example.com")
    # Asked for by a page, so without the defaults of FastAPI.
    place = {"project_id": None, "year": None, "month": None, "day": None}
    # At the top of the file, it would keep the real check of the login.
    from backend.app.routers import hub

    asked = hub._Source(
        mode="all",
        **place,
        folder=None,
        filters=json.dumps({"source": source}),
        cursor=0,
        sort=None,
    )
    assert asked.is_read_by_date

    async def lists(db):
        photos = await asked.photos(db, user)
        await library_lists.newest_page(db, photos, limit=50, offset=0)
        await library_lists.sorted_page(db, asked.sorted(photos), limit=50, offset=0)
        await library_lists.compact_list(
            db,
            asked.sorted(photos),
            user_id=user,
            offset=0,
            project_id=None,
            member_of=None,
        )
        await hub._date_buckets(db, photos, None, None)
        account = await db.get(models.User, user)
        await hub.list_hub_facets(None, source, db, account)
        await hub.list_photo_places(source, db, account)

    plans = [plan for query, plan in await _plans(database, lists) if "source" in query]
    # Lists, cameras, lenses, things and the map.
    assert len(plans) == 9
    for plan in plans:
        reads = [line for line in plan.splitlines() if "assets" in line]
        assert reads
        assert all("USING COVERING INDEX" in line for line in reads), plan
