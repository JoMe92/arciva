"""Values that no page of Arciva sends get an answer, and not an error of the server."""

from __future__ import annotations

import pytest

from backend.app import deps

PROJECTS = "/v1/projects"


async def _project(api, **texts):
    return await api.post(PROJECTS, json={"title": "Norway", **texts})


@pytest.mark.asyncio
@pytest.mark.parametrize("cursor", ["9" * 30, str(2**63), "-1", "²", "x"])
async def test_wrong_cursor(client, cursor):
    for path in ("image-hub/projects", "image-hub/assets", "trash"):
        for route in (path, f"{path}/compact") if "assets" in path else (path,):
            answer = await client.get(f"/v1/{route}", params={"cursor": cursor})
            assert answer.status_code == 422, (route, answer.text)


@pytest.mark.asyncio
async def test_page_after_the_last(client):
    for path in ("image-hub/projects", "image-hub/assets", "trash"):
        answer = await client.get(f"/v1/{path}", params={"cursor": 10**9})
        assert answer.status_code == 200, (path, answer.text)
        assert not (answer.json().get("assets") or answer.json().get("projects"))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "since",
    ["0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-14:00", "0001-01-01T00:00:00"],
)
async def test_time_at_the_end_of_the_calendar(client, since):
    project = (await _project(client)).json()["id"]
    for path in ("image-hub/changes", f"projects/{project}/assets/changes"):
        answer = await client.get(f"/v1/{path}", params={"since": since})
        assert answer.status_code == 422, (path, answer.text)
        for usual in ("2026-01-02T03:04:05Z", "2026-01-02T03:04:05"):
            answer = await client.get(f"/v1/{path}", params={"since": usual})
            assert answer.status_code == 200, (path, answer.text)


@pytest.mark.asyncio
async def test_limit_of_a_project(client):
    project = (await _project(client)).json()["id"]
    path = f"{PROJECTS}/{project}/assets"
    for limit in (2**31, 2**63, 10**30, 0):
        answer = await client.get(path, params={"limit": limit})
        assert answer.status_code == 422, answer.text
    assert (await client.get(path, params={"limit": 10**9})).status_code == 200


@pytest.mark.asyncio
async def test_texts_of_a_project(client):
    made = await _project(
        client,
        title="  Nor\x00way\n\u202e2026 ",
        client="\x1b[31mKari",
        note="First\x07\nSecond ",
        tags=["fj\x00ord", " ", "fjord"],
    )
    assert made.status_code == 201, made.text
    project = made.json()
    assert project["title"] == "Norway 2026"
    assert project["client"] == "[31mKari"
    assert project["note"] == "First\nSecond"
    assert project["tags"] == ["fjord"]
    url = f"{PROJECTS}/{project['id']}"
    for wrong in (
        {"title": "   "},
        {"title": "\x00\u202e"},
        {"title": "T" * 201},
        {"client": "C" * 201},
        {"note": "N" * 10_001},
    ):
        assert (await _project(client, **wrong)).status_code == 422, wrong
        assert (await client.patch(url, json=wrong)).status_code == 422, wrong
    emptied = await client.patch(url, json={"client": " ", "note": ""})
    assert emptied.json()["client"] is None and emptied.json()["note"] is None
    # Of a family, which several characters without a width hold together.
    family = "\U0001f468\u200d\U0001f469\u200d\U0001f467"
    assert (await _project(client, title=family)).json()["title"] == family


def test_only_developers_trust_the_development_server():
    for name in ("prod", "desktop", "test"):
        assert deps._development_origins(deps.Settings(app_env=name)) == []
    found = deps._development_origins(
        deps.Settings(app_env="dev", allow_lan_frontend_origins=False)
    )
    assert found == ["http://localhost:5173", "http://127.0.0.1:5173"]
    assert deps.Settings.model_fields["allowed_origins"].default == []
