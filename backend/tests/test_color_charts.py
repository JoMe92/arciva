"""Color charts in photos, calibrations of cameras, and profiles of films."""

from io import BytesIO
from itertools import count
import json
import struct
import uuid
from unittest.mock import AsyncMock, Mock

import numpy as np
import pytest
import pytest_asyncio
from fastapi import Request
from PIL import Image

from backend.app import models
from backend.app.services import color_profiles

from color_charts import PLACE, SIZE, chart, mixed, patches_of, picture
from raw_files import dng
from test_image_pipeline import _export, add_photo  # noqa: F401
from test_project_backup import second_account  # noqa: F401

_numbers = count(1)
PROFILES = "/v1/color-profiles"


def _warm(colors: np.ndarray) -> np.ndarray:
    """A film with more red, less blue and a softer white."""
    return np.clip(colors * [1.15, 1, 0.75], 0, 1) * 0.9 + 0.004


def _pixels(data: bytes) -> np.ndarray:
    return np.asarray(Image.open(BytesIO(data)).convert("RGB"), float)


async def _raw(add_photo, TestSessionLocal, change=mixed):  # noqa: F811
    from backend.worker import worker

    scene = chart(change)
    # A photo that was already imported would not be imported again.
    scene[0, : next(_numbers)] = 0
    photo = await add_photo(dng(scene), "chart.dng", imported=False)
    result = await worker.ingest_asset({}, str(photo.id))
    assert result.get("ok"), result
    async with TestSessionLocal() as db:
        (await db.get_one(models.Asset, photo.id)).camera = "Test Camera"
        await db.commit()
    return photo


@pytest_asyncio.fixture
async def raw_chart(add_photo, TestSessionLocal):  # noqa: F811
    return await _raw(add_photo, TestSessionLocal)


async def _read(client, photo, **wanted):
    response = await client.post(f"/v1/assets/{photo.id}/color-chart", json=wanted)
    assert response.status_code == 200, response.text
    return response.json()


def _calibration(answer, name="Test Camera, sun"):
    light = {
        "kelvin": answer["kelvin"],
        "matrix": answer["reading"]["matrix"],
        "average": answer["reading"]["average"],
    }
    document = {k: answer[k] for k in ("from_xyz", "to_rec2020")} | {"lights": [light]}
    return {
        "name": name,
        "kind": "calibration",
        "camera": answer["camera"],
        "calibration": document,
    }


@pytest.mark.asyncio
async def test_a_chart_calibrates_the_camera(
    client, raw_chart, add_photo, TestSessionLocal  # noqa: F811
):
    answer = await _read(client, raw_chart)
    reading = answer["reading"]
    assert answer["raw"] and answer["camera"] == "Test Camera"
    assert answer["miss"] is None and 2000 < answer["kelvin"] < 12000
    assert reading["average"] < 2 < reading["before"]
    # The corners are those of the patches, as shares of the photo.
    left, top, step = PLACE
    assert answer["corners"][0] == pytest.approx(
        (left / SIZE[0], top / SIZE[1]), abs=0.02
    )
    assert answer["corners"][2] == pytest.approx(
        ((left + 6 * step - 18) / SIZE[0], (top + 4 * step - 18) / SIZE[1]), abs=0.02
    )

    # The photo becomes like one of a camera that sees the chart as it is.
    true = await _raw(add_photo, TestSessionLocal, lambda colors: colors)
    base = f"/v1/assets/{raw_chart.id}"
    standard = "developed/arciva-standard/preview"
    wanted = _pixels((await client.get(f"/v1/assets/{true.id}/{standard}")).content)
    plain = _pixels((await client.get(f"{base}/{standard}")).content)
    values = {
        "calibration": {
            "name": "Mine",
            "lights": [{"kelvin": answer["kelvin"], "matrix": reading["matrix"]}],
        },
        "neutral": answer["neutral"],
    }
    response = await client.get(
        f"{base}/{standard}", params={"values": json.dumps(values)}
    )
    assert response.status_code == 200, response.text
    calibrated = _pixels(response.content)

    def difference(photo):
        return np.abs(patches_of(photo) - patches_of(wanted)).mean()

    assert difference(calibrated) < 6 < difference(plain)

    # Zooming in and exporting show the same.
    whole = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": SIZE[0]}
    zoomed = await client.post(f"{base}/region", json={**whole, "adjustments": values})
    assert np.abs(_pixels(zoomed.content) - calibrated).mean() < 2
    url = f"/v1/projects/{add_photo.project_id}/assets/{raw_chart.id}/quick-fix"
    saved = await client.patch(url, json=values)
    assert saved.is_success, saved.text
    job, image = await _export(client, add_photo.project_id, raw_chart)
    assert job["status"] == "completed", job
    assert np.abs(np.asarray(image, float) - calibrated).mean() < 2


@pytest.mark.asyncio
async def test_an_older_page_keeps_the_calibration(
    client, raw_chart, add_photo  # noqa: F811
):
    url = f"/v1/projects/{add_photo.project_id}/assets/{raw_chart.id}/quick-fix"
    values = {
        "calibration": {
            "name": "Mine",
            "lights": [{"kelvin": 5500, "matrix": [0.1, 0, 0, 0, 0, 0]}],
        },
        "neutral": [0.5, 1, 0.7],
    }
    assert (await client.patch(url, json=values)).is_success
    older = {"exposure": {"exposure": 0.5}}
    edits = (await client.patch(url, json=older)).json()
    quick_fix = edits.get("metadata_state", edits)["edits"]["quick_fix"]
    assert quick_fix["calibration"]["name"] == "Mine"
    assert quick_fix["neutral"] == [0.5, 1, 0.7]
    gone = {**older, "calibration": None, "neutral": None}
    edits = (await client.patch(url, json=gone)).json()
    quick_fix = edits.get("metadata_state", edits)["edits"]["quick_fix"]
    assert not {"calibration", "neutral"} & quick_fix.keys()


@pytest.mark.asyncio
async def test_values_are_checked(client, raw_chart):
    base = f"/v1/assets/{raw_chart.id}/developed/arciva-standard/preview"
    for values in (
        "no json",
        '{"neutral": [0, 1, 1]}',
        '{"calibration": {"name": "x", "lights": []}}',
        '{"ownProfile": {"name": "x", "look": {"curve": [1, 0]}}}',
    ):
        response = await client.get(base, params={"values": values})
        assert response.status_code == 422, values


@pytest.mark.asyncio
async def test_the_user_shows_where_the_chart_is(client, raw_chart):
    found = (await _read(client, raw_chart))["corners"]
    answer = await _read(client, raw_chart, corners=found)
    assert answer["corners"] == pytest.approx(np.array(found), abs=1e-6)
    assert answer["reading"]["average"] < 2
    # Nowhere near the chart, the patches do not fit.
    corner = [[0.9, 0.9], [0.95, 0.9], [0.95, 0.95], [0.9, 0.95]]
    answer = await _read(client, raw_chart, corners=corner)
    assert answer["reading"] is None or answer["reading"]["average"] > 10


@pytest.mark.asyncio
async def test_corners_follow_a_turned_photo(
    client, raw_chart, add_photo  # noqa: F811
):
    before = (await _read(client, raw_chart))["corners"]
    turned = await client.post(
        f"/v1/projects/{add_photo.project_id}/assets:turn",
        json={"asset_ids": [str(raw_chart.id)], "quarters": 1},
    )
    assert turned.status_code == 200, turned.text
    answer = await _read(client, raw_chart)
    wanted = [(1 - y, x) for x, y in before]
    assert np.array(answer["corners"]) == pytest.approx(np.array(wanted), abs=0.01)
    again = await _read(client, raw_chart, corners=answer["corners"])
    assert again["reading"]["average"] < 2


@pytest.mark.asyncio
async def test_a_photo_is_not_read_for_nobody(client, raw_chart, monkeypatch):
    # While a corner is moved, the page gives up all requests but the last one.
    monkeypatch.setattr(Request, "is_disconnected", AsyncMock(return_value=True))
    read = Mock()
    monkeypatch.setattr(color_profiles, "read_chart", read)
    url = f"/v1/assets/{raw_chart.id}/color-chart"
    assert (await client.post(url, json={})).status_code == 499
    read.assert_not_called()


@pytest.mark.asyncio
async def test_photos_without_a_chart(client, add_photo):  # noqa: F811
    plain = await add_photo(picture(np.full((300, 400, 3), 0.2), "JPEG"))
    answer = await _read(client, plain)
    assert answer["miss"] == "nothing"
    assert answer["reading"] is None and not answer["raw"]


@pytest.mark.asyncio
async def test_calibrations_are_kept(client, raw_chart):
    answer = await _read(client, raw_chart)
    saved = await client.post(PROFILES, json=_calibration(answer))
    assert saved.status_code == 201, saved.text
    profile = saved.json()
    assert profile["camera"] == "Test Camera" and profile["film"] is None
    url = f"{PROFILES}/{profile['id']}"

    more = profile["calibration"]
    more["lights"].append({**more["lights"][0], "kelvin": 2900, "label": "Lamp"})
    changed = await client.patch(url, json={"name": " New ", "calibration": more})
    assert changed.status_code == 200, changed.text
    assert changed.json()["name"] == "New"
    assert [x["label"] for x in changed.json()["calibration"]["lights"]] == [
        None,
        "Lamp",
    ]
    assert (await client.patch(url, json={"film": {}})).status_code == 422
    assert len((await client.get(PROFILES)).json()) >= 1

    file = await client.get(f"{url}/file", params={"format": "dcp"})
    assert file.status_code == 200, file.text
    assert file.content[:4] == struct.pack("<2sH", b"II", 0x4352)
    assert b"Test Camera\0" in file.content
    wrong = await client.get(f"{url}/file", params={"format": "cube"})
    assert wrong.status_code == 422

    assert (await client.delete(url)).status_code == 204
    assert (await client.delete(url)).status_code == 404


@pytest.mark.asyncio
async def test_a_film_becomes_a_profile_and_a_table(
    client, add_photo, TestSessionLocal, raw_chart  # noqa: F811
):
    scan = await add_photo(picture(chart(_warm)), "scan.png")
    camera = await _read(client, raw_chart)
    film = await _read(client, scan, role="picture")
    assert film["reading"] and not film["raw"]
    pair = {
        "camera": camera["reading"]["calibrated"],
        "picture": film["reading"]["colors"],
        "camera_photo": str(raw_chart.id),
        "picture_photo": str(scan.id),
    }
    fitted = await client.post(f"{PROFILES}/film:fit", json={"charts": [pair]})
    assert fitted.status_code == 200, fitted.text
    fitted = fitted.json()
    assert fitted["color"] and fitted["average"] < 3 < fitted["before"]
    assert len(fitted["shown"][0]) == 24

    document = {
        "film": "Warm 200",
        "light": "Sun",
        "charts": [pair],
        **{k: fitted[k] for k in ("look", "exposure", "color", "average")},
    }
    saved = await client.post(
        PROFILES, json={"name": "Warm", "kind": "film", "film": document}
    )
    assert saved.status_code == 201, saved.text
    url = f"{PROFILES}/{saved.json()['id']}"
    for kind in ("cube", "footage"):
        file = await client.get(f"{url}/file", params={"format": kind})
        assert file.status_code == 200, file.text
        assert "LUT_3D_SIZE 33" in file.text
    assert (await client.get(f"{url}/file?format=dcp")).status_code == 422

    # RAW photos are developed with it.
    base = f"/v1/assets/{raw_chart.id}/developed/arciva-standard/preview"
    plain = _pixels((await client.get(base)).content)
    own = {"ownProfile": {"name": "Warm", "look": saved.json()["film"]["look"]}}
    shown = await client.get(base, params={"values": json.dumps(own)})
    assert shown.status_code == 200, shown.text
    gray = patches_of(_pixels(shown.content))[21]
    assert gray[0] - gray[2] > 10 + np.ptp(patches_of(plain)[21])

    table = await client.post(f"{url}/lookup-table", json={"name": "Warm"})
    assert table.status_code == 201, table.text
    assert table.json()["source"] == "film"


@pytest.mark.asyncio
async def test_unfinished_films_can_be_kept(client):
    body = {"name": "Draft", "kind": "film", "film": {"film": "Gold"}}
    saved = (await client.post(PROFILES, json=body)).json()
    url = f"{PROFILES}/{saved['id']}"
    assert (await client.get(f"{url}/file?format=cube")).status_code == 422
    table = await client.post(f"{url}/lookup-table", json={"name": "x"})
    assert table.status_code == 422
    nothing = await client.post(
        f"{PROFILES}/film:fit", json={"charts": [{"camera_used": [True] * 24}]}
    )
    assert nothing.status_code == 422
    both = {**body, "kind": "calibration"}
    assert (await client.post(PROFILES, json=both)).status_code == 422


@pytest.mark.asyncio
async def test_other_accounts_see_nothing(
    client, raw_chart, second_account  # noqa: F811
):
    answer = await _read(client, raw_chart)
    saved = (await client.post(PROFILES, json=_calibration(answer))).json()
    url = f"{PROFILES}/{saved['id']}"
    with second_account():
        assert (await client.get(PROFILES)).json() == []
        for response in (
            await client.patch(url, json={"name": "Mine"}),
            await client.get(f"{url}/file", params={"format": "dcp"}),
            await client.post(f"{url}/lookup-table", json={"name": "x"}),
            await client.delete(url),
            await client.post(f"/v1/assets/{raw_chart.id}/color-chart", json={}),
            await client.post(f"/v1/assets/{uuid.uuid4()}/color-chart", json={}),
        ):
            assert response.status_code == 404
    assert (await client.delete(url)).status_code == 204
