"""The program of an account is used all the way to the command line."""

import asyncio
import json
import sys
import uuid
from pathlib import Path

import pytest
from httpx import AsyncClient

from backend.app.services import assistants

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
    claude,  # noqa: F811
    analysis,  # noqa: F811
    import_photo,  # noqa: F811
    tmp_path: Path,
    test_settings,
    monkeypatch: pytest.MonkeyPatch,
    TestSessionLocal,
) -> None:
    script = tmp_path / "codex"
    home = assistants.config_dir(USER, "codex")
    script.write_text(
        f"""#!{sys.executable}
import json, os, pathlib, sys
assert os.environ["CODEX_HOME"] == {str(home)!r}
assert "OPENAI_API_KEY" not in os.environ
if sys.argv[1:] == ["login", "status"]:
    sys.exit()
assert sys.argv[1] == "exec" and sys.stdin.read()
assert 'web_search="disabled"' in sys.argv
assert "goals" in sys.argv and "shell_tool" in sys.argv
assert sys.argv[sys.argv.index("--model") + 1] == "photo-model"
if "--image" in sys.argv:
    assert pathlib.Path("photo.jpg").read_bytes()
    text = {json.dumps(ANSWER)!r}
else:
    assert os.environ["ARCIVA_AGENT_KEY"]
    assert any(arg.startswith("mcp_servers.arciva.url=") for arg in sys.argv)
    text = "From Codex."
print(json.dumps({{"type": "item.completed",
    "item": {{"type": "agent_message", "text": text}}}}))
"""
    )
    script.chmod(0o755)
    monkeypatch.setenv("OPENAI_API_KEY", "of-another-account")
    monkeypatch.setattr(test_settings, "codex_path", str(script))
    monkeypatch.setattr(test_settings, "codex_model", "photo-model")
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
    last = (await _follow(client, await _ask(client, "Are you there?")))[-1]
    assert (last["state"], last["text"]) == ("done", "From Codex."), last
    assert not (claude.folder / "call.json").exists()
