import asyncio
import io
import json
import uuid
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
import pytest_asyncio
from PIL import Image
from sqlalchemy import select, update

from backend.app import models
from backend.app.imaging import common_jpeg, read_exif, run_exiftool
from backend.app.services import (
    assistants,
    photo_search,
    photo_suggestions,
    photo_vectors,
    photo_words,
    search_answers,
    text_service,
    upright,
)
from backend.app.services.derivatives import create_missing_derivatives
from backend.app.services.photo_opinion import SCORES, PhotoOpinion
from backend.app.storage import PosixStorage

from test_image_pipeline import add_photo  # noqa: F401
from test_turning import _photo

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")
ANSWER = {
    "description": "A bridge in the fog.",
    "search_words": ["Bridge", "mist", "bridge"],
    "rotate_clockwise": 0,
    "intent": "A quiet picture of shapes in the fog.",
    "reasons": {
        "technique": "The rail is sharp,\nthe sky has no detail.",
        "composition": "The bridge leads into the picture.",
        "subject": "The fog gives it a mood.",
    },
    "improve": ["darken the sky", ""],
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
def analysis(app, TestSessionLocal, test_settings, monkeypatch):
    from backend.app.services import photo_analysis

    monkeypatch.setattr(photo_analysis, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(photo_analysis, "get_settings", lambda: test_settings)

    async def analyze_waiting(paused_until):
        """One round. Returns whether there were any photos."""
        running = {}
        await photo_analysis.start_waiting(paused_until, running)
        await asyncio.gather(*(look.task for look in running.values()))
        return bool(running)

    monkeypatch.setattr(
        photo_analysis, "analyze_waiting", analyze_waiting, raising=False
    )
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
    path = PosixStorage.from_env().path_from_key(stored.storage_uri)
    metadata = read_exif(path)[2]
    assert metadata["XMP:Description"] == ANSWER["description"]
    assert "XMP:Rating" not in metadata
    # The file says why, too, but not where other programs look for stars.
    assert metadata["XMP:AiScore"] == 85
    assert metadata["XMP:AiSuggestedStars"] == 5
    assert (
        metadata["XMP:AiTechniqueReason"] == "The rail is sharp, the sky has no detail."
    )
    assert metadata["XMP:AiImprove"] == "darken the sky"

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

    async def look_at(jpeg, *, user_id, of_phone=False, program=None):
        with Image.open(io.BytesIO(jpeg)) as image:
            seen.append(image.width < image.height)
        # Another opinion does not count any more.
        return PhotoOpinion("A bridge.", [], 2, 50, 50, 50)

    monkeypatch.setattr(analysis, "look_at", look_at)
    monkeypatch.setattr(upright, "is_available", lambda: True)
    monkeypatch.setattr(upright, "find_turn", lambda *_: 1)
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


@pytest.mark.parametrize("name", ["100% wool.arw", "%f.arw", "50%%-%e.arw"])
def test_percent_signs_in_the_name_of_a_sidecar(tmp_path, name, caplog):
    """exiftool would put a part of the name in their place, or a number."""
    from backend.app.services.annotations import _write_annotations_sync, sidecar_path

    raw = tmp_path / "100% %d" / name
    raw.parent.mkdir()
    raw.write_bytes(_photo())
    for stars in (3, 4):
        _write_annotations_sync(raw, models.MetadataState(rating=stars))
        assert set(raw.parent.iterdir()) == {raw, sidecar_path(raw)}
        assert read_exif(sidecar_path(raw))[2]["XMP:Rating"] == stars
    # Otherwise Arciva writes a file with less in it.
    assert "not written" not in caplog.text


@pytest.mark.parametrize("name", ["100%fertig.jpg", "on%20display.jpg", "a%.%e"])
def test_percent_signs_in_the_name_of_an_original(tmp_path, name):
    """Exports would have no date and no camera, as exiftool looks for another file."""
    from backend.app.services.export_metadata import ExportedFile, write_metadata

    folder = tmp_path / "50%de"
    folder.mkdir()
    original, exported = folder / name, folder / "exported.jpg"
    original.write_bytes(_photo())
    exported.write_bytes(_photo())
    run_exiftool(
        ["-overwrite_original", "-Artist=Jo", str(original)],
        reads=[],
        writes=[original],
    )
    before = original.read_bytes()
    write_metadata([ExportedFile(original, exported, copied=False)], False)
    assert read_exif(exported)[2]["EXIF:Artist"] == "Jo"
    assert original.read_bytes() == before
    assert set(folder.iterdir()) == {original, exported}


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
    assert (answer["photos"], answer["searched"]) == (best, 3)
    assert len(asked) == 1 and "Question: Wald oder Meer\n" in asked[0]

    # In a large library, only the best candidates are read.
    monkeypatch.setattr(photo_search, "CANDIDATES", 2)
    search_answers.forget_all()
    answer = (await client.post("/v1/ai/search", json=question)).json()
    assert answer["photos"] == best
    assert "Houses" not in asked[-1]

    # The library shows them in this order.
    filters = json.dumps({"ids": best})
    page = await client.get("/v1/image-hub/assets", params={"filters": filters})
    assert [a["asset_id"] for a in page.json()["assets"]] == best

    async def fail(*_, **__):
        reset = datetime.now(timezone.utc) + timedelta(hours=1)
        raise assistants.LimitReached("The limit is reached.", reset)

    monkeypatch.setattr(assistants, "ask", fail)
    search_answers.forget_all()
    response = await client.post("/v1/ai/search", json=question)
    assert 3500 < int(response.headers["Retry-After"]) <= 3600
    assert (response.status_code, response.json()["detail"]) == (
        503,
        "The limit is reached.",
    )


class TextCalls(list):
    """The address and the content of each request, and whose key was used."""

    def __init__(self):
        super().__init__()
        self.keys = []


@pytest.fixture
def text_answers(monkeypatch, TestSessionLocal):
    """A service that knows two meanings: the sea, and everything else."""
    calls = TextCalls()

    async def post(path, body, timeout, key):
        if key == "key-without-credit":
            raise text_service.KeyRefused("TensorX does not accept the key.")
        calls.keys.append(key)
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

    monkeypatch.setattr(text_service, "server_key", lambda: "key-of-the-server")
    monkeypatch.setattr(text_service, "_post", post)
    monkeypatch.setattr(photo_vectors, "SessionLocal", TestSessionLocal)
    monkeypatch.setattr(photo_vectors, "_paused", {})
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
    assert answer.json()["photos"] == [str(beach.id)]
    # Only the question is embedded, and only the nearest photo is read.
    assert [path for path, _ in text_answers] == ["embeddings", "chat/completions"]
    assert len(text_answers[0][1]["input"]) == 1
    assert "Houses" not in text_answers[1][1]["messages"][1]["content"]

    # A new description gets a new vector.
    await _analyzed(db_session, city.id, 50, "Boats.")
    search_answers.forget_all()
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
    search_answers.forget_all()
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
    prepared = photo_words.Prepared.of(
        (photo.asset_id.hex, photo.text) for photo in (one, none, both)
    )
    assert photo_words.rank(prepared, groups) == [
        both.asset_id.hex,
        one.asset_id.hex,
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


def _claude_error(text, error_status, /, **limit):
    info = {"type": "rate_limit_event", "rate_limit_info": limit}
    result = {"type": "result", "is_error": True, "result": text}
    result["api_error_status"] = error_status
    return "\n".join(map(json.dumps, (info, result))).encode()


@pytest.mark.parametrize(
    "type_, kind",
    [
        ("five_hour", "5-hour"),
        ("seven_day", "weekly"),
        ("seven_day_opus", "weekly"),
        ("overage", "usage"),
    ],
)
def test_limit_of_claude_has_a_name_and_an_end(type_, kind):
    reset = int(datetime.now().timestamp()) + 600
    output = _claude_error("", 429, status="rejected", rateLimitType=type_)
    with pytest.raises(assistants.LimitReached, match=f"The {kind} limit") as caught:
        assistants.read_claude(output)
    assert caught.value.resets_at is None
    for resets_at, known in ((reset, True), (reset - 1200, False), ("soon", False)):
        output = _claude_error(
            "", 429, status="rejected", rateLimitType=type_, resetsAt=resets_at
        )
        with pytest.raises(assistants.LimitReached) as caught:
            assistants.read_claude(output)
        found = caught.value.resets_at
        assert (found and found.timestamp()) == (reset if known else None)


@pytest.mark.parametrize(
    "text, status, error",
    [
        ("You've hit your session limit · resets 3pm", None, assistants.LimitReached),
        ("You've reached your Fable limit.", None, assistants.LimitReached),
        ("You're out of extra usage", None, assistants.LimitReached),
        ("Limiting requests (not your usage limit)", 429, assistants.NotReady),
        ("exceeded retry limit, last status: 503", None, assistants.NotReady),
        ("exceeded retry limit, last status: 429", None, assistants.LimitReached),
        ("The request exceeds the context limit", 400, ValueError),
        ("The image is over the size limit", 400, ValueError),
    ],
)
def test_only_limits_of_the_plan_count_as_such(text, status, error):
    # A limit that let the request pass is no reason.
    output = _claude_error(text, status, status="allowed", resetsAt=9999999999)
    with pytest.raises(error) as caught:
        assistants.read_claude(output)
    assert type(caught.value) is error
    assert getattr(caught.value, "resets_at", None) is None


def test_limit_of_codex_has_an_end():
    def reset_of(text):
        error = {"message": f"You've hit your usage limit. {text}"}
        with pytest.raises(assistants.LimitReached) as caught:
            assistants.read_codex(
                json.dumps({"type": "turn.failed", "error": error}).encode()
            )
        return caught.value.resets_at

    later = (datetime.now() + timedelta(days=3)).replace(second=0, microsecond=0)
    day = f"{later:%b} {later.day}th, {later.year} {later:%I:%M %p}"
    assert reset_of(f"Visit the page or try again at {day}.") == later.astimezone()
    assert reset_of("Try again later.") is None
    assert reset_of("Try again at Feb 31st, 2099 1:00 PM.") is None
    today = datetime.now().replace(hour=23, minute=59, second=0, microsecond=0)
    expected = today.astimezone() if today > datetime.now() else None
    assert reset_of("Try again at 11:59 PM.") == expected


@pytest.mark.asyncio
@pytest.mark.parametrize("minutes, pause", [(5, 310), (300, 900), (None, 900)])
async def test_photos_continue_when_the_limit_ends(
    client, analysis, switched_on, import_photo, monkeypatch, minutes, pause
):
    reset = minutes and datetime.now(timezone.utc) + timedelta(minutes=minutes)

    async def look_at(*_, **__):
        raise assistants.LimitReached("The weekly limit is reached.", reset)

    monkeypatch.setattr(analysis, "look_at", look_at)
    await import_photo(_photo((655, 400 + (minutes or 0))))
    paused = {}
    assert await analysis.analyze_waiting(paused)
    [until] = paused.values()
    left = until - asyncio.get_running_loop().time()
    assert pause - 30 < left <= pause
    state = (await client.get("/v1/ai")).json()
    assert state["problem"] == "The weekly limit is reached."
    shown = state["resets_at"] and datetime.fromisoformat(state["resets_at"])
    assert shown == reset

    async def answers(*_, **__):
        return PhotoOpinion("A bridge.", [], 0, 50, 50, 50)

    monkeypatch.setattr(analysis, "look_at", answers)
    assert await analysis.analyze_waiting({})
    state = (await client.get("/v1/ai")).json()
    assert (state["problem"], state["resets_at"]) == (None, None)


def _taken(size, time="2026:05:01 10:00:00"):
    exif = Image.Exif()
    exif[0x0132] = time
    with io.BytesIO() as buffer:
        Image.new("RGB", size, (90, 90, 90)).save(buffer, "JPEG", exif=exif)
        return buffer.getvalue()


@pytest.fixture
def pair_file(add_photo, db_session):  # noqa: F811
    """Adds a photo that waits for the analysis, like after an import."""

    async def _add(name, size, time="2026:05:01 10:00:00", *, waits=True, **changes):
        # The content does not matter here, a small JPEG stands in for a RAW file.
        asset = await add_photo(_taken(size, time), name)
        stored = await db_session.get(models.Asset, asset.id)
        stored.taken_at = datetime.strptime(time, "%Y:%m:%d %H:%M:%S").replace(
            tzinfo=timezone.utc
        )
        stored.width, stored.height, stored.turn = *size, 0
        for key, value in changes.items():
            setattr(stored, key, value)
        await create_missing_derivatives(db_session, stored, PosixStorage.from_env())
        if waits:
            db_session.add(
                models.PhotoAnalysis(asset_id=asset.id, user_id=stored.user_id)
            )
        await db_session.commit()
        return asset.id

    return _add


@pytest.fixture
def looks(analysis, monkeypatch):
    """The sizes of the photos the assistant was asked about."""
    seen = []

    async def look_at(jpeg, *, user_id, of_phone=False, program=None):
        with Image.open(io.BytesIO(jpeg)) as image:
            seen.append(image.size)
        return PhotoOpinion(
            look_at.description,
            ["fog"],
            look_at.quarters,
            80,
            70,
            60,
            intent="A quiet morning.",
            reasons={name: f"{name}!" for name in SCORES},
        )

    look_at.quarters, look_at.description = 0, "A bridge."
    seen_by = type("Looks", (), {"sizes": seen, "at": look_at})
    monkeypatch.setattr(analysis, "look_at", look_at)
    return seen_by


async def _results(db, *ids):
    rows = [
        await db.get(models.PhotoAnalysis, id_, populate_existing=True) for id_ in ids
    ]
    return [(r.status.value, r.description, r.score, r.search_words) for r in rows]


@pytest.mark.asyncio
async def test_pair_is_analyzed_once(
    client, analysis, switched_on, looks, pair_file, db_session
):
    raw = await pair_file("DSC_1.ARW", (300, 200))
    jpeg = await pair_file("dsc_1.jpg", (330, 220))
    while await analysis.analyze_waiting({}):
        pass
    # The JPEG, although the RAW file was first.
    assert looks.sizes == [(330, 220)]
    first, second = await _results(db_session, raw, jpeg)
    assert first == second == ("done", "A bridge.", 70, ["fog"])
    for id_ in (raw, jpeg):
        detail = (await client.get(f"/v1/assets/{id_}")).json()
        assert (detail["description"], detail["ai_rating"]) == ("A bridge.", 4)


@pytest.mark.asyncio
@pytest.mark.parametrize("names", [("A.ARW", "A.JPG"), ("B.JPG", "B.ARW")])
async def test_file_that_comes_later_takes_over_the_result(
    client, analysis, switched_on, looks, pair_file, db_session, names
):
    looks.at.quarters = 1
    first = await pair_file(names[0], (301, 200))
    while await analysis.analyze_waiting({}):
        pass
    second = await pair_file(names[1], (331, 220))
    while await analysis.analyze_waiting({}):
        pass
    assert len(looks.sizes) == 1
    # Turned like the first one.
    detail = (await client.get(f"/v1/assets/{second}")).json()
    assert (detail["width"], detail["height"]) == (220, 331)
    results = await _results(db_session, first, second)
    assert results[0] == results[1]


@pytest.mark.asyncio
async def test_upright_file_is_not_turned_like_the_other(
    client, analysis, switched_on, looks, pair_file
):
    looks.at.quarters = 1
    await pair_file("U.JPG", (302, 200))
    raw = await pair_file("U.ARW", (220, 332))
    while await analysis.analyze_waiting({}):
        pass
    detail = (await client.get(f"/v1/assets/{raw}")).json()
    assert (len(looks.sizes), detail["width"], detail["height"]) == (1, 220, 332)


@pytest.mark.asyncio
async def test_photos_that_are_no_pair_are_analyzed_each(
    client, analysis, switched_on, looks, pair_file, db_session
):
    other = models.User(email=f"{uuid.uuid4()}@example.com", password_hash="x")
    db_session.add(other)
    await db_session.commit()
    # The same name on another day, another name, and the photo of another account.
    await pair_file("N.JPG", (303, 200))
    await pair_file("N.ARW", (304, 200), "2026:05:02 10:00:00")
    await pair_file("M.ARW", (305, 200))
    await pair_file("O.JPG", (306, 200))
    await pair_file("O.ARW", (307, 200), waits=False, user_id=other.id)
    foreign = await pair_file("P.ARW", (308, 200), waits=False, user_id=other.id)
    await _analyzed(db_session, foreign, 99, "A secret.")
    own = await pair_file("P.JPG", (309, 200))
    while await analysis.analyze_waiting({}):
        pass
    assert sorted(w for w, _ in looks.sizes) == [303, 304, 305, 306, 309]
    assert (await _results(db_session, own))[0][1] == "A bridge."


@pytest.mark.asyncio
async def test_raw_file_is_looked_at_if_the_jpeg_fails(
    client, analysis, switched_on, looks, pair_file, db_session, monkeypatch
):
    async def look_at(jpeg, *, user_id, of_phone=False, program=None):
        with Image.open(io.BytesIO(jpeg)) as image:
            if image.width == 330:
                raise ValueError("no answer")
        return await looks.at(jpeg, user_id=user_id)

    monkeypatch.setattr(analysis, "look_at", look_at)
    raw = await pair_file("F.ARW", (300, 200))
    jpeg = await pair_file("F.JPG", (330, 220))
    while await analysis.analyze_waiting({}):
        pass
    results = await _results(db_session, raw, jpeg)
    assert [status for status, *_ in results] == ["done", "failed"]


@pytest.mark.asyncio
async def test_exported_photo_is_not_the_jpeg_of_a_pair(
    client, analysis, switched_on, looks, pair_file, db_session
):
    async def export(name, size):
        id_ = await pair_file(name, size)
        db_session.add(
            models.AssetFolder(asset_id=id_, user_id=USER, path="Out", exported=True)
        )
        await db_session.commit()

    await pair_file("X.ARW", (310, 200))
    await export("X.JPG", (311, 200))
    await pair_file("Y.ARW", (312, 200))
    await pair_file("Y.JPG", (313, 200))
    await export("y.jpeg", (314, 200))
    while await analysis.analyze_waiting({}):
        pass
    assert sorted(w for w, _ in looks.sizes) == [310, 311, 313, 314]


@pytest.mark.asyncio
async def test_reasons_are_kept_for_the_owner_only(
    app, client, claude, analysis, switched_on, import_photo, TestSessionLocal
):
    from backend.app.security import get_current_user

    asset = await import_photo(_photo((680, 407)))
    path = f"/v1/ai/photos/{asset.id}"
    assert (await client.get(path)).status_code == 404
    await analysis.analyze_waiting({})
    opinion = (await client.get(path)).json()
    assert (opinion["score"], opinion["rating"]) == (85, 5)
    assert opinion["intent"] == ANSWER["intent"]
    assert opinion["improve"] == ["darken the sky"]
    assert opinion["judge"].startswith("Claude Code (")
    assert opinion["judged_at"]
    parts = {part["name"]: part for part in opinion["parts"]}
    assert parts["subject"]["reason"] == "The fog gives it a mood."
    # The score can be calculated again from what is said about it.
    assert round(sum(p["score"] * p["weight"] for p in parts.values())) == 85

    async with TestSessionLocal() as db:
        other = models.User(
            id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="x"
        )
        db.add(other)
        await db.commit()
    before = app.dependency_overrides.get(get_current_user)
    app.dependency_overrides[get_current_user] = lambda: other
    try:
        assert (await client.get(path)).status_code == 404
        await analysis_again(TestSessionLocal, analysis, other.id, asset.id)
    finally:
        if before:
            app.dependency_overrides[get_current_user] = before
        else:
            del app.dependency_overrides[get_current_user]
    assert not await analysis.analyze_waiting({})


async def analysis_again(session, analysis, user_id, asset_id):
    """Another account cannot have the photo judged."""
    async with session() as db:
        assert await analysis.judge_again(db, user_id, [asset_id]) == 0
        await db.commit()


@pytest.mark.asyncio
async def test_judges_again_without_losing_the_first_result(
    client, claude, analysis, switched_on, import_photo, db_session
):
    asset = await import_photo(_photo((690, 408)))
    await analysis.analyze_waiting({})
    row = await db_session.get(models.PhotoAnalysis, asset.id, populate_existing=True)
    row.details = {"technique": 30, "composition": 30, "subject": 20}
    row.score = 28
    await db_session.commit()

    async def opinion():
        return (await client.get(f"/v1/ai/photos/{asset.id}")).json()

    assert (await client.get("/v1/ai")).json()["unexplained"] == 1
    # It says that nothing is known instead of making something up.
    assert {part["reason"] for part in (await opinion())["parts"]} == {None}

    again = {"again": True}
    state = (await client.post("/v1/ai/photos", json=again)).json()
    assert (state["waiting"], state["unexplained"]) == (1, 0)
    assert (await opinion())["score"] == 28
    # Switching off keeps the first result.
    await client.put("/v1/ai", json={"enabled": False})
    state = (await client.put("/v1/ai", json={"enabled": True})).json()
    assert (state["waiting"], state["unexplained"]) == (0, 1)

    # So does a second look that fails.
    await client.post("/v1/ai/photos", json={**again, "asset_ids": [str(asset.id)]})
    claude.answer(rotate_clockwise="up")
    for _ in range(3):
        assert await analysis.analyze_waiting({})
    assert not await analysis.analyze_waiting({})
    assert (await opinion())["score"] == 28

    claude.answer()
    await client.post("/v1/ai/photos", json={**again, "asset_ids": [str(asset.id)]})
    assert await analysis.analyze_waiting({})
    assert (await opinion())["parts"][0]["reason"]
    assert (await client.get("/v1/ai")).json()["unexplained"] == 0


@pytest.mark.asyncio
async def test_numbers_without_reasons_are_refused(claude):
    from backend.app.services.photo_opinion import look_at

    claude.answer(reasons={**ANSWER["reasons"], "subject": " "})
    with pytest.raises(ValueError):
        await look_at(_photo(), user_id=USER)


@pytest.mark.asyncio
async def test_accepted_stars_say_where_they_come_from(
    client, claude, analysis, switched_on, import_photo, db_session
):
    asset = await import_photo(_photo((700, 409)))
    link_id = await _link(db_session, asset.id)
    await analysis.analyze_waiting({})
    state = await _state(db_session, link_id)
    link = await db_session.get(models.ProjectAsset, link_id)
    body = {"asset_ids": [str(asset.id)], "project_id": str(link.project_id)}
    done = (await client.post("/v1/ai/ratings:accept", json=body)).json()
    state = await _state(db_session, link_id)
    assert state.rating_basis["by"] == "ai"
    assert state.rating_basis["reason"] == "85 of 100 points"
    detail = await client.get(
        f"/v1/assets/{asset.id}", params={"project_id": str(link.project_id)}
    )
    assert detail.json()["metadata_state"]["rating_basis"]["by"] == "ai"

    # A decision of the user replaces it, in the file as well.
    path = f"/v1/projects/{link.project_id}/assets/interactions:apply"
    rate = {"asset_ids": [str(asset.id)], "rating": 3}
    reason = {"rating_reason": "Strong shapes."}
    from backend.app.services.annotations import finish_writing
    from backend.app.storage import PosixStorage

    stored = await db_session.get(models.Asset, asset.id, populate_existing=True)
    file = PosixStorage.from_env().path_from_key(stored.storage_uri)
    assert (await client.post(path, json={**rate, **reason})).status_code == 200
    assert (await _state(db_session, link_id)).rating_basis["by"] == "assistant"
    await finish_writing()
    said = read_exif(file)[2]["XMP:RatingBasis"]
    assert said == "Given by the assistant: Strong shapes."
    assert (await client.post(path, json=rate)).status_code == 200
    assert (await _state(db_session, link_id)).rating_basis is None
    await finish_writing()
    assert not read_exif(file)[2].get("XMP:RatingBasis")
    await client.post("/v1/ai/ratings:take-back", json={"links": done["links"]})


def test_exported_originals_do_not_say_what_the_ai_finds_weak(tmp_path):
    from backend.app import schemas
    from backend.app.services.annotations import _write_annotations_sync
    from backend.app.services.export_metadata import ExportedFile, write_metadata

    photo = tmp_path / "photo.jpg"
    photo.write_bytes(_photo())
    opinion = schemas.AiOpinion(
        score=28,
        rating=1,
        intent="A snapshot.",
        parts=[],
        improve=[],
        judge="Claude Code",
        judged_at=None,
    )
    _write_annotations_sync(photo, None, "A bridge.", opinion)
    assert read_exif(photo)[2]["XMP:AiScore"] == 28
    write_metadata([ExportedFile(photo, photo, copied=True)], include_location=True)
    metadata = read_exif(photo)[2]
    assert not [name for name in metadata if ":Ai" in name]
    assert metadata["XMP:Description"] == "A bridge."


@pytest.mark.asyncio
@pytest.mark.parametrize("chosen", [0, 1])
async def test_pair_is_judged_again_once(
    client, analysis, switched_on, looks, pair_file, db_session, chosen
):
    # The photos of all tests are in one library.
    names = [f"J{chosen}.{end}" for end in ("ARW", "JPG")]
    pair = [await pair_file(name, (320, 200)) for name in names]
    while await analysis.analyze_waiting({}):
        pass
    looks.at.description = "Another bridge."
    body = {"again": True, "asset_ids": [str(pair[chosen])]}
    state = (await client.post("/v1/ai/photos", json=body)).json()
    assert state["waiting"] == 2
    while await analysis.analyze_waiting({}):
        pass
    assert len(looks.sizes) == 2
    raw, jpeg = await _results(db_session, *pair)
    assert raw == jpeg and raw[1] == "Another bridge."
    opinions = [(await client.get(f"/v1/ai/photos/{id_}")).json() for id_ in pair]
    assert opinions[0] == opinions[1]
    assert opinions[0]["parts"][0]["reason"]


@pytest.mark.asyncio
async def test_result_without_reasons_is_not_taken_over(
    client, analysis, switched_on, looks, pair_file, db_session
):
    jpeg = await pair_file("K.JPG", (321, 200), waits=False)
    await _analyzed(db_session, jpeg, 50)
    raw = await pair_file("K.ARW", (322, 200))
    while await analysis.analyze_waiting({}):
        pass
    assert looks.sizes == [(322, 200)]
    assert (await _results(db_session, raw))[0][1] == "A bridge."


@pytest.fixture
def slow_looks(analysis, monkeypatch):
    """Answers come when the test wants them, by the width of the photo."""
    answers = {}

    async def look_at(jpeg, *, user_id, of_phone=False, program=None):
        with Image.open(io.BytesIO(jpeg)) as image:
            answer = answers[image.width] = asyncio.Future()
        return await answer

    monkeypatch.setattr(analysis, "look_at", look_at)
    monkeypatch.setattr(analysis, "POLL_SECONDS", 0.02)
    return answers


async def _until(condition):
    async with asyncio.timeout(10):
        while not condition():
            await asyncio.sleep(0.01)


@asynccontextmanager
async def _forever(analysis):
    """The endless analysis, which ends before the photos are deleted."""
    task = asyncio.create_task(analysis.analyze_forever())
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


BRIDGE = PhotoOpinion("A bridge.", [], 0, 50, 50, 50)


@pytest.mark.asyncio
async def test_slow_answer_does_not_hold_up_the_others(
    analysis, switched_on, slow_looks, pair_file
):
    for number in range(4):
        await pair_file(f"S{number}.jpg", (300 + number, 200))
    async with _forever(analysis):
        await _until(lambda: len(slow_looks) == 2)
        # Not more at once than configured.
        await asyncio.sleep(0.1)
        slow, other = slow_looks
        slow_looks[other].set_result(BRIDGE)
        await _until(lambda: len(slow_looks) == 3)
        slow_looks[[*slow_looks][2]].set_result(BRIDGE)
        await _until(lambda: len(slow_looks) == 4)
        assert not slow_looks[slow].done()
    # Nothing goes on when the worker stops.
    assert slow_looks[slow].cancelled()


@pytest.mark.asyncio
@pytest.mark.parametrize("first, second", [("ARW", "JPG"), ("JPG", "ARW")])
async def test_other_file_of_a_pair_waits_for_the_answer(
    analysis, switched_on, slow_looks, pair_file, db_session, first, second
):
    one = await pair_file(f"{first}1.{first}", (300, 200))
    async with _forever(analysis):
        await _until(lambda: slow_looks)
        # Arrives while the assistant looks at the first, and there is a free place.
        other = await pair_file(f"{first}1.{second}", (330, 220))
        await asyncio.sleep(0.2)
        assert [*slow_looks] == [300]
        reasons = {name: f"{name}!" for name in SCORES}
        slow_looks[300].set_result(replace(BRIDGE, reasons=reasons))
        async with asyncio.timeout(10):
            while {r[0] for r in await _results(db_session, one, other)} != {"done"}:
                await asyncio.sleep(0.02)
    assert [*slow_looks] == [300]


@pytest.mark.asyncio
async def test_one_photo_finds_out_whether_there_are_answers_again(
    client, analysis, switched_on, slow_looks, pair_file
):
    for number in range(4):
        await pair_file(f"L{number}.jpg", (300 + number, 200))
    paused, running = {}, {}
    await analysis.start_waiting(paused, running)
    await _until(lambda: len(slow_looks) == 2)
    limited, late = slow_looks.values()
    limited.set_exception(assistants.LimitReached("The weekly limit is reached."))
    await _until(lambda: paused)
    late.set_result(BRIDGE)
    await asyncio.gather(*(look.task for look in running.values()))
    # The late answer does not end the pause.
    state = (await client.get("/v1/ai")).json()
    assert state["problem"] == "The weekly limit is reached."
    await analysis.start_waiting(paused, running)
    assert not running

    slow_looks.clear()
    paused.clear()
    await analysis.start_waiting(paused, running)
    await analysis.start_waiting(paused, running)
    assert len(running) == 1
    await _until(lambda: slow_looks)
    [answer] = slow_looks.values()
    answer.set_result(BRIDGE)
    await asyncio.gather(*(look.task for look in running.values()))
    await analysis.start_waiting(paused, running)
    assert len(running) == 2
    await _until(lambda: len(slow_looks) == 3)
    for answer in slow_looks.values():
        if not answer.done():
            answer.set_result(BRIDGE)
    await asyncio.gather(*(look.task for look in running.values()))
    assert (await client.get("/v1/ai")).json()["problem"] is None


@pytest.mark.asyncio
async def test_large_import_leaves_places_for_other_accounts(
    analysis, switched_on, slow_looks, pair_file, db_session
):
    other = models.User(
        id=uuid.uuid4(), email=f"{uuid.uuid4()}@example.com", password_hash="-"
    )
    db_session.add(other)
    await db_session.commit()
    settings = analysis.AnalysisSettings(enabled=True)
    await analysis.save_settings(db_session, other.id, settings)
    await db_session.commit()
    for number in range(4):
        await pair_file(f"M{number}.jpg", (300 + number, 200))
    paused, running = {}, {}
    await analysis.start_waiting(paused, running)
    await _until(lambda: len(slow_looks) == 2)
    theirs = await pair_file("T.jpg", (400, 200), user_id=other.id)
    row = await db_session.get(models.PhotoAnalysis, theirs)
    row.user_id = other.id
    await db_session.commit()
    [*slow_looks.values()][0].set_result(BRIDGE)
    await asyncio.wait(
        [look.task for look in running.values()], return_when=asyncio.FIRST_COMPLETED
    )
    await analysis.start_waiting(paused, running)
    assert theirs in running
    await _until(lambda: 400 in slow_looks)
    for answer in slow_looks.values():
        if not answer.done():
            answer.set_result(BRIDGE)
    await asyncio.gather(*(look.task for look in running.values()))
