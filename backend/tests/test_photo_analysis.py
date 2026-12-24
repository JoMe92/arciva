import io
import json
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import pytest_asyncio
from PIL import Image
from sqlalchemy import select, update

from backend.app import models
from backend.app.imaging import common_jpeg, read_exif
from backend.app.services import (
    assistants,
    photo_search,
    photo_suggestions,
    photo_vectors,
    text_service,
    upright,
)
from backend.app.services.photo_opinion import PhotoOpinion

from test_image_pipeline import add_photo  # noqa: F401
from test_turning import _photo

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
ANSWER = {
    "description": "A bridge in the fog.",
    "search_words": ["Bridge", "mist", "bridge"],
    "rotate_clockwise": 0,
    "technique": 80,
    "composition": 85,
    "subject": 90,
}

# Answers like Claude Code, and notes how it was called.
PROGRAM = """#!{python}
import json, os, pathlib, sys
here = pathlib.Path({folder!r})
if sys.argv[1:] == ["auth", "status"]:
    print(json.dumps({{"loggedIn": (here / "signed-in").exists()}}))
    sys.exit()
(here / "call.json").write_text(json.dumps([sys.argv, dict(os.environ), sys.stdin.read()]))
(here / "niceness").write_text(str(os.nice(0)))
print(json.dumps({{"type": "system"}}))
print((here / "result.json").read_text())
"""


@pytest.fixture
def claude(tmp_path, test_settings, monkeypatch):
    import sys

    if sys.platform == "win32":
        pytest.skip("Windows does not run the script that stands in for the program")
    folder = tmp_path / "program"
    folder.mkdir()
    program = folder / "claude"
    program.write_text(PROGRAM.format(python=sys.executable, folder=str(folder)))
    program.chmod(0o755)
    (folder / "signed-in").touch()
    monkeypatch.setattr(test_settings, "claude_path", str(program))
    monkeypatch.setattr(assistants, "get_settings", lambda: test_settings)

    def answer(**changes):
        result = {"type": "result", "structured_output": {**ANSWER, **changes}}
        (folder / "result.json").write_text(json.dumps(result))

    def fail(status, text=""):
        result = {
            "type": "result",
            "is_error": True,
            "api_error_status": status,
            "result": text,
        }
        (folder / "result.json").write_text(json.dumps(result))

    answer()
    claude_code_folder = folder
    return type(
        "Claude",
        (),
        {
            "answer": staticmethod(answer),
            "fail": staticmethod(fail),
            "folder": claude_code_folder,
        },
    )


@pytest.fixture
def analysis(app, TestSessionLocal, monkeypatch):
    from backend.app.services import photo_analysis

    monkeypatch.setattr(photo_analysis, "SessionLocal", TestSessionLocal)
    return photo_analysis


@pytest_asyncio.fixture
async def switched_on(client, claude, analysis):
    response = await client.put("/v1/ai", json={"enabled": True})
    assert response.status_code == 200, response.text
    yield response.json()
    await client.put("/v1/ai", json={"enabled": False})


@pytest.fixture
def import_photo(add_photo, TestSessionLocal, monkeypatch):  # noqa: F811
    from backend.worker import worker

    monkeypatch.setattr(worker, "SessionLocal", TestSessionLocal)

    async def _import(data):
        asset = await add_photo(data, imported=False)
        assert (await worker.ingest_asset({}, str(asset.id))).get("ok")
        return asset

    _import.project_id = add_photo.project_id
    return _import


async def _link(db, asset_id):
    project = models.Project(user_id=USER, title="Photos")
    db.add(project)
    await db.flush()
    link = models.ProjectAsset(
        user_id=USER, project_id=project.id, asset_id=uuid.UUID(str(asset_id))
    )
    db.add(link)
    await db.flush()
    db.add(models.MetadataState(link_id=link.id))
    await db.commit()
    return link.id


async def _state(db, link_id):
    return await db.scalar(
        select(models.MetadataState)
        .where(models.MetadataState.link_id == link_id)
        .execution_options(populate_existing=True)
    )


@pytest.mark.asyncio
async def test_needs_a_sign_in(client, claude, analysis):
    (claude.folder / "signed-in").unlink()
    state = (await client.get("/v1/ai")).json()
    assert state["installed"] and not state["signed_in"] and not state["enabled"]
    assert state["sign_in_command"].endswith("auth login")
    assert (await client.put("/v1/ai", json={"enabled": True})).status_code == 409
    assert (await client.post("/v1/ai/photos")).status_code == 409


@pytest.mark.asyncio
async def test_photo_is_described_and_a_rating_suggested(
    client, claude, analysis, switched_on, import_photo, db_session, monkeypatch
):
    monkeypatch.setenv("SECRET_KEY", "of-the-server")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "of-somebody")
    asset = await import_photo(_photo((640, 401)))
    link_id = await _link(db_session, asset.id)
    # The import queued it on its own.
    assert (await client.get("/v1/ai")).json()["waiting"] == 1
    assert await analysis.analyze_waiting({})

    state = await _state(db_session, link_id)
    # Only the user decides.
    assert (state.rating, state.picked) == (0, False)
    detail = (await client.get(f"/v1/assets/{asset.id}")).json()
    assert detail["description"] == ANSWER["description"]
    assert (detail["ai_rating"], detail["ai_pick"]) == (5, True)
    found = await client.get(
        "/v1/image-hub/matches",
        params={
            "filters": json.dumps({"search": "bridge"}),
            "project_id": str(import_photo.project_id),
        },
    )
    assert str(asset.id) in found.text
    stored = await db_session.get(models.Asset, asset.id, populate_existing=True)
    from backend.app.storage import PosixStorage

    path = PosixStorage.from_env().path_from_key(stored.storage_uri)
    metadata = read_exif(path)[2]
    assert metadata["XMP:Description"] == ANSWER["description"]
    assert "XMP:Rating" not in metadata

    arguments, environment, _ = json.loads((claude.folder / "call.json").read_text())
    assert arguments[arguments.index("--tools") + 1] == ""
    assert "Answer in English" in arguments[-1]
    assert not {"SECRET_KEY", "ANTHROPIC_API_KEY"} & environment.keys()
    assert environment["CLAUDE_CONFIG_DIR"].endswith(str(USER))
    # Imports and requests go first.
    assert int((claude.folder / "niceness").read_text()) >= 10
    assert not await analysis.analyze_waiting({})


@pytest.mark.asyncio
async def test_photo_is_turned_upright(
    client, claude, analysis, switched_on, import_photo, db_session
):
    claude.answer(rotate_clockwise=90, technique=20, composition=20, subject=20)
    asset = await import_photo(_photo((641, 402)))
    await analysis.analyze_waiting({})
    detail = (await client.get(f"/v1/assets/{asset.id}")).json()
    assert (detail["width"], detail["height"]) == (402, 641)
    assert (detail["ai_rating"], detail["ai_pick"]) == (1, False)


@pytest.mark.asyncio
async def test_older_photo_is_turned_here_before_it_is_sent(
    client, claude, analysis, switched_on, import_photo, db_session, monkeypatch
):
    asset = await import_photo(_photo((643, 404)))
    seen = []

    async def look_at(jpeg, *, user_id):
        with Image.open(io.BytesIO(jpeg)) as image:
            seen.append(image.width < image.height)
        # Another opinion does not count any more.
        return PhotoOpinion("A bridge.", [], 2, 50, 50, 50)

    monkeypatch.setattr(analysis, "look_at", look_at)
    monkeypatch.setattr(upright, "is_available", lambda: True)
    monkeypatch.setattr(upright, "find_turn", lambda _: 1)
    await analysis.analyze_waiting({})
    detail = (await client.get(f"/v1/assets/{asset.id}")).json()
    assert (seen, detail["width"], detail["height"]) == ([True], 404, 643)


@pytest.mark.asyncio
async def test_work_of_a_person_stays(
    client, claude, analysis, switched_on, import_photo, db_session
):
    claude.answer(rotate_clockwise=90)
    asset = await import_photo(_photo((642, 403)))
    link_id = await _link(db_session, asset.id)
    await db_session.execute(
        update(models.MetadataState)
        .where(models.MetadataState.link_id == link_id)
        .values(rating=2, edits={"quick_fix": {"exposure": {"exposure": 0.5}}})
    )
    await db_session.execute(
        update(models.Asset)
        .where(models.Asset.id == asset.id)
        .values(metadata_json={"XMP:Description": "Unser Garten"})
    )
    await db_session.commit()
    await analysis.analyze_waiting({})
    state = await _state(db_session, link_id)
    assert (state.rating, state.picked) == (2, False)
    detail = (await client.get(f"/v1/assets/{asset.id}")).json()
    assert detail["description"] == "Unser Garten"
    assert (detail["width"], detail["height"]) == (642, 403)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "status, text", [(401, "Not logged in"), (429, "usage limit reached"), (529, "")]
)
async def test_photos_wait_while_claude_is_not_available(
    client, claude, analysis, switched_on, import_photo, db_session, status, text
):
    claude.fail(status, text)
    asset = await import_photo(_photo((650, status)))
    paused = {}
    assert await analysis.analyze_waiting(paused)
    # Nobody asks again before the pause is over.
    assert not await analysis.analyze_waiting(paused)
    state = (await client.get("/v1/ai")).json()
    assert state["waiting"] == 1 and state["problem"]
    claude.answer()
    assert await analysis.analyze_waiting({})
    state = (await client.get("/v1/ai")).json()
    assert state["waiting"] == 0 and state["problem"] is None
    row = await db_session.get(models.PhotoAnalysis, asset.id, populate_existing=True)
    assert row.attempts == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("broken", ["answer", "storage"])
async def test_gives_up_after_three_attempts(
    client, claude, analysis, switched_on, import_photo, monkeypatch, broken
):
    if broken == "answer":
        claude.answer(rotate_clockwise="up")
    else:

        async def fail(*_):
            raise RuntimeError("disk full")

        monkeypatch.setattr(analysis, "apply_opinion", fail)
    before = (await client.get("/v1/ai")).json()["failed"]
    await import_photo(_photo((660 + len(broken), 405)))
    for _ in range(3):
        assert await analysis.analyze_waiting({})
    assert not await analysis.analyze_waiting({})
    assert (await client.get("/v1/ai")).json()["failed"] == before + 1


@pytest.mark.asyncio
async def test_library_only_on_request(
    client, claude, analysis, import_photo, db_session
):
    asset = await import_photo(_photo((670, 406)))
    assert await db_session.get(models.PhotoAnalysis, asset.id) is None
    await client.put("/v1/ai", json={"enabled": True})
    assert await db_session.get(models.PhotoAnalysis, asset.id) is None
    state = (await client.post("/v1/ai/photos")).json()
    assert state["waiting"] >= 1 and state["new"] == 0
    # Switching off forgets the photos that wait.
    state = (await client.put("/v1/ai", json={"enabled": False})).json()
    assert state["waiting"] == 0
    assert not await analysis.analyze_waiting({})


def test_rating_keeps_other_values_of_a_sidecar(tmp_path):
    from backend.app.services.annotations import _write_annotations_sync, sidecar_path

    raw = tmp_path / "photo.arw"
    raw.write_bytes(_photo())
    _write_annotations_sync(
        raw, models.MetadataState(rating=3), "Zeile\n-XMP:Rating=1\nü"
    )
    _write_annotations_sync(raw, models.MetadataState(rating=5))
    metadata = read_exif(Path(sidecar_path(raw)))[2]
    assert metadata["XMP:Description"] == "Zeile -XMP:Rating=1 ü"
    assert metadata["XMP:Rating"] == 5


async def _analyzed(db, asset_id, score, description="A photo.", words=()):
    row = models.PhotoAnalysis(
        asset_id=asset_id,
        user_id=USER,
        status=models.AnalysisStatus.DONE,
        description=description,
        search_words=list(words),
        score=score,
    )
    await db.merge(row)
    await db.commit()


@pytest.mark.asyncio
async def test_suggestions_are_taken_over_and_back(
    client, add_photo, db_session  # noqa: F811
):
    project = add_photo.project_id
    free, rated, unseen = [await add_photo(_photo((700 + n, 300))) for n in range(3)]
    for asset in (free, rated):
        await _analyzed(db_session, asset.id, 72)
    base = f"/v1/projects/{project}/assets"
    await client.post(
        f"{base}/interactions:apply", json={"asset_ids": [str(rated.id)], "rating": 1}
    )

    async def ratings():
        items = (await client.get(base)).json()
        params = {"project_id": str(project)}
        found = (await client.get("/v1/ai/suggestions", params=params)).json()
        return {
            i["id"]: (i["rating"], found.get(i["id"], {}).get("rating")) for i in items
        }

    ids = [str(a.id) for a in (free, rated, unseen)]
    before = await ratings()
    assert [before[i] for i in ids] == [(0, 4), (1, 4), (0, None)]
    body = {"asset_ids": ids, "project_id": str(project)}
    done = (await client.post("/v1/ai/ratings:accept", json=body)).json()
    assert (done["photos"], done["kept"], done["without_project"]) == (1, 1, 0)
    assert [(await ratings())[i][0] for i in ids] == [4, 1, 0]
    undo = {"links": done["links"]}
    assert (await client.post("/v1/ai/ratings:take-back", json=undo)).status_code == 204
    assert await ratings() == before


@pytest.mark.asyncio
async def test_picks_are_the_best_of_the_whole_library(
    add_photo, db_session  # noqa: F811
):
    # Photos of other tests are in the same library.
    await db_session.execute(update(models.PhotoAnalysis).values(score=60))
    await db_session.commit()
    assets = [await add_photo(_photo((720 + n, 300))) for n in range(5)]
    scores = [99, 98, 97, 96, 84]
    for asset, score in zip(assets, scores):
        await _analyzed(db_session, asset.id, score)
    ids = [a.id for a in assets]
    found = await photo_suggestions.load_suggestions(db_session, USER, ids)
    # Three in a small library, however good the next one is.
    assert [found[i].pick for i in ids] == [True, True, True, False, False]
    for asset in assets:
        await _analyzed(db_session, asset.id, 60)


@pytest.mark.asyncio
async def test_star_filter_counts_suggestions(
    client, add_photo, db_session  # noqa: F811
):
    project = add_photo.project_id
    names = ("suggested", "weak", "own", "low", "picked", "plain", "foreign")
    photos = {
        name: await add_photo(_photo((760 + n, 310))) for n, name in enumerate(names)
    }
    scores = {"suggested": 72, "weak": 69, "own": 10, "low": 95, "picked": 95}
    for name, score in scores.items():
        await _analyzed(db_session, photos[name].id, score)
    # The analysis of another account must not count.
    other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
    db_session.add(other)
    await db_session.flush()
    db_session.add(
        models.PhotoAnalysis(
            asset_id=photos["foreign"].id,
            user_id=other.id,
            status=models.AnalysisStatus.DONE,
            score=95,
        )
    )
    await db_session.commit()

    async def change(project_id, name, **values):
        response = await client.post(
            f"/v1/projects/{project_id}/assets/interactions:apply",
            json={"asset_ids": [str(photos[name].id)], **values},
        )
        assert response.status_code == 200, response.text

    await change(project, "own", rating=4)
    await change(project, "low", rating=2)
    await change(project, "picked", picked=True)

    async def found(stars, **params):
        filters = json.dumps(
            {"ratings": [stars], "ids": [str(p.id) for p in photos.values()]}
        )
        response = await client.get(
            "/v1/image-hub/assets",
            params={"mode": "all", "filters": filters, "limit": 50, **params},
        )
        assert response.status_code == 200, response.text
        ids = {asset["asset_id"] for asset in response.json()["assets"]}
        return {name for name, photo in photos.items() if str(photo.id) in ids}

    for scope in ({}, {"project_id": str(project)}):
        assert await found(4, **scope) == {"suggested", "own"}
        assert await found(5, **scope) == set()
        assert await found(1, **scope) == {"suggested", "weak", "own", "low"}

    # The library shows the state of the project a photo was added to last.
    link_id = await _link(db_session, photos["suggested"].id)
    link = await db_session.get(models.ProjectAsset, link_id)
    # SQLite notes whole seconds, and both links may be from the same one.
    link.added_at = datetime.now(timezone.utc) + timedelta(days=1)
    await db_session.commit()
    await change(link.project_id, "suggested", rating=1)
    assert await found(4) == {"own"}
    assert await found(4, project_id=str(project)) == {"suggested", "own"}


@pytest.mark.asyncio
async def test_search_by_meaning(
    client, switched_on, add_photo, db_session, monkeypatch  # noqa: F811
):
    project = str(add_photo.project_id)
    forest, beach, city = [await add_photo(_photo((740 + n, 300))) for n in range(3)]
    await _analyzed(db_session, forest.id, 50, "A path below trees.", ["autumn"])
    await _analyzed(db_session, beach.id, 50, "Waves and sand.", ["seaside"])
    await _analyzed(db_session, city.id, 50, "Houses.", ["street"])
    asked = []

    async def ask(user_id, *, instructions, text, schema, **_):
        asked.append(text)
        if "groups" in schema["properties"]:
            return {"groups": [["forest", "trees"], ["coast", "waves"]]}
        lines = [line for line in text.splitlines() if line[:1].isdigit()]
        wanted = [n for n, line in enumerate(lines, 1) if "Waves" in line]
        wanted += [n for n, line in enumerate(lines, 1) if "trees" in line]
        # Numbers that are not in the list, and a repetition.
        return {"photos": [*wanted, 99, 0, *wanted]}

    monkeypatch.setattr(assistants, "ask", ask)
    question = {"question": " Wald  oder Meer ", "project_id": project}
    answer = (await client.post("/v1/ai/search", json=question)).json()
    best = [str(beach.id), str(forest.id)]
    assert answer == {"photos": best, "searched": 3}
    assert len(asked) == 1 and "Question: Wald oder Meer\n" in asked[0]

    # In a large library, only the best candidates are read.
    monkeypatch.setattr(photo_search, "CANDIDATES", 2)
    answer = (await client.post("/v1/ai/search", json=question)).json()
    assert answer["photos"] == best
    assert "Houses" not in asked[-1]

    # The library shows them in this order.
    filters = json.dumps({"ids": best})
    page = await client.get("/v1/image-hub/assets", params={"filters": filters})
    assert [a["asset_id"] for a in page.json()["assets"]] == best

    async def fail(*_, **__):
        raise assistants.LimitReached("The limit is reached.")

    monkeypatch.setattr(assistants, "ask", fail)
    response = await client.post("/v1/ai/search", json=question)
    assert (response.status_code, response.json()["detail"]) == (
        503,
        "The limit is reached.",
    )


@pytest.fixture
def text_answers(monkeypatch, TestSessionLocal):
    """A service that knows two meanings: the sea, and everything else."""
    calls = []

    async def post(path, body, timeout):
        calls.append((path, body))
        if path == "embeddings":
            rows = []
            for index, text in enumerate(body["input"]):
                sea = any(word in text for word in ("Meer", "Waves", "Boats"))
                vector = [0.0] * body["dimensions"]
                vector[0 if sea else 1] = 1.0
                rows.append({"index": index, "embedding": vector})
            return {"data": rows[::-1]}
        content = json.dumps({"photos": [1]})
        return {"choices": [{"message": {"content": content}}]}

    monkeypatch.setattr(text_service, "configured", lambda: True)
    monkeypatch.setattr(text_service, "_post", post)
    monkeypatch.setattr(photo_vectors, "SessionLocal", TestSessionLocal)
    return calls


@pytest.mark.asyncio
async def test_search_with_embeddings(
    client, switched_on, add_photo, db_session, monkeypatch, text_answers  # noqa: F811
):
    monkeypatch.setattr(photo_search, "CANDIDATES", 1)
    project = str(add_photo.project_id)
    beach, city = [await add_photo(_photo((760 + n, 300))) for n in range(2)]
    await _analyzed(db_session, beach.id, 50, "Waves and sand.")
    await _analyzed(db_session, city.id, 50, "Houses.")
    question = {"question": "Urlaub am Meer", "project_id": project}

    while await photo_vectors.store_missing():
        pass
    text_answers.clear()
    answer = await client.post("/v1/ai/search", json=question)
    assert answer.json() == {"photos": [str(beach.id)], "searched": 2}
    # Only the question is embedded, and only the nearest photo is read.
    assert [path for path, _ in text_answers] == ["embeddings", "chat/completions"]
    assert len(text_answers[0][1]["input"]) == 1
    assert "Houses" not in text_answers[1][1]["messages"][1]["content"]

    # A new description gets a new vector.
    await _analyzed(db_session, city.id, 50, "Boats.")
    await client.post("/v1/ai/search", json=question)
    assert await photo_vectors.store_missing()
    assert not await photo_vectors.store_missing()

    # Without the service, the program of the user answers.
    async def fail(*_):
        raise text_service.Unavailable("no answer")

    async def ask(*_, schema, **__):
        return (
            {"groups": [["waves"]]}
            if "groups" in schema["properties"]
            else {"photos": [1]}
        )

    monkeypatch.setattr(text_service, "_post", fail)
    monkeypatch.setattr(assistants, "ask", ask)
    answer = await client.post("/v1/ai/search", json=question)
    assert answer.json()["photos"] == [str(beach.id)]


@pytest.mark.asyncio
async def test_long_descriptions_keep_their_end_and_the_search_words(
    app, add_photo, db_session  # noqa: F811
):
    asset = await add_photo(_photo((780, 300)))
    detailed = "Wet stones lie on the shore. " * 45 + "A red kite is far away."
    for description, end in (
        (detailed, "A red kite is far away. seaside, toy"),
        (detailed * 3, " seaside, toy"),
    ):
        await _analyzed(db_session, asset.id, 50, description, ["seaside", "toy"])
        [document] = await photo_search.load_documents(
            db_session, USER, asset_ids=[asset.id]
        )
        assert document.text.endswith(end)
        assert len(document.text) <= photo_search._MAX_TEXT


def test_ranking_prefers_photos_with_more_ideas():
    def document(text):
        return photo_search.Document(uuid.uuid4(), text)

    both = document("a dog runs on the beach")
    one = document("dog dog dog portrait of a dog")
    none = document("a house in the city")
    groups = [["dog", "puppy"], ["beach", "seaside", "beaches"]]
    assert photo_search.rank([one, none, both], groups) == [
        both.asset_id,
        one.asset_id,
    ]


def test_pictures_for_other_programs_have_a_single_scan():
    pixels = Image.new("RGB", (64, 48), (200, 40, 40))
    source = io.BytesIO()
    pixels.save(source, "JPEG", progressive=True)
    data = common_jpeg(source.getvalue())
    assert data.count(b"\xff\xda") == 1
    with Image.open(io.BytesIO(data)) as image:
        assert (image.size, image.getpixel((9, 9))[0] > 180) == ((64, 48), True)


def test_answers_of_codex():
    def lines(*messages):
        return "\n".join(map(json.dumps, messages)).encode()

    item = {"type": "agent_message", "text": '{"photos": [1]}'}
    done = {"type": "item.completed", "item": item}
    assert assistants.read_codex(lines({"type": "turn.started"}, done)) == {
        "photos": [1]
    }
    for text, error in (
        ("unexpected status 401 Unauthorized", assistants.SignedOut),
        ("You've hit your usage limit.", assistants.LimitReached),
        ("something else", ValueError),
    ):
        with pytest.raises(error):
            assistants.read_codex(
                lines({"type": "turn.failed", "error": {"message": text}})
            )
