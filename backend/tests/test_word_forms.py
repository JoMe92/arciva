"""A search for words ignores articles, and whether a word is singular or plural."""

import json

import pytest

from backend.app import models
from backend.app.services.photo_index import index_photo
from backend.app.services.word_forms import is_in, other_forms, without_fillers

from test_image_pipeline import add_photo  # noqa: F401
from test_photo_analysis import _photo
from test_things import as_other  # noqa: F401


@pytest.mark.parametrize(
    "word, others",
    [
        ("women", {"woman"}),
        ("woman", {"women"}),
        ("children", {"child"}),
        ("cities", {"city"}),
        ("city", {"cities"}),
        ("cliffs", {"cliff"}),
        ("churches", {"church", "churche"}),
        ("houses", {"house", "hous"}),
        ("frauen", {"frau"}),
        ("baume", {"baum"}),
        ("strassen", {"strasse"}),
        ("cats", {"cat"}),
        # No plurals.
        ("grass", set()),
        ("christmas", {"christma"}),
        ("cactus", set()),
        ("day", set()),
        ("z6", set()),
        ("dsc0001s", set()),
        ("a", set()),
    ],
)
def test_other_forms(word, others):
    assert other_forms(word) == others


def test_fillers_only_count_alone():
    assert without_fillers("women on a cliff".split()) == ["women", "cliff"]
    assert without_fillers("frau auf der klippe".split()) == ["frau", "klippe"]
    assert without_fillers(["on", "the"]) == ["on", "the"]
    # These exclude something, so they do not disappear without a word.
    assert "without" in without_fillers("a beach without people".split())


def test_short_forms_are_words_of_their_own():
    assert is_in("cat", "two dogs\na cat, asleep")
    assert not is_in("cat", "location")
    assert is_in("cliff", "clifftop")


@pytest.fixture
def described(add_photo, db_session):  # noqa: F811
    """Photos with a description. Returns the names a search finds."""

    async def add(**captions):
        for number, (name, caption) in enumerate(captions.items()):
            photo = await add_photo(_photo((900 + number, 300)))
            asset = await db_session.get(models.Asset, photo.id)
            asset.original_filename = f"{name}.jpg"
            asset.texts = {"caption": caption}
            index_photo(asset)
            await db_session.commit()

    return add


async def _found(client, search):
    filters = json.dumps({"search": search})
    page = await client.get("/v1/image-hub/assets", params={"filters": filters})
    assert page.status_code == 200, page.text
    names = {asset["original_filename"] for asset in page.json()["assets"]}
    return {name.removesuffix(".jpg") for name in names if name[0].isdigit()}


@pytest.mark.asyncio
async def test_a_question_finds_what_its_words_find(
    client, described, as_other  # noqa: F811
):
    await described(
        **{
            "1": "A woman stands near a high cliff",
            "2": "Two women walk along the cliffs",
            "3": "Women at the beach",
            "4": "Eine Frau sitzt über den Klippen",
            "5": "Location of the quiet city",
            "6": "Cities at night, with a cat",
        }
    )
    for search in (
        "woman cliff",
        "women cliffs",
        "Women on a cliff",
        "a woman on the cliffs",
        "die women auf dem cliff",
    ):
        assert await _found(client, search) == {"1", "2"}, search
    for search in ("Frau Klippen", "Frauen auf der Klippe", "eine Frau an den Klippen"):
        assert await _found(client, search) == {"4"}, search
    assert await _found(client, "city") == {"5", "6"}
    assert await _found(client, "the cities") == {"5", "6"}
    # "cat" is also a part of "location".
    assert await _found(client, "cats") == {"6"}

    as_other()
    assert await _found(client, "Women on a cliff") == set()


@pytest.mark.asyncio
async def test_projects_and_folders(
    client, described, db_session, add_photo  # noqa: F811
):
    await described(**{"7": "Nothing"})
    project = await db_session.get(models.Project, add_photo.project_id)
    project.title = "Trip to the Harbour Cities"
    await db_session.commit()
    assert "7" in await _found(client, "a city by the harbours")
