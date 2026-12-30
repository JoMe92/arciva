"""Lists that are fast with hundreds of thousands of photos."""

import asyncio
import base64
import json
import uuid
from datetime import datetime, timedelta

import numpy as np
import pytest
import pytest_asyncio
from sqlalchemy import delete, insert, select, text, update

from backend.app import models
from backend.app.services import pairing, photo_analysis, statistics

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
OTHER = uuid.UUID("99999999-1234-5678-1234-567812345678")


def _photo(name: str, taken: datetime | None, user=USER, **fields) -> models.Asset:
    values = {"format": "JPEG", "status": models.AssetStatus.READY, **fields}
    return models.Asset(
        id=uuid.uuid4(),
        user_id=user,
        original_filename=name,
        mime="image/jpeg",
        size_bytes=1,
        taken_at=taken,
        **values,
    )


@pytest_asyncio.fixture
async def library(client, TestSessionLocal):
    """Photos of two accounts, some without a date, some in the trash."""
    start = datetime(2020, 1, 1, 12)
    async with TestSessionLocal() as db:
        await db.execute(delete(models.Asset))
        if not await db.get(models.User, OTHER):
            db.add(models.User(id=OTHER, email="other@example.com", password_hash="-"))
            await db.flush()
        photos = [
            _photo(f"IMG_{n}.jpg", start + timedelta(days=20 * n)) for n in range(30)
        ]
        photos += [
            _photo(f"scan_{n}.jpg", None, created_at=start + timedelta(days=77 * n))
            for n in range(6)
        ]
        raw = _photo("IMG_3.arw", photos[3].taken_at, format="RAW")
        video = _photo("clip.mp4", start + timedelta(days=5), format="MP4")
        trashed = _photo("gone.jpg", start, trashed_at=start)
        waiting = _photo("new.jpg", start, status=models.AssetStatus.QUEUED)
        foreign = _photo("foreign.jpg", start + timedelta(days=1), user=OTHER)
        db.add_all([*photos, raw, video, trashed, waiting, foreign])
        await db.commit()
    yield {
        "photos": photos,
        "raw": raw,
        "video": video,
        "foreign": foreign,
        "trashed": trashed,
    }
    async with TestSessionLocal() as db:
        await db.execute(delete(models.Asset))
        await db.commit()


def _unpacked(answer: dict) -> dict:
    data = {
        name: base64.b64decode(value)
        for name, value in answer.items()
        if isinstance(value, str)
    }

    def ids(packed: bytes) -> list[str]:
        parts = (packed[at : at + 16] for at in range(0, len(packed), 16))
        return [str(uuid.UUID(bytes=part)) for part in parts]

    return {
        "ids": ids(data["ids"]),
        "times": np.frombuffer(data["times"], "<f8"),
        "kinds": list(data["kinds"]),
        "paired": np.frombuffer(data["paired"], "<u4").tolist(),
        "pairs": ids(data["pairs"]),
        "members": np.frombuffer(data["members"], "<u4").tolist(),
    }


async def _all(client, **params) -> list[dict]:
    params = {"mode": "all", "limit": 500, **params}
    answer = await client.get("/v1/image-hub/assets", params=params)
    assert answer.status_code == 200, answer.text
    return answer.json()["assets"]


async def _compact(client, **params) -> dict:
    answer = await client.get(
        "/v1/image-hub/assets/compact", params={"mode": "all", **params}
    )
    assert answer.status_code == 200, answer.text
    return {**answer.json(), **_unpacked(answer.json())}


@pytest.mark.asyncio
async def test_pages_of_the_whole_library_are_in_one_order(client, library):
    everything = await _all(client)
    dates = [photo.get("taken_at") or photo["created_at"] for photo in everything]
    assert len(everything) == 38
    assert [date[:10] for date in dates] == sorted(
        (d[:10] for d in dates), reverse=True
    )
    paged: list[dict] = []
    cursor = None
    while cursor or not paged:
        answer = await client.get(
            "/v1/image-hub/assets",
            params={
                "mode": "all",
                "limit": 7,
                **({"cursor": cursor} if cursor else {}),
            },
        )
        assert answer.json()["total"] == 38
        paged += answer.json()["assets"]
        cursor = answer.json()["next_cursor"]
    assert [p["asset_id"] for p in paged] == [p["asset_id"] for p in everything]
    # The same as with a filter that matches everything.
    types = json.dumps({"origin": "original"})
    assert [p["asset_id"] for p in await _all(client, filters=types)] == [
        p["asset_id"] for p in everything
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "filters", [None, {"origin": "original"}, {"only": "without_project"}]
)
async def test_other_orders(client, library, filters):
    params = {"filters": json.dumps(filters)} if filters else {}
    newest = [photo["asset_id"] for photo in await _all(client, **params)]

    async def listed(sort: str) -> list[dict]:
        photos = await _all(client, sort=sort, **params)
        ids = [photo["asset_id"] for photo in photos]
        # The same photos, none of them of another account, and the same long list.
        assert sorted(ids) == sorted(newest) and len(ids) == 38
        assert (await _compact(client, sort=sort, **params))["ids"] == ids
        return photos

    dates = [p.get("taken_at") or p["created_at"] for p in await listed("oldest")]
    assert [date[:10] for date in dates] == sorted(date[:10] for date in dates)
    names = [photo["original_filename"].lower() for photo in await listed("name")]
    assert names == sorted(names)
    added = [photo["created_at"][:10] for photo in await listed("added")]
    assert added == sorted(added, reverse=True)
    answer = await client.get("/v1/image-hub/assets", params={"sort": "best"})
    assert answer.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("sort", ["newest", "oldest", "added", "name"])
async def test_orders_with_and_without_phone_photos(
    client, library, TestSessionLocal, sort
):
    photos = library["photos"]
    # One has no capture date, and one belongs to another account.
    phone = [photos[0], photos[7], photos[31]]
    marked = [photo.id for photo in (*phone, library["foreign"])]
    async with TestSessionLocal() as db:
        await db.execute(
            update(models.Asset)
            .where(models.Asset.id.in_(marked))
            .values(source="phone")
        )
        await db.commit()
    everything = [photo["asset_id"] for photo in await _all(client, sort=sort)]
    assert len(everything) == 38
    from_phone = {str(photo.id) for photo in phone}
    for source, count in (("phone", 3), ("not-phone", 35)):
        params = {"sort": sort, "filters": json.dumps({"source": source})}
        # The order of all photos, without those that the filter leaves out.
        expected = [
            id_ for id_ in everything if (id_ in from_phone) == (source == "phone")
        ]
        assert len(expected) == count
        assert [p["asset_id"] for p in await _all(client, **params)] == expected
        compact = await _compact(client, **params)
        assert (compact["total"], compact["ids"]) == (count, expected)
        rest = await _compact(client, cursor="2", **params)
        assert rest["ids"] == expected[2:]


@pytest.mark.asyncio
async def test_the_assistant_gets_all_photos(library, TestSessionLocal):
    # More than both databases take as single values.
    many = 33_000
    analysis = models.PhotoAnalysis
    async with TestSessionLocal() as db:
        photo = {
            "user_id": USER,
            "original_filename": "a.jpg",
            "mime": "image/jpeg",
            "size_bytes": 1,
            "format": "JPEG",
            "status": models.AssetStatus.READY,
        }
        ids = [uuid.uuid4() for _ in range(many)]
        await db.execute(insert(models.Asset), [{**photo, "id": id_} for id_ in ids])
        db.add(
            analysis(asset_id=ids[0], user_id=USER, status=models.AnalysisStatus.FAILED)
        )
        await db.flush()
        assert await photo_analysis.queue_photos(db, USER) > many
        states = select(analysis.status).where(analysis.asset_id == ids[0])
        assert await db.scalar(states) == models.AnalysisStatus.WAITING
        foreign = select(analysis).where(analysis.asset_id == library["foreign"].id)
        assert await db.scalar(foreign) is None
        await db.rollback()


@pytest.mark.asyncio
async def test_compact_list_has_the_order_of_the_pages(client, library):
    everything = await _all(client)
    compact = await _compact(client)
    assert compact["total"] == compact["count"] == 38
    assert compact["paired"] == compact["pairs"] == compact["members"] == []
    assert compact["ids"] == [photo["asset_id"] for photo in everything]
    assert str(library["foreign"].id) not in compact["ids"]
    assert str(library["trashed"].id) not in compact["ids"]
    for photo, time, kind in zip(everything, compact["times"], compact["kinds"]):
        date = photo.get("taken_at") or photo["created_at"]
        assert time == datetime.fromisoformat(date).timestamp() * 1000
        assert bool(kind & 4) == (photo.get("taken_at") is None)
        assert {0: "JPEG", 1: "RAW", 2: "VIDEO"}[kind & 3] == photo["type"]

    rest = await _compact(client, cursor="30")
    assert (rest["total"], rest["count"]) == (38, 8)
    assert rest["ids"] == compact["ids"][30:]

    empty = await _compact(client, cursor="38")
    assert (empty["total"], empty["count"]) == (38, 0)
    for field in ("ids", "times", "kinds", "paired", "pairs", "members"):
        assert len(empty[field]) == 0


@pytest.mark.asyncio
async def test_compact_list_knows_pairs_and_the_photos_of_a_project(
    client, library, TestSessionLocal, monkeypatch
):
    from backend.app.services import library_lists

    monkeypatch.setattr(library_lists, "_CHUNK", 3)
    photos, raw = library["photos"], library["raw"]
    async with TestSessionLocal() as db:
        project = models.Project(user_id=USER, title="Trip")
        db.add(project)
        await db.flush()
        for photo in photos[:2]:
            db.add(
                models.ProjectAsset(
                    user_id=USER, project_id=project.id, asset_id=photo.id
                )
            )
        await pairing.set_stacks_pairs(db, USER, True)
        await db.commit()
    try:
        compact = await _compact(client, member_of=str(project.id))
        in_project = {compact["ids"][place] for place in compact["members"]}
        assert in_project == {str(photo.id) for photo in photos[:2]}
        pairs = zip(
            (compact["ids"][place] for place in compact["paired"]), compact["pairs"]
        )
        listed = {p["asset_id"]: p.get("pair_id") for p in await _all(client)}
        assert dict(pairs) == {id_: pair for id_, pair in listed.items() if pair}
        assert set(listed[str(id_)] for id_ in (photos[3].id, raw.id)) == {str(raw.id)}

        rest = await _compact(client, cursor="7", member_of=str(project.id))
        assert rest["ids"] == compact["ids"][7:]
        for key in ("paired", "members"):
            assert rest[key] == [i - 7 for i in compact[key] if i >= 7]

        only = await _compact(client, mode="project", project_id=str(project.id))
        assert set(only["ids"]) == in_project
    finally:
        async with TestSessionLocal() as db:
            await pairing.set_stacks_pairs(db, USER, False)
            await db.execute(delete(models.Project))
            await db.commit()


@pytest.mark.asyncio
async def test_compact_list_keeps_project_pairs_across_blocks(
    client, library, TestSessionLocal, monkeypatch
):
    from backend.app.services import library_lists

    monkeypatch.setattr(library_lists, "_CHUNK", 1)
    photos = [library["photos"][3], library["raw"]]
    async with TestSessionLocal() as db:
        project = models.Project(user_id=USER, title="Pair")
        db.add(project)
        await db.flush()
        for photo in photos:
            db.add(
                models.ProjectAsset(
                    user_id=USER, project_id=project.id, asset_id=photo.id
                )
            )
        await pairing.set_stacks_pairs(db, USER, True)
        await db.commit()
    try:
        async with TestSessionLocal() as db:
            await pairing.sync_project_pairs(db, project.id)
        all_photos = await _compact(client, member_of=str(project.id))
        pair = await _compact(client, mode="project", project_id=str(project.id))
        assert pair["paired"] == [0, 1]
        assert pair["pairs"][0] == pair["pairs"][1] != str(library["raw"].id)
        assert all_photos["pairs"] == pair["pairs"]
        assert all_photos["members"] == all_photos["paired"]
        assert {all_photos["ids"][i] for i in all_photos["members"]} == {
            str(photo.id) for photo in photos
        }
    finally:
        async with TestSessionLocal() as db:
            await pairing.set_stacks_pairs(db, USER, False)
            await db.execute(
                delete(models.Project).where(models.Project.id == project.id)
            )
            await db.commit()


@pytest.mark.asyncio
async def test_other_accounts_are_not_in_the_compact_list(
    client, library, TestSessionLocal
):
    """Not even if somebody asks for the project of another account."""
    async with TestSessionLocal() as db:
        project = models.Project(user_id=OTHER, title="Private")
        db.add(project)
        await db.flush()
        foreign = library["foreign"].id
        db.add(
            models.ProjectAsset(user_id=OTHER, project_id=project.id, asset_id=foreign)
        )
        await db.commit()
    try:
        answer = await _compact(client, member_of=str(project.id))
        assert answer["members"] == []
        answer = await _compact(client, mode="project", project_id=str(project.id))
        assert answer["ids"] == []
        named = json.dumps({"ids": [str(foreign)]})
        assert (await _compact(client, filters=named))["ids"] == []
        assert await _all(client, filters=named) == []
    finally:
        async with TestSessionLocal() as db:
            await db.execute(delete(models.Project))
            await db.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "period", [(2020, None, None), (2020, 12, None), (2020, 1, 21), (2021, 2, 30)]
)
async def test_photos_of_a_period(client, library, period):
    year, month, day = period
    params = {
        name: value
        for name, value in (("year", year), ("month", month), ("day", day))
        if value
    }
    expected = {
        photo["asset_id"]
        for photo in await _all(client)
        if (photo.get("taken_at") or photo["created_at"]).startswith(
            "-".join(
                [
                    f"{year}",
                    *(f"{part:02d}" for part in (month, day) if part is not None),
                ]
            )
        )
    }
    found = await _all(client, mode="date", **params)
    assert {photo["asset_id"] for photo in found} == expected
    assert bool(expected) == (day != 30)


@pytest.mark.asyncio
async def test_statistics_are_gathered_once_the_library_has_grown(
    client, library, TestSessionLocal, monkeypatch
):
    engine = TestSessionLocal.kw["bind"]
    if engine.dialect.name != "sqlite":
        pytest.skip("PostgreSQL gathers its own")
    monkeypatch.setattr(statistics, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(statistics, "engine", engine)
    assert not await statistics.refresh()

    # More than what other tests leave in small tables, such as the settings. Those grow
    # while the statistics are noted there.
    monkeypatch.setattr(statistics, "MIN_ROWS", 40)
    assert await statistics.refresh()
    async with TestSessionLocal() as db:
        rows = await db.execute(text("SELECT idx, stat FROM sqlite_stat1"))
        known = dict(tuple(row) for row in rows)
        assert known["ix_assets_listed_source"].startswith("41 ")
        # Nothing to do until there are many more photos.
        assert not await statistics.refresh()
        setting = await db.scalar(
            select(models.AppSetting).where(models.AppSetting.key == "statistics")
        )
        await db.delete(setting)
        for table in ("sqlite_stat1",):
            await db.execute(text(f"DELETE FROM {table}"))
        await db.commit()


@pytest.mark.asyncio
async def test_statistics_follow_each_table(library, TestSessionLocal, monkeypatch):
    """The AI judges photos long after they were imported, when nothing else grows."""
    engine = TestSessionLocal.kw["bind"]
    if engine.dialect.name != "sqlite":
        pytest.skip("PostgreSQL gathers its own")
    monkeypatch.setattr(statistics, "engine", engine)
    monkeypatch.setattr(statistics, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(statistics, "MIN_ROWS", 30)

    async def known() -> dict[str, str]:
        async with TestSessionLocal() as db:
            rows = await db.execute(text("SELECT idx, stat FROM sqlite_stat1"))
            return dict(tuple(row) for row in rows)

    try:
        async with TestSessionLocal() as db:
            await db.execute(delete(models.PhotoAnalysis))
            await db.commit()
        assert await statistics.refresh()
        assert "ix_photo_analyses_score" not in await known()
        async with TestSessionLocal() as db:
            for photo in library["photos"]:
                db.add(
                    models.PhotoAnalysis(
                        asset_id=photo.id,
                        user_id=USER,
                        status=models.AnalysisStatus.DONE,
                        score=60,
                    )
                )
            await db.commit()
        assert await statistics.refresh()
        assert (await known())["ix_photo_analyses_score"].startswith("36 ")
        assert not await statistics.refresh()

        # Once a week in any case, as the contents of a table change, too.
        monkeypatch.setattr(statistics, "MAX_AGE", timedelta(seconds=-5))
        assert await statistics.refresh()
    finally:
        async with TestSessionLocal() as db:
            await db.execute(
                delete(models.AppSetting).where(models.AppSetting.key == "statistics")
            )
            await db.execute(text("DELETE FROM sqlite_stat1"))
            await db.commit()


@pytest.mark.asyncio
async def test_a_large_import_asks_for_statistics(monkeypatch):
    from backend.worker import worker

    asked = []

    async def ingest(_):
        return {"ok": True}

    async def enqueue(function, *_args, first=False):
        asked.append((function, first))

    monkeypatch.setattr(worker, "_ingest_asset", ingest)
    monkeypatch.setattr(worker, "IMPORTS", worker._Imports())
    monkeypatch.setattr(worker, "STATISTICS_EVERY", 3)
    monkeypatch.setattr(worker.jobs, "enqueue", enqueue)
    for _ in range(7):
        assert (await worker.ingest_asset({}, "photo"))["ok"]
    assert asked == [("refresh_statistics", True)] * 2


@pytest.mark.asyncio
async def test_window_jumps_match_the_full_order(
    client, library, TestSessionLocal, monkeypatch
):
    from backend.app.services import library_windows

    monkeypatch.setattr(library_windows, "MIN_PHOTOS", 10)
    monkeypatch.setattr(library_windows, "STRIDE", 8)
    async with TestSessionLocal() as db:
        # Same clock tick on both sides of a block, then only microseconds apart.
        for n in range(20):
            db.add(_photo(f"many{n}.jpg", datetime(2021, 2, 3, 4, 5, 6, n // 15)))
        await db.commit()
    base = "/v1/image-hub/assets"
    first = await client.get(base, params={"mode": "all", "limit": 4})
    revision = first.json()["window_revision"]
    expected = (await _compact(client, revision=revision))["ids"]
    assert len(expected) == 58
    assert str(library["foreign"].id) not in expected
    params = {"mode": "all", "revision": revision, "limit": 5}
    for start in (0, 7, 8, 17, 24, 50, 56, 57, 58, 555):
        answer = await client.get(
            base + "/window", params={**params, "at": start, "overview": True}
        )
        assert answer.status_code == 200, answer.text
        page = answer.json()
        assert page["start"] == min(start, 58)
        assert page["total"] == 58 and page["revision"] == revision
        assert page["stride"] == 8 and len(page["dates"]) == 9
        assert [p["asset_id"] for p in page["assets"]] == expected[start : start + 5]
    requests = []
    find = library_windows.newest_ids

    async def from_anchor(session, photos, limit, offset, anchor):
        requests.append((limit, offset, anchor))
        return await find(session, photos, limit, offset, anchor)

    monkeypatch.setattr(library_windows, "newest_ids", from_anchor)
    scan = expected.index(str(library["photos"][-1].id))
    for index in (0, 7, 8, 15, 16, 24, 41, scan, 57):
        around = await client.get(
            base + "/window", params={**params, "around": expected[index]}
        )
        page = around.json()
        assert page["position"] == index
        assert page["assets"][index - page["start"]]["asset_id"] == expected[index]
        limit, offset, anchor = requests[-2]
        assert (limit, offset) == (8, 0)
        assert str(anchor[1]) == expected[index // 8 * 8]
    for missing in (library["foreign"].id, library["trashed"].id, uuid.uuid4()):
        answer = await client.get(
            base + "/window", params={**params, "around": str(missing)}
        )
        assert answer.status_code == 404
    for extra in (
        {"sort": "oldest"},
        {"mode": "date"},
        {"filters": '{"types":["RAW"]}'},
    ):
        answer = await client.get(base, params={"mode": "all", "limit": 4, **extra})
        assert "window_revision" not in answer.json()
        answer = await client.get(base + "/window", params={**params, **extra})
        assert answer.status_code == 422
    for extra in ({"at": -1}, {"limit": 257}):
        answer = await client.get(base + "/window", params={**params, **extra})
        assert answer.status_code == 422


@pytest.mark.asyncio
async def test_window_revisions_cover_changes_and_pairs(
    client, library, TestSessionLocal, monkeypatch
):
    from backend.app.services import library_windows

    monkeypatch.setattr(library_windows, "MIN_PHOTOS", 10)
    base = "/v1/image-hub/assets"
    params = {"mode": "all", "limit": 4}

    async def first() -> dict:
        return (await client.get(base, params=params)).json()

    revision = (await first())["window_revision"]
    async with TestSessionLocal() as db:
        db.add(_photo("other.jpg", None, user=OTHER))
        await db.commit()
        other = await library_windows.revision(db, OTHER)
    assert (await first())["window_revision"] == revision
    answer = await client.get(base + "/window", params={**params, "revision": other})
    assert answer.status_code == 409
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.Asset).where(models.Asset.id == library["raw"].id)
        )
        db.add(_photo("new.jpg", None))
        await db.commit()
    changed = await first()
    assert changed["total"] == 38 and changed["window_revision"] != revision
    for path in ("/window", "/compact"):
        answer = await client.get(base + path, params={**params, "revision": revision})
        assert answer.status_code == 409
    async with TestSessionLocal() as db:
        await pairing.set_stacks_pairs(db, USER, True)
        await db.commit()
    try:
        assert "window_revision" not in await first()
        stale = {**params, "revision": changed["window_revision"]}
        assert (await client.get(base + "/window", params=stale)).status_code == 409
    finally:
        async with TestSessionLocal() as db:
            await pairing.set_stacks_pairs(db, USER, False)
            await db.commit()


@pytest.mark.asyncio
async def test_window_revisions_change_only_for_effective_order_changes(
    library, TestSessionLocal
):
    from backend.app.services.library_windows import revision

    async with TestSessionLocal() as db:

        async def stamps():
            return [await revision(db, owner) for owner in (USER, OTHER)]

        initial = await stamps()
        photo = library["photos"][0].id
        change = update(models.Asset).where(models.Asset.id == photo)
        await db.execute(change.values(taken_at=models.Asset.taken_at))
        await db.execute(change.values(created_at=datetime(2023, 5, 6)))
        assert await stamps() == initial
        await db.execute(change.values(taken_at=None))
        moved = await stamps()
        assert moved[0] != initial[0] and moved[1] == initial[1]
        await db.execute(change.values(created_at=datetime(2024, 6, 8)))
        imported = await stamps()
        assert imported[0] != moved[0] and imported[1] == moved[1]
        await db.execute(change.values(user_id=OTHER))
        transferred = await stamps()
        assert all(a != b for a, b in zip(imported, transferred))
        await db.rollback()
        assert await stamps() == initial


@pytest.mark.asyncio
async def test_pick_limit_caches_only_one_account_and_consistent_scores(
    library, TestSessionLocal, monkeypatch
):
    from backend.app.services import library_windows, photo_suggestions as picks

    photos = library["photos"]
    scores = models.PhotoAnalysis
    async with TestSessionLocal() as db:
        for index, value in enumerate((99, 98, 97, 96)):
            db.add(scores(asset_id=photos[index].id, user_id=USER, score=value))
        db.add(scores(asset_id=library["foreign"].id, user_id=OTHER, score=91))
        await db.commit()
        calls = []
        count = picks._count_scored

        async def counting(session, owner):
            calls.append(owner)
            return await count(session, owner)

        monkeypatch.setattr(picks, "_count_scored", counting)

        async def read():
            async with TestSessionLocal() as reader:
                return await picks.pick_limit(reader, USER)

        assert await asyncio.gather(read(), read()) == [97, 97]
        assert await picks.pick_limit(db, OTHER) == 91
        assert await picks.pick_limit(db, USER) == 97
        assert calls == [USER, OTHER]
        revision = await library_windows.revision(db, USER)
        top = scores.asset_id == photos[0].id
        await db.execute(update(scores).where(top).values(score=99))
        assert await picks.pick_limit(db, USER) == 97
        assert calls == [USER, OTHER]
        await db.execute(update(scores).where(top).values(score=20))
        assert await picks.pick_limit(db, USER) == 96
        assert await library_windows.revision(db, USER) == revision
        assert await picks.pick_limit(db, OTHER) == 91
        assert calls == [USER, OTHER, USER]
        await db.rollback()
        assert await picks.pick_limit(db, USER) == 97
        await db.execute(delete(scores).where(top))
        assert await picks.pick_limit(db, USER) == 96
        db.add(scores(asset_id=photos[0].id, user_id=USER, score=100))
        await db.flush()
        assert await picks.pick_limit(db, USER) == 97
        change = update(models.Asset).where(models.Asset.id == photos[0].id)
        await db.execute(change.values(trashed_at=datetime(2024, 4, 5)))
        assert await picks.pick_limit(db, USER) == 96
        await db.execute(
            change.values(trashed_at=None).execution_options(include_deleted=True)
        )
        assert await picks.pick_limit(db, USER) == 97
        await db.execute(change.values(status=models.AssetStatus.QUEUED))
        assert await picks.pick_limit(db, USER) == 96


@pytest.mark.asyncio
async def test_window_revisions_are_new_after_each_restore(
    library, test_engine, tmp_path
):
    """Two copies for the same account can contain different photos."""
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

    from backend.app.services import backup_copy, library_windows
    from backend.app.services.photo_suggestions import _version

    seen = set()
    for index in range(2):
        path = tmp_path / f"snapshot-{index}.db"
        rows = await backup_copy.copy_database(test_engine, path)
        assert not {"library_revisions", "score_revisions"}.intersection(rows)
        await backup_copy.bring_up_to_date(path)
        engine = create_async_engine(f"sqlite+aiosqlite:///{path}")
        try:
            async with async_sessionmaker(engine)() as db:
                stamp = await library_windows.revision(db, USER)
                assert stamp not in seen
                seen.add(stamp)
                assert all(await _version(db, USER))
        finally:
            await engine.dispose()


@pytest.mark.asyncio
async def test_pick_limit_rereads_after_another_session_commits(
    library, TestSessionLocal, monkeypatch
):
    from backend.app.services import photo_suggestions as picks

    scores = models.PhotoAnalysis
    photo = library["photos"][0].id
    async with TestSessionLocal() as db:
        db.add(scores(asset_id=photo, user_id=USER, score=96))
        await db.commit()
    calculate = picks._calculate_limit
    computed = []

    async def change_after_read(session, owner):
        limit = await calculate(session, owner)
        computed.append(limit)
        if len(computed) == 1:
            async with TestSessionLocal() as writer:
                await writer.execute(
                    update(scores).where(scores.asset_id == photo).values(score=91)
                )
                await writer.commit()
        return limit

    monkeypatch.setattr(picks, "_calculate_limit", change_after_read)
    async with TestSessionLocal() as reader:
        assert await picks.pick_limit(reader, USER) == 91
        assert computed == [96, 91]
    async with TestSessionLocal() as writer:
        analysis = await writer.get(scores, photo)
        analysis.score = 99
        assert await picks.pick_limit(writer, USER) == 99
        async with TestSessionLocal() as reader:
            assert await picks.pick_limit(reader, USER) == 91
        await writer.rollback()
        assert await picks.pick_limit(writer, USER) == 91
        assert computed == [96, 91, 99, 91]
