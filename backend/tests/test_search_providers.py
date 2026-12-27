"""The user chooses who prepares and who answers a search by meaning."""

import json
import logging
import uuid

import httpx
import numpy as np
import pytest
import pytest_asyncio
from sqlalchemy import delete

from backend.app import models
from backend.app.services import (
    assistants,
    photo_search,
    photo_vectors,
    search_answers,
    search_settings,
    text_service,
)
from backend.app.services.accounts import _SETTINGS_OF_ACCOUNTS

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

SETTINGS = "/v1/ai/search/settings"
KEY = "/v1/ai/search/key"
OWN_KEY = "key-of-the-user-a1b2"


@pytest_asyncio.fixture(autouse=True)
async def no_settings_of_other_tests(app, TestSessionLocal, monkeypatch):
    monkeypatch.setattr(photo_vectors, "_paused", {})
    async with TestSessionLocal() as db:
        name = models.AppSetting.key
        await db.execute(
            delete(models.AppSetting).where(name.startswith(search_settings.SETTINGS))
        )
        await db.commit()


@pytest.fixture
def no_server_key(monkeypatch, text_answers):  # noqa: F811
    monkeypatch.setattr(text_service, "server_key", lambda: None)
    return text_answers


@pytest.fixture
def program(monkeypatch):
    """Notes which program is asked, and with which model."""
    asked = []

    async def ask(_user_id, *, schema, program=None, model="", **_):
        asked.append((program, model))
        groups = "groups" in schema["properties"]
        return {"groups": [["waves"]]} if groups else {"photos": [1]}

    monkeypatch.setattr(assistants, "ask", ask)
    return asked


async def _two_photos(add_photo, db):  # noqa: F811
    beach, city = [await add_photo(_photo((790 + n, 300))) for n in range(2)]
    await _analyzed(db, beach.id, 50, "Waves and sand.")
    await _analyzed(db, city.id, 50, "Houses.")
    return {"question": "Urlaub am Meer", "project_id": str(add_photo.project_id)}


async def _change(client, **changes):
    response = await client.patch(SETTINGS, json=changes)
    assert response.status_code == 200, response.text
    return response.json()


@pytest.mark.asyncio
async def test_own_key_is_encrypted_and_never_sent_back(
    client, switched_on, no_server_key, db_session, caplog  # noqa: F811
):
    caplog.set_level(logging.DEBUG)
    before = (await client.get(SETTINGS)).json()
    assert (before["key"], before["chooser"]) == (None, "claude")
    assert before["candidates"] == photo_search.CANDIDATES

    response = await client.put(KEY, json={"key": f" {OWN_KEY}\n"})
    state = response.json()
    assert (state["key"], state["key_end"], state["prepare"]) == ("own", "a1b2", True)
    # Preparing costs next to nothing, but choosing does, so the program goes on.
    assert (state["chooser"], state["by_itself"]) == ("claude", False)
    everywhere = [response.text, (await client.get(SETTINGS)).text, caplog.text]
    everywhere.append((await client.get("/v1/ai")).text)
    stored = await db_session.get(models.AppSetting, f"photo_search:{USER}")
    everywhere.append(json.dumps(stored.value))
    assert not any(OWN_KEY in text for text in everywhere)
    assert (await search_settings.load(db_session, USER)).key == OWN_KEY

    after = (await client.delete(KEY)).json()
    assert (after["key"], after["key_end"]) == (None, None)
    db_session.expire_all()
    assert (await search_settings.load(db_session, USER)).sealed_key is None


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "key, status",
    [("key-without-credit", 409), ("short", 422), ("a key with\r\nX-Header: 1", 422)],
)
async def test_key_that_does_not_work_is_not_saved(
    client, switched_on, no_server_key, key, status  # noqa: F811
):
    response = await client.put(KEY, json={"key": key})
    assert response.status_code == status
    assert key not in response.text
    assert (await client.get(SETTINGS)).json()["key"] is None


@pytest.mark.asyncio
async def test_embeddings_of_the_service_and_the_choice_of_claude(
    client,
    switched_on,  # noqa: F811
    no_server_key,
    program,
    add_photo,  # noqa: F811
    db_session,
    monkeypatch,
):
    monkeypatch.setattr(photo_search, "CANDIDATES", 1)
    question = await _two_photos(add_photo, db_session)
    assert not await photo_vectors.store_missing()
    await client.put(KEY, json={"key": OWN_KEY})
    while await photo_vectors.store_missing():
        pass
    state = (await client.get(SETTINGS)).json()
    assert state["prepared"] == state["described"] >= 2

    no_server_key.clear()
    answer = await client.post("/v1/ai/search", json=question)
    assert len(answer.json()["photos"]) == 1
    # The question only gets a vector, and the small model reads the candidates.
    assert [path for path, _ in no_server_key] == ["embeddings"]
    assert program == [("claude", "claude-haiku-5-5")]
    assert set(no_server_key.keys) == {OWN_KEY}

    await _change(client, chooser="service", by_itself=True)
    assert (await client.get("/v1/ai")).json()["searches_by_itself"]
    no_server_key.clear()
    await client.post("/v1/ai/search", json=question)
    assert [path for path, _ in no_server_key] == ["embeddings", "chat/completions"]
    assert len(program) == 1

    # Without the preparation, the service gets no descriptions of new photos.
    await _change(client, prepare=False, chooser="claude")
    state = (await client.get("/v1/ai")).json()
    assert (state["search_service"], state["searches_by_itself"]) == (None, False)
    no_server_key.clear()
    await client.post("/v1/ai/search", json=question)
    assert not await photo_vectors.store_missing()
    assert not no_server_key


@pytest.mark.asyncio
async def test_closest_photos_come_first(
    switched_on, add_photo, db_session, TestSessionLocal, monkeypatch  # noqa: F811
):
    photos = [await add_photo(_photo((810 + n, 300))) for n in range(3)]
    model = text_service.embedding_model()
    question = np.eye(1, text_service.DIMENSIONS, dtype=np.float32)[0]
    for photo, closeness in zip(photos, (0.2, 0.9, 0.5)):
        db_session.add(
            models.PhotoVector(
                asset_id=photo.id,
                model=model,
                text_hash="-",
                vector=(closeness * question).astype(np.float16).tobytes(),
            )
        )
    await db_session.commit()

    async def embed(_texts, _key, timeout):
        return [question]

    monkeypatch.setattr(text_service, "embed", embed)
    monkeypatch.setattr(photo_vectors, "_CHUNK", 2)

    async def ask():
        async with TestSessionLocal() as db:
            keys = [photo.id.hex for photo in photos]
            found = await photo_vectors.nearest(db, USER, "Which?", keys, OWN_KEY)
            # An answer in words may follow, which takes seconds.
            assert not db.in_transaction()
            return found

    first, second, third = (photo.id for photo in photos)
    assert await ask() == [second.hex, third.hex, first.hex]
    # Until the worker has made the missing vector again, there is no complete answer.
    vector = models.PhotoVector
    await db_session.execute(delete(vector).where(vector.asset_id == third))
    await db_session.commit()
    assert await ask() is None


@pytest.mark.asyncio
async def test_a_text_that_changes_while_it_is_embedded(
    switched_on,  # noqa: F811
    add_photo,  # noqa: F811
    db_session,
    TestSessionLocal,
    monkeypatch,
):
    """The vector of the text from before would stay for good."""
    photo = (await add_photo(_photo((830, 300)))).id
    await _analyzed(db_session, photo, 50, "Houses.")
    sent = []

    async def embed(texts, _key):
        mine = [text.strip() for text in texts if text.startswith(("House", "Boat"))]
        sent.extend(mine)
        if mine == ["Houses."]:
            async with TestSessionLocal() as db:
                await _analyzed(db, photo, 50, "Boats.")
        return np.zeros((len(texts), text_service.DIMENSIONS), dtype=np.float32)

    monkeypatch.setattr(text_service, "embed", embed)
    while await photo_vectors._store_some(USER, OWN_KEY):
        pass
    assert sent == ["Houses.", "Boats."]
    [document] = await photo_search.load_documents(db_session, USER, asset_ids=[photo])
    stored = await db_session.get(models.PhotoVector, photo, populate_existing=True)
    assert document.text.strip() == "Boats."
    assert stored.text_hash == document.text_hash


@pytest.mark.asyncio
async def test_limit_of_the_plan_does_not_lead_to_the_paid_service(
    client,
    switched_on,  # noqa: F811
    no_server_key,
    add_photo,  # noqa: F811
    db_session,
    monkeypatch,
):
    question = await _two_photos(add_photo, db_session)
    await client.put(KEY, json={"key": OWN_KEY})
    no_server_key.clear()

    async def ask(*_, **__):
        raise assistants.LimitReached("The limit is reached.")

    monkeypatch.setattr(assistants, "ask", ask)
    assert (await client.post("/v1/ai/search", json=question)).status_code == 503
    assert not no_server_key


@pytest.mark.asyncio
async def test_refused_key_is_reported_and_the_program_answers(
    client,
    switched_on,  # noqa: F811
    no_server_key,
    program,
    add_photo,  # noqa: F811
    db_session,
    monkeypatch,
):
    question = await _two_photos(add_photo, db_session)
    await client.put(KEY, json={"key": OWN_KEY})
    await _change(client, chooser="service")
    working = text_service._post

    async def refuse(*_):
        raise text_service.KeyRefused("TensorX does not accept the key.")

    monkeypatch.setattr(text_service, "_post", refuse)
    answer = await client.post("/v1/ai/search", json=question)
    assert answer.json()["photos"] and program
    problem = "TensorX does not accept the key."
    assert (await client.get(SETTINGS)).json()["problem"] == problem
    # The worker does not try the same key again and again.
    assert not await photo_vectors.store_missing()
    monkeypatch.setattr(text_service, "_post", working)
    assert not await photo_vectors.store_missing()

    # For example after new credit.
    search_answers.forget_all()
    await client.post("/v1/ai/search", json=question)
    assert (await client.get(SETTINGS)).json()["problem"] is None


@pytest.mark.asyncio
async def test_only_what_is_ready_can_be_chosen(
    client, switched_on, no_server_key  # noqa: F811
):
    state = (await client.get(SETTINGS)).json()
    found = {p["id"]: (p["installed"], p["signed_in"]) for p in state["programs"]}
    assert found == {"claude": (True, True), "codex": (False, False)}
    for chooser in ("service", "codex"):
        response = await client.patch(SETTINGS, json={"chooser": chooser})
        assert response.status_code == 409


@pytest.mark.asyncio
async def test_key_of_the_server_is_used_until_there_is_an_own_one(
    client, switched_on, text_answers  # noqa: F811
):
    state = (await client.get(SETTINGS)).json()
    assert (state["key"], state["chooser"]) == ("server", "service")
    assert state["by_itself"]
    assert (await client.get("/v1/ai")).json()["search_service"] == "TensorX"
    state = (await client.put(KEY, json={"key": OWN_KEY})).json()
    assert (state["key"], state["by_itself"]) == ("own", False)
    assert text_answers.keys == [OWN_KEY]


@pytest.mark.asyncio
async def test_other_accounts_have_their_own_key(
    client,
    switched_on,  # noqa: F811
    no_server_key,
    as_other_user,  # noqa: F811
    db_session,
):
    await client.put(KEY, json={"key": OWN_KEY})
    as_other_user()
    state = (await client.get(SETTINGS)).json()
    assert (state["key"], state["key_end"], state["described"]) == (None, None, 0)
    await client.delete(KEY)
    users = await search_settings.users_with_embeddings(db_session)
    assert users == {USER: OWN_KEY}


@pytest.mark.asyncio
async def test_key_after_another_secret_of_the_server(
    client, switched_on, no_server_key, monkeypatch  # noqa: F811
):
    await client.put(KEY, json={"key": OWN_KEY})
    monkeypatch.setattr(search_settings, "unseal", lambda _: None)
    monkeypatch.setattr(search_settings, "_unreadable", set())
    state = (await client.get(SETTINGS)).json()
    assert state["key"] == "own" and "enter it again" in state["problem"]


def test_settings_leave_with_the_account():
    names = {search_settings.SETTINGS, search_settings.PROBLEM}
    assert names <= set(_SETTINGS_OF_ACCOUNTS)


@pytest.mark.asyncio
@pytest.mark.parametrize("status, refused", [(401, True), (402, True), (500, False)])
async def test_answers_of_the_service(monkeypatch, status, refused):
    def answer(request):
        assert request.headers["Authorization"] == f"Bearer {OWN_KEY}"
        return httpx.Response(status, json={})

    client = httpx.AsyncClient
    monkeypatch.setattr(
        text_service.httpx,
        "AsyncClient",
        lambda **_: client(transport=httpx.MockTransport(answer)),
    )
    with pytest.raises(text_service.Unavailable) as raised:
        await text_service.embed(["A photo"], OWN_KEY)
    assert isinstance(raised.value, text_service.KeyRefused) == refused
    assert OWN_KEY not in str(raised.value)


def test_default_answers_come_from_the_program_of_the_server(monkeypatch):
    monkeypatch.setattr(text_service, "server_key", lambda: None)
    user_id = uuid.uuid4()
    settings = search_settings.SearchSettings(chooser="service")
    # The key is gone, so the choice cannot count.
    assert settings.chosen == "claude" and not settings.starts_by_itself
    from backend.app.services.search_choosers import ProgramChooser, chooser_of

    assert isinstance(chooser_of(user_id, settings), ProgramChooser)
