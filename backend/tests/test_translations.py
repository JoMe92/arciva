"""The interface translates what the server says, so both have to know the same sentences."""

import ast
import json
import re
from pathlib import Path

import pytest

from backend.app.services.knowledge import photography

_MAIN = Path(__file__).resolve().parents[2]
_TRANSLATIONS = sorted(_MAIN.glob("frontend/src/locales/*/server.ts"))
_VALUE = re.compile(r"\{[^{}]*\}")
_APP = _MAIN / "mobile/android/app/src/main/kotlin/io/github/jome92/arciva"
_ANSWERS_OF_THE_APP = (_APP / "ServerRequests.kt", _APP / "card/CardWorker.kt")


def _reasons_not_to_save() -> set[str]:
    """Why the app could not put a shared photo into the gallery."""
    photos = (_APP / "share/SharedPhotos.kt").read_text("utf-8")
    plugin = (_APP / "share/SharePlugin.kt").read_text("utf-8")
    save = plugin.split("fun save(call: PluginCall)")[1].split("@PluginMethod")[0]
    return set(re.findall(r'throw NotSaved\("([^"]+)"\)', photos)) | set(
        re.findall(r'call\.reject\("([^"]+)"', save)
    )


def _sentences_of_the_app() -> set[str]:
    """The app for phones answers in place of the server when it holds a request back, and
    says why a file of a memory card or a shared photo failed."""
    code = "".join(path.read_text("utf-8") for path in _ANSWERS_OF_THE_APP)
    constants = set(re.findall(r'const val \w+ =\s+"([^"]+)"', code))
    return constants | _reasons_not_to_save()


def _descriptions_of_profiles() -> set[str]:
    profiles = json.loads(_MAIN.joinpath("native/src/profiles.json").read_text("utf-8"))
    return {profile["description"] for profile in profiles}


def _names_of_films_and_print_styles() -> set[str]:
    path = _MAIN / "backend/app/knowledge/film_profiles.json"
    names = {
        profile["name"] for profile in json.loads(path.read_text("utf-8"))["profiles"]
    }
    # Alone, it is a format, see `develop_film`.
    return names - {"Portrait"} | {"Portrait print"}


def _sentences_of_the_server() -> set[str]:
    found = _descriptions_of_profiles() | _names_of_films_and_print_styles()
    for folder in ("app", "worker", "helper", "desktop"):
        for path in (_MAIN / "backend" / folder).rglob("*.py"):
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
                if isinstance(node, ast.Constant) and isinstance(node.value, str):
                    found.add(_VALUE.sub("{}", node.value))
                elif isinstance(node, ast.JoinedStr):
                    parts = (
                        part.value if isinstance(part, ast.Constant) else "{}"
                        for part in node.values
                    )
                    # Texts of steps have a place for the number of photos as well.
                    found.add(_VALUE.sub("{}", "".join(map(str, parts))))
    return found | set(photography())


def _keys(path: Path) -> list[str]:
    # A key that is a single word has no quotes.
    found = re.findall(
        r"^  (?:'([^']+)'|(\w+)):", path.read_text("utf-8"), re.MULTILINE
    )
    return [sentence or word for sentence, word in found]


@pytest.mark.parametrize("path", _TRANSLATIONS, ids=lambda path: path.parent.name)
def test_translated_sentences_are_still_used(path: Path) -> None:
    keys = _keys(path)
    assert len(keys) > 100
    known = _sentences_of_the_server() | _sentences_of_the_app()
    assert [key for key in keys if _VALUE.sub("{}", key) not in known] == []


@pytest.mark.parametrize("path", _TRANSLATIONS, ids=lambda path: path.parent.name)
def test_reasons_not_to_save_a_shared_photo_are_translated(path: Path) -> None:
    reasons = _reasons_not_to_save()
    assert len(reasons) == 6
    assert reasons - set(_keys(path)) == set()


@pytest.mark.parametrize("path", _TRANSLATIONS, ids=lambda path: path.parent.name)
def test_camera_profiles_are_translated(path: Path) -> None:
    assert _descriptions_of_profiles() - set(_keys(path)) == set()


@pytest.mark.parametrize("path", _TRANSLATIONS, ids=lambda path: path.parent.name)
def test_print_styles_are_translated(path: Path) -> None:
    assert _names_of_films_and_print_styles() - set(_keys(path)) == set()


def _texts_in(node: ast.AST | None) -> set[str]:
    """The texts an expression can be, without those that are only in calls."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return {_VALUE.sub("{}", node.value)}
    if isinstance(node, ast.JoinedStr):
        parts = (
            part.value if isinstance(part, ast.Constant) else "{}"
            for part in node.values
        )
        return {_VALUE.sub("{}", "".join(map(str, parts)))}
    if isinstance(node, ast.IfExp):
        return _texts_in(node.body) | _texts_in(node.orelse)
    if isinstance(node, ast.List | ast.Tuple):
        return set().union(*map(_texts_in, node.elts))
    if isinstance(node, ast.Starred):
        return _texts_in(node.value)
    if isinstance(node, ast.GeneratorExp):
        return _texts_in(node.elt)
    return set()


def _texts_of_the_assistant() -> set[str]:
    """Its steps, and what it asks before a change."""
    found: set[str] = set()
    source = _MAIN / "backend/app/services/agent_tools.py"
    names = ("doing", "asking", "done", "button", "label", "question", "comparing")
    for node in ast.walk(ast.parse(source.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Dict):
            for key, value in zip(node.keys, node.values):
                if isinstance(key, ast.Constant) and key.value in names:
                    found |= _texts_in(value)
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                pairs = [(target, node.value)]
                if isinstance(target, ast.Tuple) and isinstance(node.value, ast.Tuple):
                    pairs = list(zip(target.elts, node.value.elts))
                for name, value in pairs:
                    if getattr(name, "attr", getattr(name, "id", "")) in names:
                        found |= _texts_in(value)
        elif isinstance(node, ast.Call):
            called = getattr(node.func, "attr", getattr(node.func, "id", ""))
            if called in ("step", "change", "confirm"):
                found |= set().union(*map(_texts_in, node.args))
    # How far a step is gets translated on its own.
    return {text.removesuffix(" ({} of {})") for text in found} - {"{}", ""}


@pytest.mark.parametrize("path", _TRANSLATIONS, ids=lambda path: path.parent.name)
def test_steps_and_questions_of_the_assistant_are_translated(path: Path) -> None:
    """Whoever agrees to a change has to understand it."""
    known = {_VALUE.sub("{}", key) for key in _keys(path)}
    # These are buttons of the page as well, so their texts are there.
    known |= {"Continue", "Remove", "Move to trash"}
    texts = _texts_of_the_assistant()
    assert len(texts) > 80
    assert sorted(texts - known) == []
