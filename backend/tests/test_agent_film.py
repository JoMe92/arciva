"""The assistant develops scans like kinds of film, and gives photos the grain of film."""

import pytest
from sqlalchemy import update

from backend.app import db as database
from backend.app import models, schemas
from backend.app.services import agent, film_profiles, suggestions
from backend.app.services.agent_orders import put_advanced

from test_agent_tools import chat  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401
from test_object_tools import _with_preview
from test_project_backup import second_account  # noqa: F401
from test_turning import _photo

PORTRAIT = {"amount": 0.4, "size": "medium", "profile": "neg-portrait-400", "seed": 7}


@pytest.fixture
def found(monkeypatch):
    """What is found on the scans, and which ones were looked at."""

    class Found:
        kind = "color"
        asked: list = []

    async def analyse(assets, storage, kind=None):
        Found.asked = [*Found.asked, *((asset.id, kind) for asset in assets)]
        values = {
            "kind": kind or Found.kind,
            "black": [0.9, 0.6, 0.4],
            "white": [0.2, 0.1, 0.1],
            "brightness": 0.1,
            "temperature": 0.05,
            "tint": 0.0,
            "crop": {"rect": {"x": 0.1, "y": 0.1, "width": 0.8, "height": 0.8}},
        }
        return {asset.id: values for asset in assets}

    monkeypatch.setattr(suggestions, "analyse_film", analyse)
    return Found


async def _scan(chat, add_photo, size=(900, 600), name="scan.jpg"):  # noqa: F811
    asset = await _with_preview(add_photo, _photo(size))
    call = await chat(project_id=str(add_photo.project_id), photo_id=asset.id)

    async def edits():
        return (await call.details(asset.id))["in_project"].get("adjustments") or {}

    return asset, call, edits


def _steps(call):
    return [step.label for step in call.turn.answer.steps]


@pytest.mark.asyncio
async def test_develops_a_scan_as_a_film(chat, add_photo, found):  # noqa: F811
    asset, call, edits = await _scan(chat, add_photo)
    said = await call("develop_film", photos="open", film="warm 200")
    assert "Developed 1 photo: Warm 200" in _steps(call)
    assert "The result" in said
    after = await edits()
    gold = film_profiles.PROFILES["film-gold-200"]
    assert after["film"]["profile"] == gold.id
    assert after["film"]["paper"] == gold.paper
    assert after["film"]["kind"] == "color" and after["film"]["brightness"] == 0.1
    assert after["crop"]["rect"]["x"] == 0.1
    assert found.asked == [(asset.id, None)]
    assert (await call.undo()).kept == 0
    assert await edits() == {}


@pytest.mark.asyncio
async def test_another_film_keeps_the_values_of_the_scan(
    chat, client, add_photo, found  # noqa: F811
):
    asset, call, edits = await _scan(chat, add_photo)
    await call("develop_film", photos="open")
    assert (await edits())["film"]["profile"] == "lab"
    path = f"/v1/projects/{add_photo.project_id}/assets/{asset.id}/quick-fix"
    own = {**(await edits())["film"], "contrast": 0.3, "brightness": 0.5}
    assert (await client.patch(path, json={"film": own, "crop": None})).is_success
    before, asked = await edits(), len(found.asked)

    await call("develop_film", photos="open", film="Landscape")
    after = await edits()
    assert after["film"]["profile"] == "film-ektar-100"
    changed = {**after["film"], "profile": None, "paper": None}
    assert changed == {**before["film"], "profile": None, "paper": None}
    assert after.get("crop") == before.get("crop") and len(found.asked) == asked

    # A film of another kind needs other values, and keeps what the user chose.
    await call("develop_film", photos="open", film="Classic 400")
    film = (await edits())["film"]
    assert (film["kind"], film["profile"]) == ("bw", "film-tri-x-400")
    assert (film["contrast"], film["brightness"]) == (0.3, 0.1)
    assert found.asked[asked:] == [(asset.id, None), (asset.id, "bw")]


@pytest.mark.asyncio
async def test_a_print_style_looks_again_if_the_kind_does_not_fit(
    chat, add_photo, found  # noqa: F811
):
    asset, call, edits = await _scan(chat, add_photo)
    found.kind = "bw"
    await call("develop_film", photos="open", film="Lab print")
    assert "Developed 1 photo: Lab print" in _steps(call)
    assert (await edits())["film"]["kind"] == "color"
    assert found.asked == [(asset.id, None), (asset.id, "color")]


async def _set(asset, **values):
    async with database.SessionLocal() as db:
        await db.execute(
            update(models.Asset).where(models.Asset.id == asset.id).values(**values)
        )
        await db.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "name, data, kind",
    [
        ("shot.raf", {"camera": "X-T5"}, "color"),
        ("shot.jpg", {"camera": "Pixel 10", "lens": "Main"}, "color"),
        # No base of a negative. A slide looks the same.
        ("shot.jpg", {}, "slide"),
    ],
)
async def test_asks_before_it_develops_a_digital_photo(
    chat, add_photo, found, name, data, kind  # noqa: F811
):
    asset, call, edits = await _scan(chat, add_photo)
    await _set(asset, original_filename=name, **data)
    found.kind = kind
    said = await call("develop_film", photos="open", film="Warm 200")
    assert "probably no scan" in said and "is_film" in said
    assert await edits() == {} and call.turn.undo == []

    # The user says that it is one. The picture has to be readable for the answer.
    await _set(asset, original_filename="shot.jpg", lens="Main")
    await call("develop_film", photos="open", film="Warm 200", is_film=True)
    assert (await edits())["film"]["profile"] == "film-gold-200"


@pytest.mark.asyncio
async def test_develops_the_scans_among_digital_photos(
    chat, add_photo, found  # noqa: F811
):
    asset, call, edits = await _scan(chat, add_photo)
    digital = await _with_preview(add_photo, _photo((800, 600)), "digital.jpg")
    await _set(digital, camera="X-T5", lens="XF 35")
    # A scanner has no lens.
    await _set(asset, camera="Epson V600")
    numbers = f"{call.n(asset.id)}, {call.n(digital.id)}"
    said = await call("develop_film", photos=numbers)
    assert said.startswith("Developed 1 photo. 1 photo stayed: ")
    assert (await edits())["film"]["profile"] == "lab"
    other = (await call.details(digital.id))["in_project"].get("adjustments")
    assert not other
    assert found.asked == [(asset.id, None)]
    # The user reads it as well, whatever the assistant writes.
    agent._close(call.turn.answer, call.turn.orders)
    assert "1 photo does not look like a scan of film." in call.turn.answer.outcome


@pytest.mark.asyncio
async def test_film_data_says_that_it_is_film(chat, add_photo, found):  # noqa: F811
    asset, call, edits = await _scan(chat, add_photo)
    await _set(asset, camera="X-T5", lens="Macro", film={"film": "Ektar 100"})
    found.kind = "slide"
    await call("develop_film", photos="open")
    assert (await edits())["film"]["kind"] == "slide"


@pytest.mark.asyncio
async def test_lists_the_films_and_says_what_does_not_exist(
    chat, add_photo, found  # noqa: F811
):
    _, call, edits = await _scan(chat, add_photo)
    listed = (await call("develop_film")).splitlines()
    assert len(listed) == len(film_profiles.PROFILES)
    assert any(line.startswith("Warm 200 | color | Warm") for line in listed)
    with pytest.raises(
        Exception, match=r"no film of this name.*Warm 200 \(color\): Warm"
    ):
        await call("develop_film", photos="open", film="Kodak Gold 200")
    with pytest.raises(
        Exception, match="Several fit: Classic 64, Classic 400, Classic 125"
    ):
        await call("develop_film", photos="open", film="Classic")
    with pytest.raises(Exception, match="only for the kind bw"):
        await call("develop_film", photos="open", film="Soft 400", kind="slide")
    assert found.asked == [] and await edits() == {}


@pytest.mark.asyncio
async def test_does_not_develop_photos_of_others(
    chat, add_photo, found, second_account  # noqa: F811
):
    asset, call, edits = await _scan(chat, add_photo)
    number = call.n(asset.id)
    # Somebody else's chat, which has somehow heard of this photo.
    mine = call.turn.user_id
    with second_account() as other:
        call.turn.user_id = other
        with pytest.raises(Exception):
            await call("develop_film", photos=number, film="Warm 200")
    call.turn.user_id = mine
    assert found.asked == [] and await edits() == {}


def test_every_film_is_valid_and_found_by_its_name():
    for profile in film_profiles.PROFILES.values():
        assert film_profiles.named(profile.name) == [profile]
        schemas.FilmPaper.model_validate(profile.paper)
    for kind, first in film_profiles.FIRST.items():
        assert kind in film_profiles.PROFILES[first].kinds


def _with(adjustments, grain):
    put_advanced(adjustments, {"grain": grain})
    return adjustments["grain"]


def test_grain_of_a_film_gets_a_pattern_of_its_own():
    first = _with({}, {"profile": "bw-classic-400"})
    assert first["amount"] == 0.35 and first["seed"] != _with(
        {}, first | {"seed": None}
    )
    # Another film keeps the pattern and the amount, but not the colors.
    colored = {"grain": {**PORTRAIT, "color": 0.5}}
    assert _with(colored, {"profile": "slide-50"}) == {
        **PORTRAIT,
        "profile": "slide-50",
    }
    # The simple grain has to look as it always did.
    assert "seed" not in _with({}, {"amount": 0.2, "size": "fine"})


def test_grain_of_a_look_becomes_that_of_the_photo():
    step = {"name": "Old", "strength": 0.5, "adjustments": {"grain": PORTRAIT}}
    assert _with({"look": step}, {"scale": 1.5}) == {
        **PORTRAIT,
        "amount": 0.2,
        "scale": 1.5,
    }
    # Taken away, it must not come back from the look.
    assert _with({"look": step}, None) == {"amount": 0.0, "size": "medium", "seed": 7}
    own = {"grain": dict(PORTRAIT)}
    put_advanced(own, {"grain": None})
    assert own == {}


@pytest.mark.asyncio
async def test_a_wrong_grain_lists_all(chat, add_photo):  # noqa: F811
    _, call, edits = await _scan(chat, add_photo)
    wrong = {"grain": {"amount": 0.3, "profile": "tri-x"}}
    with pytest.raises(Exception, match="cine-super8"):
        await call("adjust_photos", photos="open", advanced=wrong)
    grain = {"grain": {"amount": 0.3, "profile": "cine-super8", "scale": 1.2}}
    await call("adjust_photos", photos="open", advanced=grain)
    saved = (await edits())["grain"]
    assert (saved["profile"], saved["scale"]) == ("cine-super8", 1.2)
    assert saved["seed"] is not None
