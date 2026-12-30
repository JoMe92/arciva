import asyncio
import json
import os
import sys
import time
import uuid
from datetime import datetime

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import delete

from backend.app import models, schemas
from backend.app.services import agent, agent_tools, assistants, photo_analysis

from test_image_pipeline import add_photo  # noqa: F401
from test_turning import _photo

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")

# Does what the test wrote down, like Claude Code would, and notes how it was called.
PROGRAM = """#!{python}
import asyncio, json, os, pathlib, sys, time
here = pathlib.Path({folder!r})
if sys.argv[1:] == ["auth", "status"]:
    print(json.dumps({{"loggedIn": not (here / "signed-out").exists()}}))
    sys.exit()
asked = sys.stdin.read()
failures = here / "failures"
if failures.exists() and (left := int(failures.read_text())):
    failures.write_text(str(left - 1))
    sys.exit("disturbed")
config = json.loads(pathlib.Path(sys.argv[sys.argv.index("--mcp-config") + 1]).read_text())
tools = config["mcpServers"]["arciva"]
note = {{"argv": sys.argv, "env": dict(os.environ), "asked": asked, "tools": tools}}
(here / "call.json").write_text(json.dumps(note))

def say(**message):
    print(json.dumps(message), flush=True)

def write(text):
    start = {{"type": "content_block_start", "content_block": {{"type": "text"}}}}
    say(type="stream_event", event=start)
    for word in text.split(" "):
        delta = {{"type": "text_delta", "text": word + " "}}
        say(type="stream_event", event={{"type": "content_block_delta", "delta": delta}})

async def main():
    calls = json.loads((here / "plan.json").read_text())
    if not calls:
        # Loading the client takes longer than most tests.
        return write("All done.")
    from mcp import Client
    from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client
    key = os.environ["ARCIVA_AGENT_KEY"]
    headers = {{n: v.replace("${{ARCIVA_AGENT_KEY}}", key) for n, v in tools["headers"].items()}}
    http = create_mcp_http_client(headers=headers)
    async with Client(streamable_http_client(tools["url"], http_client=http)) as client:
        for name, arguments in calls:
            if name == "wait":
                time.sleep(60)
            write("One moment.")
            await client.call_tool(name, arguments)
    write("All done.")

result = json.loads((here / "result.json").read_text())
if before := result.pop("before", None):
    say(**before)
if not result.get("is_error"):
    asyncio.run(main())
say(type="result", **result)
"""


@pytest_asyncio.fixture
async def program(tmp_path, app, test_settings, TestSessionLocal, monkeypatch):
    if sys.platform == "win32":
        pytest.skip("Windows does not run the script that stands in for the program")
    script = tmp_path / "claude"
    script.write_text(PROGRAM.format(python=sys.executable, folder=str(tmp_path)))
    script.chmod(0o755)
    monkeypatch.setattr(test_settings, "claude_path", str(script))
    monkeypatch.setattr(assistants, "get_settings", lambda: test_settings)

    async def switch(on):
        async with TestSessionLocal() as db:
            settings = photo_analysis.AnalysisSettings(enabled=on)
            await photo_analysis.save_settings(db, USER, settings)
            await db.execute(delete(models.AgentTurn))
            await db.execute(delete(models.AgentChat))
            await db.commit()

    await switch(True)

    class Program:
        folder = tmp_path
        switch_ai = staticmethod(switch)

        @staticmethod
        def plan(*calls, **result):
            (tmp_path / "plan.json").write_text(json.dumps(calls))
            result = {"result": "All done.", **result}
            (tmp_path / "result.json").write_text(json.dumps(result))

        @staticmethod
        def fail(times):
            (tmp_path / "failures").write_text(str(times))

        @staticmethod
        def call():
            return json.loads((tmp_path / "call.json").read_text())

    Program.plan()
    yield Program
    for turn in list(agent._running.values()):
        turn.stop()
        # As in test_agent_orders.
        await asyncio.wait([turn.task])
    await switch(False)


async def _ask(client, text, **context):
    body = {"text": text, "context": context}
    response = await client.post("/v1/agent/turns", json=body)
    assert response.status_code == 202, response.text
    return f"/v1/agent/turns/{response.json()['id']}"


async def _follow(client, path):
    response = await client.get(f"{path}/events")
    lines = [line for line in response.text.splitlines() if line.startswith("data: ")]
    return [json.loads(line[6:]) for line in lines]


@pytest.mark.asyncio
async def test_operates_arciva_and_takes_it_back(
    client, program, add_photo  # noqa: F811
):
    photo = str((await add_photo(_photo((901, 500)))).id)
    project = str(add_photo.project_id)
    program.plan(["adjust_photos", {"photos": ["open"], "exposure": 0.5}])
    path = await _ask(client, "Brighter!", project_id=project, photo_id=photo)
    answers = await _follow(client, path)
    assert answers[0]["state"] == "working"
    last = answers[-1]
    assert (last["state"], last["text"]) == ("done", "All done."), last
    assert last["steps"] == [
        {"label": "Adjusted 1 photo: exposure 0.5", "state": "done"}
    ]
    assert last["photos"] == [{"id": photo, "project_id": project}]
    assert last["undo"] == "possible"

    async def edits():
        detail = await client.get(f"/v1/assets/{photo}?project_id={project}")
        return (detail.json()["metadata_state"]["edits"] or {}).get("quick_fix")

    assert (await edits())["exposure"]["exposure"] == 0.5
    taken = (await client.post(f"{path}:undo")).json()
    assert (taken["undo"], taken["kept"]) == ("done", 0)
    assert not await edits()
    assert (await client.post(f"{path}:undo")).status_code == 409

    # The next request knows about it.
    program.plan(result="**All** done.")
    last = (await _follow(client, await _ask(client, "And now?")))[-1]
    assert last["text"] == "All done."
    asked = program.call()["asked"]
    assert "User: Brighter!" in asked and "1 photo shown: 1" in asked
    assert "The user took these changes back." in asked
    turns = (await client.get("/v1/agent/turns")).json()["turns"]
    assert [turn["request"] for turn in turns] == ["Brighter!", "And now?"]
    chat = turns[0]["chat_id"]
    assert (await client.delete(f"/v1/agent/chats/{chat}")).status_code == 204
    assert (await client.get("/v1/agent/turns")).json()["turns"] == []


@pytest.mark.asyncio
async def test_knows_the_open_dialog_and_its_message(client, program):
    context = {
        "dialog": "Settings",
        "part": "Sharing",
        "failure": "Fly.io does not accept this token.",
    }
    await _follow(client, await _ask(client, "What now?", **context))
    asked = program.call()["asked"]
    assert "The dialog 'Settings' is open over it, at the part 'Sharing'." in asked
    assert "It shows this message: 'Fly.io does not accept this token.'" in asked
    body = {"text": "What now?", "context": {"dialog": "x" * 201}}
    refused = await client.post("/v1/agent/turns", json=body)
    assert refused.status_code == 422


def test_leaves_commands_as_they_are():
    said = "**Run** this:\n```\nls **/*.jpg\n```\n**Then** go on."
    shown = "Run this:\n```\nls **/*.jpg\n```\nThen go on."
    assert agent._plain(said) == shown
    # The command is still being written.
    assert agent._plain("**Run**\n```\nls **/") == "Run\n```\nls **/"


@pytest.mark.asyncio
async def test_the_program_has_only_the_tools(client, program, monkeypatch):
    monkeypatch.setenv("AI_SERVICE_KEY", "secret-of-the-server")
    await _follow(client, await _ask(client, "Hello"))
    call = program.call()
    argv = call["argv"]
    assert argv[argv.index("--tools") + 1] == ""
    assert argv[argv.index("--allowedTools") + 1] == "mcp__arciva__*"
    assert "--strict-mcp-config" in argv and "Hello" not in " ".join(argv)
    # The system adds these to every program, the last one on macOS.
    added = ("LC_CTYPE", "PWD", "__CF_USER_TEXT_ENCODING")
    ours = {name for name in call["env"] if name not in added}
    assert ours <= {
        "PATH",
        "HOME",
        "LANG",
        "CLAUDE_CONFIG_DIR",
        "ARCIVA_AGENT_KEY",
    } | set(assistants.CHAT_ENVIRONMENT)
    # The key is in no list of processes and no file, and the address is gone.
    key = call["env"]["ARCIVA_AGENT_KEY"]
    assert key not in " ".join(argv) and key not in json.dumps(call["tools"])
    url = call["tools"]["url"]
    assert url.startswith("http://127.0.0.1:")
    async with httpx.AsyncClient() as other:
        with pytest.raises(httpx.ConnectError):
            await other.post(url)


@pytest.mark.asyncio
async def test_tools_need_the_key(client, program):
    parts = {"end_steps": lambda self: asyncio.sleep(0), "lists": {}, "user_id": USER}
    turn = type("T", (), parts)()
    async with agent.serve_tools(client, turn) as (url, key):
        async with httpx.AsyncClient() as other:
            assert (await other.post(url)).status_code == 401
            wrong = {"Authorization": f"Bearer {key}x"}
            assert (await other.post(url, headers=wrong)).status_code == 401
            right = {"Authorization": f"Bearer {key}"}
            assert (await other.post(url, headers=right)).status_code != 401


async def _until(condition):
    # The program takes long to start on a busy computer.
    for _ in range(3000):
        if found := condition():
            return found
        await asyncio.sleep(0.02)
    raise AssertionError("this never happened")


@pytest.mark.asyncio
async def test_asks_before_the_trash(client, program, add_photo):  # noqa: F811
    photo = str((await add_photo(_photo((902, 500)))).id)
    program.plan(["move_to_trash", {"photos": "open"}])
    path = await _ask(client, "Throw it away", photo_id=photo)
    [turn] = agent._running.values()
    question = await _until(lambda: turn.answer.question)
    old = {"question_id": "another", "agreed": True}
    assert (await client.post(f"{path}:decide", json=old)).status_code == 409
    no = {"question_id": question.id, "agreed": False}
    assert (await client.post(f"{path}:decide", json=no)).status_code == 204
    last = (await _follow(client, path))[-1]
    assert last["steps"][0]["state"] == "declined"
    assert last["undo"] == "none" and last["question"] is None
    assert (await client.get(f"/v1/assets/{photo}")).status_code == 200


@pytest.mark.alone
@pytest.mark.asyncio
async def test_a_tool_shows_that_it_is_at_work(
    client, program, TestSessionLocal, monkeypatch
):
    """Claude Code gives up a call that says nothing for five minutes. Here, it is a
    second, and the user takes three to answer."""
    from mcp import Client
    from mcp.client.streamable_http import (
        create_mcp_http_client,
        streamable_http_client,
    )

    monkeypatch.setattr(agent_tools, "SIGN_SECONDS", 0.2, raising=False)
    row = models.AgentTurn(
        id=uuid.uuid4(), user_id=USER, request="Work", answer={}, undo=[]
    )
    async with TestSessionLocal() as db:
        db.add(row)
        await db.commit()
    turn = agent.Turn(row, schemas.AgentRequest(text="Work"))
    turn.lists["found-1"] = [str(uuid.uuid4())]
    async with agent.serve_tools(client, turn) as (url, key):
        http = create_mcp_http_client(headers={"Authorization": f"Bearer {key}"})
        async with Client(streamable_http_client(url, http_client=http)) as assistant:
            last_sign = time.monotonic()

            async def sign(*_):
                nonlocal last_sign
                last_sign = time.monotonic()

            call = asyncio.create_task(
                assistant.call_tool(
                    "move_to_trash", {"photos": "found-1"}, progress_callback=sign
                )
            )
            question = await _until(lambda: turn.answer.question)
            asked = time.monotonic()
            while time.monotonic() - asked < 3:
                await asyncio.sleep(0.05)
                assert time.monotonic() - last_sign < 1, "Claude Code would have left"
            assert turn.decide(question.id, False)
            assert "said no" in (await call).content[0].text


@pytest.mark.asyncio
async def test_stops(client, program):
    program.plan(
        ["sort_into_projects", {"projects": [{"project": "Half done", "photos": ""}]}],
        ["wait", {}],
    )
    path = await _ask(client, "Work")
    [turn] = agent._running.values()
    await _until(lambda: turn.answer.undo == "possible")
    second = await client.post("/v1/agent/turns", json={"text": "More"})
    assert second.status_code == 409
    assert (await client.delete(f"/v1/agent/chats/{turn.chat_id}")).status_code == 409
    assert (await client.post(f"{path}:stop")).status_code == 204
    last = (await _follow(client, path))[-1]
    assert (last["state"], last["undo"]) == ("stopped", "possible")
    await _until(lambda: not agent._running)
    assert (await client.post(f"{path}:undo")).json()["kept"] == 0


@pytest.mark.asyncio
async def test_a_request_that_is_sent_again_runs_once(
    client, program, TestSessionLocal
):
    body = {"id": str(uuid.uuid4()), "text": "Work"}

    async def ask():
        response = await client.post("/v1/agent/turns", json=body)
        assert response.status_code == 202, response.text
        return response.json()

    program.plan(["wait", {}])
    assert (await ask())["id"] == body["id"]
    # The answer got lost, and the page asks again while it works and when it is done.
    assert (await ask())["state"] == "working"
    path = f"/v1/agent/turns/{body['id']}"
    assert (await client.post(f"{path}:stop")).status_code == 204
    await _until(lambda: not agent._running)
    assert (await ask())["state"] == "stopped"
    turns = (await client.get("/v1/agent/turns")).json()["turns"]
    assert [turn["id"] for turn in turns] == [body["id"]]

    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        row = models.AgentTurn(user_id=other.id, request="Mine", answer={}, undo=[])
        db.add(row)
        await db.commit()
    refused = await client.post(
        "/v1/agent/turns", json={"id": str(row.id), "text": "Hello"}
    )
    assert refused.status_code == 409 and "Mine" not in refused.text


@pytest.mark.asyncio
async def test_says_why_it_cannot_work(client, program):
    program.plan(is_error=True, api_error_status=429, result="limit")
    last = (await _follow(client, await _ask(client, "Hello")))[-1]
    assert last["state"] == "failed"
    assert last["problem"] == "The usage limit of your Claude Code plan is reached."
    assert last["resets_at"] is None
    reset = int(time.time()) + 3600
    info = {"status": "rejected", "rateLimitType": "five_hour", "resetsAt": reset}
    event = {"type": "rate_limit_event", "rate_limit_info": info}
    program.plan(is_error=True, result="You've hit your limit", before=event)
    path = await _ask(client, "Hello")
    last = (await _follow(client, path))[-1]
    assert last["problem"] == "The 5-hour limit of your Claude Code plan is reached."
    assert datetime.fromisoformat(last["resets_at"]).timestamp() == reset
    # Also after the page was loaded again.
    turns = (await client.get("/v1/agent/turns")).json()["turns"]
    assert turns[-1]["resets_at"] == last["resets_at"]
    await program.switch_ai(False)
    refused = await client.post("/v1/agent/turns", json={"text": "Hello"})
    assert refused.status_code == 409


@pytest.mark.asyncio
async def test_says_that_it_is_signed_out(client, program):
    settings = {"page": "settings", "section": "ai", "project_id": None}
    program.plan(is_error=True, result="Not logged in. Please run /login")
    last = (await _follow(client, await _ask(client, "Hello")))[-1]
    assert last["problem"] == "Please sign in to Claude Code again."
    assert last["open"].items() >= settings.items()
    # Some versions only end, without a reason.
    (program.folder / "signed-out").touch()
    program.fail(times=2)
    last = (await _follow(client, await _ask(client, "Hello")))[-1]
    assert last["problem"] == "The server is signed out of Claude Code."
    assert last["open"]["page"] == "settings"


@pytest.mark.asyncio
async def test_starts_again_if_the_program_did_not(client, program, caplog):
    program.fail(times=1)
    last = (await _follow(client, await _ask(client, "Hello")))[-1]
    assert (last["state"], last["text"]) == ("done", "All done.")
    assert "Claude Code ended without an answer (exit 1)" in caplog.text
    assert "disturbed" not in caplog.text
    program.fail(times=2)
    last = (await _follow(client, await _ask(client, "Hello")))[-1]
    assert last["state"] == "failed"
    assert last["problem"].endswith("Please try again.") and last["open"] is None


@pytest.mark.asyncio
async def test_a_restart_ends_answers(client, program, TestSessionLocal):
    async with TestSessionLocal() as db:
        answer = {"state": "working", "text": "I am"}
        chat = models.AgentChat(user_id=USER, title="Hi")
        db.add(chat)
        await db.flush()
        turn = {"user_id": USER, "chat_id": chat.id, "request": "Hi", "undo": []}
        db.add(models.AgentTurn(answer=answer, **turn))
        await db.commit()
    [turn] = (await client.get("/v1/agent/turns")).json()["turns"]
    assert (turn["state"], turn["text"]) == ("stopped", "I am")


@pytest.mark.asyncio
async def test_other_accounts_cannot_see_it(client, program, TestSessionLocal):
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        row = models.AgentTurn(user_id=other.id, request="Hi", answer={}, undo=[])
        db.add(row)
        await db.commit()
    for action in ("undo", "stop"):
        path = f"/v1/agent/turns/{row.id}:{action}"
        assert (await client.post(path)).status_code == 404
    assert (await client.get(f"/v1/agent/turns/{row.id}/events")).status_code == 404


def test_reads_codex():
    item = {"type": "agent_message", "text": "Done."}
    message = {"type": "item.completed", "item": item}
    assert assistants._codex_text(message, "") == "Done."
    with pytest.raises(assistants.SignedOut):
        error = {"message": "401 Unauthorized"}
        assistants._codex_text({"type": "turn.failed", "error": error}, "")
    assert "ARCIVA_AGENT_KEY" not in os.environ
