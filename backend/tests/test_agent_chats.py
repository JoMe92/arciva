"""Several chats with the assistant: each with its own memory, name, project and end."""

import os
import time
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import delete, select

from backend.app import models, schema_utils
from backend.app.services import agent, agent_chats, agent_pictures

from test_agent import USER, _follow, program  # noqa: F401
from test_agent_orders import _until
from test_image_pipeline import add_photo  # noqa: F401
from test_turning import _photo


async def _ask(client, text, chat=None, **context):
    body = {"text": text, "context": context, "chat_id": chat}
    response = await client.post("/v1/agent/turns", json=body)
    assert response.status_code == 202, response.text
    turn = response.json()
    await _follow(client, f"/v1/agent/turns/{turn['id']}")
    return turn


async def _chats(client):
    return (await client.get("/v1/agent/chats")).json()["chats"]


async def _requests(client, chat):
    turns = (await client.get(f"/v1/agent/chats/{chat}/turns")).json()["turns"]
    return [turn["request"] for turn in turns]


@pytest_asyncio.fixture(autouse=True)
async def no_chats_of_other_tests(TestSessionLocal):
    yield
    async with TestSessionLocal() as db:
        await db.execute(delete(models.AgentTurn))
        await db.execute(delete(models.AgentChat))
        await db.commit()


async def _of_another_account(sessions):
    """A chat with a request that the user of the tests must never reach."""
    async with sessions() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        project = models.Project(user_id=other.id, title="Theirs")
        chat = models.AgentChat(user_id=other.id, title="Secret")
        db.add_all([project, chat])
        await db.flush()
        turn = models.AgentTurn(
            user_id=other.id, chat_id=chat.id, request="Hi", answer={}, undo=[]
        )
        db.add(turn)
        await db.commit()
        return other, chat, project


def test_a_title_is_the_beginning_of_the_request():
    assert agent_chats.title_of("  Make it\n brighter ") == "Make it brighter"
    long = "Sort all photos without a project into projects by subject and by year"
    title = agent_chats.title_of(long)
    assert title == "Sort all photos without a project into projects by subject…"
    assert len(agent_chats.title_of("x" * 500)) == agent_chats.TITLE_LENGTH
    assert agent_chats.title_of(" ") == "Chat"


@pytest.mark.asyncio
async def test_a_new_chat_keeps_the_old_one_and_knows_nothing_of_it(
    client, program  # noqa: F811
):
    first, second = str(uuid.uuid4()), str(uuid.uuid4())
    turn = await _ask(client, "Brighter, please", first)
    assert turn["chat_id"] == first
    await _ask(client, "Which lens for portraits?", second)
    asked = program.call()["asked"]
    assert "Earlier in this chat" not in asked and "Brighter" not in asked

    chats = await _chats(client)
    assert [chat["id"] for chat in chats] == [second, first]
    assert [chat["title"] for chat in chats] == [
        "Which lens for portraits?",
        "Brighter, please",
    ]
    assert not any(chat["archived"] or chat["project_id"] for chat in chats)

    # The first one goes on where it was, and is the last used one again.
    await _ask(client, "And a bit warmer", first)
    asked = program.call()["asked"]
    assert "User: Brighter, please" in asked and "lens" not in asked
    assert await _requests(client, first) == ["Brighter, please", "And a bit warmer"]
    assert await _requests(client, second) == ["Which lens for portraits?"]
    chats = await _chats(client)
    assert [chat["id"] for chat in chats] == [first, second]
    assert chats[0]["title"] == "Brighter, please"
    assert chats[0]["updated_at"] > chats[1]["updated_at"]


@pytest.mark.asyncio
async def test_a_page_that_knows_one_chat_gets_the_last_one(
    client, program  # noqa: F811
):
    """Such as the page of an earlier version that a browser has kept."""
    assert (await client.get("/v1/agent/turns")).json()["turns"] == []
    turn = await _ask(client, "Hello")
    await _ask(client, "And again")
    [chat] = await _chats(client)
    assert chat["id"] == turn["chat_id"] and chat["title"] == "Hello"
    turns = (await client.get("/v1/agent/turns")).json()
    assert [turn["request"] for turn in turns["turns"]] == ["Hello", "And again"]
    assert turns["earlier"] == 0
    # Nothing deletes all chats at once any more.
    assert (await client.delete("/v1/agent/turns")).status_code == 405
    assert len(await _chats(client)) == 1


@pytest.mark.asyncio
async def test_shows_the_newest_requests_of_a_long_chat(
    client, program, monkeypatch  # noqa: F811
):
    monkeypatch.setattr(agent, "SHOWN_TURNS", 2)
    chat = str(uuid.uuid4())
    for text in ("One", "Two", "Three"):
        await _ask(client, text, chat)
    shown = (await client.get(f"/v1/agent/chats/{chat}/turns")).json()
    assert [turn["request"] for turn in shown["turns"]] == ["Two", "Three"]
    assert shown["earlier"] == 1


@pytest.mark.asyncio
async def test_renames_a_chat(client, program):  # noqa: F811
    chat = (await _ask(client, "Hello"))["chat_id"]
    path = f"/v1/agent/chats/{chat}"
    renamed = await client.patch(path, json={"title": "  Trip to\n Rome "})
    assert renamed.json()["title"] == "Trip to Rome"
    # The next request does not name it again.
    await _ask(client, "Something else", chat)
    assert (await _chats(client))[0]["title"] == "Trip to Rome"
    for title in ("", "   ", "x" * 121):
        assert (await client.patch(path, json={"title": title})).status_code == 422
    assert (await _chats(client))[0]["title"] == "Trip to Rome"


@pytest.mark.asyncio
async def test_a_chat_belongs_to_the_project_it_began_in(
    client, program, add_photo, TestSessionLocal  # noqa: F811
):
    project = str(add_photo.project_id)
    chat = (await _ask(client, "Sort these", project_id=project))["chat_id"]
    [shown] = await _chats(client)
    assert (shown["project_id"], shown["project_title"]) == (project, "Pipeline")
    # A request from another page stays in its chat, and the chat in its project.
    await _ask(client, "And now?", chat)
    assert (await _chats(client))[0]["project_id"] == project

    path = f"/v1/agent/chats/{chat}"
    out = (await client.patch(path, json={"project_id": None})).json()
    assert (out["project_id"], out["project_title"]) == (None, None)
    other = (await client.post("/v1/projects", json={"title": "Rome"})).json()["id"]
    moved = (await client.patch(path, json={"project_id": other})).json()
    assert (moved["project_id"], moved["project_title"]) == (other, "Rome")
    # A new name alone leaves it there.
    assert (await client.patch(path, json={"title": "Kept"})).json()[
        "project_id"
    ] == other

    _, _, theirs = await _of_another_account(TestSessionLocal)
    refused = await client.patch(path, json={"project_id": str(theirs.id)})
    assert refused.status_code == 404
    # A chat cannot begin in the project of somebody else either.
    begun = await _ask(client, "Hi", str(uuid.uuid4()), project_id=str(theirs.id))
    chats = {chat["id"]: chat for chat in await _chats(client)}
    assert chats[begun["chat_id"]]["project_id"] is None
    assert chats[chat]["project_id"] == other

    # Without its project, the chat stays.
    body = {"confirm_title": "Rome", "delete_assets": False}
    gone = await client.request("DELETE", f"/v1/projects/{other}", json=body)
    assert gone.status_code == 204, gone.text
    chats = {chat["id"]: chat for chat in await _chats(client)}
    assert (chats[chat]["project_id"], chats[chat]["title"]) == (None, "Kept")
    assert await _requests(client, chat) == ["Sort these", "And now?"]


@pytest.mark.asyncio
async def test_a_chat_in_the_archive_can_be_read_and_brought_back(
    client, program  # noqa: F811
):
    chat = (await _ask(client, "Hello"))["chat_id"]
    path = f"/v1/agent/chats/{chat}"
    assert (await client.patch(path, json={"archived": True})).json()["archived"]
    assert (await _chats(client))[0]["archived"] is True
    assert await _requests(client, chat) == ["Hello"]

    refused = await client.post("/v1/agent/turns", json={"text": "Go", "chat_id": chat})
    assert refused.status_code == 409 and "archive" in refused.json()["detail"]
    # A page that names no chat does not write into the archive.
    other = (await _ask(client, "Somewhere else"))["chat_id"]
    assert other != chat
    assert await _requests(client, chat) == ["Hello"]

    back = await client.patch(path, json={"archived": False})
    assert back.json()["archived"] is False
    await _ask(client, "Go on", chat)
    assert await _requests(client, chat) == ["Hello", "Go on"]


@pytest.mark.asyncio
async def test_deletes_one_chat_and_keeps_what_it_changed(
    client, program, add_photo, monkeypatch  # noqa: F811
):
    monkeypatch.setattr(agent_pictures, "_small_jpeg", lambda data: data)
    photo = str((await add_photo(_photo((901, 500)))).id)
    project = str(add_photo.project_id)
    kept = (await _ask(client, "Stay", str(uuid.uuid4())))["chat_id"]

    chat = str(uuid.uuid4())
    sent = await client.post(f"/v1/agent/pictures?chat_id={chat}", content=b"picture")
    picture = sent.json()["id"]
    # A picture of an earlier version, which is beside the folders of the chats.
    old = (await client.post("/v1/agent/pictures", content=b"old")).json()["id"]
    program.plan(["adjust_photos", {"photos": ["open"], "exposure": 0.5}])
    body = {
        "text": "Brighter",
        "chat_id": chat,
        "context": {"project_id": project, "photo_id": photo},
        "pictures": [picture, old],
    }
    turn = (await client.post("/v1/agent/turns", json=body)).json()
    last = (await _follow(client, f"/v1/agent/turns/{turn['id']}"))[-1]
    assert (last["undo"], last["pictures"]) == ("possible", [picture, old])
    for name in (picture, old):
        assert (await client.get(f"/v1/agent/pictures/{name}")).status_code == 200

    assert (await client.delete(f"/v1/agent/chats/{chat}")).status_code == 204
    assert [shown["id"] for shown in await _chats(client)] == [kept]
    assert (await client.get(f"/v1/agent/chats/{chat}/turns")).status_code == 404
    for name in (picture, old):
        assert (await client.get(f"/v1/agent/pictures/{name}")).status_code == 404
    assert not (agent_pictures._folder(USER) / chat).exists()
    assert (await client.delete(f"/v1/agent/chats/{chat}")).status_code == 404
    # The change stays, and nothing takes it back any more.
    detail = (await client.get(f"/v1/assets/{photo}?project_id={project}")).json()
    edits = detail["metadata_state"]["edits"]["quick_fix"]
    assert edits["exposure"]["exposure"] == 0.5
    undo = await client.post(f"/v1/agent/turns/{turn['id']}:undo")
    assert undo.status_code == 404
    assert await _requests(client, kept) == ["Stay"]


@pytest.mark.asyncio
async def test_works_on_one_request_and_says_in_which_chat(
    client, program  # noqa: F811
):
    first, second = str(uuid.uuid4()), str(uuid.uuid4())
    program.plan(["wait", {}])
    body = {"text": "Work", "chat_id": first}
    turn = (await client.post("/v1/agent/turns", json=body)).json()
    working = (await client.get("/v1/agent/chats")).json()["working"]
    assert working == {"chat_id": first, "turn_id": turn["id"]}

    elsewhere = {"text": "More", "chat_id": second}
    refused = await client.post("/v1/agent/turns", json=elsewhere)
    assert refused.status_code == 409
    assert refused.json()["detail"] == "The assistant is still working in another chat."
    here = await client.post("/v1/agent/turns", json={"text": "More", "chat_id": first})
    assert "on your last request" in here.json()["detail"]
    # Nothing begins a chat that could not ask.
    assert [chat["id"] for chat in await _chats(client)] == [first]
    assert (await client.delete(f"/v1/agent/chats/{first}")).status_code == 409

    assert (await client.post(f"/v1/agent/turns/{turn['id']}:stop")).status_code == 204
    await _until(lambda: not agent._running)
    assert (await client.get("/v1/agent/chats")).json()["working"] is None
    program.plan()
    await _ask(client, "More", second)


@pytest.mark.asyncio
async def test_other_accounts_have_their_own_chats(
    client, program, TestSessionLocal  # noqa: F811
):
    other, theirs, _ = await _of_another_account(TestSessionLocal)
    own = (await _ask(client, "Mine"))["chat_id"]
    assert [chat["id"] for chat in await _chats(client)] == [own]

    path = f"/v1/agent/chats/{theirs.id}"
    assert (await client.get(f"{path}/turns")).status_code == 404
    for change in ({"title": "Taken"}, {"archived": True}, {"project_id": None}):
        assert (await client.patch(path, json=change)).status_code == 404
    assert (await client.delete(path)).status_code == 404
    body = {"text": "Let me in", "chat_id": str(theirs.id)}
    refused = await client.post("/v1/agent/turns", json=body)
    assert refused.status_code == 409 and "Secret" not in refused.text

    # Not even a picture under the name of their chat lands with them.
    sent = await client.post(f"/v1/agent/pictures?chat_id={theirs.id}", content=b"x")
    assert sent.status_code in (201, 422)
    assert not agent_pictures._folder(other.id).exists()
    folder = agent_pictures._folder(other.id) / str(theirs.id)
    folder.mkdir(parents=True)
    picture = uuid.uuid4()
    (folder / f"{picture}.jpg").write_bytes(b"theirs")
    assert (await client.get(f"/v1/agent/pictures/{picture}")).status_code == 404
    body = {"text": "Like this", "pictures": [str(picture)]}
    assert (await client.post("/v1/agent/turns", json=body)).status_code == 404

    async with TestSessionLocal() as db:
        chat = await db.get(models.AgentChat, theirs.id)
        assert (chat.title, chat.archived_at) == ("Secret", None)
        turns = select(models.AgentTurn).where(models.AgentTurn.chat_id == theirs.id)
        assert [turn.request for turn in await db.scalars(turns)] == ["Hi"]


@pytest.mark.asyncio
async def test_requests_of_earlier_versions_become_a_chat(
    client, program, test_engine, TestSessionLocal  # noqa: F811
):
    other, _, _ = await _of_another_account(TestSessionLocal)
    async with TestSessionLocal() as db:
        for user, text in ((USER, "Brighter"), (USER, "Warmer"), (other.id, "Theirs")):
            answer = {"state": "done", "text": f"Did {text}"}
            db.add(models.AgentTurn(user_id=user, request=text, answer=answer, undo=[]))
            await db.flush()
        await db.commit()
    assert await _chats(client) == []

    async with test_engine.begin() as conn:
        await conn.run_sync(schema_utils._give_requests_a_chat)
        # Every start does this. Nothing is left for the second one.
        await conn.run_sync(schema_utils._give_requests_a_chat)

    [chat] = await _chats(client)
    assert chat["title"] == "Brighter"
    turns = (await client.get(f"/v1/agent/chats/{chat['id']}/turns")).json()["turns"]
    assert [(turn["request"], turn["text"]) for turn in turns] == [
        ("Brighter", "Did Brighter"),
        ("Warmer", "Did Warmer"),
    ]
    assert chat["updated_at"] == turns[-1]["created_at"]
    # The next request goes on in it, also from a page that names no chat.
    await _ask(client, "And now?")
    assert "User: Warmer" in program.call()["asked"]
    assert len(await _chats(client)) == 1
    async with TestSessionLocal() as db:
        chats = select(models.AgentChat).where(models.AgentChat.user_id == other.id)
        assert sorted(c.title for c in await db.scalars(chats)) == ["Secret", "Theirs"]


def test_pictures_of_a_chat_that_never_began_go(monkeypatch):
    monkeypatch.setattr(agent_pictures, "_small_jpeg", lambda data: data)
    begun, never = uuid.uuid4(), uuid.uuid4()
    pictures = [agent_pictures.save(USER, b"x", chat) for chat in (begun, never)]
    old = agent_pictures.save(USER, b"x")
    long_ago = time.time() - agent_pictures.UNSENT_SECONDS - 60
    for chat in (begun, never):
        os.utime(agent_pictures._folder(USER) / str(chat), (long_ago, long_ago))
    agent_pictures.forget_unsent(USER, [begun])
    found = [agent_pictures.find(USER, picture) for picture in (*pictures, old)]
    assert [bool(path) for path in found] == [True, False, True]
    # A new one may still wait for its first request.
    fresh = agent_pictures.save(USER, b"x", never)
    agent_pictures.forget_unsent(USER, [begun])
    assert agent_pictures.find(USER, fresh)
    agent_pictures.forget(USER)
