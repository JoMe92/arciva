"""Large edits of the assistant: they are done once and completely, whatever happens."""

import asyncio
import json
import uuid

import pytest
import pytest_asyncio
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app import models, schemas
from backend.app.services import (
    agent,
    agent_orders,
    agent_tools,
    assistants,
    photo_analysis,
)

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
EDIT = ("adjust_photos", {"photos": "found-1", "exposure": 0.3, "relative": True})
FOUR_STARS = ("find_photos", {"minimum_stars": 4, "show": 0})


async def _until(condition):
    for _ in range(3000):
        if found := condition():
            return found
        await asyncio.sleep(0.02)
    raise AssertionError("this never happened")


class Chat:
    """The chat with a program that calls the tools a test has written down."""

    def __init__(self, client):
        self.client = client
        #: For each time the program is started: calls of tools, or an error to end with.
        self.plans = []
        self.asked = []
        self.answers = []

    async def work(
        self, user_id, *, instructions, text, tools_url, key, before, program
    ):
        from mcp import Client
        from mcp.client.streamable_http import (
            create_mcp_http_client,
            streamable_http_client,
        )

        await before()
        self.asked.append(text)
        plan = self.plans.pop(0) if self.plans else []
        http = create_mcp_http_client(headers={"Authorization": f"Bearer {key}"})
        async with Client(streamable_http_client(tools_url, http_client=http)) as tools:
            yield "I have edited all of them."
            for step in plan:
                if isinstance(step, Exception):
                    break
                if callable(step):
                    await step(tools)
                    continue
                self.answers.append((await tools.call_tool(*step)).content[0].text)
        if plan and isinstance(plan[-1], Exception):
            raise plan[-1]

    async def ask(self, *plan, text="Work", **context):
        self.plans.append(plan)
        body = {"text": text, "context": context}
        response = await self.client.post("/v1/agent/turns", json=body)
        assert response.status_code == 202, response.text
        return f"/v1/agent/turns/{response.json()['id']}"

    async def go_on(self, path, *plan):
        self.plans.append(plan)
        response = await self.client.post(f"{path}:continue")
        assert response.status_code == 202, response.text

    async def question(self):
        [turn] = agent._running.values()
        return await _until(lambda: turn.answer.question)

    async def decide(self, path, agreed=True, choice=None):
        question = await self.question()
        body = {"question_id": question.id, "agreed": agreed, "choice": choice}
        response = await self.client.post(f"{path}:decide", json=body)
        assert response.status_code == 204, response.text
        return question

    async def end(self, path):
        response = await self.client.get(f"{path}/events")
        lines = [x for x in response.text.splitlines() if x.startswith("data: ")]
        return json.loads(lines[-1][6:])


@pytest_asyncio.fixture
async def chat(client, test_settings, TestSessionLocal, monkeypatch):
    chat = Chat(client)
    monkeypatch.setattr(assistants, "get_settings", lambda: test_settings)
    monkeypatch.setattr(assistants, "work", chat.work)

    async def yes(user_id, program=None):
        return True

    monkeypatch.setattr(assistants, "signed_in", yes)
    monkeypatch.setattr(agent_orders, "MAX_PAUSE", 0)

    async def switch(on):
        async with TestSessionLocal() as db:
            settings = photo_analysis.AnalysisSettings(enabled=on)
            await photo_analysis.save_settings(db, USER, settings)
            await db.commit()

    await switch(True)
    yield chat
    for turn in list(agent._running.values()):
        turn.stop()
        # An error here would keep pytest from putting back what is replaced, and the
        # tests after it would fail.
        await asyncio.wait([turn.task])
    await switch(False)


class Library:
    def __init__(self, sessions, project, photos, own):
        self.sessions, self.project = sessions, project
        self.photos, self.own = photos, own

    async def exposures(self):
        """Of each photo with an edit."""
        link, state = models.ProjectAsset, models.MetadataState
        async with self.sessions() as db:
            rows = await db.execute(
                select(link.asset_id, state.edits)
                .join(state, state.link_id == link.id)
                .where(link.project_id == self.project)
            )
            return {
                photo: edits["quick_fix"]["exposure"]["exposure"]
                for photo, edits in rows
                if (edits or {}).get("quick_fix")
            }


async def _fill(sessions, project, *, own, suggested, user=USER, other=0):
    """Photos with four stars of the user, of the AI, and others with none."""
    photos, rated = [], []
    async with sessions() as db:
        for number in range(own + suggested + other):
            asset = models.Asset(
                id=uuid.uuid4(),
                user_id=user,
                original_filename=f"{number}.jpg",
                mime="image/jpeg",
                size_bytes=1,
                sha256=uuid.uuid4().hex * 2,
                status=models.AssetStatus.READY,
            )
            db.add(asset)
            link = models.ProjectAsset(
                user_id=user, project_id=project, asset_id=asset.id
            )
            db.add(link)
            await db.flush()
            is_own, is_other = number < own, number >= own + suggested
            stars = 4 if is_own else 0
            db.add(models.MetadataState(link_id=link.id, rating=stars))
            db.add(
                models.PhotoAnalysis(
                    asset_id=asset.id,
                    user_id=user,
                    status="done",
                    score=40 if is_other else 75,
                )
            )
            photos.append(asset.id)
            if is_own:
                rated.append(asset.id)
        await db.commit()
    return photos, rated


@pytest_asyncio.fixture
async def library(client, TestSessionLocal):
    """60 photos from four stars: 20 of the user, and 40 that the AI suggests."""
    async with TestSessionLocal() as db:
        # Those of other tests have stars as well.
        for asset in await db.scalars(select(models.Asset)):
            await db.delete(asset)
        await db.commit()
    response = await client.post("/v1/projects", json={"title": "Large"})
    project = uuid.UUID(response.json()["id"])
    photos, own = await _fill(TestSessionLocal, project, own=20, suggested=40, other=5)
    return Library(TestSessionLocal, project, photos[:60], own)


@pytest.mark.parametrize(
    "stars, own, suggested, said",
    [
        (
            4,
            0,
            9,
            "You gave these stars to none of them yourself. They only have stars",
        ),
        (4, 1, 1, "You gave 4 stars or more to 1 of them yourself. The other one only"),
        (5, 1234, 2, "You gave 5 stars to 1,234 of them yourself. The other 2 only"),
        (1, 2, 1234, "You gave stars to 2 of them yourself. The other 1,234 only"),
    ],
)
def test_whose_stars_in_whole_sentences(stars, own, suggested, said):
    sentences = agent._whose_stars(stars, own, suggested)
    assert " ".join(sentences).startswith(said)
    assert all(sentence.endswith(".") for sentence in sentences)


@pytest.mark.asyncio
@pytest.mark.parametrize("choice", [None, "own"])
async def test_asks_whose_stars_count(chat, library, choice):
    path = await chat.ask(FOUR_STARS, EDIT)
    question = await chat.decide(path, choice=choice)
    assert question.text == (
        "Adjust 60 photos? You gave 4 stars or more to 20 of them yourself. The other "
        "40 only have stars that the AI suggested."
    )
    assert " ".join(question.sentences) == question.text
    assert (question.button, question.photo_count) == ("All 60", 60)
    assert [(x.id, x.label) for x in question.choices] == [("own", "Only my 20")]
    last = await chat.end(path)
    edited = library.own if choice else library.photos
    assert await library.exposures() == dict.fromkeys(edited, 0.3)
    assert (last["state"], last["changed"], last["left"]) == ("done", len(edited), 0)
    assert last["steps"][-1]["label"] == (
        f"Adjusted {len(edited)} photos: exposure +0.3"
    )
    assert "The user gave 20 of them these stars, and 40 only have them" in (
        chat.answers[0]
    )
    # Everything at once.
    assert (await chat.client.post(f"{path}:undo")).json()["kept"] == 0
    assert await library.exposures() == {}


@pytest.mark.asyncio
async def test_only_own_stars_can_be_searched(chat, library, TestSessionLocal):
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        project = models.Project(user_id=other.id, title="Theirs")
        db.add(project)
        await db.commit()
    await _fill(TestSessionLocal, project.id, own=7, suggested=3, user=other.id)
    find = ("find_photos", {**FOUR_STARS[1], "own_stars": True})
    last = await chat.end(await chat.ask(find, EDIT))
    # The user has said it, and twenty are not many. So there is no question.
    assert (last["state"], last["changed"]) == ("done", 20), last
    assert await library.exposures() == dict.fromkeys(library.own, 0.3)
    async with TestSessionLocal() as db:
        theirs = select(models.MetadataState.edits).join(models.ProjectAsset)
        theirs = theirs.where(models.ProjectAsset.user_id == other.id)
        assert set(await db.scalars(theirs)) == {None}


@pytest.fixture
def halfway(monkeypatch):
    """Orders wait after some batches until the test lets them go on."""
    gate, reached = asyncio.Event(), asyncio.Event()
    work_on_batch = agent_orders._work_on_batch
    monkeypatch.setitem(agent_orders.BATCH, "values", 10)
    done = 0

    async def work(*args):
        nonlocal done
        if done == 3 and not gate.is_set():
            reached.set()
            await gate.wait()
        await work_on_batch(*args)
        done += 1

    monkeypatch.setattr(agent_orders, "_work_on_batch", work)
    return reached, gate


async def _check_the_rest(chat, library, path):
    """Continue does the other photos, without a question, a search or a second time."""
    asked = len(chat.asked)
    await chat.go_on(path)
    last = await chat.end(path)
    assert (last["state"], last["changed"], last["left"]) == ("done", 60, 0), last
    assert await library.exposures() == dict.fromkeys(library.photos, 0.3)
    labels = [step["label"] for step in last["steps"]]
    assert labels == ["Searched: 60 photos", "Adjusted 60 photos: exposure +0.3"], last
    assert len(chat.asked) == asked + 1
    assert "never do something again" in chat.asked[-1]
    assert (await chat.client.post(f"{path}:continue")).status_code == 409
    assert (await chat.client.post(f"{path}:undo")).json()["kept"] == 0
    assert await library.exposures() == {}


@pytest.mark.asyncio
async def test_goes_on_after_a_stop(chat, library, halfway):
    reached, gate = halfway
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    await reached.wait()
    [turn] = agent._running.values()
    assert turn.answer.steps[-1].label == "Adjusting 60 photos (30 of 60)"
    assert (await chat.client.post(f"{path}:stop")).status_code == 204
    gate.set()
    last = await chat.end(path)
    assert last["state"] == "stopped"
    assert last["outcome"] == [
        "30 photos were changed.",
        "30 photos are left.",
        "“Continue” goes on with the rest.",
    ]
    # It had announced that all are done.
    assert last["text"] == ""
    assert len(await library.exposures()) == 30
    await _check_the_rest(chat, library, path)


@pytest.mark.asyncio
async def test_is_over_only_when_it_is_saved(chat, library, halfway, monkeypatch):
    reached, gate = halfway
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    await reached.wait()
    [turn] = agent._running.values()
    save, saving, free = turn.save, asyncio.Event(), asyncio.Event()

    async def slowly():
        if turn.answer.state != "working":
            saving.set()
            await free.wait()
        await save()

    monkeypatch.setattr(turn, "save", slowly)
    turn.stop()
    gate.set()
    await saving.wait()
    end = asyncio.create_task(chat.end(path))
    # Such as from a tool that has just ended.
    turn.tell()
    await asyncio.sleep(0.3)
    assert not end.done()
    # Somebody presses the button again.
    assert (await chat.client.post(f"{path}:stop")).status_code == 204
    free.set()
    assert (await end)["state"] == "stopped"
    # The page offers it at once.
    await _check_the_rest(chat, library, path)


@pytest.mark.asyncio
async def test_goes_on_after_a_restart(chat, library, halfway, monkeypatch):
    reached, gate = halfway
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    await reached.wait()
    # The process ends without a chance to save anything.
    [turn] = agent._running.values()
    agent._running.clear()

    async def nothing():
        pass

    monkeypatch.setattr(turn, "save", nothing)
    turn.stop()
    gate.set()
    await turn.task
    [shown] = [
        turn
        for turn in (await chat.client.get("/v1/agent/turns")).json()["turns"]
        if path.endswith(turn["id"])
    ]
    assert (shown["state"], shown["changed"], shown["left"]) == ("stopped", 30, 30)
    assert shown["problem"] == "Arciva was restarted meanwhile."
    assert shown["outcome"][:2] == [
        "30 photos were changed.",
        "30 photos are left.",
    ]
    await _check_the_rest(chat, library, path)


@pytest.mark.asyncio
async def test_finishes_although_the_program_ends(chat, library, halfway):
    """For example because the limit of the plan is reached."""
    reached, gate = halfway

    async def begin(tools):
        call = asyncio.create_task(tools.call_tool(*EDIT))
        await reached.wait()
        call.cancel()
        gate.set()

    limit = assistants.NotReady("The usage limit is reached.")
    path = await chat.ask(FOUR_STARS, begin, limit)
    await chat.decide(path)
    last = await chat.end(path)
    assert (last["state"], last["problem"]) == ("failed", "The usage limit is reached.")
    assert (last["changed"], last["left"]) == (60, 0)
    assert last["outcome"][0] == "60 photos were changed."
    assert await library.exposures() == dict.fromkeys(library.photos, 0.3)


@pytest.mark.asyncio
async def test_a_repeated_call_does_nothing_twice(chat, library, halfway):
    reached, gate = halfway

    async def twice(tools):
        calls = [asyncio.create_task(tools.call_tool(*EDIT)) for _ in range(2)]
        await reached.wait()
        gate.set()
        await asyncio.gather(*calls)

    path = await chat.ask(FOUR_STARS, twice)
    await chat.decide(path)
    last = await chat.end(path)
    assert last["changed"] == 60
    assert await library.exposures() == dict.fromkeys(library.photos, 0.3)


# Two seconds count as a standstill here. Other tests beside it can take that long.
@pytest.mark.alone
@pytest.mark.asyncio
async def test_only_a_standstill_ends_an_answer(chat, library, monkeypatch):
    monkeypatch.setattr(agent, "STALL_SECONDS", 2)
    # The batch below never ends.
    monkeypatch.setattr(agent, "END_SECONDS", 1)
    monkeypatch.setitem(agent_orders.BATCH, "values", 10)
    work_on_batch = agent_orders._work_on_batch
    pause = 0.7

    async def slowly(*args):
        await asyncio.sleep(pause)
        await work_on_batch(*args)

    monkeypatch.setattr(agent_orders, "_work_on_batch", slowly)
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.question()
    # Neither the time of the user nor work that goes on counts.
    await asyncio.sleep(3)
    await chat.decide(path)
    last = await chat.end(path)
    assert (last["state"], last["changed"]) == ("done", 60), last
    assert (await chat.client.post(f"{path}:undo")).status_code == 200

    pause = 60
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    last = await chat.end(path)
    assert last["state"] == "failed"
    assert last["problem"].startswith("Nothing has happened for")
    assert last["outcome"][:2] == ["No photos were changed.", "60 photos are left."]
    assert await library.exposures() == {}


@pytest.mark.asyncio
async def test_asks_again_if_nobody_answered(chat, library, monkeypatch):
    monkeypatch.setattr(agent, "QUESTION_SECONDS", 0.1)
    path = await chat.ask(FOUR_STARS, EDIT)
    last = await chat.end(path)
    assert last["outcome"][:2] == ["No photos were changed.", "60 photos are left."]
    assert last["undo"] == "none" and await library.exposures() == {}
    monkeypatch.setattr(agent, "QUESTION_SECONDS", 60)
    await chat.go_on(path)
    question = await chat.decide(path, choice="own")
    assert question.text.startswith("Adjust 60 photos? You gave 4 stars or more to 20")
    last = await chat.end(path)
    assert (last["changed"], last["left"], last["outcome"]) == (20, 0, [])
    assert await library.exposures() == dict.fromkeys(library.own, 0.3)


@pytest.mark.asyncio
async def test_a_no_leaves_nothing_behind(chat, library, TestSessionLocal):
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path, agreed=False)
    last = await chat.end(path)
    assert (last["state"], last["changed"], last["left"]) == ("done", 0, 0)
    assert last["steps"][-1]["state"] == "declined"
    assert await library.exposures() == {}
    assert (await chat.client.post(f"{path}:continue")).status_code == 409


@pytest.mark.asyncio
async def test_says_that_nothing_was_changed(chat, library):
    limit = assistants.NotReady("The usage limit is reached.")
    path = await chat.ask(FOUR_STARS, limit)
    last = await chat.end(path)
    assert last["text"] == ""
    assert last["outcome"] == [
        "No photos were changed.",
        "“Continue” goes on with your request.",
    ]
    # The list is still known, so nobody has to search again.
    await chat.go_on(path, EDIT)
    assert (await chat.decide(path)).text.startswith("Adjust 60 photos?")
    last = await chat.end(path)
    assert (last["state"], last["changed"], last["outcome"]) == ("done", 60, [])
    assert "Lists you have already: found-1" in chat.asked[-1]


@pytest.mark.asyncio
async def test_undo_leaves_what_was_changed_since(chat, library):
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    await chat.end(path)
    mine = library.photos[7]
    saved = await chat.client.patch(
        f"/v1/projects/{library.project}/assets/{mine}/quick-fix",
        json={"exposure": {"exposure": -1}},
    )
    assert saved.status_code == 200
    taken = (await chat.client.post(f"{path}:undo")).json()
    assert (taken["undo"], taken["kept"], taken["outcome"]) == ("done", 1, [])
    assert await library.exposures() == {mine: -1}


@pytest.mark.asyncio
async def test_photos_in_the_trash_do_not_hold_up_the_others(chat, library, halfway):
    reached, gate = halfway
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    await reached.wait()
    gone = [str(photo) for photo in library.photos]
    done = await library.exposures()
    [photo] = [x for x in gone if uuid.UUID(x) not in done][:1]
    deleted = await chat.client.post("/v1/trash", json={"asset_ids": [photo]})
    assert deleted.is_success, deleted.text
    gate.set()
    last = await chat.end(path)
    assert (last["state"], last["changed"], last["left"]) == ("done", 59, 0)
    assert last["outcome"] == [
        "59 photos were changed.",
        "1 photo could not be changed.",
    ]


@pytest.mark.asyncio
async def test_other_accounts_reach_no_order(chat, library, TestSessionLocal):
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        row = models.AgentTurn(user_id=other.id, request="Hi", answer={}, undo=[])
        db.add(row)
        await db.commit()
    path = f"/v1/agent/turns/{row.id}:continue"
    assert (await chat.client.post(path)).status_code == 404

    photos = [str(photo) for photo in library.photos]
    # Even with the ids of their photos and orders.
    assert await agent_orders.projects_of(other.id, photos) == {}
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    await chat.end(path)
    async with TestSessionLocal() as db:
        order = await db.scalar(
            select(models.AgentOrder.id).order_by(models.AgentOrder.worked_at.desc())
        )
    assert await agent_orders.take_back(other.id, order) == 0
    assert len(await library.exposures()) == 60

    turn = agent.Turn(row, schemas.AgentRequest(text="Hi"))
    places = [(photo, str(library.project)) for photo in photos]
    action = {"kind": "values", "values": {"exposure": 1}, "relative": False}
    order = await agent_orders.create(
        turn, {**action, "advanced": {}}, {}, places, agreed=True
    )
    await agent_orders.work_off(turn, None, order, lambda: None)
    assert order.numbers[agent_orders.State.REFUSED] == 60
    assert set((await library.exposures()).values()) == {0.3}


@pytest.mark.asyncio
async def test_other_changes_go_on_as_well(chat, library, monkeypatch):
    """Such as rating, for which the tools ask the API in batches."""
    monkeypatch.setattr(agent_tools, "MANY", 15)
    begin, begun, gate = agent_orders.begin, asyncio.Event(), asyncio.Event()

    async def one_batch(turn, order, limit):
        if order.numbers[agent_orders.State.CHANGED] and not gate.is_set():
            begun.set()
            await gate.wait()
            turn.check()
        return await begin(turn, order, 25)

    monkeypatch.setattr(agent_orders, "begin", one_batch)
    path = await chat.ask(
        FOUR_STARS, ("rate_photos", {"photos": "found-1", "stars": 5})
    )
    await chat.decide(path)
    await begun.wait()
    await chat.client.post(f"{path}:stop")
    gate.set()
    last = await chat.end(path)
    assert (last["changed"], last["left"]) == (25, 35), last

    async def with_five():
        query = (
            select(func.count()).select_from(models.MetadataState).filter_by(rating=5)
        )
        async with library.sessions() as db:
            return await db.scalar(query)

    assert await with_five() == 25
    await chat.go_on(path, ("rate_photos", {"photos": "found-1", "stars": 5}))
    last = await chat.end(path)
    assert (last["state"], last["changed"], last["left"]) == ("done", 60, 0), last
    assert await with_five() == 60
    assert (await chat.client.post(f"{path}:undo")).json()["kept"] == 0
    assert await with_five() == 0


@pytest.mark.asyncio
async def test_a_stop_while_a_batch_is_saved_loses_nothing(chat, library, monkeypatch):
    monkeypatch.setitem(agent_orders.BATCH, "values", 10)
    monkeypatch.setattr(agent, "QUESTION_SECONDS", 0.1)
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.end(path)
    monkeypatch.setattr(agent, "QUESTION_SECONDS", 60)

    work_on_batch, commit = agent_orders._work_on_batch, AsyncSession.commit
    saved, gate = asyncio.Event(), asyncio.Event()

    async def commit_slowly(self):
        await commit(self)
        saved.set()
        await gate.wait()

    async def work(*args):
        monkeypatch.setattr(AsyncSession, "commit", commit_slowly)
        try:
            await work_on_batch(*args)
        finally:
            monkeypatch.setattr(AsyncSession, "commit", commit)

    monkeypatch.setattr(agent_orders, "_work_on_batch", work)
    await chat.go_on(path)
    await chat.decide(path)
    await saved.wait()
    [turn] = agent._running.values()
    turn.stop()
    await asyncio.sleep(0.05)
    gate.set()
    last = await chat.end(path)
    assert (last["state"], last["changed"], last["left"]) == ("stopped", 10, 50), last
    assert len(await library.exposures()) == 10
    assert (await chat.client.post(f"{path}:undo")).json()["kept"] == 0
    assert await library.exposures() == {}


@pytest.mark.asyncio
async def test_changes_are_taken_back_only_once(chat, library, monkeypatch):
    path = await chat.ask(FOUR_STARS, EDIT)
    await chat.decide(path)
    await chat.end(path)
    take_back = agent_orders.take_back
    begun, gate = asyncio.Event(), asyncio.Event()

    async def slowly(*args):
        begun.set()
        await gate.wait()
        return await take_back(*args)

    monkeypatch.setattr(agent_orders, "take_back", slowly)
    first = asyncio.create_task(chat.client.post(f"{path}:undo"))
    await begun.wait()
    chat_id = (await chat.client.get("/v1/agent/turns")).json()["turns"][0]["chat_id"]
    for request in (
        chat.client.post(f"{path}:undo"),
        chat.client.post(f"{path}:continue"),
        chat.client.post("/v1/agent/turns", json={"text": "Work"}),
        chat.client.delete(f"/v1/agent/chats/{chat_id}"),
    ):
        refused = await request
        assert refused.status_code == 409
        assert "still being taken back" in refused.json()["detail"]
    gate.set()
    assert (await first).json()["kept"] == 0
    assert await library.exposures() == {}
    assert (await chat.client.post(f"{path}:undo")).json()["detail"] == (
        "There is nothing to take back."
    )


@pytest.mark.asyncio
async def test_old_answers_keep_their_words_but_cannot_be_taken_back(
    chat, library, monkeypatch, TestSessionLocal
):
    monkeypatch.setattr(agent, "UNDO_TURNS", 2)
    async with TestSessionLocal() as db:
        other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
        db.add(other)
        await db.flush()
        theirs = models.AgentTurn(user_id=other.id, request="Hi", answer={}, undo=[])
        db.add(theirs)
        await db.commit()

    async def orders():
        async with TestSessionLocal() as db:
            photo, order = models.AgentOrderPhoto, models.AgentOrder
            rows = select(photo).join(order, order.id == photo.order_id)
            rows = rows.where(order.turn_id == uuid.UUID(path.rsplit("/", 1)[1]))
            return await db.scalar(select(func.count()).select_from(rows.subquery()))

    async def first():
        turns = (await chat.client.get(f"/v1/agent/chats/{own}/turns")).json()["turns"]
        return next(turn for turn in turns if path.endswith(turn["id"]))

    path = await chat.ask(FOUR_STARS, EDIT)
    own = (await chat.client.get("/v1/agent/chats")).json()["chats"][0]["id"]
    await chat.decide(path)
    await chat.end(path)
    await chat.end(await chat.ask())
    assert await orders() == 60
    assert ((await first())["undo"], (await first())["old"]) == ("possible", False)
    # The third request is in another chat. The number counts for the account.
    body = {"text": "Work", "chat_id": str(uuid.uuid4())}
    other_chat = await chat.client.post("/v1/agent/turns", json=body)
    await chat.end(f"/v1/agent/turns/{other_chat.json()['id']}")
    assert await orders() == 0
    old = await first()
    assert (old["undo"], old["old"], old["left"]) == ("expired", True, 0)
    # What it said and did is still there.
    assert old["steps"] and old["changed"] == 60 and old["request"] == "Work"
    refused = await chat.client.post(f"{path}:undo")
    assert refused.json()["detail"] == "There is nothing to take back."
    async with TestSessionLocal() as db:
        row = await db.get(models.AgentTurn, uuid.UUID(old["id"]))
        assert (
            row.undo == []
            and await db.scalar(
                select(models.AgentTurn.memory).where(models.AgentTurn.id == row.id)
            )
            is None
        )
    # The changes stay, and so do the answers of others.
    assert len(await library.exposures()) == 60
    async with TestSessionLocal() as db:
        assert await db.get(models.AgentTurn, theirs.id)


@pytest.mark.asyncio
async def test_a_turned_photo_gets_a_frame(chat, library, TestSessionLocal):
    wide, tall, framed, unknown, older = library.own[:5]
    async with TestSessionLocal() as db:
        for photo, size in ((wide, (6000, 4000)), (tall, (4000, 6000))):
            asset = await db.get(models.Asset, photo)
            asset.width, asset.height = size
        asset = await db.get(models.Asset, framed)
        asset.width, asset.height = 6000, 4000
        # Nobody has opened it since sizes are saved.
        for name, width, height in (("thumb_256", 256, 171), ("preview", 1536, 1024)):
            db.add(
                models.Derivative(
                    asset_id=older,
                    variant=name,
                    format="jpg",
                    width=width,
                    height=height,
                    storage_key=f"{older}/{name}",
                )
            )
        await db.commit()
    rect = {"x": 0.3, "y": 0.4, "width": 0.2, "height": 0.2}
    path = f"/v1/projects/{library.project}/assets/{{}}/quick-fix"
    saved = await chat.client.patch(
        path.format(framed), json={"crop": {"rotation": 0, "rect": rect}}
    )
    assert saved.status_code == 200
    turned = {"photos": "found-1", "advanced": {"crop": {"rotation": 4}}}
    asked = await chat.ask(FOUR_STARS, ("adjust_photos", turned))
    await chat.decide(asked)
    await chat.end(asked)

    async with TestSessionLocal() as db:
        link, state = models.ProjectAsset, models.MetadataState
        rows = await db.execute(
            select(link.asset_id, state.edits)
            .join(state, state.link_id == link.id)
            .where(link.asset_id.in_([wide, tall, framed, unknown, older]))
        )
        crops = {
            photo: ((edits or {}).get("quick_fix") or {}).get("crop")
            for photo, edits in rows
        }
    # The same part of all, as they have the same shape.
    for photo in (wide, tall, older):
        assert crops[photo]["rotation"] == 4
        assert crops[photo]["rect"]["width"] == pytest.approx(0.90723, abs=1e-4)
        assert crops[photo]["rect"]["height"] == pytest.approx(0.90723, abs=1e-4)
    assert crops[framed]["rect"] == rect
    # Nobody can say where its corners are.
    assert crops[unknown] is None
