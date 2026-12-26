"""An answer of the search by meaning outlasts the connection that asked for it."""

import asyncio

import pytest
import pytest_asyncio
from sqlalchemy import delete

from backend.app import models
from backend.app.services import (
    assistants,
    photo_search,
    search_answers,
    search_settings,
)

from test_image_pipeline import add_photo  # noqa: F401
from test_photo_analysis import (  # noqa: F401
    _analyzed,
    _photo,
    analysis,
    claude,
    switched_on,
)
from test_things import as_other  # noqa: F401

SEARCH = "/v1/ai/search"


@pytest_asyncio.fixture(autouse=True)
async def no_settings_for_other_tests(app, TestSessionLocal):
    yield
    async with TestSessionLocal() as db:
        name = models.AppSetting.key
        await db.execute(
            delete(models.AppSetting).where(name.startswith(search_settings.SETTINGS))
        )
        await db.commit()


class SlowAi:
    """Answers when the test wants it to."""

    def __init__(self):
        self.asked = 0
        self.started = asyncio.Event()
        self.may_answer = asyncio.Event()
        self.error = None

    async def ask(self, *_, **__):
        self.asked += 1
        self.started.set()
        await self.may_answer.wait()
        if self.error:
            raise self.error
        return {"groups": [["woman"]], "photos": [1]}


@pytest.fixture
def ai(monkeypatch, switched_on):  # noqa: F811
    slow = SlowAi()
    monkeypatch.setattr(assistants, "ask", slow.ask)
    return slow


@pytest_asyncio.fixture
async def question(add_photo, db_session):  # noqa: F811
    photo = await add_photo(_photo((830, 300)))
    await _analyzed(db_session, photo.id, 50, "A woman on a cliff.")
    return {
        "question": "Women on a cliff",
        "project_id": str(add_photo.project_id),
        "photo": str(photo.id),
    }


def _ask(client, question, /, **changes):
    body = {k: v for k, v in question.items() if k != "photo"}
    return client.post(SEARCH, json={**body, **changes})


@pytest.mark.asyncio
async def test_the_search_goes_on_without_the_phone(client, ai, question):
    phone = asyncio.create_task(_ask(client, question))
    await ai.started.wait()
    phone.cancel()
    with pytest.raises(asyncio.CancelledError):
        await phone
    # Back again while the search still runs: this waits for it.
    back = asyncio.create_task(_ask(client, question))
    await asyncio.sleep(0.2)
    ai.may_answer.set()
    assert (await back).json()["photos"] == [question["photo"]]
    # And later, its answer is there at once.
    assert (await _ask(client, question)).json()["photos"] == [question["photo"]]
    assert ai.asked == 1


@pytest.mark.asyncio
async def test_the_answer_is_there_after_the_phone_was_away(client, ai, question):
    phone = asyncio.create_task(_ask(client, question))
    await ai.started.wait()
    phone.cancel()
    ai.may_answer.set()
    while search_answers._running:
        await asyncio.sleep(0.01)
    assert (await _ask(client, question)).json()["photos"] == [question["photo"]]
    assert ai.asked == 1


@pytest.mark.asyncio
async def test_the_same_question_twice_at_once(client, ai, question):
    both = asyncio.gather(_ask(client, question), _ask(client, question))
    await ai.started.wait()
    await asyncio.sleep(0.2)
    ai.may_answer.set()
    first, second = await both
    assert first.json() == second.json()
    assert first.json()["photos"] == [question["photo"]]
    assert ai.asked == 1


@pytest.mark.asyncio
async def test_other_questions_are_searched(client, ai, question, monkeypatch):
    ai.may_answer.set()
    await _ask(client, question)
    await _ask(client, question, project_id=None)
    await _ask(client, question, question="Women on a cliff in 2030")
    without = {"question": "Women on a cliff in 2030", "without": ["date"]}
    await _ask(client, question, **without)
    # The second to last found no photo, so there was nothing to ask about.
    assert ai.asked == 3
    await client.patch("/v1/ai/search/settings", json={"chooser": "claude"})
    await _ask(client, question)
    assert ai.asked == 4

    now = search_answers.time.monotonic()
    later = now + search_answers.KEEP_SECONDS + 1
    monkeypatch.setattr(search_answers.time, "monotonic", lambda: later)
    await _ask(client, question)
    assert ai.asked == 5


@pytest.mark.asyncio
async def test_another_account_gets_its_own_answer(
    client, ai, question, as_other, TestSessionLocal  # noqa: F811
):
    ai.may_answer.set()
    assert (await _ask(client, question, project_id=None)).json()["photos"]
    other = as_other()
    assert (await _ask(client, question)).status_code == 404
    assert (await client.put("/v1/ai", json={"enabled": True})).status_code == 200
    answer = await _ask(client, question, project_id=None)
    assert (answer.status_code, answer.json()["photos"]) == (200, [])

    # The other way round as well, once that account has a photo of its own.
    async with TestSessionLocal() as db:
        photo = models.Asset(
            user_id=other.id,
            original_filename="other.jpg",
            mime="image/jpeg",
            size_bytes=1,
            status=models.AssetStatus.READY,
        )
        db.add(photo)
        await db.flush()
        db.add(
            models.PhotoAnalysis(
                asset_id=photo.id,
                user_id=other.id,
                status=models.AnalysisStatus.DONE,
                description="A cliff.",
            )
        )
        await db.commit()
    answer = await _ask(client, question, project_id=None)
    assert answer.json()["photos"] == [str(photo.id)]
    assert ai.asked == 2


@pytest.mark.asyncio
async def test_failures_are_not_remembered(client, ai, question):
    ai.may_answer.set()
    ai.error = assistants.LimitReached("The limit is reached.")
    for _ in range(2):
        assert (await _ask(client, question)).status_code == 503
    assert ai.asked == 2
    ai.error = None
    assert (await _ask(client, question)).json()["photos"] == [question["photo"]]
    assert ai.asked == 3


@pytest.mark.asyncio
async def test_answers_with_a_problem_are_not_remembered(
    client, ai, question, monkeypatch
):
    from uuid import UUID

    from backend.app.services import picture_search

    looks = [UUID(question["photo"])]

    async def by_look(*_):
        return picture_search.Pictures(looks, looks)

    monkeypatch.setattr(picture_search, "find_by_words", by_look)
    ai.may_answer.set()
    ai.error = assistants.LimitReached("The limit is reached.")
    answer = (await _ask(client, question)).json()
    assert (answer["photos"], answer["problem"]) == (
        [question["photo"]],
        "The limit is reached.",
    )
    ai.error = None
    assert (await _ask(client, question)).json()["problem"] is None
    assert ai.asked == 2


@pytest.mark.asyncio
async def test_no_search_holds_a_connection_while_an_ai_thinks(
    client, ai, question, add_photo, db_session, monkeypatch, test_engine  # noqa: F811
):
    """Otherwise a few slow searches leave none for the previews of all others."""
    other = await add_photo(_photo((820, 300)))
    await _analyzed(db_session, other.id, 50, "A woman in a boat.")
    # So the AI also has to turn the question into words.
    monkeypatch.setattr(photo_search, "CANDIDATES", 1)
    await db_session.close()
    count = 20
    searches = [
        asyncio.create_task(_ask(client, question, question=f"Women on a cliff {n}"))
        for n in range(count)
    ]
    for answer in ("the words", "the choice"):
        for _ in range(200):
            waiting = ai.asked == count and not test_engine.pool.checkedout()
            if waiting:
                break
            await asyncio.sleep(0.05)
        assert waiting, (answer, ai.asked, test_engine.pool.checkedout())
        ai.asked = 0
        done, ai.may_answer = ai.may_answer, asyncio.Event()
        done.set()
    assert {(await search).status_code for search in searches} == {200}


@pytest.mark.asyncio
async def test_the_source_belongs_to_the_question(client, ai, question):
    ai.may_answer.set()
    assert (await _ask(client, question)).json()["photos"] == [question["photo"]]
    # Not the answer from before, and no candidate is left to ask about.
    phone = await _ask(client, question, source="phone")
    assert phone.json()["photos"] == []
    others = await _ask(client, question, source="not-phone")
    assert others.json()["photos"] == [question["photo"]]
    assert ai.asked == 2
