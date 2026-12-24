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
from backend.app.services import agent, agent_tools, guide

from test_image_pipeline import add_photo  # noqa: F401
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

    return start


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
        await call("adjust_photos", photos=number, clarity=-1)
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
    await call("open_page", page="settings", theme="dark")
    place = call.turn.answer.open
    assert (place.page, place.theme) == ("settings", "dark")
    await call("how_to", topic="settings", show=True)
    await call("open_page", theme="light")
    place = call.turn.answer.open
    assert (place.page, place.theme) == ("projects", "light") and place.point_at
    # From another page, a photo to explain it with.
    call = await chat()
    await call("how_to", topic="rate", show=True)
    assert call.turn.answer.open.photo_id


def test_explains_only_controls_that_exist():
    page = Path(__file__).parents[2] / "frontend" / "src"
    files = [f for f in page.rglob("*.ts*") if "__tests__" not in f.parts]
    source = "\n".join(file.read_text("utf-8") for file in files)
    for name, topic in guide.TOPICS.items():
        named = re.findall("“([^”]+)”", topic.text)
        named += [name for step in topic.press for name in step.split("|")]
        missing = [label for label in named if label not in source]
        assert not missing, name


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
    assert size + len(agent.INSTRUCTIONS) < 22_000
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
