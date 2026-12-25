"""Lookup tables: importing, making and applying them."""

import os
import time
import uuid
from io import BytesIO
from unittest.mock import AsyncMock

import numpy as np
import pytest
import pytest_asyncio
from PIL import Image

from backend.app.services import jobs, lookup_tables
from backend.app.storage import PosixStorage

from test_image_pipeline import USER_ID, _export, _jpeg, add_photo  # noqa: F401
from test_project_backup import second_account  # noqa: F401

TABLES = "/v1/lookup-tables"
_numbers = iter(range(1, 1000))


def cube(red: float = 1.0) -> bytes:
    """Swaps nothing, but weakens red."""
    # Each one differs, so that no test finds the table of another one.
    red -= next(_numbers) / 1e5
    steps = (0, 0.5, 1)
    rows = [f"{r * red} {g} {b}" for b in steps for g in steps for r in steps]
    return "\n".join(["LUT_3D_SIZE 3", *rows]).encode()


async def _add(client, name="Cold", data=None):
    response = await client.post(
        TABLES, params={"name": name}, content=data or cube(0.5)
    )
    assert response.status_code == 201, response.text
    return response.json()


def _edits(table, intensity=1.0):
    lut = {"externalId": table["content"], "name": table["name"]}
    return {"lut": {**lut, "intensity": intensity}}


@pytest_asyncio.fixture
async def photo(add_photo):  # noqa: F811
    return await add_photo(_jpeg(color=(200, 120, next(_numbers) % 90)))


@pytest.mark.asyncio
async def test_a_table_changes_the_photo(client, photo, add_photo):  # noqa: F811
    table = await _add(client)
    assert table["source"] == "file"
    url = f"/v1/projects/{add_photo.project_id}/assets/{photo.id}/quick-fix"
    for intensity, red in ((1.0, 100), (0.5, 150)):
        edits = _edits(table, intensity)
        assert (await client.patch(url, json=edits)).is_success
        job, image = await _export(client, add_photo.project_id, photo)
        assert job["status"] == "completed", job
        assert np.asarray(image, float)[200, 300, :2] == pytest.approx(
            (red, 120), abs=3
        )
    whole = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": 600}
    part = await client.post(
        f"/v1/assets/{photo.id}/region", json={**whole, "adjustments": _edits(table)}
    )
    zoomed = np.asarray(Image.open(BytesIO(part.content)).convert("RGB"), float)
    assert zoomed[200, 300, 0] == pytest.approx(100, abs=3)


@pytest.mark.asyncio
async def test_files_that_are_read(client):
    levels = 4
    side = levels**3
    steps = np.linspace(0, 255, levels**2)
    colors = [(r, g, b) for b in steps for g in steps for r in steps]
    pixels = np.array(colors).round().astype(np.uint8).reshape(side, side, 3)
    with BytesIO() as file:
        Image.fromarray(pixels).save(file, "PNG")
        hald = await _add(client, "Hald", file.getvalue())
    numbers = await client.get(f"{TABLES}/content/{hald['content']}")
    assert numbers.status_code == 200
    assert "immutable" in numbers.headers["cache-control"]
    values = np.frombuffer(numbers.content, "<f4").reshape(-1, 3)
    assert len(values) == levels**6
    assert values[-1] == pytest.approx((1, 1, 1)) and values[1][0] > values[1][1]

    for data, status in (
        (b"hello", 422),
        (b"LUT_3D_SIZE 3\n0 0 0\n", 422),
        (b"LUT_3D_SIZE 300\n0 0 0\n", 422),
        (b"LUT_3D_SIZE 2\n" + b"nan 0 0\n" * 8, 422),
        (_jpeg(), 422),
        (b"\0" * (lookup_tables.MAX_FILE_BYTES + 1), 413),
    ):
        response = await client.post(TABLES, params={"name": "x"}, content=data)
        assert response.status_code == status, data[:20]
        assert response.json()["detail"].endswith(".")


@pytest.mark.asyncio
async def test_the_same_content_is_listed_once(client):
    data = cube()
    first = await _add(client, "First", data)
    again = await _add(client, "Again", data)
    assert again["id"] == first["id"] and again["name"] == "Again"
    url = f"{TABLES}/{first['id']}"
    assert (await client.patch(url, json={"name": "New"})).json()["name"] == "New"
    file = await client.get(f"{url}/file")
    assert "LUT_3D_SIZE 3" in file.text and "New.cube" in str(file.headers)


@pytest.mark.asyncio
async def test_the_same_file_twice_at_the_same_time(client, TestSessionLocal):
    first = await _add(client, "First")
    async with TestSessionLocal() as db:
        # The other request was faster, right after this one has looked.
        db.scalar = AsyncMock(return_value=None)
        again = await lookup_tables.add(
            db, USER_ID, "Again", first["content"], source="file"
        )
    assert (str(again.id), again.name) == (first["id"], "Again")


@pytest.mark.asyncio
async def test_edits_become_a_table(client):
    edits = {
        "exposure": {"exposure": 0.3},
        "color": {"saturation": -1},
        "crop": {"rotation": 10},
        "vignette": {"amount": -1},
    }
    body = {"name": "Gray", "adjustments": edits}
    made = await client.post(f"{TABLES}/of-edits", json=body)
    assert made.status_code == 201, made.text
    assert made.json()["source"] == "edits"
    numbers = await client.get(f"{TABLES}/content/{made.json()['content']}")
    values = np.frombuffer(numbers.content, "<f4").reshape(-1, 3)
    assert np.ptp(values, axis=1).max() < 0.02

    nothing = {"name": "x", "adjustments": {"crop": {"rotation": 10}}}
    refused = await client.post(f"{TABLES}/of-edits", json=nothing)
    assert refused.status_code == 422

    # A table can be part of the next one.
    both = {"name": "Both", "adjustments": _edits(await _add(client))}
    assert (await client.post(f"{TABLES}/of-edits", json=both)).status_code == 201


@pytest.mark.asyncio
async def test_unknown_tables_are_refused(client, photo, add_photo):  # noqa: F811
    url = f"/v1/projects/{add_photo.project_id}/assets/{photo.id}/quick-fix"
    missing = {"lut": {"externalId": "0" * 64}}
    assert (await client.patch(url, json=missing)).status_code == 422
    path = {"lut": {"externalId": "../../secret"}}
    assert (await client.patch(url, json=path)).status_code == 422


@pytest.mark.asyncio
async def test_other_accounts_see_nothing(client, second_account):  # noqa: F811
    table = await _add(client)
    url = f"{TABLES}/{table['id']}"
    with second_account():
        assert (await client.get(TABLES)).json() == []
        for response in (
            await client.patch(url, json={"name": "x"}),
            await client.get(f"{url}/file"),
            await client.get(f"{TABLES}/content/{table['content']}"),
            await client.delete(url),
            await client.delete(f"{TABLES}/{uuid.uuid4()}"),
        ):
            assert response.status_code == 404
    assert (await client.get(f"{url}/file")).status_code == 200


@pytest.mark.asyncio
async def test_removed_tables_stay_while_edits_need_them(
    client, photo, add_photo, TestSessionLocal  # noqa: F811
):
    storage = PosixStorage.from_env()
    used, in_look, in_version, unused, kept = [await _add(client) for _ in range(5)]
    url = f"/v1/projects/{add_photo.project_id}/assets/{photo.id}"
    assert (await client.patch(f"{url}/quick-fix", json=_edits(used))).is_success
    for path, table in (("/v1/looks", in_look), (f"{url}/versions", in_version)):
        body = {"name": "Cold", "adjustments": _edits(table)}
        assert (await client.put(path, json=body)).is_success
    for table in (used, in_look, in_version, unused):
        assert (await client.delete(f"{TABLES}/{table['id']}")).status_code == 204
    names = {t["id"] for t in (await client.get(TABLES)).json()}
    assert kept["id"] in names and not names & {used["id"], unused["id"]}
    # The editor still shows the photo.
    content = f"{TABLES}/content/{used['content']}"
    assert (await client.get(content)).status_code == 200

    async def clean():
        async with TestSessionLocal() as db:
            await lookup_tables.delete_unused(db, storage)

    # It could belong to edits that are not saved yet.
    await clean()
    assert storage.lookup_table(unused["content"]).exists()
    old = time.time() - lookup_tables.KEEP_UNUSED_SECONDS - 60
    tables = (used, in_look, in_version, unused, kept)
    for table in tables:
        os.utime(storage.lookup_table(table["content"]), (old, old))
    await clean()
    exists = [storage.lookup_table(t["content"]).exists() for t in tables]
    assert exists == [True, True, True, False, True]


@pytest.mark.asyncio
async def test_backups_contain_the_tables(
    client, photo, add_photo, second_account, monkeypatch  # noqa: F811
):
    async def enqueue(*_):
        pass

    monkeypatch.setattr(jobs, "enqueue", enqueue)
    table = await _add(client, "Cold film")
    base = f"/v1/projects/{add_photo.project_id}"
    url = f"{base}/assets/{photo.id}/quick-fix"
    assert (await client.patch(url, json=_edits(table))).is_success
    backup = await client.get(f"{base}/backup.zip")
    assert backup.status_code == 200, backup.text
    PosixStorage.from_env().lookup_table(table["content"]).unlink()
    with second_account():
        restored = await client.post("/v1/projects/backups", content=backup.content)
        assert restored.is_success, restored.text
        [listed] = (await client.get(TABLES)).json()
        assert listed["content"] == table["content"]
        assert listed["name"] == "Cold film"
        content = f"{TABLES}/content/{table['content']}"
        assert (await client.get(content)).status_code == 200
