"""The choice for photos and chat also supplies the default program for search."""

from uuid import UUID

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import delete

from backend.app import models
from backend.app.services import assistants, search_settings, text_service
from backend.app.services.search_choosers import chooser_of, substitute_of

from test_creations import as_other_user  # noqa: F401
from test_photo_analysis import USER, claude  # noqa: F401

AI = "/v1/ai"
PROGRAM = f"{AI}/program"
CHOICE = {"account": str(USER), "program": "codex"}


@pytest_asyncio.fixture(autouse=True)
async def clean(app, TestSessionLocal, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(text_service, "server_key", lambda: None)
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.AppSetting).where(
                models.AppSetting.key.in_(
                    [
                        f"{key}:{USER}"
                        for key in ("ai_program", "photo_analysis", "photo_search")
                    ]
                )
            )
        )
        await db.commit()


@pytest.mark.asyncio
async def test_program_is_private_and_needs_new_consent(
    client: AsyncClient,
    claude,  # noqa: F811
    as_other_user,  # noqa: F811
    test_settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert (await client.put(PROGRAM, json=CHOICE)).status_code == 409
    monkeypatch.setattr(test_settings, "codex_path", test_settings.claude_path)
    checked = []
    ready = False

    async def signed_in(user_id: UUID, program: assistants.Program) -> bool:
        checked.append((user_id, program))
        return ready

    monkeypatch.setattr(assistants, "signed_in", signed_in)
    state = (await client.put(PROGRAM, json=CHOICE)).json()
    assert checked == [(USER, "codex")]
    assert state["program_id"] == "codex" and state["company"] == "OpenAI"
    assert not state["enabled"] and not state["signed_in"]
    assert "CODEX_HOME" in state["sign_in_command"]
    assert str(USER) in state["sign_in_command"]
    assert (await client.put(AI, json={"enabled": True})).status_code == 409
    ready = True
    stale = {"enabled": True, "program": "claude"}
    assert (await client.put(AI, json=stale)).status_code == 409
    assert (await client.put(AI, json={**CHOICE, "enabled": True})).json()["enabled"]
    other = {**CHOICE, "program": "claude"}
    assert (await client.put(PROGRAM, json=other)).status_code == 409
    assert (await client.put(AI, json={"enabled": False})).json()[
        "program_id"
    ] == "codex"
    as_other_user()
    assert (await client.put(PROGRAM, json=CHOICE)).status_code == 409
    assert (await client.get(AI)).json()["program_id"] == "claude"


@pytest.mark.asyncio
async def test_search_uses_account_choice_unless_overridden(
    client: AsyncClient,
    claude,  # noqa: F811
    test_settings,
    db_session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(test_settings, "codex_path", test_settings.claude_path)
    assert (await client.put(PROGRAM, json=CHOICE)).status_code == 200
    settings = await search_settings.load(db_session, USER)
    assert chooser_of(USER, settings).name == "Codex"
    assert substitute_of(USER, settings.program).name == "Codex"
    response = await client.patch(f"{AI}/search/settings", json={"chooser": "claude"})
    assert response.json()["chooser"] == "claude"
    assert (await client.get(AI)).json()["search_company"] == "Anthropic"
    assert (await client.put(PROGRAM, json={**CHOICE, "program": "claude"})).json()[
        "search_company"
    ] is None
