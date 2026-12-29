import asyncio
import base64
import io
import json
import re
import uuid
from pathlib import Path

import pytest
import pytest_asyncio
from PIL import Image

from backend.app import models, schemas
from backend.app.services import (
    agent,
    agent_orders,
    agent_tools,
    guide,
    photo_analysis,
)

from test_image_pipeline import add_photo  # noqa: F401
from test_object_tools import _with_preview
from test_turning import _photo

USER = uuid.UUID("12345678-1234-5678-1234-567812345678")


def turn_number(turn, photo):
    return turn.photos.of(str(photo))


@pytest_asyncio.fixture
async def chat(client, TestSessionLocal):
    """Calls the tools as the assistant does, and takes the changes back."""

    class Chat:
        def __init__(self, turn):
            self.turn = turn
            self.server = agent_tools.build_server(client, turn)

        def n(self, *photos):
            """The numbers under which the assistant knows photos."""
            return ",".join(str(turn_number(self.turn, photo)) for photo in photos)

        async def __call__(self, name, /, **arguments):
            result = await self.server.call_tool(name, arguments)
            content = getattr(result, "content", result)
            if content[0].type == "image":
                return content[0]
            return "\n".join(part.text for part in content if part.type == "text")

        async def details(self, photo, **arguments):
            said = await self("photo_details", photo=self.n(photo), **arguments)
            return json.loads(said)

        async def undo(self):
            async with TestSessionLocal() as db:
                row = await db.get(models.AgentTurn, self.turn.id)
            return await agent.take_back(row, client)

        async def answer_question(self, agreed):
            while self.turn.answer.question is None:
                await asyncio.sleep(0.01)
            question = self.turn.answer.question
            assert self.turn.decide(question.id, agreed)
            return question

    async def start(**context):
        request = schemas.AgentRequest(text="Test", context=context)
        row = models.AgentTurn(user_id=USER, request="Test", answer={}, undo=[])
        async with TestSessionLocal() as db:
            db.add(row)
            await db.commit()
        return Chat(agent.Turn(row, request))

    async def switch(on):
        async with TestSessionLocal() as db:
            settings = photo_analysis.AnalysisSettings(enabled=on)
            await photo_analysis.save_settings(db, USER, settings)
            await db.commit()

    await switch(True)
    yield start
    await switch(False)


async def project_with(client, title, photos=()):
    made = (await client.post("/v1/projects", json={"title": title})).json()
    if photos:
        body = {"asset_ids": [str(photo) for photo in photos]}
        await client.post(f"/v1/projects/{made['id']}/assets:link", json=body)
    return made["id"]


async def photos_in(client, project):
    order = f"/v1/projects/{project}/assets/order?sort=added"
    return set((await client.get(order)).json())


@pytest.mark.asyncio
async def test_makes_photos_brighter_and_takes_it_back(chat, add_photo):  # noqa: F811
    asset = await add_photo(_photo((800, 500)), "garden.jpg")
    project = str(add_photo.project_id)
    call = await chat(project_id=project, photo_id=asset.id)
    await call("adjust_photos", photos="open", temperature=0.2)
    before = await chat(project_id=project)
    call = await chat(project_id=project, photo_id=asset.id)
    await call("adjust_photos", photos="open", exposure=0.5)
    result = await call.server.call_tool(
        "adjust_photos", {"photos": "open", "relative": True, "exposure": 0.25}
    )
    # What was not mentioned stays, and the result can be judged at once.
    text, picture = result.content
    assert '"exposure":0.75' in text.text and '"temperature":0.2' in text.text
    assert picture.mime_type == "image/jpeg"
    assert [step.label for step in call.turn.answer.steps] == [
        "Adjusted 1 photo: exposure 0.5",
        "Adjusted 1 photo: exposure +0.25",
    ]
    assert [p.id for p in call.turn.answer.photos] == [asset.id]

    assert (await call.undo()).kept == 0
    left = (await before.details(asset.id))["in_project"]["adjustments"]
    assert left["color"]["temperature"] == 0.2
    assert not left.get("exposure", {}).get("exposure")


@pytest.mark.asyncio
async def test_undo_keeps_what_the_user_changed_since(
    chat, client, add_photo  # noqa: F811
):
    asset = await add_photo(_photo((803, 500)))
    project = str(add_photo.project_id)
    call = await chat(project_id=project)
    await call("adjust_photos", photos=call.n(asset.id), exposure=0.5)
    path = f"/v1/projects/{project}/assets/{asset.id}/quick-fix"
    await client.patch(path, json={"exposure": {"exposure": 1.0}})
    assert (await call.undo()).kept == 1
    state = (await call.details(asset.id))["in_project"]
    assert state["adjustments"]["exposure"]["exposure"] == 1.0


@pytest.mark.asyncio
async def test_makes_a_project_of_all_photos(chat, client, add_photo):  # noqa: F811
    ids = {str((await add_photo(_photo((810 + n, 500)))).id) for n in range(3)}
    call = await chat()
    assert "all in the list found-1" in await call("find_photos", show=0)
    wanted = [{"project": "All {of} them", "photos": "found-1"}]
    assert "new" in await call("sort_into_projects", projects=wanted)
    answer = call.turn.answer
    made = answer.open.project_id
    assert ids <= await photos_in(client, made)
    assert answer.new_projects == ["All {of} them"]

    assert (await call.undo()).kept == 0
    assert (await client.get(f"/v1/projects/{made}")).status_code == 404


@pytest.mark.asyncio
async def test_sorts_into_new_and_existing_projects(
    chat, client, add_photo, monkeypatch  # noqa: F811
):
    a, b, c = [str((await add_photo(_photo((s, 510)))).id) for s in (815, 816, 817)]
    trip = await project_with(client, "Trip to {Rome}", [a])
    call = await chat()
    first = turn_number(call.turn, a)
    assert [turn_number(call.turn, photo) for photo in (b, c)] == [first + 1, first + 2]
    plan = [
        {"project": "trip to {rome}", "photos": f"{first}-{first + 1}"},
        {"project": "Animals", "photos": [first + 2]},
    ]
    monkeypatch.setattr(agent_tools, "MANY", 2)
    said, question = await asyncio.gather(
        call("sort_into_projects", projects=plan), call.answer_question(True)
    )
    assert question.text == (
        "Sort 3 photos into 2 projects? “trip to {rome}” (2), “Animals” (1)"
    )
    assert "“Trip to {Rome}”: 1 added, 1 were there" in said
    assert "“Animals”: new, 1 added" in said
    assert await photos_in(client, trip) == {a, b}
    assert call.turn.answer.steps[-1].label == "Sorted 3 photos into 2 projects"
    assert (await call.undo()).kept == 0
    assert await photos_in(client, trip) == {a}
    titles = {p["title"] for p in (await client.get("/v1/projects")).json()}
    assert "Animals" not in titles
    await client.request(
        "DELETE", f"/v1/projects/{trip}", json={"confirm_title": "Trip to {Rome}"}
    )


@pytest.mark.asyncio
async def test_undo_keeps_a_project_with_other_photos(
    chat, client, add_photo  # noqa: F811
):
    ours, theirs = [str((await add_photo(_photo((s, 500)))).id) for s in (821, 822)]
    call = await chat()
    wanted = [{"project": "Mine", "photos": call.n(ours)}]
    await call("sort_into_projects", projects=wanted)
    made = call.turn.answer.open.project_id
    body = {"asset_ids": [theirs]}
    await client.post(f"/v1/projects/{made}/assets:link", json=body)
    assert (await call.undo()).kept == 1
    assert await photos_in(client, made) == {theirs}


@pytest.mark.asyncio
async def test_undo_keeps_a_project_with_a_photo_that_was_not_uploaded(
    chat, client, add_photo  # noqa: F811
):
    """The project counts no photo, but the user has begun to import one into it."""
    ours = str((await add_photo(_photo((823, 500)))).id)
    call = await chat()
    wanted = [{"project": "Ours", "photos": call.n(ours)}]
    await call("sort_into_projects", projects=wanted)
    made = call.turn.answer.open.project_id
    file = {"filename": "a.jpg", "size_bytes": 9, "mime": "image/jpeg"}
    begun = await client.post(f"/v1/projects/{made}/uploads/init", json=file)
    waiting = begun.json()["asset_id"]
    await client.post("/v1/uploads/left", json={"asset_ids": [waiting]})
    assert (await call.undo()).kept == 1
    assert await photos_in(client, made) == {waiting}
    assert (await client.get(f"/v1/projects/{made}")).json()["asset_count"] == 0


@pytest.mark.asyncio
async def test_lists_photos_in_few_words(
    chat, client, add_photo, TestSessionLocal  # noqa: F811
):
    good, plain = [await add_photo(_photo((s, 520)), f"{s}.jpg") for s in (825, 826)]
    async with TestSessionLocal() as db:
        db.add(
            models.PhotoAnalysis(
                asset_id=good.id,
                user_id=USER,
                status="done",
                description="A red boat.",
                search_words=["boat", "red", "lake", "4", "5", "6", "7", "too many"],
                score=100,
            )
        )
        await db.commit()
    call = await chat(project_id=add_photo.project_id)
    found = await call("find_photos", project="open", best_first=True, show=300)
    lines = found.splitlines()
    assert lines[2].endswith("|100||P1|boat, red, lake, 4, 5, 6, 7")
    assert any(line.endswith("file 826.jpg") for line in lines)
    assert "not described yet" in lines[-1]
    # Not in the library any more, but in no project either.
    await client.post(
        f"/v1/projects/{add_photo.project_id}/assets:remove",
        json={"asset_ids": [str(plain.id)]},
    )
    left = await call("find_photos", only="without_project", words="826.jpg")
    assert left.startswith("1 photo, all in the list")
    overview = await call("overview")
    assert "Library: " in overview and "without project: " in overview


@pytest.mark.asyncio
async def test_looks_at_many_photos_at_once(chat, add_photo):  # noqa: F811
    ids = [(await add_photo(_photo((s, 530)))).id for s in (827, 828, 829)]
    call = await chat(project_id=add_photo.project_id)
    sheet = await call("look", photos=call.n(*ids))
    with Image.open(io.BytesIO(base64.b64decode(sheet.data))) as picture:
        assert picture.size == (3 * 260 - 4, 192)
    assert call.turn.answer.steps[-1].label == "Looked at 3 photos together"
    assert (await call("look", photos=call.n(ids[0]))).mime_type == "image/jpeg"
    monkey = ",".join(["selected"] * 2)
    with pytest.raises(Exception, match="There is no list 'selected'"):
        await call("look", photos=monkey)


@pytest.mark.asyncio
async def test_the_trash_waits_for_the_user(chat, client, add_photo):  # noqa: F811
    photo = str((await add_photo(_photo((831, 500)))).id)
    call = await chat()

    async def in_trash():
        trash = (await client.get("/v1/trash?limit=500")).json()["assets"]
        return photo in {item["asset_id"] for item in trash}

    async def move():
        await call("move_to_trash", photos=call.n(photo))

    with pytest.raises(Exception, match="said no"):
        await asyncio.gather(move(), call.answer_question(False))
    assert call.turn.answer.steps[-1].state == "declined"
    assert not await in_trash()

    _, question = await asyncio.gather(move(), call.answer_question(True))
    assert question.text == "Move 1 photo to the trash?"
    assert [str(shown.id) for shown in question.photos] == [photo]
    assert await in_trash()
    await call.undo()
    assert not await in_trash()


@pytest.mark.asyncio
async def test_many_photos_wait_for_the_user(
    chat, add_photo, monkeypatch  # noqa: F811
):
    monkeypatch.setattr(agent_tools, "MANY", 1)
    ids = [str((await add_photo(_photo((s, 500)))).id) for s in (841, 842)]
    call = await chat(project_id=add_photo.project_id, selected=ids)
    _, question = await asyncio.gather(
        call("rate_photos", photos="selected", stars=2), call.answer_question(True)
    )
    assert question.text == "Rate 2 photos?"


@pytest.mark.asyncio
async def test_rates_and_reports_what_is_refused(chat, add_photo):  # noqa: F811
    photo = (await add_photo(_photo((801, 500)))).id
    call = await chat(project_id=add_photo.project_id)
    number = call.n(photo)
    await call("rate_photos", photos=number, stars=4, picked=True, color_label="Red")
    state = (await call.details(photo))["in_project"]
    assert (state["stars"], state["picked"]) == (4, True)
    with pytest.raises(Exception, match="There is no number 99"):
        await call("photo_details", photo="99")
    with pytest.raises(Exception, match="There is no list 'best'"):
        await call("rate_photos", photos="best", stars=1)
    with pytest.raises(Exception, match="must be from 0 to 1"):
        await call("adjust_photos", photos=number, dehaze=-1)
    with pytest.raises(Exception, match="There is no project"):
        await call("remove_from_project", photos=number, project="../trash/delete")
    await call.undo()
    state = (await call.details(photo))["in_project"]
    assert (state["stars"], state["picked"]) == (0, False)
    assert state["color_label"] == "None"


@pytest.mark.asyncio
async def test_turns_copies_corrects_dates_and_projects(
    chat, client, add_photo  # noqa: F811
):
    ids = [str((await add_photo(_photo((s, 500)))).id) for s in (851, 852)]
    project = str(add_photo.project_id)
    call = await chat(project_id=project, selected=ids)

    async def state():
        photos = [await call.details(photo) for photo in ids]
        for photo in photos:
            photo["in_project"].pop("adjustments")
        found = (await client.get(f"/v1/projects/{project}")).json()
        listed = (await client.get(f"/v1/projects/{project}/assets")).json()
        covers = [photo["id"] for photo in listed if photo["is_preview"]]
        looks = (await client.get("/v1/looks")).json()
        return photos, found["title"], covers, looks

    before = await state()
    first = call.n(ids[0])
    await call("turn_photos", photos="selected", clockwise=90)
    await call("adjust_photos", photos=first, contrast=1.2)
    await call("change_looks", save_as="Crisp", from_photo=first)
    said = await call("apply_style", photos="selected", from_photo=first)
    assert "Copied adjustments to 1 photo" in said
    await call("auto_correct", photos="selected")
    await call("apply_style", photos="selected", original=True)
    await call("apply_style", photos="selected", look="crisp")
    await call("change_looks", remove="Crisp")
    await call("change_photo_dates", photos="selected", taken_at="2020-01-02T03:04:05")
    await call("change_photo_places", photos="selected", latitude=38.7, longitude=-9.1)
    await call(
        "change_project",
        project="open",
        title="Renamed",
        tags=["a"],
        archived=True,
        stack_raw_pairs=True,
        cover=call.n(ids[1]),
    )
    label = call.turn.answer.steps[-1].label
    assert label.endswith("title, tags, archived, stacked pairs, cover")
    after = await state()
    assert after[0][0]["size"] == before[0][0]["size"][::-1]
    assert after[0][0]["taken_at"].startswith("2020-01-02")
    assert after[1:3] == ("Renamed", [ids[1]])
    assert not after[3]
    assert (await call.undo()).kept == 0
    assert await state() == before


@pytest.mark.asyncio
async def test_leads_the_user_to_pages_and_controls(chat, add_photo):  # noqa: F811
    photo = (await add_photo(_photo((855, 500)))).id
    call = await chat(project_id=add_photo.project_id, photo_id=photo)
    assert "“Crop photo”" in await call("how_to", topic="crop")
    assert call.turn.answer.open is None
    await call("how_to", topic="crop", show=True)
    place = call.turn.answer.open
    assert (place.project_id, place.photo_id) == (add_photo.project_id, photo)
    assert place.point_at == [["Edit"], ["Crop"], ["Crop photo"]]
    assert "“Change capture date…”" in await call("how_to", topic="dates", show=True)
    assert call.turn.answer.open.point_at == [
        ["Actions for these photos", "More actions"],
        ["Photo info"],
        ["Change capture date…"],
    ]
    assert "“Title and keywords…”" in await call("how_to", topic="texts", show=True)
    assert call.turn.answer.open.point_at[-1] == ["Title and keywords…"]
    social = await call("how_to", topic="social media", show=True)
    assert "“Social media image…”" in social
    assert call.turn.answer.open.point_at == [
        ["Share and print", "More actions"],
        ["Share"],
        ["Social media image…"],
    ]
    assert "“Save as album…”" in await call("how_to", topic="albums", show=True)
    assert call.turn.answer.open.point_at == [["Filters"], ["Save as album…"]]
    await call("open_page", page="settings", theme="dark")
    place = call.turn.answer.open
    assert (place.page, place.theme) == ("settings", "dark")
    await call("how_to", topic="storage", show=True)
    place = call.turn.answer.open
    assert (place.page, place.section) == ("settings", "photos")
    await call("how_to", topic="settings", show=True)
    await call("open_page", theme="light")
    place = call.turn.answer.open
    assert (place.page, place.theme) == ("projects", "light") and place.point_at
    await call("open_page", part="sharing")
    place = call.turn.answer.open
    assert (place.page, place.section) == ("settings", "sharing")
    await call("how_to", topic="connect fly.io", show=True)
    place = call.turn.answer.open
    assert place.section == "sharing" and place.point_at[0] == ["Sharing"]
    # From another page, a photo to explain it with.
    call = await chat()
    await call("how_to", topic="rate", show=True)
    assert call.turn.answer.open.photo_id


@pytest.mark.asyncio
async def test_only_the_owner_is_led_to_what_is_for_the_server(chat, TestSessionLocal):
    call = await chat()

    async def be_owner(owner):
        async with TestSessionLocal() as db:
            (await db.get(models.User, USER)).is_owner = owner
            await db.commit()

    await be_owner(False)
    try:
        for part in ("sharing", "server"):
            with pytest.raises(Exception, match="Only the owner of the server"):
                await call("open_page", part=part)
        said = await call("how_to", topic="connect fly.io", show=True)
    finally:
        await be_owner(True)
    assert "is not the owner" in said
    assert call.turn.answer.open is None


def test_the_guide_explains_how_to_share():
    said = guide.TOPICS["fly.io single sign-on"].text
    assert "fly tokens create org --org personal" in said
    for name in ("share gallery", "selection of a client", "deliver finished photos"):
        assert name in guide.TOPICS


@pytest.mark.parametrize("topic", ["rate", "keyboard"])
def test_guide_distinguishes_stars_from_color_labels(topic: str) -> None:
    text = guide.TOPICS[topic].text
    assert "1 to 5 for stars" in text
    assert "0 to remove the stars" in text
    assert "6 to 9 for color labels (red, yellow, green, blue)" in text
    assert "6 to 0" not in text


def test_explains_only_controls_that_exist() -> None:
    page = Path(__file__).parents[2] / "frontend" / "src"
    files = [
        f
        for f in page.rglob("*.ts*")
        if not {"__tests__", "locales", "design-system"}.intersection(f.parts)
    ]
    # A shorter prefix can miss the ellipsis that the pointer needs to find a button.
    labels: set[str] = set()
    for file in files:
        labels.update(re.findall(r"'([^'\n]+)'", file.read_text("utf-8")))
    for name, topic in guide.TOPICS.items():
        named = re.findall("“([^”]+)”", topic.text)
        named += [name for step in topic.press for name in step.split("|")]
        assert set(named) <= labels, name


@pytest.mark.asyncio
async def test_costs_little_before_anything_is_asked(chat):
    """Every request pays for the descriptions of all tools."""
    tools = await (await chat()).server.list_tools()
    names = {tool.name for tool in tools}
    assert "adjust_photos" in names
    assert not [n for n in names if "delete" in n or "account" in n or "password" in n]
    size = sum(
        len(tool.description) + len(json.dumps(tool.input_schema)) for tool in tools
    )
    assert size + len(agent.INSTRUCTIONS) < 24_000
    assert not [tool.name for tool in tools if tool.output_schema]
    assert "anyOf" not in json.dumps([tool.input_schema for tool in tools])


@pytest.mark.asyncio
async def test_camera_profile_is_set_and_survives_other_looks(
    chat, client, add_photo  # noqa: F811
):
    ids = [str((await add_photo(_photo((s, 500)))).id) for s in (861, 862)]
    project = str(add_photo.project_id)
    call = await chat(project_id=project, selected=ids)
    first, second = call.n(ids[0]), call.n(ids[1])

    async def profile(photo: str) -> str | None:
        detail = await call.details(photo)
        return detail["in_project"].get("adjustments", {}).get("profile")

    await call("adjust_photos", photos=first, advanced={"profile": "fujifilm-velvia"})
    assert await profile(ids[0]) == "fujifilm-velvia"
    # A photo without a profile has none to copy.
    await call("adjust_photos", photos=second, contrast=1.2)
    await call("apply_style", photos=first, from_photo=second)
    assert await profile(ids[0]) == "fujifilm-velvia"
    await call("match_look", photos=first, example=second)
    assert await profile(ids[0]) == "fujifilm-velvia"
    await call("apply_style", photos=second, from_photo=first)
    assert await profile(ids[1]) == "fujifilm-velvia"
    with pytest.raises(Exception, match="There is no profile 'velvia', but: arciva-"):
        await call("adjust_photos", photos=first, advanced={"profile": "velvia"})


@pytest.mark.asyncio
async def test_tables_and_own_profiles_are_removed_and_brought_back(
    chat, client, add_photo  # noqa: F811
):
    asset = await add_photo(_photo((863, 500)))
    project = str(add_photo.project_id)
    table = await client.post(
        "/v1/lookup-tables",
        params={"name": "Cold"},
        content="LUT_3D_SIZE 2\n" + "0.2 0.3 0.4\n" * 8,
    )
    look = {"curve": [step / 14 for step in range(15)]}
    light = {"kelvin": 5000, "matrix": [0.1, 0, 0, 0, 0, 0]}
    edits = {
        "film": {"kind": "color", "black": [0.8, 0.5, 0.3], "white": [0.1] * 3},
        "lut": {"externalId": table.json()["content"], "name": "Cold"},
        "ownProfile": {"name": "Portra", "look": look},
        "calibration": {"name": "Camera", "lights": [light]},
        "neutral": [0.5, 1.0, 0.6],
    }
    path = f"/v1/projects/{project}/assets/{asset.id}/quick-fix"
    saved = await client.patch(path, json=edits)
    assert saved.is_success, saved.text
    call = await chat(project_id=project, photo_id=asset.id)

    async def groups() -> set[str]:
        detail = await call.details(asset.id)
        return set(detail["in_project"].get("adjustments") or {})

    assert await groups() == set(edits)
    # An own profile counts first, so it cannot stay beside another one.
    advanced = {"profile": "fujifilm-velvia", "lut": None}
    await call("adjust_photos", photos="open", advanced=advanced)
    assert await groups() == {"film", "profile", "calibration", "neutral"}
    await call("apply_style", photos="open", original=True)
    # It would be a negative again.
    assert await groups() == {"film"}
    assert (await call.undo()).kept == 0
    assert await groups() == set(edits)


@pytest.mark.asyncio
async def test_develops_only_a_part_of_a_photo(chat, add_photo):  # noqa: F811
    asset = await _with_preview(add_photo, _photo((900, 600)))
    project = str(add_photo.project_id)
    call = await chat(project_id=project, photo_id=asset.id)

    async def layers():
        details = await call.details(asset.id)
        return details["in_project"]["adjustments"].get("layers") or []

    with pytest.raises(Exception, match="needs an area"):
        await call("adjust_part", photo="open", layer="Sky", exposure=-0.5)
    with pytest.raises(Exception, match="not complete"):
        broken = [{"type": "linear", "from": [0, 0]}]
        await call("adjust_part", photo="open", layer="Sky", exposure=-1, area=broken)
    assert await layers() == []

    sky = [
        {"type": "linear", "from": [0.5, 0.2], "to": [0.5, 0.5]},
        {"type": "luma", "min": 0.6, "max": 1, "op": "intersect"},
    ]
    said = await call(
        "adjust_part", photo="open", layer="Sky", area=sky, exposure=-0.5, dehaze=0.2
    )
    assert "Adjusted “Sky” in 1 photo" in said
    [layer] = await layers()
    assert layer["mask"][0]["from"] == [0.5, 0.2]
    assert layer["mask"][1]["op"] == "intersect"

    # The same name again changes the layer and keeps the rest.
    await call("adjust_part", photo="open", layer="Sky", exposure=-0.8, opacity=0.5)
    [layer] = await layers()
    assert layer["adjustments"]["exposure"]["exposure"] == -0.8
    assert layer["adjustments"]["dehaze"]["amount"] == 0.2
    assert layer["opacity"] == 0.5
    levels = {"levels": {"master": {"gamma": 1.2}}, "texture": {"amount": -0.3}}
    await call("adjust_part", photo="open", layer="Sky", advanced=levels)
    [layer] = await layers()
    assert layer["adjustments"]["texture"]["amount"] == -0.3
    assert layer["adjustments"]["exposure"]["exposure"] == -0.8
    with pytest.raises(Exception, match="has no 'crop'"):
        turned = {"crop": {"rotation": 2}}
        await call("adjust_part", photo="open", layer="Sky", advanced=turned)
    assert len(layer["mask"]) == 2

    await call("adjust_part", photo="open", layer="Sky", remove=True)
    assert await layers() == []
    await call.undo()
    assert await layers() == []


@pytest.mark.asyncio
async def test_finds_paints_and_checks_a_part(
    chat, add_photo, monkeypatch  # noqa: F811
):
    from backend.app.services import object_tools

    asset = await _with_preview(add_photo, _photo((901, 601)))
    asked = []

    async def find_object(key, preview, points, box=None, part=None):
        asked.append((points, box, part))
        answer = bytearray(256 * 256)
        for row in range(64, 192):
            answer[row * 256 + 64 : row * 256 + 192] = b"\xff" * 128
        return [0.9], [bytes(answer)]

    monkeypatch.setattr(object_tools, "find_object", find_object)
    call = await chat(project_id=str(add_photo.project_id), photo_id=asset.id)
    dog = {"type": "object", "box": [0.2, 0.2, 0.8, 0.8], "not_points": [[0.1, 0.1]]}

    async def layers():
        details = await call.details(asset.id)
        return details["in_project"]["adjustments"].get("layers") or []

    # A try changes nothing.
    whole = [0, 0, 1, 1]
    result = await call.server.call_tool(
        "adjust_part",
        {"photo": "open", "layer": "Dog", "area": [dog], "show_mask": whole},
    )
    content = getattr(result, "content", result)
    assert content[0].text.startswith("The mask is red here and covers 2")
    assert content[1].type == "image"
    assert asked[0] == ([(0.1, 0.1, False)], (0.2, 0.2, 0.8, 0.8), None)
    assert await layers() == []

    paint = {"points": [0.1, 0.1, 0.3, 0.1], "radius": 0.02, "hardness": 0.5}
    brush = {"type": "brush", "strokes": [paint], "op": "subtract"}
    said = await call(
        "adjust_part", photo="open", layer="Dog", area=[dog, brush], exposure=0.4
    )
    assert "The mask is red" in said
    [layer] = await layers()
    # What was painted stays strokes, which the user can change with the brush.
    assert [part["type"] for part in layer["mask"]] == ["image", "brush"]
    snapped = [{**brush, "op": "add", "snap": True}]
    await call("adjust_part", photo="open", layer="Dog", area=snapped)
    [layer] = await layers()
    assert [part["type"] for part in layer["mask"]] == ["image"]

    async def find_nothing(*_, **__):
        return [0.5], [bytes(256 * 256)]

    monkeypatch.setattr(object_tools, "find_object", find_nothing)
    with pytest.raises(Exception, match="no clear object"):
        await call("adjust_part", photo="open", layer="Cat", area=[dog], exposure=0.4)


@pytest.mark.asyncio
async def test_looks_closely_with_places(chat, add_photo):  # noqa: F811
    asset = await add_photo(_photo((903, 603)), "near.jpg")
    call = await chat(project_id=str(add_photo.project_id), photo_id=asset.id)
    part = [0.25, 0.25, 0.5, 0.5]
    shown = await call("look", photos="open", grid=True, part=part)
    with Image.open(io.BytesIO(base64.b64decode(shown.data))) as image:
        assert image.width / image.height == pytest.approx(903 / 603, abs=0.02)
    with pytest.raises(Exception, match="left, top, right and bottom"):
        await call("look", photos="open", part=[0.5, 0.5, 0.2, 0.9])


@pytest.mark.asyncio
async def test_compares_all_edited_photos_with_numbers(
    chat, client, add_photo  # noqa: F811
):
    photos = [
        (await add_photo(_photo((904 + n, 604)), f"{n}.jpg")).id for n in range(4)
    ]
    project = await project_with(client, "Series", photos)
    call = await chat(project_id=project)
    with pytest.raises(Exception, match="not two photos"):
        await call("compare_photos")
    for photo, exposure in zip(photos[:3], (0.1, 0.1, -1.5)):
        await call("adjust_photos", photos=call.n(photo), exposure=exposure)
    said = await call("compare_photos")
    lines = {line.split("|")[0]: line for line in said.splitlines() if "|" in line}
    numbers = [call.n(photo) for photo in photos]
    # The one without edits is not part of it.
    assert set(numbers[:3]) <= lines.keys() and numbers[3] not in lines
    assert "darker" in lines[numbers[2]] and "darker" not in lines[numbers[0]]


@pytest.mark.asyncio
async def test_knows_what_a_rating_is_based_on(
    chat, client, add_photo, TestSessionLocal  # noqa: F811
):
    asset = await add_photo(_photo((902, 602)), "tiles.jpg")
    call = await chat(project_id=str(add_photo.project_id), photo_id=asset.id)
    assert (await call.details(asset.id))["ai_rating"] == "not judged yet"

    numbers = {"technique": 25, "composition": 30, "subject": 28}

    async def judged(details):
        async with TestSessionLocal() as db:
            await db.merge(
                models.PhotoAnalysis(
                    asset_id=asset.id,
                    user_id=USER,
                    status=models.AnalysisStatus.DONE,
                    description="Paint on tiles.",
                    score=28,
                    details=details,
                )
            )
            await db.commit()
        return (await call.details(asset.id))["ai_rating"]

    before = await judged(numbers)
    assert before["suggested_stars"] == 1 and "Do not guess" in before["note"]
    reasons = {name: f"About {name}." for name in numbers}
    known = await judged({**numbers, "reasons": reasons, "improve": ["more contrast"]})
    assert known["composition"]["reason"] == "About composition."
    assert known["improve"] == ["more contrast"] and "note" not in known

    await call("rate_photos", photos="open", stars=4, reason="Strong shapes.")
    details = await call.details(asset.id)
    assert details["in_project"]["stars_by"]["reason"] == "Strong shapes."
    await call("rate_photos", photos="open", stars=3)
    details = await call.details(asset.id)
    assert details["in_project"]["stars_by"] == "the user, or not known"


@pytest.mark.asyncio
async def test_a_look_as_a_step_is_copied_and_saved_as_a_look(
    chat, client, add_photo  # noqa: F811
):
    first, second = [
        str((await add_photo(_photo((side, 500)))).id) for side in (866, 867)
    ]
    project = str(add_photo.project_id)
    corners = [[0.1, 0.0], [0.9, 0.0], [1.0, 1.0], [0.0, 1.0]]
    step = {
        "name": "Evening",
        "strength": 0.5,
        "adjustments": {"clarity": {"amount": 0.2}, "color": {"temperature": 0.4}},
    }
    edits = {
        "look": step,
        "color": {"temperature": -0.1},
        "geometry": {"corners": corners},
    }
    path = f"/v1/projects/{project}/assets/{first}/quick-fix"
    assert (await client.patch(path, json=edits)).is_success
    call = await chat(project_id=project, photo_id=second)

    async def adjustments(photo: str) -> dict:
        return (await call.details(photo))["in_project"].get("adjustments") or {}

    source = call.n(first)
    await call("apply_style", photos="open", from_photo=source)
    copied = await adjustments(second)
    assert copied["look"]["name"] == "Evening" and "geometry" not in copied
    strength = {"look": {"strength": 0.9}}
    await call("adjust_photos", photos="open", advanced=strength)
    assert (await adjustments(second))["look"]["strength"] == 0.9
    await call("apply_style", photos="open", original=True)
    assert await adjustments(second) == {}

    said = await call("change_looks", save_as="Mine", from_photo=source)
    assert "had a look already" in said
    [look] = (await client.get("/v1/looks")).json()
    # The colors of the look before come after those of the photo, as a table.
    assert set(look["adjustments"]) == {"clarity", "color", "lut"}
    assert look["adjustments"]["color"]["temperature"] == -0.1
    assert look["adjustments"]["clarity"] == {"amount": 0.1}
    assert set(look["own"]) == {"color"}
    await client.patch(f"/v1/looks/{look['id']}", json={"category": "Travel"})
    call = await chat(project_id=project, photo_id=second)

    # Applied, it is a step again and leaves the values of the photo alone.
    await call("adjust_photos", photos="open", contrast=1.3)
    own = (await adjustments(second))["exposure"]
    await call("apply_style", photos="open", look="mine")
    applied = await adjustments(second)
    assert applied["exposure"] == own and "color" not in applied
    assert (applied["look"]["id"], applied["look"]["strength"]) == (look["id"], 1.0)
    assert set(applied["look"]["adjustments"]) == {"clarity", "color", "lut"}
    await call("change_looks", remove="Mine")
    assert (await client.get("/v1/looks")).json() == []
    await call.undo()
    [back] = (await client.get("/v1/looks")).json()
    assert (back["name"], back["category"]) == ("Mine", "Travel")
    assert (back["adjustments"], back["own"]) == (look["adjustments"], look["own"])
    await client.delete(f"/v1/looks/{back['id']}")


def test_a_look_over_a_photo():
    def layer(name: str, **more) -> dict:
        return {"id": name, "name": name, "mask": [], "adjustments": {}, **more}

    painted = [{"type": "brush", "strokes": []}]
    look = {
        "id": "1",
        "name": "Mine",
        "adjustments": {
            "profile": "velvia",
            "grain": {"amount": 0.2, "size": "fine"},
            "denoise": {"color": 0.4},
            "layers": [layer("Edge"), layer("Face", mask=painted)],
        },
    }
    before = {
        "ownProfile": {"name": "Old", "look": {"curve": [i / 14 for i in range(15)]}},
        "exposure": {"exposure": 0.5},
        "layers": [layer("Sky"), layer("Before", preset="look")],
    }
    action = {"kind": "look", "look": look}
    after = agent_orders._edited(action, before, None)
    assert after["profile"] == "velvia" and "ownProfile" not in after
    assert after["exposure"] == before["exposure"] and "denoise" not in after
    # What came with the look before is gone, and what the user made stays.
    assert [x["name"] for x in after["layers"]] == ["Edge", "Sky"]
    grain = after["look"]["adjustments"]["grain"]
    assert grain["amount"] == 0.2 and 0 <= grain["seed"] < 2**32
    assert "seed" not in look["adjustments"]["grain"]
    schemas.QuickFixAdjustments.model_validate({**after, "ownProfile": None})
    again = agent_orders._edited(action, after, None)
    assert again["look"] == after["look"] and len(again["layers"]) == 2


def test_the_profile_of_a_look_leaves_with_it():
    def put(photo: dict, adjustments: dict) -> dict:
        look = {"id": "1", "name": "Mine", "adjustments": adjustments}
        return agent_orders._edited({"kind": "look", "look": look}, photo, None)

    color = {"color": {"temperature": 0.2}}
    before = {"ownProfile": {"name": "Old"}}
    first = put(before, {**color, "profile": "velvia"})
    assert first["profile"] == "velvia" and "ownProfile" not in first
    # Another look with a profile still knows the one of the photo.
    second = put(first, {**color, "profile": "provia"})
    assert second["profile"] == "provia"
    plain = put(second, color)
    assert plain["ownProfile"] == before["ownProfile"] and "profile" not in plain
    assert "profiles" not in plain["look"]
    # Somebody chose this one after the look.
    chosen = put({**second, "profile": "acros"}, color)
    assert chosen["profile"] == "acros"


def test_a_look_does_not_count_twice():
    values = {
        "exposure": {"exposure": 0.4},
        "color": {"temperature": 0.2, "tint": 0.0},
        "grain": {"amount": 0.2, "size": "fine"},
    }
    action = {
        "kind": "look",
        "look": {"id": "1", "name": "Mine", "adjustments": values},
    }
    own = {**values, "color": {"temperature": 0.2}, "crop": {"rotation": 3}}
    after = agent_orders._edited(action, own, None)
    # The values move from the sliders into the look, with the same pattern of grain.
    assert set(after) - {"layers"} == {"crop", "look"} and not after.get("layers")
    assert after["look"]["adjustments"] == values and after["look"]["strength"] == 1
    # One other value, and the photo keeps all of its own.
    other = {**own, "color": {"temperature": 0.3}}
    after = agent_orders._edited(action, other, None)
    assert {k: after[k] for k in other} == other
    # A look that was saved over another one contains more than the photo had itself.
    # Its own part leaves the sliders, whatever look and strength the photo has now.
    action["look"]["own"] = {"exposure": values["exposure"]}
    step = {"id": "0", "strength": 0.6, "adjustments": {"color": values["color"]}}
    mixed = {"exposure": {"exposure": 0.4}, "clarity": {"amount": 0.2}, "look": step}
    after = agent_orders._edited(action, mixed, None)
    assert after["clarity"] == mixed["clarity"] and after["look"]["strength"] == 1
    assert "exposure" not in after and after["look"]["id"] == "1"


@pytest.mark.asyncio
async def test_finds_people_that_arciva_recognised(
    chat, client, add_photo, TestSessionLocal  # noqa: F811
):
    from backend.app.services import photo_scan

    photos = [await add_photo(_photo((870 + n, 500))) for n in range(3)]
    async with TestSessionLocal() as db:
        await photo_scan.forget_all(db, USER)
        settings = photo_scan.ScanSettings(things=True, people=True)
        await photo_scan.save_settings(db, USER, settings)
        anna = models.Subject(user_id=USER, kind="person", name="Anna")
        nobody = models.Subject(user_id=USER, kind="person")
        db.add_all([anna, nobody])
        await db.flush()
        for photo, who in zip(photos, (anna, anna, nobody)):
            thing = models.PhotoThing(
                asset_id=photo.id, user_id=USER, kind="person", subject_id=who.id
            )
            thing.label, thing.box = "Person", [0.4, 0.2, 0.2, 0.6]
            db.add(thing)
        await db.commit()
    try:
        # The names go to another company, so the user has to allow it first.
        assert (await client.get("/v1/recognition")).json()["tell_names"] is False
        call = await chat()
        assert "Anna" not in await call("people")
        assert "Anna" not in await call("people", photo=call.n(photos[0].id))

        body = {"things": True, "people": True, "tell_names": True}
        assert (await client.put("/v1/recognition", json=body)).status_code == 200
        call = await chat()
        said = await call("people")
        assert "|Anna|person|2" in said and "|no name yet|person|1" in said
        assert "2 photos" in await call("find_photos", who=["anna"])
        number = re.search(r"S(\d+)\|no name", said)[0].split("|")[0]
        assert "1 photo" in await call("find_photos", who=[number])
        seen = await call("people", photo=call.n(photos[0].id))
        assert "Anna (a guess)|Person|50% from left, 50% down|find_photos who" in seen
        with pytest.raises(Exception, match="Nobody is called"):
            await call("find_photos", who=["Ben"])

        # And can take it back.
        assert (
            await client.put("/v1/recognition", json={**body, "tell_names": False})
        ).status_code == 200
        call = await chat()
        assert "Anna" not in await call("people")
    finally:
        async with TestSessionLocal() as db:
            await photo_scan.forget_all(db, USER)
            await photo_scan.save_settings(db, USER, photo_scan.ScanSettings())
            await db.commit()
