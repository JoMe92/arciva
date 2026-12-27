"""What the AI wrote about a photo can have the text of a document. So a description needs
the same permission as its photo."""

import json

import pytest
import pytest_asyncio
from sqlalchemy import delete, func, select

from backend.app import models
from backend.app.services import (
    agent,
    agent_tools,
    ai_consent,
    assistants,
    photo_analysis,
    photo_search,
    photo_source,
    photo_vectors,
    search_answers,
    search_choosers,
    search_settings,
    text_service,
)
from backend.app.services.photo_index import index_photo

from test_agent import _ask, _follow, program  # noqa: F401
from test_ai_switched_off import program_answers  # noqa: F401
from test_phone_ai import (  # noqa: F401
    SHOT,
    USER,
    _allow,
    _change,
    _describe,
    _drain,
    add_photo,
    analysis,
    chat,
    claude,
    phone_photo,
    second_account,
    seen,
    switched_on,
)
from test_photo_analysis import text_answers  # noqa: F401

pytestmark = pytest.mark.asyncio

CONTRACT = "A contract, IBAN of the user, waves in the logo."


@pytest_asyncio.fixture
async def described(switched_on, phone_photo, TestSessionLocal):  # noqa: F811
    """Adds a photo that the AI has described while it was allowed."""
    search_answers.forget_all()

    async def add(text, *, user_id=USER, **values):
        photo = await phone_photo(**values)
        async with TestSessionLocal() as db:
            asset = await db.get(models.Asset, photo)
            asset.user_id = user_id
            # For the search on this computer.
            asset.texts = {"description": text}
            db.add(
                models.PhotoAnalysis(
                    asset_id=photo,
                    user_id=user_id,
                    status=models.AnalysisStatus.DONE,
                    description=text,
                    search_words=text.lower().replace(",", "").split(),
                    score=70,
                    details={
                        **{"technique": 70, "composition": 70, "subject": 70},
                        "intent": text,
                        "reasons": dict.fromkeys(
                            ("technique", "composition", "subject"), text
                        ),
                    },
                    finished_at=func.now(),
                )
            )
            await db.flush()
            index_photo(asset)
            await db.commit()
        return photo

    return add


@pytest_asyncio.fixture
async def neighbour(described, second_account, TestSessionLocal):  # noqa: F811
    """A second account that has allowed all photos of its phone."""
    with second_account() as user_id:
        pass
    async with TestSessionLocal() as db:
        await ai_consent.save(db, user_id, "yes")
        on = photo_analysis.AnalysisSettings(enabled=True)
        await photo_analysis.save_settings(db, user_id, on)
        await db.commit()
    await described("The bill of a neighbour, waves.", user_id=user_id)
    yield user_id
    async with TestSessionLocal() as db:
        off = photo_analysis.AnalysisSettings()
        await photo_analysis.save_settings(db, user_id, off)
        await db.commit()


@pytest.fixture
def ask(TestSessionLocal):
    async def _search(user_id=USER, question="waves"):
        search_answers.forget_all()
        async with TestSessionLocal() as db:
            try:
                return (await photo_search.find_photos(db, user_id, question)).asset_ids
            except assistants.NotReady:
                return []

    return _search


async def test_no_description_is_sent_after_a_no(
    client,
    described,
    neighbour,
    ask,
    chat,  # noqa: F811
    program_answers,  # noqa: F811
    text_answers,  # noqa: F811
):
    camera = await described("Waves of a camera.", source=None, kind=None)
    contract = await described(CONTRACT)
    call = await chat()

    async def sent():
        """All that leaves this computer: a search, the embeddings and the assistant."""
        program_answers.clear()
        text_answers.clear()
        await ask()
        while await photo_vectors._store_some(USER, "key"):
            pass
        lines = await call("find_photos", words="IBAN")
        details = await call("photo_details", photo=call.n(contract))
        return f"{program_answers} {text_answers} {lines} {details}"

    await _allow(client, "no")
    text = await sent()
    assert "Waves of a camera." in text
    assert "contract" not in text.lower() and "IBAN" not in text
    # The assistant still knows that there is this photo.
    assert call.n(contract) in await call("find_photos", words="p.jpg")
    details = json.loads(await call("photo_details", photo=call.n(contract)))
    assert details["name"] == "p.jpg" and details["taken_at"] is None
    assert "not allowed" in details["description"]
    assert "not allowed" in details["ai_rating"]
    notes = await client.post(
        "/v1/ai/notes", json={"asset_ids": [str(contract), str(camera)]}
    )
    assert list(notes.json()) == [str(camera)]

    # The second account said yes, and nobody has asked it anything else.
    program_answers.clear()
    text_answers.clear()
    await ask(neighbour)
    assert "The bill of a neighbour" in f"{program_answers} {text_answers}"
    text_answers.clear()
    assert await photo_vectors._store_some(neighbour, "key")
    assert "The bill of a neighbour" in str(text_answers)

    # Nothing was deleted.
    await _allow(client, "yes")
    assert "IBAN" in await sent()
    details = json.loads(await call("photo_details", photo=call.n(contract)))
    assert details["ai_rating"]["suggested_stars"]


@pytest.mark.parametrize("left_out", ["raw", "jpeg"])
async def test_one_file_of_a_shot_is_enough(
    client, described, ask, chat, program_answers, left_out  # noqa: F811
):
    """Also if the file itself would be allowed."""
    names = {"raw": "IMG_81.dng", "jpeg": "IMG_81.jpg"}
    other = "jpeg" if left_out == "raw" else "raw"
    await described("Hidden.", name=names[left_out], **SHOT, source="unknown")
    photo = await described(CONTRACT, name=names[other], **SHOT, source=None, kind=None)
    await _allow(client, "photos")
    await ask()
    assert "contract" not in str(program_answers)
    call = await chat()
    assert "contract" not in await call("photo_details", photo=call.n(photo))
    await _allow(client, "yes")
    await ask()
    assert "contract" in str(program_answers)


@pytest.mark.parametrize("place", ["search", "embeddings"])
async def test_a_no_counts_after_the_descriptions_were_read(
    client,
    described,
    ask,
    program_answers,  # noqa: F811
    text_answers,  # noqa: F811
    TestSessionLocal,
    monkeypatch,
    place,
):
    await described(CONTRACT)
    await _allow(client, "yes")
    where = photo_search if place == "search" else photo_vectors
    load = where.load_documents

    async def load_and_refuse(db, *arguments, **more):
        found = await load(db, *arguments, **more)
        await db.close()
        async with TestSessionLocal() as own:
            await ai_consent.save(own, USER, "no")
            await own.commit()
        return found

    monkeypatch.setattr(where, "load_documents", load_and_refuse)
    if place == "search":
        await ask()
    else:
        assert not await photo_vectors._store_some(USER, "key")
    assert "contract" not in f"{program_answers} {text_answers}"


async def test_photos_that_may_not_be_sent_do_not_hold_up_the_comparison(
    client,
    described,
    ask,
    text_answers,  # noqa: F811
    program_answers,  # noqa: F811
    TestSessionLocal,
    monkeypatch,
):
    """Without 90 % of the vectors, the search gives the comparison up."""
    monkeypatch.setattr(photo_search, "CANDIDATES", 1)
    monkeypatch.setattr(photo_vectors, "BATCH", 2)
    for number in range(5):
        await described(f"{CONTRACT} {number}")
    allowed = [
        await described(f"Waves {number}.", source=None, kind=None)
        for number in range(3)
    ]
    # One is only left out because of its other file.
    await described("Hidden.", name="IMG_82.jpg", **SHOT)
    await described(CONTRACT, name="IMG_82.dng", source=None, kind=None, **SHOT)
    await _allow(client, "no")
    rounds = 0
    while await photo_vectors._store_some(USER, "key"):
        rounds += 1
    assert rounds == 2
    async with TestSessionLocal() as db:
        assert await photo_vectors.count_prepared(db, USER) == (3, 3)
        settings = search_settings.with_key(
            await search_settings.load(db, USER), "key-of-the-user"
        )
        await search_settings.save(db, USER, settings._replace(prepare=True))
        await db.commit()
    text_answers.clear()
    found = await ask()
    assert [path for path, _ in text_answers][0] == "embeddings"
    assert set(found) <= set(allowed)
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.AppSetting).where(
                models.AppSetting.key.startswith(search_settings.SETTINGS)
            )
        )
        await db.commit()


async def test_earlier_answers_are_not_sent_again_after_a_no(
    client, described, program, TestSessionLocal  # noqa: F811
):
    """What the assistant has said about a photo is part of its next question."""
    await described(CONTRACT)
    await _allow(client, "yes")
    program.plan()
    await _follow(client, await _ask(client, "What is in my contract?"))
    async with TestSessionLocal() as db:
        [turn] = await db.scalars(
            select(models.AgentTurn).where(models.AgentTurn.user_id == USER)
        )
        turn.answer = {**turn.answer, "text": "Your IBAN is on it."}
        await db.commit()
    await _allow(client, "no")
    await _follow(client, await _ask(client, "And now?"))
    asked = program.call()["asked"]
    assert "What is in my contract?" in asked and "IBAN" not in asked
    # Those since then stay, and all of them after a new yes.
    await _follow(client, await _ask(client, "Third"))
    assert "You: All done." in program.call()["asked"]
    await _allow(client, "yes")
    await _follow(client, await _ask(client, "Fourth"))
    assert "IBAN" in program.call()["asked"]


@pytest.mark.parametrize("answer", ["yes", "no"])
async def test_a_no_counts_before_the_second_attempt(
    client,
    described,
    ask,
    program_answers,  # noqa: F811
    TestSessionLocal,
    monkeypatch,
    answer,
):
    """If the service for texts fails, the program gets the same descriptions."""
    contract = await described(CONTRACT)
    await described("Waves of a camera.", source=None, kind=None)
    await _allow(client, "yes")
    tried = []

    async def fail(path, body, timeout, key):
        tried.append(str(body))
        async with TestSessionLocal() as own:
            await ai_consent.save(own, USER, answer)
            await own.commit()
        raise text_service.Unavailable("no answer")

    service = search_choosers.ServiceChooser("key")
    monkeypatch.setattr(photo_search, "chooser_of", lambda *_: service)
    monkeypatch.setattr(text_service, "_post", fail)
    found = await ask()
    assert len(tried) == 1 and "contract" in tried[0]
    if answer == "yes":
        assert "contract" in str(program_answers) and found
    else:
        assert not program_answers and contract not in found


async def test_the_assistant_finds_no_photo_by_what_it_may_not_read(
    client, described, chat, TestSessionLocal  # noqa: F811
):
    contract = await described(CONTRACT)
    camera = await described("An IBAN on a wall.", source=None, kind=None)
    async with TestSessionLocal() as db:
        asset = await db.get(models.Asset, contract)
        asset.metadata_json = {"EXIF:Model": "Pixel 10", "XMP:Title": "Rent"}
        index_photo(asset)
        await db.commit()
    call = await chat()

    async def found(words, **more):
        """Those of the two photos in the lines, and in the list for other tools."""
        lines = await call("find_photos", words=words, show=300, **more)
        numbers = {str(call.turn.photos.of(id_)): id_ for id_ in both}
        shown = {id_ for n, id_ in numbers.items() if f"\n{n}|" in lines}
        lists = [name for name in call.turn.lists if name.startswith("found")]
        api = agent_tools.Api(client, USER)
        listed = [await call.turn.lists.pop(name).read(api) for name in lists]
        assert shown == both.intersection(*listed or [()]), lines
        return shown

    both, only = {str(contract), str(camera)}, {str(camera)}
    await _allow(client, "yes")
    assert await found("IBAN") == both
    assert await found("rent") == {str(contract)}
    await _allow(client, "no")
    for more in ({}, {"best_first": True}):
        assert await found("IBAN", **more) == only
    assert await found("rent") == set()
    assert await found("p.jpg iban") == only
    # Name and camera tell nothing about the content.
    assert await found("p.jpg") == both
    assert await found("pixel") == {str(contract)}
    # Nothing changes for the user.
    filters = json.dumps({"search": "IBAN"})
    page = await client.get(
        "/v1/image-hub/assets", params={"mode": "all", "filters": filters}
    )
    assert both <= {photo["asset_id"] for photo in page.json()["assets"]}


@pytest.mark.parametrize("by", ["ai", "assistant"])
async def test_why_a_photo_has_its_stars_needs_the_same_permission(
    client, described, chat, TestSessionLocal, by  # noqa: F811
):
    contract = await described(CONTRACT)
    basis = {"by": by, "reason": CONTRACT, "at": "2026-12-27T10:00:00Z"}
    async with TestSessionLocal() as db:
        state = await db.scalar(
            select(models.MetadataState)
            .join(models.ProjectAsset)
            .where(models.ProjectAsset.asset_id == contract)
        )
        state.rating, state.rating_basis = 2, basis
        await db.commit()
    call = await chat()
    await _allow(client, "yes")
    said = (await call.details(contract))["in_project"]
    assert said["stars_by"]["reason"] == CONTRACT
    await _allow(client, "no")
    details = await call.details(contract)
    assert "IBAN" not in str(details)
    assert details["in_project"]["stars"] == 2
    assert details["in_project"]["stars_by"]["by"] == by


@pytest.mark.parametrize("then", ["no", "photos"])
async def test_a_yes_during_an_answer_counts_for_what_it_tells(
    client, described, program, monkeypatch, then  # noqa: F811
):
    """Otherwise the answer would look as if it was given without the photos."""
    await described(CONTRACT)
    await _allow(client, "no")
    work = assistants.work

    async def answer(*arguments, **more):
        async for _ in work(*arguments, **more):
            pass
        await _allow(client, "yes")
        yield "Your IBAN is on it."

    monkeypatch.setattr(assistants, "work", answer)
    last = (await _follow(client, await _ask(client, "What is in it?")))[-1]
    assert last["text"] == "Your IBAN is on it."
    monkeypatch.setattr(assistants, "work", work)
    await _allow(client, then)
    await _follow(client, await _ask(client, "And now?"))
    asked = program.call()["asked"]
    assert "What is in it?" in asked and "IBAN" not in asked
    await _allow(client, "yes")
    await _follow(client, await _ask(client, "Third"))
    assert "IBAN" in program.call()["asked"]


async def test_a_yes_of_another_account_changes_no_answer(
    client, described, neighbour, program, monkeypatch, TestSessionLocal  # noqa: F811
):
    await described(CONTRACT)
    await _allow(client, "no")
    work = assistants.work

    async def answer(*arguments, **more):
        agent.allow(neighbour, "yes")
        async for written in work(*arguments, **more):
            yield written

    monkeypatch.setattr(assistants, "work", answer)
    await _follow(client, await _ask(client, "Hello"))
    async with TestSessionLocal() as db:
        answers = await db.scalars(
            select(models.AgentTurn.answer).where(models.AgentTurn.user_id == USER)
        )
        assert [one["phone"] for one in answers] == ["no"]


async def test_the_steps_of_earlier_answers_are_not_sent_again_after_a_no(
    client, described, program, TestSessionLocal  # noqa: F811
):
    """They have the words of a search and the names of masks."""
    await described(CONTRACT)
    await _allow(client, "yes")
    await _follow(client, await _ask(client, "Find it"))
    async with TestSessionLocal() as db:
        [turn] = await db.scalars(
            select(models.AgentTurn).where(models.AgentTurn.user_id == USER)
        )
        label = "Searching “IBAN of the landlord”"
        steps = [{"label": label, "state": "done"}]
        turn.answer = {**turn.answer, "steps": steps, "undo": "possible"}
        turn.undo = [{"kind": "look", "name": "x"}]
        await db.commit()
    await _follow(client, await _ask(client, "Second"))
    assert "Changed: Searching “IBAN" in program.call()["asked"]
    await _allow(client, "no")
    await _follow(client, await _ask(client, "Third"))
    asked = program.call()["asked"]
    assert "Find it" in asked and "landlord" not in asked


async def test_an_interrupted_answer_goes_on_without_its_steps_after_a_no(
    client, described, program, TestSessionLocal  # noqa: F811
):
    await described(CONTRACT)
    await _allow(client, "yes")
    path = await _ask(client, "Find it")
    await _follow(client, path)
    for consent, sent in (("no", False), ("yes", True)):
        async with TestSessionLocal() as db:
            [turn] = await db.scalars(
                select(models.AgentTurn).where(models.AgentTurn.user_id == USER)
            )
            steps = [{"label": "Searching “IBAN”", "state": "done"}]
            changed = {"state": "stopped", "steps": steps}
            turn.answer = {**turn.answer, **changed}
            await db.commit()
        await _allow(client, consent)
        assert (await client.post(f"{path}:continue")).status_code < 300
        await _follow(client, path)
        asked = program.call()["asked"]
        assert "You were interrupted" in asked
        assert ("IBAN" in asked) == sent


async def test_a_no_counts_before_the_program_is_started_again(
    client, described, program, TestSessionLocal, monkeypatch  # noqa: F811
):
    await described(CONTRACT)
    await _allow(client, "yes")
    await _follow(client, await _ask(client, "First"))
    async with TestSessionLocal() as db:
        [turn] = await db.scalars(
            select(models.AgentTurn).where(models.AgentTurn.user_id == USER)
        )
        turn.answer = {**turn.answer, "text": "Your IBAN is on it."}
        await db.commit()
    end = assistants._end

    async def end_and_refuse(process):
        await end(process)
        await _allow(client, "no")

    monkeypatch.setattr(assistants, "_end", end_and_refuse)
    program.fail(times=1)
    last = (await _follow(client, await _ask(client, "Second")))[-1]
    assert (last["state"], last["problem"]) == ("failed", ai_consent.CHANGED)
    assert "IBAN" not in program.call()["asked"]


async def test_an_update_sends_nothing_of_a_phone_before_an_answer(
    client,
    described,
    neighbour,
    ask,
    program,  # noqa: F811
    analysis,  # noqa: F811
    seen,  # noqa: F811
    phone_photo,  # noqa: F811
    program_answers,  # noqa: F811
    text_answers,  # noqa: F811
    TestSessionLocal,
):
    """Version 0.53 had the AI on, and nobody had asked about the phone."""
    app = {"source": None, "kind": None, "kind_by": None}
    analysed = await described(CONTRACT, **app)
    waiting = await phone_photo(**app)
    marked = await phone_photo()
    camera = await phone_photo(**app)
    await described("Waves of a camera.", **app)
    async with TestSessionLocal() as db:
        await db.execute(
            delete(models.AppSetting).where(
                models.AppSetting.key.in_(
                    (f"{ai_consent.PREFIX}:{USER}", photo_source._DOUBTED)
                )
            )
        )
        db.add(
            models.SecurityEvent(
                user_id=USER, kind="login", device="Arciva app on Android"
            )
        )
        for photo in (analysed, waiting):
            db.add(models.AssetFolder(asset_id=photo, user_id=USER, path="DCIM/Camera"))
        for photo in (waiting, marked, camera):
            db.add(models.PhotoAnalysis(asset_id=photo, user_id=USER))
        # The answer to a request from before, which says what a photo shows.
        db.add(
            models.AgentTurn(
                user_id=USER,
                request="Before",
                answer={"state": "done", "text": "Your IBAN is on it."},
                undo=[],
            )
        )
        await db.commit()

    # The start of the new version.
    await photo_source.doubt_at_start()
    await _drain(analysis)
    assert seen == [False]
    await ask()
    while await photo_vectors._store_some(USER, "key"):
        pass
    await _follow(client, await _ask(client, "What do you know?"))
    everything = f"{program_answers} {text_answers} {program.call()['asked']}"
    assert "Waves of a camera." in everything
    assert "IBAN" not in everything and "contract" not in everything

    async with TestSessionLocal() as db:
        assert await ai_consent.load(db, neighbour) == "yes"
    text_answers.clear()
    await ask(neighbour)
    assert "The bill of a neighbour" in f"{program_answers} {text_answers}"
    assert (await client.get("/v1/ai")).json()["enabled"]


def test_an_answer_from_before_counts_as_a_yes():
    assert not ai_consent.includes("no", None)
    assert not ai_consent.includes("photos", "yes")
    assert ai_consent.includes("photos", "no")
    assert ai_consent.includes("yes", None)
    assert agent.Shown().phone is None
