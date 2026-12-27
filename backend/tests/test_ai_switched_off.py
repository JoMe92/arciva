"""Whoever switches the AI functions off has nothing sent any more, also by what runs."""

import asyncio
import uuid

import pytest
import pytest_asyncio

from backend.app import models
from backend.app.services import (
    agent,
    assistants,
    photo_analysis,
    photo_search,
    photo_vectors,
    search_answers,
    text_service,
)
from backend.app.services.derivatives import create_missing_derivatives
from backend.app.storage import PosixStorage

from test_agent import _ask, _follow, _until, program  # noqa: F401
from test_agent_tools import chat  # noqa: F401
from test_creations import as_other_user  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401
from test_photo_analysis import (  # noqa: F401
    USER,
    _analyzed,
    analysis,
    claude,
    switched_on,
    text_answers,
)
from test_turning import _photo


@pytest_asyncio.fixture
async def switch(TestSessionLocal, app):
    """Only stores it, as another process would."""
    accounts = set()

    async def store(user_id, on):
        accounts.add(user_id)
        async with TestSessionLocal() as db:
            settings = photo_analysis.AnalysisSettings(enabled=on)
            await photo_analysis.save_settings(db, user_id, settings)
            if not on:
                await photo_analysis.forget_waiting(db, user_id)
            await db.commit()

    yield store
    for user_id in list(accounts):
        await store(user_id, False)


@pytest_asyncio.fixture
async def neighbour(TestSessionLocal, switch):
    """A second account that leaves the AI functions on."""
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4().hex}@example.com", password_hash="x")
        db.add(other)
        await db.commit()
    await switch(other.id, True)
    return other.id


async def _give_to(db, asset, user_id):
    row = await db.get(models.Asset, asset.id, populate_existing=True)
    row.user_id = user_id
    await db.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize("seen_before", [False, True])
@pytest.mark.parametrize("again", [False, True])
async def test_photo_that_was_being_prepared_is_not_sent(
    client,
    add_photo,  # noqa: F811
    analysis,  # noqa: F811
    db_session,
    switch,
    neighbour,
    monkeypatch,
    seen_before,
    again,
):
    """The last thing before the photo is sent is to read its file."""
    mine, theirs = [await add_photo(_photo((830 + n, 300))) for n in range(2)]
    for photo in (mine, theirs):
        await create_missing_derivatives(
            db_session,
            await db_session.get(models.Asset, photo.id),
            PosixStorage.from_env(),
        )
    await _give_to(db_session, theirs, neighbour)
    await switch(USER, True)
    if seen_before:
        await _analyzed(db_session, mine.id, 50, "From before.")
        row = await db_session.get(models.PhotoAnalysis, mine.id)
        row.finished_at = row.queued_at
        row.status = models.AnalysisStatus.WAITING
    else:
        db_session.add(models.PhotoAnalysis(asset_id=mine.id, user_id=USER))
    db_session.add(models.PhotoAnalysis(asset_id=theirs.id, user_id=neighbour))
    await db_session.commit()

    read = asyncio.to_thread

    async def read_and_switch(work, *arguments, **more):
        result = await read(work, *arguments, **more)
        if getattr(work, "__name__", "") == "read_bytes":
            await switch(USER, False)
            if again:
                # The photos that waited are forgotten, so this one stays at home.
                await switch(USER, True)
        return result

    sent = []

    async def look_at(_jpeg, *, user_id, **_):
        sent.append(user_id)
        raise ValueError("no answer")

    monkeypatch.setattr(photo_analysis.asyncio, "to_thread", read_and_switch)
    monkeypatch.setattr(photo_analysis, "look_at", look_at)
    await photo_analysis.analyze(mine.id)
    await photo_analysis.analyze(theirs.id)
    assert sent == [neighbour]

    db_session.expire_all()
    left = await db_session.get(models.PhotoAnalysis, mine.id)
    if seen_before:
        assert (left.status, left.attempts) == (models.AnalysisStatus.DONE, 0)
        assert left.description == "From before."
    else:
        assert left is None


@pytest.mark.asyncio
async def test_a_problem_does_not_switch_on_again(
    analysis, switch, db_session, monkeypatch  # noqa: F811
):
    """The worker notes why the photos wait at the moment somebody switches off."""
    await switch(USER, True)
    load = photo_analysis.load_settings

    async def load_and_switch(db, user_id):
        known = await load(db, user_id)
        await db.commit()
        await switch(USER, False)
        return known

    monkeypatch.setattr(photo_analysis, "load_settings", load_and_switch)
    await photo_analysis._set_problem(USER, assistants.SignedOut("Signed out."))
    assert not (await load(db_session, USER)).enabled


@pytest.mark.asyncio
async def test_descriptions_that_were_being_read_get_no_embedding(
    add_photo,  # noqa: F811
    text_answers,  # noqa: F811
    db_session,
    switch,
    neighbour,
    monkeypatch,
):
    mine, theirs = [await add_photo(_photo((840 + n, 300))) for n in range(2)]
    await _analyzed(db_session, mine.id, 50, "Waves of mine.")
    await _analyzed(db_session, theirs.id, 50, "Waves of theirs.")
    await _give_to(db_session, theirs, neighbour)
    await switch(USER, True)
    load = photo_vectors.load_documents

    async def load_and_switch(db, user_id, **more):
        found = await load(db, user_id, **more)
        if user_id == USER:
            await db.close()
            await switch(USER, False)
        return found

    monkeypatch.setattr(photo_vectors, "load_documents", load_and_switch)
    assert not await photo_vectors._store_some(USER, "key")
    assert not text_answers
    assert await photo_vectors._store_some(neighbour, "key")
    assert "Waves of theirs." in str(text_answers)


@pytest.fixture
def program_answers(monkeypatch):
    """Notes what a search sends to the program of each account."""
    asked = []

    async def ask(user_id, *, text, schema, **_):
        asked.append((user_id, text))
        groups = "groups" in schema["properties"]
        return {"groups": [["waves"]]} if groups else {"photos": [1]}

    monkeypatch.setattr(assistants, "ask", ask)
    monkeypatch.setattr(text_service, "server_key", lambda: None)
    search_answers.forget_all()
    return asked


async def _search(db, user_id):
    try:
        return await photo_search.find_photos(db, user_id, "waves")
    except assistants.NotReady as exc:
        return exc


@pytest.mark.asyncio
async def test_search_does_not_send_the_descriptions(
    add_photo,  # noqa: F811
    db_session,
    TestSessionLocal,
    switch,
    neighbour,
    program_answers,
    monkeypatch,
):
    """Switched off between understanding the question and choosing the photos."""
    monkeypatch.setattr(photo_search, "CANDIDATES", 0)
    mine, theirs = [await add_photo(_photo((850 + n, 300))) for n in range(2)]
    await _analyzed(db_session, mine.id, 50, "Waves of mine.")
    await _analyzed(db_session, theirs.id, 50, "Waves of theirs.")
    await _give_to(db_session, theirs, neighbour)
    await switch(USER, True)
    choose = photo_search._best

    async def switch_and_choose(search, *arguments):
        found = await choose(search, *arguments)
        monkeypatch.setattr(photo_search, "CANDIDATES", 5)
        if search.user_id == USER:
            await switch(USER, False)
        return found or [UUID_OF[search.user_id]]

    UUID_OF = {USER: mine.id, neighbour: theirs.id}
    monkeypatch.setattr(photo_search, "_best", switch_and_choose)
    async with TestSessionLocal() as db:
        await _search(db, USER)
    assert not [text for _, text in program_answers if "of mine" in text]
    monkeypatch.setattr(photo_search, "CANDIDATES", 0)
    async with TestSessionLocal() as db:
        await _search(db, neighbour)
    assert [who for who, text in program_answers if "of theirs" in text] == [neighbour]


@pytest.mark.asyncio
async def test_question_gets_no_embedding(
    add_photo,  # noqa: F811
    text_answers,  # noqa: F811
    db_session,
    TestSessionLocal,
    switch,
):
    """Switched off while the vectors that are there were read."""
    photo = await add_photo(_photo((860, 300)))
    await _analyzed(db_session, photo.id, 50, "Waves.")
    await switch(USER, True)
    assert await photo_vectors._store_some(USER, "key")
    text_answers.clear()
    await switch(USER, False)
    async with TestSessionLocal() as db:
        with pytest.raises(assistants.NotSwitchedOn):
            await photo_vectors.nearest(db, USER, "waves", [photo.id.hex], "key")
    assert not text_answers


@pytest.mark.asyncio
async def test_switching_off_ends_the_request(
    client, program, neighbour, TestSessionLocal, as_other_user  # noqa: F811
):
    program.plan(["wait", {}])
    path = await _ask(client, "Work")
    [turn] = agent._running.values()
    # A second account asks at the same time, and goes on.
    other = _Other(neighbour)
    agent._running[other.id] = other
    try:
        await _until(lambda: (program.folder / "call.json").exists())
        response = await client.put("/v1/ai", json={"enabled": False})
        assert response.status_code == 200
        await asyncio.wait_for(turn.task, 10)
        last = (await _follow(client, path))[-1]
        assert last["state"] == "stopped"
        assert last["problem"] == "The AI functions were switched off."
        assert not other.stopped
    finally:
        del agent._running[other.id]


class _Other:
    def __init__(self, user_id):
        self.id, self.user_id, self.stopped = uuid.uuid4(), user_id, False

    def stop(self, *_):
        self.stopped = True


@pytest.mark.asyncio
async def test_request_that_just_begins_does_not_reach_the_program(
    client, program, switch, monkeypatch  # noqa: F811
):
    prompt = agent._prompt

    async def switch_and_write(*arguments):
        written = await prompt(*arguments)
        await switch(USER, False)
        return written

    monkeypatch.setattr(agent, "_prompt", switch_and_write)
    path = await _ask(client, "Work")
    assert (await _follow(client, path))[-1]["state"] == "failed"
    assert not (program.folder / "call.json").exists()


@pytest.mark.asyncio
@pytest.mark.parametrize("tool", ["overview", "photo_details", "look"])
async def test_no_tool_answers_after_switching_off(
    chat, client, add_photo, switch, tool  # noqa: F811
):
    """Also if another process has stored it, so that nothing ended the request."""
    asset = await add_photo(_photo((870, 300)))
    talk = await chat(project_id=add_photo.project_id)
    number = talk.n(asset.id)
    arguments = {
        "overview": {},
        "photo_details": {"photo": number},
        "look": {"photos": number},
    }[tool]
    assert await talk(tool, **arguments)
    await switch(USER, False)
    with pytest.raises(Exception, match="The AI functions were switched off"):
        await talk(tool, **arguments)
