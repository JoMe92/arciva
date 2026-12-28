"""The log says how long each step of a search by meaning takes, but not the question."""

import asyncio
import logging

import pytest
import pytest_asyncio

from backend.app.services import assistants, photo_search, picture_search

from test_image_pipeline import add_photo  # noqa: F401
from test_photo_analysis import (  # noqa: F401
    _analyzed,
    _photo,
    analysis,
    claude,
    switched_on,
)

SEARCH = "/v1/ai/search"


@pytest.fixture
def searches(monkeypatch, caplog):
    """The steps in the log, without the name and the duration of the search."""
    monkeypatch.setattr(photo_search, "CANDIDATES", 1)
    photo_search._understood.clear()
    caplog.set_level(logging.INFO, "arciva.search")

    def steps():
        lines = [r.getMessage() for r in caplog.records if r.name == "arciva.search"]
        return [line.split(": ", 1)[1].rsplit(" ", 2)[0] for line in lines]

    return steps


@pytest_asyncio.fixture
async def question(add_photo, db_session):  # noqa: F811
    for n, text in enumerate(("Waves and sand.", "Houses.")):
        photo = await add_photo(_photo((870 + n, 300)))
        await _analyzed(db_session, photo.id, 50, text)
    return {
        "question": "Zitronenfalter am Meer",
        "project_id": str(add_photo.project_id),
    }


@pytest.mark.asyncio
async def test_each_step_is_in_the_log(
    client, switched_on, question, searches, monkeypatch, caplog  # noqa: F811
):
    async def ask(*_, schema, **__):
        groups = "groups" in schema["properties"]
        return {"groups": [["waves"]]} if groups else {"photos": [1]}

    monkeypatch.setattr(assistants, "ask", ask)
    answer = await client.post(SEARCH, json=question)
    assert len(answer.json()["photos"]) == 1
    assert set(searches()) == {
        "comparing the look took",
        "preselection, reading the words took",
        "preselection, ordering 2 photos took",
        "preselection, reading 1 descriptions took",
        "AI, understanding the question, by Claude Code took",
        "AI, choosing from 1 photos, by Claude Code took",
        "the whole search took",
    }
    assert "Zitronenfalter" not in caplog.text


@pytest.mark.asyncio
async def test_failed_answers_are_in_the_log(
    client, switched_on, question, searches, monkeypatch, caplog  # noqa: F811
):
    async def fail(*_, **__):
        raise assistants.LimitReached("The limit is reached.")

    monkeypatch.setattr(assistants, "ask", fail)
    assert (await client.post(SEARCH, json=question)).status_code == 503
    steps = searches()
    assert "AI, understanding the question, by Claude Code failed after" in steps
    assert "the whole search failed after" in steps
    assert "Zitronenfalter" not in caplog.text


@pytest.mark.asyncio
async def test_the_question_is_understood_while_the_look_is_compared(
    client, switched_on, question, searches, monkeypatch  # noqa: F811
):
    understanding = asyncio.Event()

    async def ask(*_, schema, **__):
        if "groups" not in schema["properties"]:
            return {"photos": [1]}
        understanding.set()
        return {"groups": [["waves"]]}

    async def compare(*_):
        await asyncio.wait_for(understanding.wait(), 20)

    monkeypatch.setattr(assistants, "ask", ask)
    monkeypatch.setattr(picture_search, "find_by_words", compare)
    assert (await client.post(SEARCH, json=question)).status_code == 200


@pytest.mark.asyncio
async def test_no_answer_goes_on_when_the_search_breaks(
    client, switched_on, question, searches, monkeypatch  # noqa: F811
):
    asked, ended = asyncio.Event(), asyncio.Event()

    async def ask(*_, **__):
        asked.set()
        try:
            await asyncio.sleep(3600)
        finally:
            ended.set()

    async def compare(*_):
        # Before that, there is no answer that could go on.
        await asyncio.wait_for(asked.wait(), 20)
        raise ValueError("broken")

    monkeypatch.setattr(assistants, "ask", ask)
    monkeypatch.setattr(picture_search, "find_by_words", compare)
    assert (await client.post(SEARCH, json=question)).status_code >= 500
    assert ended.is_set()
