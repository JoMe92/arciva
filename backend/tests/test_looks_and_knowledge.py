"""Matching a look, the library of photographers, and what is known about photography."""

import io
import json
import math

import numpy as np
import pytest
from PIL import Image, ImageCms, ImageOps

import arciva_imaging
from backend.app import models, schemas
from backend.app.services import agent, agent_pictures, knowledge, look_match

from test_agent import _ask, _follow, program  # noqa: F401
from test_agent_tools import chat, project_with  # noqa: F401
from test_image_pipeline import add_photo  # noqa: F401


def scene(seed=1, size=(480, 320)):
    """Something with soft light, several colors and grays."""
    width, height = size
    x, y = np.meshgrid(np.linspace(0, 1, width), np.linspace(0, 1, height))
    light = 0.25 + 0.5 * x + 0.15 * np.sin(5 * y + seed)
    pixels = np.stack([light] * 3, axis=2)
    colors = [(0.7, 0.2, 0.15), (0.2, 0.55, 0.2), (0.15, 0.3, 0.7), (0.8, 0.6, 0.2)]
    places = np.random.default_rng(seed).uniform(0.1, 0.8, (len(colors), 2))
    for color, (left, top) in zip(colors, places):
        inside = (abs(x - left - 0.1) < 0.1) & (abs(y - top - 0.1) < 0.14)
        pixels[inside] = np.array(color) * (0.7 + 0.4 * x[inside])[:, None]
    return Image.fromarray((np.clip(pixels, 0, 1) * 255).astype(np.uint8))


def jpeg(image, **options):
    target = io.BytesIO()
    image.save(target, "JPEG", quality=95, **options)
    return target.getvalue()


def developed(data, adjustments):
    photo = arciva_imaging.FinishedPhoto(data, json.dumps(adjustments), 0)
    return photo.region((0, 0, 1, 1), 480)


STYLE = {
    "exposure": {"exposure": -0.5, "contrast": 0.85, "highlights": 0, "shadows": 0.2},
    "color": {"temperature": 0.25, "tint": 0, "saturation": -0.3, "vibrance": 0},
}


def test_finds_the_look_of_a_different_picture():
    example = look_match.measure(developed(jpeg(scene(2)), STYLE))
    found = look_match.match(jpeg(scene(5)), example)
    assert found.before[0] > 5 and found.before[1] > 3
    assert found.after[0] < found.before[0] / 2 and found.after[1] < found.before[1] / 2
    # Whatever is found can be saved.
    schemas.QuickFixAdjustments.model_validate(found.adjustments)
    curve = found.adjustments["curves"]["master"]["points"]
    heights = [point["y"] for point in curve]
    assert heights == sorted(heights)


def test_leaves_a_photo_that_has_the_look_already():
    data = jpeg(scene())
    found = look_match.match(data, look_match.measure(data))
    assert max(found.after) < 1.5
    assert abs(found.adjustments["exposure"]["exposure"]) < 0.1


def test_goes_only_as_far_as_wanted():
    example = look_match.measure(developed(jpeg(scene(2)), STYLE))
    half = look_match.match(jpeg(scene(5)), example, tone=0.4, color=0)
    full = look_match.match(jpeg(scene(5)), example)
    assert half.before[0] > half.after[0] > full.after[0]
    assert "color" not in half.adjustments and "hsl" not in half.adjustments


def test_makes_black_and_white_and_its_tone():
    gray = ImageOps.grayscale(scene(3))
    sepia = ImageOps.colorize(gray, (30, 20, 10), (255, 240, 215))
    plain = look_match.match(jpeg(scene()), look_match.measure(jpeg(gray)))
    toned = look_match.match(jpeg(scene()), look_match.measure(jpeg(sepia)))
    assert plain.look.monochrome and toned.look.monochrome
    assert "splitToning" not in plain.adjustments
    # Yellow is what remains of the paper: b above 0 in the highlights.
    assert toned.look.tints[2][1] > plain.look.tints[2][1] + 0.01


def test_ignores_the_frame_around_an_example():
    photo = scene(size=(900, 600))
    framed = ImageOps.expand(photo, 80, "white")
    plain, seen = (look_match.measure(jpeg(image)) for image in (photo, framed))
    assert np.abs(plain.tones - seen.tones).max() < 0.03


def test_sees_grain():
    photo = scene(size=(1000, 700))
    noise = np.random.default_rng(1).normal(0, 12, (700, 1000, 1))
    rough = np.clip(np.asarray(photo) + noise, 0, 255).astype(np.uint8)
    example = look_match.measure(jpeg(Image.fromarray(rough)))
    assert look_match.measure(jpeg(photo)).grain < 3 < 8 < example.grain
    found = look_match.match(jpeg(photo), example, width=6000)
    assert found.adjustments["grain"]["amount"] > 0.2


@pytest.mark.parametrize("name", knowledge.photographers())
def test_every_photographer_has_a_look_that_works(name):
    entry = knowledge.photographers()[name]
    assert entry["sources"] and all(s.startswith("https://") for s in entry["sources"])
    for part in ("years", "special", "in_camera", "editing", "suits"):
        assert entry[part].strip(), part
    look, strength = knowledge.look_of(name)
    assert len(look.tones) == 9 and list(look.tones) == sorted(look.tones)
    assert set(look.families_by) <= set(look_match.FAMILIES)
    found = look_match.match(jpeg(scene()), look, strength, strength)
    schemas.QuickFixAdjustments.model_validate(found.adjustments)
    assert found.look.monochrome == look.monochrome


def test_recognizes_names_but_nobody_else():
    find = knowledge.find_photographer
    assert (
        find("saul leiter") == find("Leiter") == find("Saul Leitner") == "Saul Leiter"
    )
    assert find("Sebastiao Salgado") == "Sebastião Salgado"
    assert find("Cartier Bresson") == "Henri Cartier-Bresson"
    for other in ("Annie Leibovitz", "Robert Adams", "Peter Lindbergh", "", "Lange Li"):
        assert find(other) is None, other


def test_all_knowledge_has_sources():
    for topic, entry in knowledge.photography().items():
        assert entry["text"].strip() and len(entry["text"]) < 900, topic
        assert entry["sources"], topic


def test_calculates_what_lenses_do():
    lines = "\n".join(knowledge.camera_math("full frame", 35, 8, 3, 1 / 60, 10))
    assert "Hyperfocal distance: 5.14 m" in lines
    assert "sharp from 1.90 m to 7.16 m" in lines
    assert "1/60 s becomes 17 s" in lines
    beyond = "\n".join(knowledge.camera_math("full frame", 24, 11, 5))
    assert "to infinity, depth of field endless" in beyond
    small = "\n".join(knowledge.camera_math("APS-C", 50, 1.8))
    assert "Same view as 75 mm" in small and "as f/2.7 on full frame" in small
    assert math.isclose(knowledge.SENSORS["APS-C"][0], 1.5)


@pytest.mark.asyncio
async def test_matches_photos_to_a_photo_and_takes_it_back(
    chat, client, add_photo, TestSessionLocal  # noqa: F811
):
    example = await add_photo(jpeg(scene(2)), "example.jpg")
    photo = await add_photo(jpeg(scene(5)), "photo.jpg")
    project = str(add_photo.project_id)
    async with TestSessionLocal() as db:
        # As after an import. A photo is only turned if its shape is known.
        (await db.get(models.Asset, photo.id)).width = 480
        (await db.get(models.Asset, photo.id)).height = 320
        await db.commit()
    call = await chat(project_id=project, photo_id=photo.id)
    crop = {"rotation": 2.0, "aspect_ratio": 1.0}
    await call("adjust_photos", photos="open", advanced={"crop": crop})
    await call("adjust_photos", photos=call.n(example.id), advanced=STYLE)
    call = await chat(project_id=project, photo_id=photo.id)
    result = await call.server.call_tool(
        "match_look", {"photos": "open", "example": call.n(example.id)}
    )
    said, sheet = result.content
    with Image.open(io.BytesIO(__import__("base64").b64decode(sheet.data))) as image:
        # The example, before and now.
        assert image.width > 1500
    assert "Still different" in said.text
    values = (await call.details(photo.id))["in_project"]["adjustments"]
    assert values["crop"]["rotation"] == 2.0
    # The look counts, not the values.
    assert values["color"] != STYLE["color"]

    result = await call.server.call_tool(
        "match_look",
        {"photos": "open", "example": call.n(example.id), "compare_only": True},
    )
    assert "Photo now" in result.content[0].text
    assert call.turn.answer.changes == 1
    assert (await call.undo()).kept == 0
    left = (await call.details(photo.id))["in_project"]["adjustments"]
    assert set(left) == {"crop"}


@pytest.mark.asyncio
async def test_matches_several_photos_to_a_photographer(chat, add_photo):  # noqa: F811
    ids = [(await add_photo(jpeg(scene(n)), f"{n}.jpg")).id for n in (1, 2)]
    call = await chat(project_id=add_photo.project_id, selected=ids)
    result = await call.server.call_tool(
        "match_look", {"photos": "selected", "photographer": "ansel adams"}
    )
    assert "Matched 2 photos to the style of Ansel Adams" in result.content[0].text
    values = [
        (await call.details(id_))["in_project"]["adjustments"]["curves"] for id_ in ids
    ]
    assert values[0] != values[1]


@pytest.mark.asyncio
async def test_does_not_imitate_unknown_photographers(chat, add_photo):  # noqa: F811
    photo = await add_photo(jpeg(scene()), "photo.jpg")
    call = await chat(project_id=add_photo.project_id, photo_id=photo.id)
    for name, arguments in (
        ("photographer", {"name": "Annie Leibovitz"}),
        ("match_look", {"photos": "open", "photographer": "Annie Leibovitz"}),
    ):
        said = await call(name, **arguments)
        assert "is not in the library yet" in said and "example picture" in said
    assert call.turn.answer.changes == 0 and not call.turn.answer.sources


@pytest.mark.asyncio
async def test_names_the_sources_of_knowledge(chat):  # noqa: F811
    call = await chat()
    said = await call("photo_knowledge", topics=["exposure", "white balance"])
    assert "sunny 16" in said and "1850 K" in said
    assert "Rolleiflex" in await call("photographer", name="Fan Ho")
    assert [s.title for s in call.turn.answer.sources] == [
        "Exposure",
        "White balance",
        "Fan Ho",
    ]
    assert "Saul Leiter" in await call("photographer")


@pytest.mark.asyncio
async def test_says_which_adjustment_does_not_exist(chat, add_photo):  # noqa: F811
    photo = await add_photo(jpeg(scene()), "photo.jpg")
    call = await chat(project_id=add_photo.project_id, photo_id=photo.id)
    for advanced, said in (
        ({"glow": {}}, "advanced has no 'glow'"),
        ({"hsl": {"red": {"sat": 1}}}, "advanced.hsl.red has no 'sat'"),
        ({"grain": {"amount": 0.1, "size": "huge"}}, "advanced.grain.size"),
    ):
        with pytest.raises(Exception, match=said):
            await call("adjust_photos", photos="open", advanced=advanced)
    # One curve does not remove the others.
    low, high = ({"points": [{"x": 0, "y": y}, {"x": 1, "y": 1}]} for y in (0.1, 0.2))
    await call("adjust_photos", photos="open", advanced={"curves": {"red": low}})
    await call("adjust_photos", photos="open", advanced={"curves": {"blue": high}})
    curves = (await call.details(photo.id))["in_project"]["adjustments"]["curves"]
    assert curves["red"] and curves["blue"]


@pytest.mark.asyncio
async def test_example_pictures_belong_to_the_chat(
    client, program, add_photo, test_settings  # noqa: F811
):
    photo = str((await add_photo(jpeg(scene(5)))).id)
    exif = Image.Exif()
    exif[0x010E] = "secret place"
    wide = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    data = jpeg(scene(2, (2400, 1600)), exif=exif, icc_profile=wide)
    sent = await client.post("/v1/agent/pictures", content=data)
    assert sent.status_code == 201, sent.text
    picture = sent.json()["id"]
    kept = (await client.get(f"/v1/agent/pictures/{picture}")).content
    assert b"secret place" not in kept
    with Image.open(io.BytesIO(kept)) as image:
        assert image.size == (1600, 1067)

    program.plan(["match_look", {"photos": "open", "example": "example-1"}])
    context = {"project_id": str(add_photo.project_id), "photo_id": photo}
    body = {"text": "Like this", "context": context, "pictures": [picture]}
    turn = (await client.post("/v1/agent/turns", json=body)).json()
    last = (await _follow(client, f"/v1/agent/turns/{turn['id']}"))[-1]
    assert last["state"] == "done", last
    assert last["pictures"] == [picture]
    assert last["steps"][0]["label"] == "Matched 1 photo to the look of the example"
    assert "attached example pictures: example-1" in program.call()["asked"]

    # A later request can mean the same picture.
    program.plan()
    await _follow(client, await _ask(client, "And the others?"))
    assert "Like this [attached: example-1]" in program.call()["asked"]

    assert (
        await client.delete(f"/v1/agent/chats/{turn['chat_id']}")
    ).status_code == 204
    assert (await client.get(f"/v1/agent/pictures/{picture}")).status_code == 404
    again = await client.post("/v1/agent/turns", json=body)
    assert again.status_code == 404


@pytest.mark.asyncio
async def test_refuses_what_is_no_picture(client, program, monkeypatch):  # noqa: F811
    for data, status in ((b"<svg onload=alert(1)>", 422), (b"", 422)):
        response = await client.post("/v1/agent/pictures", content=data)
        assert response.status_code == status
    monkeypatch.setattr(agent_pictures, "MAX_BYTES", 1000)
    response = await client.post("/v1/agent/pictures", content=jpeg(scene()))
    assert response.status_code == 413


def test_instructions_name_only_tools_that_exist():
    for name in ("match_look", "photo_knowledge", "photo_calculator", "adjust_photos"):
        assert name in agent.INSTRUCTIONS


def test_several_apertures_differ_in_depth_of_field() -> None:
    wide, narrow = (
        "\n".join(knowledge.camera_math("full frame", 85, aperture, 2))
        for aperture in (2.8, 5.6)
    )
    assert "sharp from 1.96 m to 2.05 m" in wide
    assert "sharp from 1.91 m to 2.09 m" in narrow
