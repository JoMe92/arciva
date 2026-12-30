"""Changes that a device made without a connection."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from sqlalchemy import event, select

from backend.app import models
from backend.tests.test_image_pipeline import USER_ID, _jpeg, add_photo  # noqa: F401
from backend.tests.test_layers import _layer

BRIGHT = {"exposure": {"exposure": 0.5}}
DARK = {"exposure": {"exposure": -0.5}}
NO_MARKS = {"rating": 0, "color_label": "None", "flag": "none"}


def _time(minutes: float = 0) -> str:
    """So many minutes from now."""
    return (datetime.now(timezone.utc) + timedelta(minutes=minutes)).isoformat()


@pytest_asyncio.fixture
async def photo(client, add_photo):  # noqa: F811
    asset = await add_photo(_jpeg())
    url = f"/v1/projects/{add_photo.project_id}/assets"

    class Photo:
        id = asset.id
        project_id = add_photo.project_id

        async def send(self, *, sent_at=None, **change):
            ids = {"project_id": str(self.project_id), "asset_id": str(self.id)}
            response = await client.post(
                "/v1/device-changes",
                json={
                    "device": "Pixel 8",
                    "sent_at": sent_at or _time(),
                    "photos": [{**ids, **change}],
                },
            )
            assert response.status_code == 200, response.text
            return response.json()[0]

        async def edit(self, now, base=None, minutes=0.0, turn=0):
            change = {"base": base, "now": now, "turn": turn}
            return await self.send(edits={**change, "changed_at": _time(minutes)})

        async def mark(self, now, base=None, minutes=0.0, **more):
            change = {"base": base or NO_MARKS, "now": now}
            return await self.send(
                marks={**change, "changed_at": _time(minutes)}, **more
            )

        async def edit_on_server(self, edits):
            answer = await client.patch(f"{url}/{asset.id}/quick-fix", json=edits)
            assert answer.status_code == 200, answer.text

        async def rate_on_server(self, **values):
            answer = await client.post(
                f"{url}/interactions:apply",
                json={"asset_ids": [str(asset.id)], **values},
            )
            assert answer.status_code == 200, answer.text

        async def item(self) -> dict:
            items = (await client.get(url)).json()
            return next(item for item in items if item["id"] == str(asset.id))

        async def exposure(self) -> float | None:
            state = (await self.item()).get("metadata_state")
            return state and state["edits"]["quick_fix"]["exposure"]["exposure"]

        async def versions(self) -> dict[str, float]:
            versions = (await client.get(f"{url}/{asset.id}/versions")).json()
            return {
                v["name"]: v["adjustments"]["exposure"]["exposure"] for v in versions
            }

    return Photo()


@pytest.mark.asyncio
async def test_only_the_device_changed_the_photo(photo):
    # Long ago, but nobody did anything since.
    assert await photo.edit(BRIGHT, minutes=-9000) == {
        "project_id": str(photo.project_id),
        "asset_id": str(photo.id),
        "result": "saved",
        "images": [],
        "version": None,
    }
    assert await photo.exposure() == 0.5
    await photo.mark({"rating": 4, "flag": "picked"}, minutes=-9000)
    item = await photo.item()
    assert (item["rating"], item["picked"], item["rejected"]) == (4, True, False)
    assert await photo.exposure() == 0.5

    # Edits that were removed on the device.
    await photo.edit(None, base=BRIGHT)
    assert await photo.exposure() is None
    assert await photo.versions() == {}


@pytest.mark.asyncio
async def test_both_edited_and_the_device_was_later(photo):
    await photo.edit_on_server(DARK)
    change = {"base": None, "now": BRIGHT, "changed_at": _time(1)}
    first = await photo.send(edits=change)
    assert await photo.exposure() == 0.5
    assert first["version"].startswith("Arciva, ")
    assert await photo.versions() == {first["version"]: -0.5}
    # The answer got lost, and the device sends it again.
    assert (await photo.send(edits=change))["version"] is None
    assert await photo.exposure() == 0.5
    assert len(await photo.versions()) == 1


@pytest.mark.asyncio
async def test_both_edited_and_the_server_was_later(photo):
    await photo.edit_on_server(DARK)
    change = {"base": None, "now": BRIGHT, "changed_at": _time(-5)}
    for _ in range(2):
        version = (await photo.send(edits=change))["version"]
        assert version.startswith("Pixel 8, ")
        assert await photo.exposure() == -0.5
        assert await photo.versions() == {version: 0.5}


@pytest.mark.asyncio
async def test_a_change_that_is_sent_again_takes_longer(photo):
    await photo.edit_on_server(DARK)
    change = {"base": None, "now": BRIGHT, "changed_at": _time(-5)}
    first = (await photo.send(edits=change))["version"]
    # The answer got lost. The second time, the way to the server takes three seconds.
    again = await photo.send(edits=change, sent_at=_time(-0.05))
    assert again["version"] == first
    assert await photo.versions() == {first: 0.5}
    # Other edits of the same device are kept as well.
    other = {**change, "now": {"exposure": {"exposure": 0.9}}}
    second = (await photo.send(edits=other))["version"]
    assert await photo.versions() == {first: 0.5, second: 0.9}


@pytest.mark.asyncio
async def test_stars_do_not_make_edits_later(photo, TestSessionLocal):
    await photo.edit_on_server(DARK)
    async with TestSessionLocal() as db:
        state = await db.scalar(
            select(models.MetadataState)
            .join(models.ProjectAsset)
            .where(models.ProjectAsset.asset_id == photo.id)
        )
        state.edited_at = datetime.now(timezone.utc) - timedelta(hours=2)
        await db.commit()
    await photo.rate_on_server(rating=3)
    await photo.edit(BRIGHT, minutes=-60)
    assert await photo.exposure() == 0.5


@pytest.mark.asyncio
async def test_marks_are_merged_one_by_one(photo):
    await photo.rate_on_server(rating=2)
    # The stars of the server are later. The label was only set on the device.
    await photo.mark({"rating": 5, "color_label": "Red"}, minutes=-5)
    item = await photo.item()
    assert (item["rating"], item["color_label"]) == (2, "Red")
    await photo.mark({"rating": 5}, minutes=1)
    assert (await photo.item())["rating"] == 5
    await photo.mark({"flag": "rejected"})
    await photo.mark({"flag": "none"}, base={**NO_MARKS, "flag": "rejected"})
    assert not (await photo.item())["rejected"]


@pytest.mark.asyncio
async def test_photos_of_a_pair_have_the_same_stars(
    photo, add_photo, TestSessionLocal  # noqa: F811
):
    other = await add_photo(_jpeg(color=(10, 20, 30)), "photo.raf")
    marks = {"base": NO_MARKS, "now": {"rating": 4}, "changed_at": _time()}
    edits = {"base": None, "now": BRIGHT, "changed_at": _time()}
    await photo.send(marks=marks, edits=edits)
    async with TestSessionLocal() as db:
        states = await db.execute(
            select(models.ProjectAsset.asset_id, models.MetadataState)
            .join(models.MetadataState)
            .where(models.ProjectAsset.asset_id.in_([photo.id, other.id]))
        )
        found = {id: (state.rating, bool(state.edits)) for id, state in states}
    assert found == {photo.id: (4, True), other.id: (4, False)}


@pytest.mark.asyncio
async def test_clock_of_the_device_is_wrong(photo):
    await photo.edit_on_server(DARK)
    # Its clock is a day ahead: it changed the photo five minutes ago.
    day = 24 * 60
    change = {"base": None, "now": BRIGHT, "changed_at": _time(day - 5)}
    answer = await photo.send(edits=change, sent_at=_time(day))
    assert answer["version"].startswith("Pixel 8")
    assert await photo.exposure() == -0.5


@pytest.mark.asyncio
async def test_photo_was_turned_meanwhile(photo, client):
    before = {"crop": {"rect": {"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.4}}}
    await photo.edit_on_server(before)
    assert (await photo.item())["turn"] == 0
    answer = await client.post(
        "/v1/image-hub/assets:turn",
        json={"asset_ids": [str(photo.id)], "quarters": 1},
    )
    assert answer.status_code == 200, answer.text
    assert (await photo.item())["turn"] == 1
    after = {"crop": {"rect": {"x": 0.5, "y": 0, "width": 0.5, "height": 1}}}
    # Turning is no other edit, so no version is needed.
    assert (await photo.edit(after, base=before, minutes=-60))["version"] is None
    state = (await photo.item())["metadata_state"]
    rect = state["edits"]["quick_fix"]["crop"]["rect"]
    assert rect == {"x": 0, "y": 0.5, "width": 1, "height": 0.5}


@pytest.mark.asyncio
async def test_images_of_edits_come_first(photo):
    name = "0" * 64
    mask = {"type": "image", "image": name}
    answer = await photo.edit({"layers": [_layer(mask)]})
    assert (answer["result"], answer["images"]) == ("images_missing", [name])
    assert (await photo.item()).get("metadata_state") is None


@pytest.mark.asyncio
async def test_photos_that_are_gone(photo, client, TestSessionLocal):
    await client.post("/v1/trash", json={"asset_ids": [str(photo.id)]})
    assert (await photo.edit(BRIGHT))["result"] == "gone"
    await client.post("/v1/trash/restore", json={"asset_ids": [str(photo.id)]})
    assert (await photo.edit(BRIGHT))["result"] == "saved"

    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get(models.Asset, photo.id)).user_id = other.id
        await db.commit()
    assert (await photo.edit(DARK, base=BRIGHT))["result"] == "gone"


@pytest.mark.asyncio
async def test_each_photo_once(client):
    change = {"project_id": str(uuid.uuid4()), "asset_id": str(uuid.uuid4())}
    body = {"device": "x", "sent_at": _time(), "photos": [change, change]}
    assert (await client.post("/v1/device-changes", json=body)).status_code == 422


@pytest.mark.asyncio
async def test_project_that_a_device_has_made(client, TestSessionLocal):
    body = {"id": str(uuid.uuid4()), "title": "Event"}
    for _ in range(2):
        answer = await client.post("/v1/projects", json=body)
        assert (answer.status_code, answer.json()["id"]) == (201, body["id"])
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        project = models.Project(id=uuid.uuid4(), title="Secret")
        db.add(other)
        await db.flush()
        project.user_id = other.id
        db.add(project)
        await db.commit()
    answer = await client.post("/v1/projects", json={**body, "id": str(project.id)})
    assert answer.status_code == 409 and "Secret" not in answer.text


@pytest.mark.asyncio
@pytest.mark.parametrize("conflicts", [False, True])
async def test_batch_reads_only_requested_links_and_groups_conflicts(
    db_session, client, test_engine, conflicts
):
    # Each photo belongs to all projects but only one link per photo is changing.
    count = 12
    projects = [models.Project(user_id=USER_ID, title="Event") for _ in range(count)]
    assets = [
        models.Asset(
            user_id=USER_ID,
            original_filename=f"{i}.jpg",
            mime="image/jpeg",
            size_bytes=1,
            status=models.AssetStatus.READY,
        )
        for i in range(count)
    ]
    db_session.add_all([*assets, *projects])
    await db_session.flush()
    links = [
        models.ProjectAsset(user_id=USER_ID, project_id=project.id, asset_id=asset.id)
        for project in projects
        for asset in assets
    ]
    db_session.add_all(links)
    await db_session.flush()
    wanted = [links[i * count + i] for i in range(count)]
    if conflicts:
        db_session.add_all(
            models.MetadataState(link_id=link.id, edits={"quick_fix": DARK})
            for link in wanted
        )
    await db_session.commit()
    change = (
        {"edits": {"base": None, "now": BRIGHT, "changed_at": _time(-5)}}
        if conflicts
        else {"marks": {"base": NO_MARKS, "now": {"rating": 4}, "changed_at": _time()}}
    )
    # The name can contain SQL wildcard and escape characters.
    device = "Camera/100%_A"
    body = {
        "device": device,
        "sent_at": _time(),
        "photos": [
            {
                "project_id": str(link.project_id),
                "asset_id": str(link.asset_id),
                **change,
            }
            for link in wanted
        ],
    }
    reads = []

    def note(conn, cursor, statement, *_):
        if statement.startswith("SELECT"):
            reads.append(statement)

    event.listen(test_engine.sync_engine, "before_cursor_execute", note)
    try:
        answer = await client.post("/v1/device-changes", json=body)
    finally:
        event.remove(test_engine.sync_engine, "before_cursor_execute", note)

    assert answer.status_code == 200, answer.text
    results = answer.json()
    assert [row["asset_id"] for row in results] == [
        str(link.asset_id) for link in wanted
    ]
    assert all(row["result"] == "saved" for row in results)
    states = list(
        await db_session.scalars(
            select(models.MetadataState).where(
                models.MetadataState.link_id.in_([link.id for link in links])
            )
        )
    )
    assert {s.link_id for s in states} == {link.id for link in wanted}
    if conflicts:
        assert all(row["version"].startswith(f"{device}, ") for row in results)
        assert all(s.edits == {"quick_fix": DARK} for s in states)
        assert (await client.post("/v1/device-changes", json=body)).json() == results
        assert sum("FROM edit_versions" in q for q in reads) == 1
    else:
        assert all(s.rating == 4 for s in states)
        assert not any("asset_metadata_states.edits" in q for q in reads)
    assert sum("FROM asset_metadata_states" in q for q in reads) == 1
    assert not any("assets.metadata_json" in q for q in reads)


@pytest.mark.asyncio
async def test_marks_never_reach_a_partner_of_another_account(
    photo, add_photo, TestSessionLocal  # noqa: F811
):
    raw = await add_photo(_jpeg(color=(9, 20, 30)), "photo.raf")
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        (await db.get_one(models.Asset, raw.id)).user_id = other.id
        await db.commit()
    assert (await photo.mark({"rating": 5}))["result"] == "saved"
    async with TestSessionLocal() as db:
        ratings = await db.execute(
            select(models.ProjectAsset.asset_id, models.MetadataState.rating)
            .join(models.MetadataState)
            .where(models.ProjectAsset.project_id == photo.project_id)
        )
        assert dict(ratings.all()) == {photo.id: 5, raw.id: 0}
