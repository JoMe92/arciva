"""The program of an account is used all the way to the command line."""

import asyncio
import json
import sys
import uuid
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient

from backend.app.services import assistants, search_choosers

from test_agent import _ask, _follow
from test_image_pipeline import add_photo  # noqa: F401
from test_photo_analysis import (  # noqa: F401
    ANSWER,
    USER,
    analysis,
    claude,
    import_photo,
)
from test_turning import _photo


@pytest.mark.asyncio
async def test_codex_for_analysis_and_chat(
    client: AsyncClient,
    claude: Any,  # noqa: F811
    analysis: Any,  # noqa: F811
    import_photo: Any,  # noqa: F811
    tmp_path: Path,
    test_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
    TestSessionLocal: Any,
) -> None:
    script = tmp_path / "codex"
    home = assistants.config_dir(USER, "codex")
    script.write_text(
        f"""#!{sys.executable}
import asyncio, json, os, pathlib, sys
assert os.environ["CODEX_HOME"] == {str(home)!r}
assert "OPENAI_API_KEY" not in os.environ
if sys.argv[1:] == ["login", "status"]:
    sys.exit()
prompt = sys.stdin.read()
assert sys.argv[1] == "exec" and prompt
rules = next(arg for arg in sys.argv if arg.startswith("developer_instructions="))
assert "Brighter!" not in rules
assert 'web_search="disabled"' in sys.argv
assert "goals" in sys.argv and "shell_tool" in sys.argv
model = sys.argv[sys.argv.index("--model") + 1]
if "--output-schema" in sys.argv:
    assert "ARCIVA_AGENT_KEY" not in os.environ
    schema = json.loads(pathlib.Path("schema.json").read_text())
if "--image" in sys.argv:
    assert pathlib.Path("photo.jpg").read_bytes()
    assert model == "photo-model" and "description" in schema["required"]
    text = {json.dumps(ANSWER)!r}
elif "--output-schema" in sys.argv:
    assert model == "search-model" and "photos" in schema["required"]
    assert "bridge" in prompt
    text = json.dumps({{"photos": [1]}})
else:
    assert model == "photo-model"
    assert "Brighter!" in prompt and "adjust_photos" in rules
    config = {{arg.split("=", 1)[0]: json.loads(arg.split("=", 1)[1])
              for arg in sys.argv if arg.startswith("mcp_servers.arciva.")}}
    async def adjust():
        from mcp import Client
        from mcp.client.streamable_http import (
            create_mcp_http_client, streamable_http_client,
        )
        key = os.environ[config["mcp_servers.arciva.bearer_token_env_var"]]
        http = create_mcp_http_client(headers={{"Authorization": "Bearer " + key}})
        url = config["mcp_servers.arciva.url"]
        async with Client(streamable_http_client(url, http_client=http)) as client:
            args = {{"photos": ["open"], "exposure": 0.5}}
            await client.call_tool("adjust_photos", args)
    asyncio.run(adjust())
    text = "From Codex."
print(json.dumps({{"type": "item.completed",
    "item": {{"type": "agent_message", "text": text}}}}))
"""
    )
    script.chmod(0o755)
    monkeypatch.setenv("OPENAI_API_KEY", "of-another-account")
    monkeypatch.setattr(test_settings, "codex_path", str(script))
    monkeypatch.setattr(test_settings, "codex_model", "photo-model")
    monkeypatch.setattr(search_choosers, "get_settings", lambda: test_settings)
    monkeypatch.setattr(test_settings, "codex_search_model", "search-model")
    choice = {"program": "codex", "account": str(USER)}
    response = await client.put("/v1/ai/program", json=choice)
    assert response.status_code == 200, response.text
    async with TestSessionLocal() as db:
        assert await assistants.selected(db, uuid.uuid4()) == "claude"
    response = await client.put("/v1/ai", json={**choice, "enabled": True})
    assert response.status_code == 200, response.text
    asset = await import_photo(_photo((612, 401)))
    # An old job and its plan limit cannot affect the new program.
    await analysis.analyze(asset.id, "claude")
    await analysis._set_problem(USER, assistants.SignedOut("Signed out"), "claude")
    assert (await client.get("/v1/ai")).json()["problem"] is None
    paused = {(USER, "claude"): asyncio.get_running_loop().time() + 900}
    assert await analysis.analyze_waiting(paused)
    opinion = (await client.get(f"/v1/ai/photos/{asset.id}")).json()
    assert opinion["judge"] == "Codex (photo-model)"
    project = str(import_photo.project_id)
    search = await client.post(
        "/v1/ai/search", json={"question": "bridge", "project_id": project}
    )
    assert search.json()["photos"] == [str(asset.id)], search.text
    path = await _ask(client, "Brighter!", photo_id=str(asset.id), project_id=project)
    last = (await _follow(client, path))[-1]
    assert (last["state"], last["text"]) == ("done", "From Codex."), last
    assert last["steps"] == [
        {"label": "Adjusted 1 photo: exposure 0.5", "state": "done"}
    ]
    assert last["undo"] == "possible"
    assert (await client.post(f"{path}:undo")).json()["undo"] == "done"
    assert not (claude.folder / "call.json").exists()


@pytest.mark.asyncio
@pytest.mark.parametrize("phase,status", [("commentary", 0), ("final_answer", 1)])
async def test_interrupted_codex_does_not_report_success(
    phase: str,
    status: int,
    claude: Any,  # noqa: F811
    tmp_path: Path,
    test_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    script = tmp_path / "codex"
    item = {"type": "agent_message", "phase": phase, "text": "One moment."}
    event = json.dumps({"type": "item.completed", "item": item})
    script.write_text(
        f"#!{sys.executable}\nimport sys\nsys.stdin.read()\n"
        f"print({event!r})\nsys.exit({status})\n"
    )
    script.chmod(0o755)
    monkeypatch.setattr(test_settings, "codex_path", str(script))
    attempts = []

    async def before() -> None:
        attempts.append(True)

    answer = assistants.work(
        USER,
        instructions="Use Arciva.",
        text="Brighter!",
        tools_url="http://127.0.0.1/mcp",
        key="test",
        before=before,
        program="codex",
    )
    assert await anext(answer) == item["text"]
    with pytest.raises(ValueError, match="ended without an answer"):
        await anext(answer)
    assert len(attempts) == 1
