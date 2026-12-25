import asyncio
import uuid
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import delete, event, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from backend.app import models
from backend.app.services import pairing
from backend.app.services.assets import load_asset_items, write_metadata_cache
from backend.app.storage import PosixStorage


async def _seed_asset(
    session, project_id: uuid.UUID, filename: str, mime: str, *, paired: bool = True
) -> uuid.UUID:
    storage = PosixStorage.from_env()
    sha = uuid.uuid4().hex
    ext = Path(filename).suffix or ".bin"
    original_path = storage.original_path_for(sha, ext)
    original_path.write_bytes(b"data")

    asset = models.Asset(
        user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
        original_filename=filename,
        mime=mime,
        size_bytes=123,
        status=models.AssetStatus.READY,
        storage_uri=storage.storage_key_for(original_path),
        sha256=sha,
        reference_count=1,
    )
    session.add(asset)
    await session.flush()
    link = models.ProjectAsset(
        user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
        project_id=project_id,
        asset_id=asset.id,
    )
    session.add(link)
    await session.flush()
    session.add(models.MetadataState(link_id=link.id))
    await session.commit()
    if paired:
        await pairing.pair_photos(session, [asset.id])
    return asset.id


@pytest.mark.asyncio
async def test_pair_detection_and_listing(client, TestSessionLocal):
    payload = {"title": "Pairs", "client": "ACME", "note": "pair test"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj_id = uuid.UUID(r.json()["id"])

    async with TestSessionLocal() as session:
        jpeg_id = await _seed_asset(session, proj_id, "DSCF0001.JPG", "image/jpeg")
        raw_id = await _seed_asset(session, proj_id, "DSCF0001.RAF", "image/x-raf")

    r = await client.get(f"/v1/projects/{proj_id}/assets")
    assert r.status_code == 200
    data = r.json()
    assert len(data) == 2
    by_id = {item["id"]: item for item in data}
    assert str(jpeg_id) in by_id and str(raw_id) in by_id
    jpeg_item = by_id[str(jpeg_id)]
    raw_item = by_id[str(raw_id)]
    assert jpeg_item["pair_id"] == raw_item["pair_id"]
    assert jpeg_item["pair_role"] == "JPEG"
    assert raw_item["pair_role"] == "RAW"
    assert jpeg_item["paired_asset_id"] == str(raw_id)
    assert raw_item["paired_asset_id"] == str(jpeg_id)
    assert raw_item["stack_primary_asset_id"] == str(raw_id)


@pytest.mark.asyncio
async def test_native_list_equals_single_photos(client, TestSessionLocal):
    """The list is written in Rust, answers about single photos in Python."""
    r = await client.post("/v1/projects", json={"title": "Native list"})
    proj_id = uuid.UUID(r.json()["id"])
    storage = PosixStorage.from_env()
    names = ["a/Été 1.JPG", "a/Été 1.RAF", "plain.jpg", "turned.dng", 'odd".jpg']
    async with TestSessionLocal() as session:
        ids = [await _seed_asset(session, proj_id, n, "image/jpeg") for n in names]
        assets = {
            asset.id: asset
            for asset in await session.scalars(
                select(models.Asset).where(models.Asset.id.in_(ids))
            )
        }
        for asset_id, variants in {
            ids[0]: ["thumb_256", "thumb_512", "thumb_1024", "preview_2048"],
            ids[1]: ["thumb_256", "preview_raw"],
            ids[2]: ["thumb_1024"],
            ids[3]: ["thumb_256", "preview_raw", "thumb_1024.r3"],
        }.items():
            for variant in variants:
                path = storage.derivative_path(assets[asset_id].sha256, variant, "jpg")
                path.write_bytes(b"x")
        assets[ids[3]].turn = 3
        assets[ids[2]].width, assets[ids[2]].height = 640, 480
        assets[ids[2]].taken_at = datetime(2024, 5, 1, 12, 30, 15, 250000)
        assets[ids[0]].taken_at = datetime(2024, 5, 1, 12, 30)
        assets[ids[0]].metadata_warnings = "EXIF_UNAVAILABLE\nOTHER"
        states = {
            asset_id: state
            for asset_id, state in await session.execute(
                select(models.ProjectAsset.asset_id, models.MetadataState).join(
                    models.MetadataState,
                    models.MetadataState.link_id == models.ProjectAsset.id,
                )
            )
        }
        state = states[ids[2]]
        state.rating, state.picked = 4, True
        state.color_label = models.ColorLabel.PURPLE
        state.edits = {"quick_fix": {"exposure": {"exposure": 0.5}, "name": "Ä"}}
        states[ids[4]].edits = {}
        await session.commit()

    listed = (await client.get(f"/v1/projects/{proj_id}/assets?sort=name")).json()
    async with TestSessionLocal() as session:
        items = await load_asset_items(
            session,
            proj_id,
            user_id=uuid.UUID("12345678-1234-5678-1234-567812345678"),
            sort="name",
        )
    assert listed == [item.model_dump(mode="json", exclude_none=True) for item in items]
    by_name = {item["original_filename"]: item for item in listed}
    assert by_name["a/Été 1.JPG"]["paired_asset_id"] == str(ids[1])
    assert "preview_url" in by_name["turned.dng"]
    assert "thumb_url" not in by_name["turned.dng"]


@pytest.mark.asyncio
async def test_interactions_mirror_pair(client, TestSessionLocal):
    payload = {"title": "Interactions", "client": "ACME", "note": "sync"}
    r = await client.post("/v1/projects", json=payload)
    assert r.status_code == 201
    proj_id = uuid.UUID(r.json()["id"])

    async with TestSessionLocal() as session:
        jpeg_id = await _seed_asset(session, proj_id, "FILE0002.JPG", "image/jpeg")
        raw_id = await _seed_asset(session, proj_id, "FILE0002.RAF", "image/x-raf")

    body = {
        "asset_ids": [str(jpeg_id)],
        "rating": 4,
        "color_label": "Red",
        "picked": True,
        "rejected": False,
    }
    r = await client.post(
        f"/v1/projects/{proj_id}/assets/interactions:apply", json=body
    )
    assert r.status_code == 200
    payload = r.json()
    assert "items" in payload
    items = payload["items"]
    assert len(items) == 2
    for item in items:
        assert item["rating"] == 4
        assert item["color_label"] == "Red"
        assert item["picked"] is True
        assert item["rejected"] is False

    async with TestSessionLocal() as session:
        rows = (
            (
                await session.execute(
                    select(models.MetadataState)
                    .join(
                        models.ProjectAsset,
                        models.ProjectAsset.id == models.MetadataState.link_id,
                    )
                    .where(models.ProjectAsset.asset_id.in_([jpeg_id, raw_id]))
                )
            )
            .scalars()
            .all()
        )
        assert len(rows) == 2
        for row in rows:
            assert row.rating == 4
            assert row.color_label == models.ColorLabel.RED
            assert row.picked is True
            assert row.rejected is False


@pytest.mark.asyncio
async def test_two_photos_find_the_same_pair(client, TestSessionLocal, monkeypatch):
    project = (await client.post("/v1/projects", json={"title": "Both"})).json()["id"]
    async with TestSessionLocal() as session:
        ids = [
            await _seed_asset(session, uuid.UUID(project), name, mime, paired=False)
            for name, mime in (("B.JPG", "image/jpeg"), ("B.RAF", "image/x-raf"))
        ]

    share = pairing._share_ratings

    async def slowly(db, pairs):
        await share(db, pairs)
        await asyncio.sleep(0.2)

    monkeypatch.setattr(pairing, "_share_ratings", slowly)

    async def arrives(asset_id: uuid.UUID) -> None:
        async with TestSessionLocal() as db:
            await pairing.pair_photos(db, [asset_id])

    await asyncio.gather(*(arrives(asset_id) for asset_id in ids))
    photos = (await client.get(f"/v1/projects/{project}/assets")).json()
    assert [bool(photo["pair_id"]) for photo in photos] == [True, True]


@pytest.mark.asyncio
async def test_rating_while_the_photo_is_merged(client, TestSessionLocal, monkeypatch):
    project = (await client.post("/v1/projects", json={"title": "Merged"})).json()["id"]
    async with TestSessionLocal() as session:
        photo = await _seed_asset(session, uuid.UUID(project), "M.JPG", "image/jpeg")

    async def commit(self):
        raise StaleDataError("The import removed the row")

    monkeypatch.setattr(AsyncSession, "commit", commit)
    answer = await client.post(
        f"/v1/projects/{project}/assets/interactions:apply",
        json={"asset_ids": [str(photo)], "rating": 2},
    )
    assert answer.status_code == 409


@pytest.mark.asyncio
async def test_raw_file_takes_over_the_rating_of_its_jpeg(client, TestSessionLocal):
    """JPEGs arrive first, and may be rated before their RAW files are there."""
    project = (await client.post("/v1/projects", json={"title": "Event"})).json()["id"]
    url = f"/v1/projects/{project}/assets"

    async def add(name: str, mime: str, paired: bool = True) -> str:
        async with TestSessionLocal() as db:
            photo = await _seed_asset(db, uuid.UUID(project), name, mime, paired=paired)
            return str(photo)

    async def rate(asset_id: str, rating: int) -> list[dict]:
        body = {"asset_ids": [asset_id], "rating": rating}
        answer = await client.post(f"{url}/interactions:apply", json=body)
        return answer.json()["items"]

    jpeg = await add("LATE1.JPG", "image/jpeg")
    other = await add("LATE2.JPG", "image/jpeg")
    assert [item["rating"] for item in await rate(jpeg, 4)] == [4]
    raw = await add("LATE1.RAF", "image/x-raf")
    await rate(other, 2)
    other_raw = await add("LATE2.RAF", "image/x-raf", paired=False)
    # Both files were rated before they were known to belong together.
    await rate(other_raw, 3)
    async with TestSessionLocal() as db:
        await pairing.pair_photos(db, [uuid.UUID(other_raw)])

    photos = {photo["id"]: photo for photo in (await client.get(url)).json()}
    assert photos[raw]["pair_id"] == photos[jpeg]["pair_id"]
    assert (photos[raw]["rating"], photos[jpeg]["rating"]) == (4, 4)
    assert (photos[other]["rating"], photos[other_raw]["rating"]) == (2, 3)
    # From now on, they are rated together.
    assert [item["rating"] for item in await rate(jpeg, 1)] == [1, 1]


@pytest.mark.asyncio
@pytest.mark.parametrize("rated", [True, False])
async def test_reading_a_photo_does_not_write(
    client, TestSessionLocal, test_engine, rated
):
    """Otherwise, it waits for whoever writes to SQLite, and a large edit reads thousands
    of photos."""
    created = await client.post("/v1/projects", json={"title": "Read only"})
    project = uuid.UUID(created.json()["id"])
    async with TestSessionLocal() as db:
        id_ = await _seed_asset(db, project, "a.jpg", "image/jpeg")
        asset = await db.get(models.Asset, id_)
        asset.metadata_json, asset.width, asset.height = {"Make": "Test"}, 60, 40
        if not rated:
            link = select(models.ProjectAsset.id).filter_by(asset_id=id_)
            state = models.MetadataState
            await db.execute(delete(state).where(state.link_id.in_(link)))
        await db.commit()
        # As the import leaves it.
        known = {"metadata": asset.metadata_json, "width": 60, "height": 40}
        write_metadata_cache(PosixStorage.from_env(), asset, {**known, "warnings": []})

    said: list[str] = []

    def listen(conn, cursor, statement, *_):
        said.append(statement)

    event.listen(test_engine.sync_engine, "before_cursor_execute", listen)
    try:
        path = f"/v1/assets/{id_}?project_id={project}"
        answers = [(await client.get(path)).json() for _ in range(2)]
    finally:
        event.remove(test_engine.sync_engine, "before_cursor_execute", listen)
    assert said and [x for x in said if not x.startswith("SELECT")] == []
    assert answers[0] == answers[1]
    assert answers[0]["metadata_state"]["rating"] == 0
    assert answers[0]["metadata_warnings"] == []
