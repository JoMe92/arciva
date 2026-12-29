"""Codex owns the device login, and only the requesting account can use it."""

import asyncio
import sys
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
import pytest_asyncio
from httpx import AsyncClient

from backend.app.services import assistants, codex_login

from test_creations import as_other_user  # noqa: F401
from test_photo_analysis import USER, claude  # noqa: F401

LOGIN = "/v1/ai/codex/sign-in"
ACCOUNT = {"account": str(USER)}

# The CLI stores the sign-in itself. Use stdin as a gate, without a clock or a network.
_PROGRAM = r"""
import json, os, pathlib, sys
home = pathlib.Path(os.environ["CODEX_HOME"])
assert home == pathlib.Path.cwd()
assert "OPENAI_API_KEY" not in os.environ
if sys.argv[1:] == ["login", "status"]:
    sys.exit(0 if (home / "ready").exists() else 1)
assert sys.argv[1:] == ["app-server"]
def read():
    return json.loads(sys.stdin.readline())
def say(**data):
    print(json.dumps(data), flush=True)
request = read()
assert request["method"] == "initialize"
say(id=request["id"], result={})
assert read()["method"] == "initialized"
request = read()
assert request["method"] == "account/login/start"
assert request["params"] == {"type": "chatgptDeviceCode"}
say(method="configWarning", params={"message": "private diagnostic"})
result = dict(type="chatgptDeviceCode", loginId="private-id", userCode="ABCD-12345",
              verificationUrl="https://auth.openai.com/codex/device")
if (home / "invalid").exists():
    result["verificationUrl"] += ".example.org"
say(id=request["id"], result=result)
say(method="account/login/completed", params={"loginId":"other"})
if sys.stdin.readline().strip() == "finish":
    (home / "ready").touch()
    params = {"loginId": "private-id", "success": True}
    say(method="account/login/completed", params=params)
    sys.stdin.read()
"""


@pytest_asyncio.fixture
async def codex(
    claude: Any,  # noqa: F811
    tmp_path: Path,
    test_settings: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncIterator[list[asyncio.subprocess.Process]]:
    monkeypatch.setattr(test_settings, "ai_config_root", str(tmp_path / "ai"))
    script = tmp_path / "codex"
    script.write_text(f"#!{sys.executable}\n" + _PROGRAM)
    script.chmod(0o755)
    monkeypatch.setattr(test_settings, "codex_path", str(script))
    monkeypatch.setenv("OPENAI_API_KEY", "not-for-codex")
    started = assistants._start
    programs = []

    async def record(
        user_id: UUID, arguments: list[str], *args: Any, **kwargs: Any
    ) -> asyncio.subprocess.Process:
        process = await started(user_id, arguments, *args, **kwargs)
        if arguments == ["app-server"]:
            programs.append(process)
        return process

    monkeypatch.setattr(assistants, "_start", record)
    try:
        yield programs
    finally:
        await codex_login.close()
        assert all(p.returncode is not None for p in programs)


@pytest.mark.asyncio
async def test_device_login_does_not_activate_ai(
    client: AsyncClient, codex: list[asyncio.subprocess.Process]
) -> None:
    choice = {**ACCOUNT, "program": "codex"}
    assert (await client.put("/v1/ai/program", json=choice)).status_code == 200
    response = await client.post(LOGIN, json=ACCOUNT)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    attempt = response.json()["id"]
    assert response.json() == {"id": attempt, "code": "ABCD-12345"}
    path = f"{LOGIN}/{attempt}"
    assert (await client.get(path)).json() is True
    assert (await client.post(LOGIN, json=ACCOUNT)).json() == response.json()
    assert len(codex) == 1
    assert (
        await client.put("/v1/ai", json={**choice, "enabled": True})
    ).status_code == 409
    task = codex_login._logins[USER].task
    assert codex[0].stdin
    codex[0].stdin.write(b"finish\n")
    await asyncio.wait_for(task, timeout=10)
    assert (await client.get(path)).json() is False
    state = await client.get("/v1/ai")
    assert state.json()["signed_in"] and not state.json()["enabled"]
    assert "ABCD-" not in state.text
    assert (await client.post(LOGIN, json=ACCOUNT)).status_code == 409
    assert len(codex) == 1


@pytest.mark.asyncio
async def test_private_and_cancellable(
    client: AsyncClient,
    codex: list[asyncio.subprocess.Process],
    as_other_user: Any,  # noqa: F811
) -> None:
    attempt = (await client.post(LOGIN, json=ACCOUNT)).json()["id"]
    path = f"{LOGIN}/{attempt}"
    assert (await client.delete(path)).status_code == 204
    assert codex[0].returncode is not None
    new = (await client.post(LOGIN, json=ACCOUNT)).json()["id"]
    assert new != attempt
    assert (await client.delete(path)).status_code == 204
    assert (await client.get(f"{LOGIN}/{new}")).json() is True
    other = as_other_user()
    assert (await client.post(LOGIN, json=ACCOUNT)).status_code == 409
    assert (await client.get(f"{LOGIN}/{new}")).json() is False
    assert (await client.delete(f"{LOGIN}/{new}")).status_code == 204
    assert codex_login.pending(USER, UUID(new))
    assert (await client.post(LOGIN, json={"account": str(other)})).status_code == 200
    assert len(codex) == 3
    assert assistants.config_dir(other, "codex").exists()


@pytest.mark.asyncio
async def test_rejects_unexpected_page(
    client: AsyncClient, codex: list[asyncio.subprocess.Process]
) -> None:
    home = assistants.config_dir(USER, "codex")
    home.mkdir(parents=True, exist_ok=True)
    (home / "invalid").touch()
    response = await client.post(LOGIN, json=ACCOUNT)
    assert response.status_code == 502
    assert "private" not in response.text and "ABCD-" not in response.text
    assert codex[0].returncode is not None
    assert USER not in codex_login._logins


@pytest.mark.asyncio
async def test_device_code_expires(
    client: AsyncClient,
    codex: list[asyncio.subprocess.Process],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(codex_login, "_LOGIN_SECONDS", 0)
    response = await client.post(LOGIN, json=ACCOUNT)
    assert response.status_code == 200
    if login := codex_login._logins.get(USER):
        await asyncio.wait_for(login.task, timeout=10)
    assert codex[0].returncode is not None
    assert (await client.get(f"{LOGIN}/{response.json()['id']}")).json() is False
