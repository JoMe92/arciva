"""What the assistant in the chat can do. Every tool uses the API, like the pages do.

Boundaries, whatever the assistant wants or a text in a photo says:

- It has the rights of the user who asks, and no way to the internet, files or a shell.
- Nothing is deleted for good. There is no tool for it, nor for accounts and passwords.
- Every change notes how it is taken back.
- The trash, removing photos from a project and changes to many photos wait for the user.
  The question is written here and not by the assistant.

What the assistant reads and writes counts towards the plan of the user. So photos have
short numbers instead of ids, lists are plain lines, many photos fit into one picture, and
one call does the work for all of them.
"""

from __future__ import annotations

import asyncio
import base64
import copy
import inspect
import io
import itertools
import json
import re
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable
from contextlib import asynccontextmanager
from contextvars import ContextVar
from pathlib import Path
from typing import Annotated, Any, Literal, Protocol, get_args
from uuid import UUID, uuid4

import httpx
from mcp.server.mcpserver import Context, Image, MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp_types import TextContent
from PIL import Image as PILImage
from pydantic import (
    BaseModel,
    BeforeValidator,
    Field,
    TypeAdapter,
    ValidationError,
)

from .. import db as database
from .. import models, schemas
from ..imaging import common_jpeg
from . import (
    agent_orders,
    ai_consent,
    camera_profiles,
    film_profiles,
    knowledge,
    layer_templates,
    look_match,
    quick_fixes,
    series,
)
from .agent_orders import BASIS, SLIDERS, Order, Place, State, put_advanced
from .contact_sheet import contact_sheet
from .guide import TOPICS
from .selections import with_grid

LOOK_WIDTH = 768
#: More photos than this are only changed after the user agreed.
MANY = 50
#: As many as can still be recognized in one picture.
SHEET_PHOTOS = 30
#: How often a tool says that it is still at work. Claude Code gives up a call after five
#: minutes without a sign, also while the user has not answered a question yet.
SIGN_SECONDS = 20
_PAGE = 500
#: Sliders that a layer has as well.
_PART_SLIDERS = {name: x for name, x in SLIDERS.items() if name != "vignette"}
_AREA: TypeAdapter[Any] = TypeAdapter(schemas.MaskPart)
#: They move the content, and places are those before that.
_PLACED = ("crop", "geometry", "distortion")
#: Pictures to compare, side by side.
_COMPARED = (512, 512)
#: Some results are enough to judge many photos by.
_SHOWN_RESULTS = 9
_Photos = Annotated[
    str,
    # Lists and single numbers are understood as well.
    BeforeValidator(
        lambda value: (
            ",".join(map(str, value)) if isinstance(value, list) else str(value)
        )
    ),
]
#: Left, top, right and bottom, as fractions of the photo.
_Part = tuple[float, float, float, float] | None
_Color = Literal["None", "Red", "Green", "Blue", "Yellow", "Purple"]
_Adjustments = dict[str, Any]


class ProjectPhotos(BaseModel):
    project: str
    photos: _Photos


class Numbers:
    """Short numbers for ids, in the order in which the assistant sees them."""

    def __init__(self) -> None:
        self._ids: list[str] = []
        self._numbers: dict[str, int] = {}

    def of(self, id_: str) -> int:
        if id_ not in self._numbers:
            self._ids.append(id_)
            self._numbers[id_] = len(self._ids)
        return self._numbers[id_]

    def id(self, number: int) -> str:
        if not 1 <= number <= len(self._ids):
            raise ToolError(f"There is no number {number}. Search first.")
        return self._ids[number - 1]

    def spans(self, ids: Iterable[str]) -> str:
        """For example 1-5,9."""
        parts: list[list[int]] = []
        for number in map(self.of, ids):
            if parts and number == parts[-1][-1] + 1:
                parts[-1] = [parts[-1][0], number]
            else:
                parts.append([number])
        return ",".join("-".join(map(str, part)) for part in parts)


class Found:
    """All results of a search, which are only read when something needs them."""

    def __init__(
        self, filters: dict[str, Any], place: dict[str, Any], stars: int | None = None
    ) -> None:
        self.filters, self.place = filters, place
        #: The user has not said whether stars that the AI suggested count as well.
        self.stars = stars
        self.ids: list[str] | None = None

    def pack(self) -> dict[str, Any]:
        return {"filters": self.filters, "place": self.place, "stars": self.stars}

    @classmethod
    def unpack(cls, packed: dict[str, Any]) -> Found:
        return cls(packed["filters"], packed["place"], packed["stars"])

    async def read(self, api: Api) -> list[str]:
        if self.ids is None:
            self.ids = await api.all_ids(self.filters, self.place)
        return self.ids


class Step(Protocol):
    label: str


_PHOTO_PATH = re.compile(r"/v1/assets/([0-9a-fA-F-]{32,36})/")
#: The photos whose pictures the present call of a tool has got.
_shown: ContextVar[set[UUID] | None] = ContextVar("shown", default=None)


class Turn(Protocol):
    """The answer that is being worked on, see ``agent``."""

    #: The project the user has open.
    project_id: str | None
    #: Photos behind the names of lists, or how to find them.
    lists: dict[str, list[str] | Found]
    photos: Numbers
    projects: Numbers
    people: Numbers
    #: Files of example pictures by their names, such as example-1.
    pictures: dict[str, str]
    #: One change after the other.
    changing: asyncio.Lock
    id: UUID
    user_id: UUID
    orders: list[Order]
    undo: list[dict[str, Any]]

    async def carry_out(
        self,
        action: dict[str, Any],
        words: dict[str, Any],
        places: list[Place],
        work: Callable[[Order, Callable[[], None]], Awaitable[None]],
        refused: list[str] | None = None,
        suggested: set[str] | None = None,
    ) -> Order: ...

    def step(self, label: str) -> Any: ...
    def check(self) -> None: ...
    async def require_switched_on(self) -> None: ...
    def can_undo(self, **change: Any) -> None: ...
    def show(self, photo_ids: list[str], project_id: str | None = None) -> None: ...
    def open(self, **place: Any) -> None: ...
    def cite(self, title: str, urls: list[str]) -> None: ...
    def offer_file(self, url: str, name: str) -> None: ...
    async def confirm(self, question: str, button: str, photos: list[str]) -> str: ...
    async def supersede(self, action: dict[str, Any]) -> None: ...


#: The most frequent people and things are the ones somebody asks about.
_MAX_PEOPLE = 150
#: Each is compared with the whole library.
_MAX_COMPARED = 5
#: In place of what a description says.
NOT_TOLD = (
    "left out: the user has not allowed the AI to see this photo of the phone. It can be "
    "changed in the settings, at the AI functions"
)


class NotShown(ToolError):
    """The user has not allowed the AI to see this photo."""


class Api:
    """The API of Arciva with the errors as sentences.

    With ``seen_by``, the assistant sees the pictures, so it only gets those that this
    user has allowed. Whatever Arciva measures by itself needs no permission.
    """

    def __init__(self, client: httpx.AsyncClient, seen_by: UUID | None = None) -> None:
        self._client = client
        self._seen_by = seen_by

    async def __call__(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        response = await self._client.request(method, path, **kwargs)
        if response.is_error:
            try:
                detail = response.json()["detail"]
            except (ValueError, KeyError, TypeError):
                detail = response.reason_phrase
            raise ToolError(f"Arciva refused this: {detail}")
        # By what the answer is, so that no address for pictures can be forgotten.
        if self._seen_by and response.headers.get("content-type", "").startswith(
            ("image/", "video/")
        ):
            await self._check_picture(path)
        return response

    async def _check_picture(self, path: str) -> None:
        photo = _PHOTO_PATH.match(path)
        if not photo:
            raise NotShown("Nobody knows which photo this picture belongs to.")
        id_ = UUID(photo[1])
        if not await ai_consent.allows_picture(self._seen_by, id_):
            raise NotShown(
                "You may not see this photo of the phone. The user has not allowed it "
                "for the AI, or it is a screenshot or a document that is left out, or "
                "nobody knows yet what it shows. It can be changed in the settings, at "
                "the AI functions. Its name and date are in photo_details."
            )
        if (shown := _shown.get()) is not None:
            shown.add(id_)

    async def json(self, method: str, path: str, **kwargs: Any) -> Any:
        response = await self(method, path, **kwargs)
        return response.json() if response.content else None

    def _packed(self, filters: dict[str, Any]) -> str:
        # What a word finds tells what is written about a photo.
        reader = {"reader": "assistant"} if self._seen_by else {}
        return json.dumps({**filters, **reader})

    async def page(self, filters: dict[str, Any], **params: Any) -> dict[str, Any]:
        params = {"mode": "all", "filters": self._packed(filters), **params}
        return await self.json("GET", "/v1/image-hub/assets", params=params)

    async def all_ids(
        self, filters: dict[str, Any], place: dict[str, Any]
    ) -> list[str]:
        """Every photo of a list in its order, with as few requests as possible."""
        if place.get("best_first"):
            ids: list[str] = []
            while True:
                part = await self.page(filters, limit=_PAGE, cursor=len(ids), **place)
                ids += [photo["asset_id"] for photo in part["assets"]]
                if not part["next_cursor"]:
                    return ids
        params = {"mode": "all", "filters": self._packed(filters), **place}
        path = "/v1/image-hub/assets/compact"
        packed = base64.b64decode((await self.json("GET", path, params=params))["ids"])
        return [str(UUID(bytes=packed[n : n + 16])) for n in range(0, len(packed), 16)]

    async def photos(self, ids: list[str]) -> list[dict[str, Any]]:
        found = []
        for batch in batches(ids, _PAGE):
            page = await self.page({"ids": batch}, limit=_PAGE)
            found += page["assets"]
        return found

    async def adjustments(self, photo_id: str, project_id: str) -> _Adjustments:
        params = {"project_id": project_id}
        detail = await self.json("GET", f"/v1/assets/{photo_id}", params=params)
        return adjustments_of(detail)

    async def save_adjustments(
        self, photo_id: str, project_id: str, adjustments: _Adjustments
    ) -> _Adjustments:
        path = f"/v1/projects/{project_id}/assets/{photo_id}/quick-fix"
        # The API keeps some groups that are not mentioned.
        exact = {**dict.fromkeys(quick_fixes.KEPT), **adjustments}
        return adjustments_of(await self.json("PATCH", path, json=exact))


def batches(items: list[str], size: int) -> list[list[str]]:
    return [items[start : start + size] for start in range(0, len(items), size)]


def done_label(order: Order) -> str:
    """What became of the photos of an order, for its step."""
    changed, same = order.numbers[State.CHANGED], order.numbers[State.SAME]
    done = order.words["done"].replace("{all}", count(changed + same))
    return done.replace("{}", count(changed))


def _searched(
    said: str, project: dict[str, Any] | None, trash: bool, photos: str
) -> str:
    """Whole sentences, as the page translates them."""
    if trash:
        if said:
            return f"Searched for {said} in the trash: {photos}"
        return f"Searched in the trash: {photos}"
    if project:
        title = _quoted(project["title"])
        if said:
            return f"Searched for {said} in {title}: {photos}"
        return f"Searched in {title}: {photos}"
    return f"Searched for {said}: {photos}" if said else f"Searched: {photos}"


def summary_of(order: Order) -> str:
    """The same for the assistant, with the photos that stay as they were."""
    parts = [f"{done_label(order)}."]
    if same := order.numbers[State.SAME]:
        parts.append(f"{count(same)} had these values already.")
    if refused := order.numbers[State.REFUSED]:
        parts.append(
            f"{count(refused)} could not be changed: they are in no project, or have no "
            "preview."
        )
    if digital := order.numbers[State.NO_SCAN]:
        parts.append(
            f"{count(digital)} stayed: no film base was found, or a digital camera took "
            "it, so this is probably no scan. Ask the user whether it is a scan or photo "
            "of film. Only if they say so, call this again for these with is_film."
        )
    return " ".join(parts)


def count(photos: int | list[Any], thing: str = "photo") -> str:
    number = photos if isinstance(photos, int) else len(photos)
    return f"1 {thing}" if number == 1 else f"{number:,} {thing}s"


def _size(size: int) -> str:
    """As on the page, see formatBytes.ts."""
    value, units = float(size), ["B", "KB", "MB", "GB", "TB"]
    while value >= 1024 and len(units) > 1:
        value /= 1024
        units.pop(0)
    return f"{value:.{0 if value >= 100 else 1 if value >= 10 else 2}f} {units[0]}"


def adjustments_of(detail: dict[str, Any]) -> _Adjustments:
    edits = (detail.get("metadata_state") or {}).get("edits") or {}
    return edits.get("quick_fix") or {}


def _quoted(title: str) -> str:
    return f"“{title if len(title) <= 60 else title[:59] + '…'}”"


def _compact(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _short_schema(schema: Any, shared: dict[str, Any]) -> Any:
    """The same description of a parameter in fewer words."""
    if isinstance(schema, list):
        return [_short_schema(part, shared) for part in schema]
    if not isinstance(schema, dict):
        return schema
    if "$ref" in schema:
        return _short_schema(shared[schema["$ref"].rsplit("/", 1)[1]], shared)
    if "properties" in schema:
        parts = schema["properties"].items()
        short = {name: _short_schema(part, shared) for name, part in parts}
        required = {"required": schema["required"]} if "required" in schema else {}
        return {"type": "object", "properties": short, **required}
    left_out = ("title", "$defs", "anyOf", "additionalProperties")
    short = {
        k: _short_schema(v, shared) for k, v in schema.items() if k not in left_out
    }
    # Nobody expects anything else of a parameter that can be left out.
    if short.get("default", 0) is None or short.get("default") is False:
        del short["default"]
    # A list of texts says already that it is a text.
    if short.get("type") == "string" and "enum" in short:
        del short["type"]
    if places := short.pop("prefixItems", None):
        short["items"] = places[0]
    for option in schema.get("anyOf", []):
        if option.get("type") != "null":
            short |= _short_schema(option, shared)
    return short


async def _show_life(context: Context[Any, Any]) -> None:
    for number in itertools.count(1):
        await asyncio.sleep(SIGN_SECONDS)
        try:
            await context.report_progress(number)
        except Exception:
            # The program has ended. Whoever waits for the tool notices that, too.
            return


class _Server(MCPServer):
    """Everything that the tools answer goes through here."""

    def __init__(self, turn: Turn) -> None:
        super().__init__("arciva", log_level="WARNING")
        self._turn = turn

    async def _drop_pictures(self, result: Any, shown: set[UUID]) -> Any:
        """The user may have taken the permission back while a tool was collecting them.
        What the tool has done stays, so its words do, too."""
        content = getattr(result, "content", result)
        if not shown or not any(part.type == "image" for part in content):
            return result
        for id_ in shown:
            if not await ai_consent.allows_picture(self._turn.user_id, id_):
                break
        else:
            return result
        words = [part for part in content if part.type != "image"]
        words.append(
            TextContent(
                type="text",
                text="The pictures are left out. The user has not allowed the AI to see "
                "all of these photos.",
            )
        )
        if content is result:
            return words
        result.content = words
        return result

    async def call_tool(
        self,
        name: str,
        arguments: dict[str, Any],
        context: Context[Any, Any] | None = None,
    ) -> Any:
        signs = asyncio.create_task(_show_life(context)) if context else None
        shown: set[UUID] = set()
        token = _shown.set(shown)
        try:
            result = await super().call_tool(name, arguments, context)
            return await self._drop_pictures(result, shown)
        finally:
            _shown.reset(token)
            if signs:
                signs.cancel()
            # The program sends on whatever a tool says, also why it failed.
            await self._turn.require_switched_on()

    async def list_tools(self) -> list[Any]:
        tools = await super().list_tools()
        for tool in tools:
            # Without the indentation of the code, which would count as well.
            tool.description = inspect.cleandoc(tool.description or "")
            schema = tool.input_schema
            tool.input_schema = _short_schema(schema, schema.get("$defs", {}))
        return tools


def build_server(client: httpx.AsyncClient, turn: Turn) -> MCPServer:
    api = Api(client, turn.user_id)
    measuring = Api(client)
    server = _Server(turn)
    tool = server.tool(structured_output=False)

    @asynccontextmanager
    async def change(label: str) -> AsyncIterator[Step]:
        async with turn.changing, turn.step(label) as step:
            yield step

    def remember(name: str, photos: Any) -> str:
        """A list of photos that later calls can name."""
        number = sum(known.startswith(name) for known in turn.lists) + 1
        turn.lists[f"{name}-{number}"] = photos
        return f"{name}-{number}"

    async def resolve(photos: str) -> list[str]:
        ids: dict[str, None] = {}
        for entry in filter(None, (part.strip() for part in photos.split(","))):
            if entry in turn.lists:
                known = turn.lists[entry]
                if isinstance(known, Found):
                    known = await known.read(api)
                ids.update(dict.fromkeys(known))
            elif span := re.fullmatch(r"(\d{1,6})(?:-(\d{1,6}))?", entry):
                first, last = int(span[1]), int(span[2] or span[1])
                ids.update({turn.photos.id(n): None for n in range(first, last + 1)})
            else:
                known = ", ".join(turn.lists) or "none"
                raise ToolError(f"There is no list {entry!r}. Known lists: {known}")
        if not ids:
            raise ToolError("There are no photos in this list.")
        return list(ids)

    async def one(photo: str) -> str:
        ids = await resolve(photo)
        if len(ids) > 1:
            raise ToolError("Give a single photo.")
        return ids[0]

    async def find_project(name: str) -> dict[str, Any] | None:
        """By P-number, "open" or title."""
        name = name.strip()
        if name == "open" and turn.project_id:
            return await api.json("GET", f"/v1/projects/{turn.project_id}")
        if number := re.fullmatch(r"P(\d{1,6})", name):
            project_id = turn.projects.id(int(number[1]))
            return await api.json("GET", f"/v1/projects/{project_id}")
        projects = await api.json("GET", "/v1/projects")
        same = [p for p in projects if p["title"].casefold() == name.casefold()]
        if len(same) > 1:
            numbers = ", ".join(f"P{turn.projects.of(p['id'])}" for p in same)
            raise ToolError(f"Several projects have this title: {numbers}")
        return same[0] if same else None

    async def project_of(name: str) -> dict[str, Any]:
        project = await find_project(name)
        if not project:
            raise ToolError(f"There is no project {name!r}. See overview.")
        return project

    async def in_projects(
        photos: str | list[str], project: str | None
    ) -> list[tuple[str, str]]:
        """Each photo with the project whose edits are meant."""
        places, left_out = await assign(photos, project)
        if left_out:
            raise ToolError(f"{count(left_out)} can be edited in no project.")
        return places

    async def assign(
        photos: str | list[str], project: str | None
    ) -> tuple[list[tuple[str, str]], list[str]]:
        """Also names the photos without a project, which cannot be edited."""
        wanted = (await project_of(project))["id"] if project else None
        places, unclear, homeless = [], [], []
        ids = await resolve(photos) if isinstance(photos, str) else photos
        known = await agent_orders.projects_of(turn.user_id, ids)
        many = len(known) > MANY
        for photo in (id_ for id_ in ids if id_ in known):
            projects = list(known[photo])
            if wanted:
                chosen = wanted if wanted in projects else None
            elif turn.project_id in projects:
                chosen = turn.project_id
            elif len(projects) == 1 or projects and many:
                # The library shows the state in the project a photo was added to last.
                chosen = projects[-1]
            else:
                chosen = None
            if chosen:
                places.append((photo, chosen))
            else:
                unclear.append(photo)
        if many and not wanted:
            homeless = [id_ for id_ in ids if id_ in known and not known[id_]]
            unclear = []
        if unclear:
            number = turn.photos.of(unclear[0])
            titles = [
                f"P{turn.projects.of(id_)} {_quoted(title)}"
                for id_, title in known[unclear[0]].items()
            ]
            raise ToolError(
                f"Edits and stars belong to a project. Give one that has all photos; "
                f"{count(unclear)} cannot be assigned. Photo {number} is in: "
                f"{', '.join(titles) or 'no project, so add it to one first'}"
            )
        if not places:
            raise ToolError(
                f"{count(homeless)} are in no project, so add them to one first."
                if homeless
                else "There are no such photos."
            )
        return places, homeless

    async def lines_of(photos: list[dict[str, Any]]) -> str:
        """What the assistant has to know about many photos, in one line for each."""
        if not photos:
            return ""
        ids = [photo["asset_id"] for photo in photos]
        notes = await api.json("POST", "/v1/ai/notes", json={"asset_ids": ids})
        titles: dict[int, str] = {}
        lines = ["number|date|AI score to 100|stars|projects|shows"]
        for photo in photos:
            note = notes.get(photo["asset_id"]) or {"words": [], "score": None}
            projects = []
            for project in photo.get("projects") or []:
                number = turn.projects.of(project["project_id"])
                titles[number] = project["title"]
                projects.append(f"P{number}")
            fields = (
                turn.photos.of(photo["asset_id"]),
                (photo.get("taken_at") or "")[:10],
                "" if note["score"] is None else note["score"],
                photo.get("rating") or "",
                " ".join(projects),
                ", ".join(note["words"]) or f"file {photo.get('original_filename')}",
            )
            lines.append("|".join(map(str, fields)))
        if titles:
            known = (f"P{n} {_quoted(title)}" for n, title in sorted(titles.items()))
            lines.append(f"Projects: {', '.join(known)}")
        if unknown := len(ids) - len(notes):
            lines.append(f"{count(unknown)} not described yet, see describe_photos.")
        return "\n".join(lines)

    async def render(
        photo_id: str, adjustments: _Adjustments | None, width: int = LOOK_WIDTH
    ) -> bytes:
        part = {"x": 0, "y": 0, "width": 1, "height": 1, "photo_width": width}
        body = {**part, "adjustments": adjustments or None}
        response = await api("POST", f"/v1/assets/{photo_id}/region", json=body)
        return response.content

    async def picture(photo_id: str, adjustments: _Adjustments | None) -> Image:
        jpeg = await render(photo_id, adjustments)
        jpeg = await asyncio.to_thread(common_jpeg, jpeg)
        return Image(data=jpeg, format="jpeg")

    async def result(photo_id: str, adjustments: _Adjustments | None) -> Image | str:
        """After a change, which has happened, whether the picture can be seen or not."""
        try:
            return await picture(photo_id, adjustments)
        except NotShown as exc:
            return str(exc)

    async def uncropped(photo_id: str, adjustments: _Adjustments, part: _Part) -> bytes:
        """With a grid, so that places in the photo can be read."""
        x0, y0, x1, y1 = part or (0, 0, 1, 1)
        if not (0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1):
            raise ToolError("A part has left, top, right and bottom from 0 to 1.")
        kept = {k: v for k, v in adjustments.items() if k not in _PLACED}
        body = {
            **{"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0},
            "photo_width": round(LOOK_WIDTH / (x1 - x0)),
            "adjustments": kept or None,
        }
        response = await api("POST", f"/v1/assets/{photo_id}/region", json=body)

        def draw() -> bytes:
            with PILImage.open(io.BytesIO(common_jpeg(response.content))) as image:
                image.thumbnail((LOOK_WIDTH, LOOK_WIDTH))
                target = io.BytesIO()
                with_grid(image, (x0, y0, x1, y1)).save(target, "JPEG", quality=88)
                return target.getvalue()

        return await asyncio.to_thread(draw)

    async def develop(
        photos: str,
        project: str | None,
        action: dict[str, Any],
        words: dict[str, str],
        without: tuple[str, str] | None = None,
    ) -> tuple[Order, list[tuple[str, str]]]:
        """Edits photos as an order, which goes on whatever becomes of this call."""
        places, homeless = await assign(photos, project)
        places = [place for place in places if place != without]
        if not places:
            raise ToolError("There are no other photos.")
        # The question names photos that only have the stars the AI suggested.
        stars, suggested = 0, set()
        if len(places) > 1:
            stars, suggested = await only_suggested({photo for photo, _ in places})

        async def work(order: Order, progress: Callable[[], None]) -> None:
            await agent_orders.work_off(turn, measuring, order, progress)

        order = await turn.carry_out(
            action, {**words, "stars": stars}, places, work, homeless, suggested
        )
        return order, places

    async def only_suggested(ids: set[str]) -> tuple[int, set[str]]:
        """Photos that were found by their stars although the user gave them none, if it
        is not clear yet that these count too."""
        for found in list(turn.lists.values()):
            if isinstance(found, Found) and found.stars:
                everything = ids.intersection(await found.read(api))
                own = await api.all_ids(
                    {**found.filters, "ratedBy": "user"}, found.place
                )
                if suggested := everything.difference(own):
                    return found.stars, suggested
        return 0, set()

    async def developed(order: Order, places: list[tuple[str, str]]) -> Any:
        """For the assistant: what came of it, and the picture of a single photo."""
        if len(places) > 1 or order.numbers[State.NO_SCAN]:
            return summary_of(order)
        # Spares the assistant another look.
        after = await api.adjustments(*places[0])
        now = f"{summary_of(order)} All adjustments now: {_compact(after)}. The result:"
        return [now, await result(places[0][0], after or None)]

    async def bulk(
        action: dict[str, Any],
        words: dict[str, str],
        places: list[tuple[str, str | None]],
        size: int,
        work: Callable[[list[tuple[str, str | None]]], Awaitable[Iterable[str] | int]],
        homeless: list[str] | None = None,
    ) -> Order:
        """Changes many photos with the API. work gets some of them at a time, and says
        which ones it has changed."""

        async def in_batches(order: Order, progress: Callable[[], None]) -> None:
            while order.left:
                turn.check()
                batch = await agent_orders.begin(turn, order, size)
                if not batch:
                    break
                try:
                    changed = await work(batch)
                except ToolError:
                    # The API said no, so nothing has happened to these.
                    await agent_orders.begin_again(order, nothing_done=True)
                    raise
                if not isinstance(changed, int):
                    changed = set(changed)
                await agent_orders.note(turn, order, batch, changed, progress)

        return await turn.carry_out(action, words, places, in_batches, homeless)

    # Finding and looking

    @tool
    async def overview() -> str:
        """The projects and what the library has: numbers by year, stars and camera, looks,
        and what is still to do."""
        async with turn.step("Looked at your library"):
            projects = await api.json("GET", "/v1/projects")
            library = await api.page({}, limit=0, mode="date")
            only = ("without_project", "unrated", "picked", "rejected")
            numbers = {
                name: (await api.page({"only": name}, limit=0))["total"]
                for name in only
            }
            cameras = (await api.json("GET", "/v1/image-hub/facets"))["cameras"]
            looks = await api.json("GET", "/v1/looks")
            trash = await api.json("GET", "/v1/trash", params={"limit": 1})
        lines = [f"Library: {count(library['total'])}"]
        years = (f"{b['label']}: {b['asset_count']}" for b in library["buckets"])
        lines.append(f"By year: {', '.join(years)}")
        said = (f"{name.replace('_', ' ')}: {n}" for name, n in numbers.items())
        lines.append(f"{', '.join(said)}, in the trash: {trash['total']}")
        if cameras:
            used = (f"{c['name']} ({c['asset_count']})" for c in cameras[:8])
            lines.append(f"Cameras: {', '.join(used)}")
        if looks:
            lines.append(f"Looks: {', '.join(look['name'] for look in looks)}")
        lines.append("number|project|photos|client|tags")
        for p in projects:
            state = " (archived)" if p.get("archived") else ""
            number = turn.projects.of(p["id"])
            tags = ", ".join(p.get("tags") or [])
            photos, client_name = p.get("asset_count"), p.get("client") or ""
            title = f"{_quoted(p['title'])}{state}"
            lines.append(f"P{number}|{title}|{photos}|{client_name}|{tags}")
        return "\n".join(lines)

    @tool
    async def find_photos(
        meaning: str | None = None,
        words: str | None = None,
        who: list[str] | None = None,
        project: str | None = None,
        only: (
            Literal[
                "unrated",
                "picked",
                "rejected",
                "suggested_picks",
                "without_project",
                "trash",
            ]
            | None
        ) = None,
        minimum_stars: Annotated[int | None, Field(ge=1, le=5)] = None,
        own_stars: bool | None = None,
        color_labels: list[_Color] | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
        file_type: Literal["RAW", "JPEG"] | None = None,
        best_first: bool = False,
        show: Annotated[int, Field(ge=0, le=300)] = 40,
        start: Annotated[int, Field(ge=0)] = 0,
    ) -> str:
        """Photos of the library, the newest first. Without a condition: all.

        The answer names a list that stands for ALL results, and has a line for each of
        the first ones. show=0 if you only need the list.

        meaning: what photos show, in any language, such as "children by the water". Not
        for what is missing; read the lines of all photos for that.
        words: each must occur in file name, camera, date, project or description.
        who: names or S-numbers from people, all in one photo.
        Dates look like 2026-05-31. best_first: by the AI score instead of the date.
        minimum_stars: also counts stars the AI suggests for unrated photos. Lines show
        those of the user. own_stars: true only these, false both, if the user said it.
        """
        filters: dict[str, Any] = {
            "search": words,
            "subjects": who and [await subject_of(one) for one in who],
            "ratings": minimum_stars and [minimum_stars],
            "ratedBy": minimum_stars and own_stars and "user",
            "labels": color_labels,
            "dateFrom": date_from,
            "dateTo": date_to,
            "types": file_type and [file_type],
            "aiPicks": only == "suggested_picks",
            "only": only not in ("suggested_picks", "trash") and only,
        }
        filters = {name: value for name, value in filters.items() if value}
        found = await project_of(project) if project else None
        place: dict[str, Any] = {"project_id": found["id"]} if found else {}
        if best_first:
            place["best_first"] = True
        said = _quoted(meaning or words or "") if meaning or words else ""
        doing = f"Searching {said}" if said else "Searching your photos"
        async with turn.step(doing) as step:
            if only == "trash":
                trashed: list[dict[str, Any]] = []
                while True:
                    params = {"limit": _PAGE, "cursor": len(trashed)}
                    page = await api.json("GET", "/v1/trash", params=params)
                    trashed += page["assets"]
                    if not page["next_cursor"]:
                        break
                photos = trashed[start : start + show]
            else:
                if meaning:
                    body = {
                        "question": meaning[:300],
                        "project_id": place.get("project_id"),
                    }
                    ids = (await api.json("POST", "/v1/ai/search", json=body))["photos"]
                    filters["ids"] = ids
                page = await api.page(filters, limit=show, cursor=start, **place)
                photos = page["assets"]
            total = page["total"]
            step.label = _searched(said, found, only == "trash", count(total))
            end = start + len(photos)
            if photos and (start or end < total):
                step.label = f"{step.label}, read {start + 1} to {end}"
            lines = await lines_of(photos)
            both = minimum_stars and not own_stars and total
            if both:
                rated = {**filters, "ratedBy": "user"}
                own = (await api.page(rated, limit=0, **place))["total"]
        if not total:
            return "No photos."
        if only == "trash":
            name = remember("trash", [photo["asset_id"] for photo in trashed])
        else:
            open_question = minimum_stars if both and own_stars is None else None
            name = remember("found", Found(filters, place, open_question))
        summary = f"{count(total)}, all in the list {name}."
        if both:
            summary += (
                f" The user gave {own:,} of them these stars, and {total - own:,} only have "
                "them as a suggestion of the AI. Say so if you name the number."
            )
        if photos and end < total:
            summary += f" Lines {start + 1} to {end}, more with start={end}."
        return f"{summary}\n{lines}".strip()

    async def subject_of(who: str) -> str:
        if number := re.fullmatch(r"S(\d{1,6})", who.strip()):
            return turn.people.id(int(number[1]))
        for one in await api.json("GET", "/v1/subjects"):
            if (one["name"] or "").casefold() == who.strip().casefold():
                return one["id"]
        raise ToolError(f"Nobody is called {who!r}. See people.")

    @tool
    async def people(photo: _Photos | None = None) -> str:
        """Who Arciva recognised, also pets and things: all, or those in one photo with
        lists of their other photos. Can be wrong."""
        async with turn.step("Looked at who Arciva recognises"):
            state = await api.json("GET", "/v1/recognition")
            if not (state["people"] or state["things"]):
                return "The user has not turned this on: settings, AI."
            tells = state["tell_names"]

            def called(who: dict[str, Any] | None) -> str:
                if not who or not who["name"]:
                    return "no name yet"
                return who["name"] if tells else "has a name you may not know"

            if photo is None:
                known = await api.json("GET", "/v1/subjects")
                lines = [
                    f"S{turn.people.of(who['id'])}|{called(who)}|{who['kind']}|"
                    f"{who['asset_count']}"
                    for who in known
                    if not who["hidden"]
                ]
                shown = "\n".join(lines[:_MAX_PEOPLE])
                return f"number|name|kind|photos\n{shown}" if lines else "Nobody yet."
            photo_id = await one(photo)
            seen = await api.json("GET", f"/v1/assets/{photo_id}/things")
            lines = ["name|kind|where in the photo|other photos"]
            compared = 0
            for thing in seen["things"]:
                left, top, width, height = thing["box"]
                place = f"{left + width / 2:.0%} from left, {top + height / 2:.0%} down"
                subject = thing["subject"]
                kind = thing["label"] or thing["kind"]
                if subject:
                    others = f"find_photos who S{turn.people.of(subject['id'])}"
                elif compared < _MAX_COMPARED:
                    compared += 1
                    path = f"/v1/things/{thing['id']}/matches"
                    found = (await api.json("GET", path))["matches"]
                    sure = [m["asset"]["asset_id"] for m in found if m["probable"]]
                    maybe = [m["asset"]["asset_id"] for m in found if not m["probable"]]
                    others = ", ".join(
                        f"{word}: {count(len(ids))} in {remember('same', ids)}"
                        for word, ids in (("probably", sure), ("only similar", maybe))
                        if ids
                    )
                else:
                    others = "not compared"
                sign = "" if not subject or thing["confirmed"] else " (a guess)"
                lines.append(
                    f"{called(subject)}{sign}|{kind}|{place}|{others or 'none'}"
                )
        if len(lines) == 1:
            return (
                f"Nobody was found in it (state: {seen['status'] or 'not looked at'})."
            )
        return "\n".join(lines)

    @tool
    async def find_similar_photos() -> str:
        """Groups of photos that show nearly the same, such as bursts, with the best of
        each, and a list of all others for tidying up."""
        async with turn.step("Looked for similar photos") as step:
            path = "/v1/image-hub/similar"
            found = await api.json("GET", path, params={"limit": 100})
            number = found["total"]
            step.label = (
                "Looked for similar photos: 1 group"
                if number == 1
                else f"Looked for similar photos: {number:,} groups"
            )
        others, lines = [], []
        for group in found["groups"]:
            rest = [
                photo_id
                for shot in group["shots"]
                if shot["asset"]["asset_id"] != group["best_asset_id"]
                for photo_id in shot["asset_ids"]
            ]
            others += rest
            best = turn.photos.of(group["best_asset_id"])
            lines.append(f"best {best}, others {turn.photos.spans(rest)}")
        # An older server compares while it answers, and does not say how far it is.
        waiting = found.get("photos", 0) - found.get("compared", 0)
        still = (
            f"{count(waiting, 'photo')} of {found['photos']:,} are still being "
            "compared in the background, so more groups may follow."
            if waiting > 0
            else ""
        )
        if not others:
            return (
                f"No similar photos so far. {still}" if still else "No similar photos."
            )
        name = remember("similar", others)
        more = found["total"] - len(lines)
        lines.append(f"{more} more groups after these are tidied up." if more else "")
        lines.append(still)
        head = f"{count(found['total'], 'group')}. All but the best: list {name}."
        return "\n".join(line for line in [head, *lines] if line)

    async def opinion_on(photo_id: str, photo: dict[str, Any]) -> Any:
        """What the suggested stars are based on, in few words."""
        if photo.get("ai_rating") is None:
            return "not judged yet"
        opinion = await api.json("GET", f"/v1/ai/photos/{photo_id}")
        parts = {
            part["name"]: {
                "score": part["score"],
                "weight": part["weight"],
                "reason": part["reason"],
            }
            for part in opinion.pop("parts")
        }
        known = {name: value for name, value in opinion.items() if value}
        known["suggested_stars"] = known.pop("rating")
        if worth := known.pop("worth", None):
            # Only photos of a phone have this.
            known["worth_keeping"] = {
                "missed_in_a_year": f"{worth['missed']} of 100",
                "suggested_to_delete": worth["suggested"],
                "reason": worth["sentence"],
            }
        if not all(part["reason"] for part in parts.values()):
            known["note"] = (
                "Judged by an earlier version that kept no reasons. Do not guess them. "
                "Offer to have it judged again with describe_photos."
            )
        return {**known, **parts}

    def stars_by(detail: dict[str, Any]) -> str | dict[str, Any] | None:
        basis = (detail.get("metadata_state") or {}).get("rating_basis")
        if not detail.get("rating"):
            return None
        return basis or "the user, or not known"

    @tool
    async def photo_details(photo: _Photos, project: str | None = None) -> str:
        """About one photo: file name, full description, camera, size, its stars
        and adjustments in the project, who gave the stars, ai_rating: the suggested
        stars with score, reasons and what would improve it, and why a phone
        photo could go."""
        photo_id = await one(photo)
        async with turn.step("Read the details of a photo"):
            found = await api.photos([photo_id])
            if not found:
                raise ToolError("There is no such photo.")
            places = {p["project_id"]: p["title"] for p in found[0]["projects"]}
            place = (await project_of(project))["id"] if project else turn.project_id
            if place not in places:
                place = next(iter(places)) if len(places) == 1 else None
            params = {"project_id": place} if place else {}
            detail = await api.json("GET", f"/v1/assets/{photo_id}", params=params)
            opinion = await opinion_on(photo_id, found[0])
            stars_from = stars_by(detail)
            # Last. The reasons say what the photo shows, too, also those that the
            # assistant itself has given.
            if not await ai_consent.describable(turn.user_id, [UUID(photo_id)]):
                detail["description"] = NOT_TOLD
                if isinstance(stars_from, dict):
                    stars_from.pop("reason", None)
                if isinstance(opinion, dict):
                    # Also the stars: they come from an AI that has seen the photo.
                    opinion = NOT_TOLD
        wanted = ("Model", "LensModel", "FNumber", "ExposureTime", "ISO", "FocalLength")
        fields = {
            "name": found[0].get("original_filename"),
            "taken_at": found[0].get("taken_at"),
            "description": detail.get("description"),
            "size": [detail.get("width"), detail.get("height")],
            "camera": {
                name: value
                for name in wanted
                if (value := (detail.get("metadata") or {}).get(f"EXIF:{name}"))
            },
            "ai_rating": opinion,
            "projects": [f"P{turn.projects.of(id_)} {t}" for id_, t in places.items()],
        }
        if place:
            fields["in_project"] = {
                "project": f"P{turn.projects.of(place)}",
                "stars": detail.get("rating"),
                "stars_by": stars_from,
                "picked": detail.get("picked"),
                "rejected": detail.get("rejected"),
                "color_label": detail.get("color_label"),
                "adjustments": adjustments_of(detail),
            }
        return _compact(fields)

    @tool
    async def look(
        photos: _Photos,
        project: str | None = None,
        without_adjustments: bool = False,
        grid: bool = False,
        part: _Part = None,
    ) -> Image:
        """See one photo or example picture large, with its adjustments, or up to 30 small
        with their numbers in one picture, as they were taken. Costs much more than
        reading the lines of find_photos, so look only if they do not answer the question,
        and rather at many together. For one photo, grid shows it uncropped with lines and
        their places for adjust_part, and part: [left, top, right, bottom] enlarges that.
        """
        if photos in turn.pictures:
            async with turn.step("Looking at your example picture"):
                jpeg = await asyncio.to_thread(example_jpeg, turn.pictures[photos])
                return Image(data=jpeg, format="jpeg")
        ids = await resolve(photos)
        if len(ids) > SHEET_PHOTOS:
            raise ToolError(
                f"These are {len(ids)} photos. Choose up to {SHEET_PHOTOS}."
            )
        async with turn.step(f"Looking at {count(ids)}") as step:
            found = await api.photos(ids)
            if not found:
                raise ToolError("There is no such photo.")
            if len(ids) > 1:
                sheet, refused = [], None
                for photo in found:
                    turn.check()
                    id_ = photo["asset_id"]
                    try:
                        small = (
                            await api("GET", f"/v1/assets/{id_}/thumbs/256")
                        ).content
                    except ToolError as exc:
                        small = None
                        refused = exc if isinstance(exc, NotShown) else refused
                    sheet.append((turn.photos.of(id_), small))
                if refused and not any(small for _, small in sheet):
                    raise refused
                step.label = f"Looked at {count(found)} together"
                jpeg = await asyncio.to_thread(contact_sheet, sheet)
                return Image(data=jpeg, format="jpeg")
            name = found[0].get("original_filename")
            step.label = f"Looked at {name}" if name else "Looked at a photo"
            adjustments = None
            places = [p["project_id"] for p in found[0]["projects"]]
            clear = project or turn.project_id in places or len(places) == 1
            if clear and not without_adjustments:
                [(_, place)] = await in_projects(ids, project)
                adjustments = await api.adjustments(ids[0], place) or None
            if grid or part:
                jpeg = await uncropped(ids[0], adjustments or {}, part)
                return Image(data=jpeg, format="jpeg")
            return await picture(ids[0], adjustments)

    # Editing

    @tool
    async def adjust_photos(
        photos: _Photos,
        project: str | None = None,
        relative: bool = False,
        exposure: float | None = None,
        contrast: float | None = None,
        highlights: float | None = None,
        shadows: float | None = None,
        temperature: float | None = None,
        tint: float | None = None,
        vibrance: float | None = None,
        saturation: float | None = None,
        clarity: float | None = None,
        dehaze: float | None = None,
        sharpen: float | None = None,
        vignette: float | None = None,
        advanced: dict[str, Any] | None = None,
    ) -> Any:
        """Develop photos with sliders. What is not given stays.

        exposure: -4 to 4 stops, 0.3 is a bit brighter. contrast: 0.2 to 2, neutral 1.
        Others: -1 to 1, neutral 0; dehaze and sharpen only 0 to 1. temperature above 0
        is warmer. Black and white: blackWhite {enabled: true}.

        relative: adds the values to those each photo has now. Use it for "a bit
        brighter".

        advanced has the other tools. A single curve or color not given stays, null
        removes a group. curves {intensity, master|luminance|red|green|blue {points [{x,
        y}] from 0 to 1; first y above 0 lifts blacks}}, hsl
        {red|orange|yellow|green|aqua|blue|purple|magenta {hue, saturation, luminance:
        -1 to 1; above 0.1 they also color grays}}, splitToning {shadowHue,
        highlightHue: 0 to 360, shadowSat, highlightSat: 0 to 1, balance: -1 to 1},
        colorGrading {shadows|midtones|highlights|global {hue, saturation: 0 to 1,
        luminance: -1 to 1}, blending, balance}, blackWhite {red to magenta as in hsl,
        each -1 to 1 for its shade of gray}, levels {master|red|green|blue {black,
        white, gamma, outBlack, outWhite}}, exposure {whites, blacks, brightness: -1 to
        1}, texture {amount: -1 to 1, below 0 smooths skin}, pointColors [{hue,
        saturation, luminance of the color, hueRange, hueShift, saturationShift,
        luminanceShift: -1 to 1, uniformity}], defringe {purple, green: 0 to 1}, grain
        as below, denoise {luminance, color: 0 to 1},
        vignette {amount: below 0 darkens, midpoint, roundness, feather}, sharpen
        {amount, radius, threshold, masking: 0 to 1, 1 only for edges}, crop {rotation
        in degrees, aspect_ratio, rect {x, y, width, height} as fractions}, geometry
        {vertical, horizontal: -1 to 1, flipVertical, flipHorizontal}, distortion {k1,
        k2}, look {strength}.
        grain {amount: 0 to 1, profile: a film, bw-, neg-, slide- or cine-, such as
        bw-classic-400; a wrong one lists all}. Only with it: scale 0.5 to 2, format
        small|medium|large (larger is finer), roughness, color (0 for a gray photo),
        shadows, midtones, highlights: 0 to 1. Only without it: size fine|medium|coarse.
        profile: the look of the camera, only for RAW photos, such as
        fujifilm-classic-chrome or sony-neutral; a wrong one lists all.
        """
        given = locals()
        values = {name: given[name] for name in SLIDERS if given[name] is not None}
        if not values and not advanced:
            raise ToolError("Give at least one value.")
        for name, value in values.items():
            low, high = SLIDERS[name][2:]
            if not relative and not low <= value <= high:
                raise ToolError(f"{name} must be from {low} to {high}.")

        check_advanced(advanced or {})

        sign = "+" if relative else ""
        parts = [f"{name} {value:{sign}g}" for name, value in values.items()]
        parts += [_TOOLS.get(name, name) for name in advanced or {}]
        action = {
            "kind": "values",
            "values": values,
            "relative": relative,
            "advanced": advanced or {},
        }
        words = {
            "doing": "Adjusting {}",
            "asking": "Adjust {}?",
            "done": f"Adjusted {{}}: {', '.join(parts)}",
        }
        return await developed(*await develop(photos, project, action, words))

    async def mask_of(photo_id: str, area: list[dict[str, Any]]) -> list[Any]:
        """The parts of a mask. What has no exact form yet gets one from the photo."""
        parts = []
        for part in area:
            kind = part.get("type")
            shared = {name: part[name] for name in ("op", "invert") if name in part}
            if (
                kind == "sky"
                or kind in ("object", "outline", "brush")
                and (kind != "brush" or part.get("snap"))
            ):
                own = {k: v for k, v in part.items() if k not in (*shared, "snap")}
                path = f"/v1/assets/{photo_id}/selections"
                found = await api.json("POST", path, json=own)
                part = {"type": "image", "image": found["image"], **shared}
            part = {name: value for name, value in part.items() if name != "snap"}
            try:
                parts.append(_AREA.validate_python(part).model_dump(mode="json"))
            except ValidationError as exc:
                error = exc.errors()[0]
                place = ".".join(map(str, error["loc"]))
                said = f"This area is not complete. {place}: {error['msg']}"
                raise ToolError(said) from exc
        return parts

    async def mask_view(photo_id: str, mask: list[Any], part: _Part) -> list[Any]:
        body = {"mask": mask, "part": part or (0, 0, 1, 1), "size": LOOK_WIDTH}
        path = f"/v1/assets/{photo_id}/mask-view"
        response = await api("POST", path, json=body)
        covered = float(response.headers["X-Covered"])
        said = f"The mask is red here and covers {covered:.1%} of the photo:"
        return [said, Image(data=response.content, format="jpeg")]

    @tool
    async def adjust_part(
        photo: _Photos,
        layer: Annotated[str, Field(min_length=1, max_length=60)],
        project: str | None = None,
        area: list[dict[str, Any]] | None = None,
        exposure: float | None = None,
        contrast: float | None = None,
        highlights: float | None = None,
        shadows: float | None = None,
        temperature: float | None = None,
        tint: float | None = None,
        vibrance: float | None = None,
        saturation: float | None = None,
        clarity: float | None = None,
        dehaze: float | None = None,
        sharpen: float | None = None,
        advanced: dict[str, Any] | None = None,
        opacity: Annotated[float | None, Field(ge=0, le=1)] = None,
        show_mask: _Part = None,
        remove: bool = False,
    ) -> Any:
        """Develop only a part of one photo, such as the sky or a dog, on a layer the user
        can change afterwards. Values as in adjust_photos. The answer has the picture and,
        for a new area, the mask in red.

        layer: a short name for the user, such as "Sky". An existing name changes that
        layer: values not given stay, area replaces its mask. remove deletes it.
        area, needed for a new layer: a list of parts, combined with op: add, subtract or
        intersect; each can have invert. Places are [x, y] from the top left, 0 to 1, of
        the uncropped photo, as look with grid shows them.
        {type: sky} finds the sky. {type: object, box: [left, top, right, bottom], points:
        [[x, y]], not_points} finds what is there with its exact edge, best with a box
        around it; not_points take away what does not belong. {type: outline,
        points} is an area you draw around, {type: brush, strokes: [{points: [x, y, x, y],
        radius, hardness, opacity, erase}]} what you paint, with radius as a share of the
        long edge; snap: true fits the brush to edges. {type: linear, from, to} is full
        before from and ends at to. {type: radial, center, radius: [a, b], feather}.
        {type: luma, min, max} is brightness, {type: color, color: [r, g, b], tolerance}.
        show_mask: [left, top, right, bottom] only shows the mask there, large, and changes
        nothing; with an area as a try, else that of the layer.
        """
        given = locals()
        values = {n: given[n] for n in _PART_SLIDERS if given[n] is not None}
        for name, value in values.items():
            low, high = _PART_SLIDERS[name][2:]
            if not low <= value <= high:
                raise ToolError(f"{name} must be from {low} to {high}.")
        check_advanced(advanced or {}, schemas.LayerAdjustments)
        photo_id = await one(photo)
        places = await in_projects([photo_id], project)
        if show_mask:
            async with turn.step(f"Checking the mask of {_quoted(layer)}"):
                if area:
                    mask = await mask_of(photo_id, area)
                else:
                    layers = (await api.adjustments(*places[0])).get("layers") or []
                    found = [x for x in layers if x.get("name") == layer]
                    mask = found[0].get("mask") if found else None
                    if not mask:
                        raise ToolError("There is no such layer with a mask.")
                return await mask_view(photo_id, mask, show_mask)
        made: list[Any] = []

        async def edit(adjustments: _Adjustments) -> _Adjustments:
            layers = adjustments.setdefault("layers", [])
            known = next((x for x in layers if x.get("name") == layer), None)
            if remove:
                if not known:
                    names = ", ".join(_quoted(x.get("name") or "") for x in layers)
                    raise ToolError(f"No such layer. There are: {names or 'none'}")
                layers.remove(known)
                return adjustments
            if not known:
                if not area or not (values or advanced):
                    raise ToolError("A new layer needs an area and a value.")
                if len(layers) >= schemas.MAX_LAYERS:
                    raise ToolError("This photo has as many layers as possible.")
                known = {"id": uuid4().hex[:12], "name": layer, "adjustments": {}}
            # Only now, so that a request that fails leaves no layer without a mask.
            if area:
                made[:] = known["mask"] = await mask_of(photo_id, area)
            if opacity is not None:
                known["opacity"] = opacity
            groups = known.setdefault("adjustments", {})
            put_advanced(groups, advanced or {})
            for name, value in values.items():
                group, field, *_ = _PART_SLIDERS[name]
                groups[group] = {**(groups.get(group) or {}), field: value}
            if known not in layers:
                layers.append(known)
            return adjustments

        what = _quoted(layer)
        done = (
            f"Removed the layer {what} from {{}}"
            if remove
            else f"Adjusted {what} in {{}}"
        )
        async with change(f"Working on {what}") as step:
            before = await api.adjustments(*places[0])
            wanted = await edit(copy.deepcopy(before))
            after = await api.save_adjustments(*places[0], wanted)
            if after != before:
                await agent_orders.record(turn, places[0], before, after)
            step.label = done.replace("{}", count(int(after != before)))
            now = f"{step.label}. All adjustments now: {_compact(after)}. The result:"
            answer: list[Any] = [now, await result(photo_id, after or None)]
            if made:
                try:
                    answer += await mask_view(photo_id, made, None)
                except ToolError as exc:
                    # The layer is there already.
                    answer.append(f"Its mask could not be shown. {exc}")
            return answer

    async def find_template(name: str) -> layer_templates.Template:
        """The own ones count first, as somebody gave them that name."""
        own = await api.json("GET", "/v1/layer-presets")
        templates = [*map(layer_templates.of_user, own), *layer_templates.BUILT_IN]
        for template in templates:
            if template.name.casefold() == name.strip().casefold():
                return template
        names = ", ".join(_quoted(template.name) for template in templates)
        raise ToolError(f"There is no such template. Known: {names}")

    async def list_templates() -> str:
        does = {
            "nothing": "applies at once",
            "place": "needs an area",
            "paint": "the user paints",
        }
        async with turn.step("Looked at the templates for layers"):
            own = await api.json("GET", "/v1/layer-presets")
            lines = []
            for template in [
                *layer_templates.BUILT_IN,
                *map(layer_templates.of_user, own),
            ]:
                needs = [text for need, text in does.items() if template.needs(need)]
                line = f"{template.name} | {', '.join(needs)}"
                if len(template.layers) > 1:
                    line += f" | layers: {', '.join(template.names)}"
                lines.append(line + (" | made by the user" if template.own else ""))
            return "\n".join(lines)

    @tool
    async def layer_template(
        name: str | None = None,
        photo: _Photos = "open",
        area: list[dict[str, Any]] | None = None,
        names: list[str] | None = None,
        project: str | None = None,
    ) -> Any:
        """Add layers from a template to one photo. Without name: lists all, with what
        each needs. Some apply at once. Some need an area, as in adjust_part, but only
        linear, radial, sky, object or outline; for a background, the object that stays.
        Others are only prepared. names: of the new layers, in the language of the user.
        """
        if name is None:
            return await list_templates()
        template = await find_template(name)
        what = _quoted(template.name)
        if template.needs("place"):
            if not area:
                raise ToolError(f"{what} needs an area.")
            for part in area:
                if part.get("type") not in layer_templates.PLACES:
                    known = ", ".join(layer_templates.PLACES)
                    raise ToolError(f"Here an area can only have: {known}.")
        elif area:
            why = "is painted by the user" if template.needs("paint") else "needs none"
            raise ToolError(f"Leave out the area: {what} {why}.")
        photo_id = await one(photo)
        [place] = await in_projects([photo_id], project)
        painted = template.needs("paint")
        async with change(f"Working on {what}") as step:
            before = await api.adjustments(*place)
            there = before.get("layers") or []
            if len(there) + len(template.layers) > schemas.MAX_LAYERS:
                raise ToolError("This photo has no room for so many layers.")
            places = layer_templates.softened(template, area or [])
            mask = await mask_of(photo_id, places)
            layers = layer_templates.layers_of(template, names or [], mask, there)
            wanted = {**before, "layers": [*there, *layers]}
            after = await api.save_adjustments(*place, wanted)
            await agent_orders.record(turn, place, before, after)
            shown = _quoted(", ".join(layer["name"] for layer in layers))
            done = "Prepared {} in {}" if painted else "Applied {} to {}"
            step.label = done.format(shown, count(1))
            waiting = [
                _quoted(layer["name"])
                for layer, known in zip(layers, template.layers)
                if known.need == "paint"
            ]
            answer: list[Any] = [f"{step.label}."]
            if waiting:
                # As `selectLayer` in useLocalEdits.ts.
                tone = any(layer.get("preset") in ("dodge", "burn") for layer in layers)
                brush = (
                    "which turns the brush on, and then paint."
                    if tone
                    else "press “Brush” and then paint. On a large screen, “Brush” is "
                    "under “Mask”."
                )
                answer[0] += (
                    f" {', '.join(waiting)} changes nothing until the user paints, which "
                    "you cannot do. So do not say that the photo is changed there. Tell "
                    "the user to open “Edit” and “Layers”, choose this layer in the list, "
                    f"{brush} What the template says about it: "
                    f"{template.next}"
                )
            if len(waiting) == len(layers):
                return answer[0]
            answer[0] += f" The layers: {_compact(layers)}. The result:"
            answer.append(await result(photo_id, after))
            if mask:
                shown_mask = next(
                    layer["mask"]
                    for layer, known in zip(layers, template.layers)
                    if known.need == "place"
                )
                try:
                    answer += await mask_view(photo_id, shown_mask, None)
                except ToolError as exc:
                    # The layers are there already.
                    answer.append(f"Its mask could not be shown. {exc}")
            return answer

    @tool
    async def compare_photos(
        photos: _Photos | None = None, project: str | None = None
    ) -> Any:
        """All edited photos of a project, or the given ones, finished and side by side,
        with measured brightness, contrast and white balance, and how far each is from the
        middle of them.
        """
        if photos:
            places = await in_projects(photos, project)
        else:
            found = await project_of(project or "open")
            listed = await api.json("GET", f"/v1/projects/{found['id']}/assets")
            places = [
                (photo["id"], found["id"]) for photo in listed if adjustments_of(photo)
            ]
        if len(places) < 2:
            raise ToolError("There are not two photos to compare.")
        more = places[SHEET_PHOTOS:]
        places = places[:SHEET_PHOTOS]
        async with turn.step(f"Measuring {count(places)}") as step:
            cells: list[tuple[int | str, bytes | None]] = []
            for done, (photo_id, place) in enumerate(places, start=1):
                turn.check()
                step.label = f"Measuring {count(places)} ({done} of {len(places)})"
                after = await api.adjustments(photo_id, place)
                try:
                    finished = await render(photo_id, after or None, 512)
                except NotShown:
                    finished = None
                cells.append((turn.photos.of(photo_id), finished))
            files = {number: file for number, file in cells if file}
            if len(files) < 2:
                raise NotShown("The user has not allowed the AI to see these photos.")
            measured = await asyncio.to_thread(series.report, files)
            jpeg = await asyncio.to_thread(contact_sheet, cells)
            step.label = f"Compared {count(places)} side by side"
        turn.show([photo_id for photo_id, _ in places])
        if more:
            numbers = turn.photos.spans(photo_id for photo_id, _ in more)
            measured += f"\nNot shown, compare them on their own: {numbers}"
        return [measured, Image(data=jpeg, format="jpeg")]

    @tool
    async def auto_correct(
        photos: _Photos,
        project: str | None = None,
        exposure: bool = True,
        white_balance: bool = True,
        straighten: bool = True,
    ) -> Any:
        """Measure each photo and correct exposure, white balance and horizon with values
        that suit it."""
        action = {
            "kind": "correct",
            "exposure": exposure,
            "white_balance": white_balance,
            "straighten": straighten,
        }
        words = {
            "doing": "Correcting {}",
            "asking": "Correct {}?",
            "done": "Corrected {}",
        }
        return await developed(*await develop(photos, project, action, words))

    @tool
    async def develop_film(
        photos: _Photos | None = None,
        film: str | None = None,
        kind: film_profiles.Kind | None = None,
        is_film: bool = False,
        project: str | None = None,
    ) -> Any:
        """Develop scans of film, each measured. Not for digital photos. is_film: only if
        the user said it. film: like Warm 200, or a print style like Lab print.
        Developed scans only change to it. kind: only if it was taken for the wrong one.
        No photos: lists all films."""
        if not photos:
            async with turn.step("Looked at the films"):
                return "\n".join(
                    f"{entry.name} | {', '.join(entry.kinds)} | {entry.description}"
                    for entry in film_profiles.PROFILES.values()
                )
        profile = None
        if film:
            found = film_profiles.named(film)
            if len(found) != 1:
                if found:
                    names = ", ".join(entry.name for entry in found)
                    raise ToolError(f"Several fit: {names}")
                # People ask for the products they know, but ours have neutral names.
                known = "; ".join(
                    f"{entry.name} ({', '.join(entry.kinds)}): {entry.description}"
                    for entry in film_profiles.PROFILES.values()
                )
                raise ToolError(
                    "There is no film of this name. If one of these comes close, use it "
                    f"and tell the user that it is only similar: {known}"
                )
            profile = found[0]
            if kind and kind not in profile.kinds:
                kinds = " or ".join(profile.kinds)
                raise ToolError(f"{profile.name} is only for the kind {kinds}.")
        action = {
            "kind": "film",
            "kinds": [kind] if kind else list(profile.kinds) if profile else [],
            "profile": profile.id if profile else None,
            "is_film": is_film,
        }
        # Whole sentences, as the page translates them.
        done = "Developed {}"
        if profile:
            # The page translates this one. Alone, "Portrait" is a format there.
            style = "Portrait print" if profile.id == "portrait" else profile.name
            done = f"Developed {{}}: {style}"
        words = {
            "doing": "Developing {}",
            "asking": "Develop {} as film?",
            "done": done,
        }
        return await developed(*await develop(photos, project, action, words))

    @tool
    async def apply_style(
        photos: _Photos,
        from_photo: _Photos | None = None,
        look: str | None = None,
        original: bool = False,
        project: str | None = None,
    ) -> Any:
        """Copy the exact values of another photo, or add a saved look by its name.
        The crop stays. Or original: remove all adjustments."""
        if sum(map(bool, (from_photo, look, original))) != 1:
            raise ToolError("Give either from_photo, look or original.")
        source, style = None, None
        if original:
            doing, asking, done = "Resetting {}", "Reset {}?", "Reset {}"
        elif from_photo:
            [source] = await in_projects([await one(from_photo)], project)
            style = await api.adjustments(*source)
            doing, asking = "Copying adjustments to {}", "Copy adjustments to {}?"
            done = "Copied adjustments to {}"
        else:
            found = await find_look(look or "")
            title = _quoted(found["name"])
            doing, asking = f"Applying {title} to {{}}", "Apply the look to {}?"
            done = f"Applied {title} to {{}}"
        action = {"kind": "style", "style": style}
        if look:
            action = {"kind": "look", "look": found}
        words = {"doing": doing, "asking": asking, "done": done}
        return await developed(*await develop(photos, project, action, words, source))

    @tool
    async def match_look(
        photos: _Photos,
        example: _Photos | None = None,
        photographer: str | None = None,
        tone: Annotated[float | None, Field(ge=0, le=1)] = None,
        color: Annotated[float | None, Field(ge=0, le=1)] = None,
        compare_only: bool = False,
        project: str | None = None,
    ) -> Any:
        """Develop photos until they look like an example or like the work of a
        photographer. The answer shows the example, the photo before and now, and what
        is still different. It replaces the adjustments of the photos except for their
        crop.

        example: example-1, or a photo of the library with its adjustments; several, such
        as "example-1,example-2", are averaged. photographer: a name of the library, see
        photographer. tone, color: how far to go, 1 is all the way; less if it looks
        forced. compare_only: changes nothing, for checking after own corrections.
        """
        if bool(example) == bool(photographer):
            raise ToolError("Give either example or photographer.")
        shown: list[tuple[int | str, bytes | None]] = []
        if photographer:
            name = knowledge.find_photographer(photographer)
            if not name:
                return await unknown_photographer(photographer)
            look, strength = knowledge.look_of(name)
            comparing = f"Compared with the style of {name}"
            doing = f"Matching {{}} to the style of {name}"
            done = f"Matched {{}} to the style of {name}"
        else:
            files = await example_files(example or "", project)
            measured = [await asyncio.to_thread(look_match.measure, f) for f in files]
            look, strength = look_match.average(measured), 1.0
            comparing = "Compared with the look of the example"
            doing = "Matching {} to the look of the example"
            done = "Matched {} to the look of the example"
            shown = [("example", file) for file in files[:2]]
        tone = strength if tone is None else tone
        color = strength if color is None else color
        about = f"Example: {look_match.describe(look)}"

        def report(state: str, now: look_match.Look) -> str:
            tones, colors = look_match.distance(now, look)
            return (
                f"{state}: {look_match.describe(now)}\nStill different (0 same, 3 "
                f"hardly visible, 10 clearly): tones {tones}, colors {colors}"
            )

        async def compared(place: tuple[str, str], after: _Adjustments) -> Image:
            framing = {k: v for k, v in after.items() if k in BASIS}
            before = await render(place[0], framing, _COMPARED[0])
            now = await render(place[0], after, _COMPARED[0])
            cells = [*shown, ("before", before), ("now", now)]
            jpeg = await asyncio.to_thread(contact_sheet, cells, _COMPARED)
            return Image(data=jpeg, format="jpeg")

        if compare_only:
            places = await in_projects(photos, project)
            if len(places) > 1:
                raise ToolError("Compare a single photo.")
            async with turn.step(comparing):
                after = await api.adjustments(*places[0])
                file = await render(places[0][0], after)
                now = await asyncio.to_thread(look_match.measure, file)
                sheet = await compared(places[0], after)
                return [f"{about}\n{report('Photo now', now)}", sheet]

        action = {
            "kind": "match",
            "look": agent_orders.pack_look(look),
            "tone": tone,
            "color": color,
        }
        words = {
            "doing": doing,
            "asking": "Change the look of {}?",
            "done": done,
        }
        order, places = await develop(photos, project, action, words)
        if len(places) == 1:
            photo_id = places[0][0]
            after = await api.adjustments(*places[0])
            try:
                file = await render(photo_id, after)
            except NotShown as exc:
                return f"{summary_of(order)}\n{about}\n{exc}"
            now = await asyncio.to_thread(look_match.measure, file)
            parts = [summary_of(order), f"All adjustments now: {_compact(after)}"]
            parts += [about, report("Photo now", now)]
            return ["\n".join(parts), await compared(places[0], after)]
        cells = list(shown[:1])
        for photo_id, place in places[:_SHOWN_RESULTS]:
            after = await api.adjustments(photo_id, place)
            try:
                small = await render(photo_id, after, 256)
            except NotShown:
                small = None
            cells.append((turn.photos.of(photo_id), small))
        jpeg = await asyncio.to_thread(contact_sheet, cells)
        more = " The first results:" if len(places) > _SHOWN_RESULTS else ""
        answer = f"{summary_of(order)}\n{about}{more}"
        return [answer, Image(data=jpeg, format="jpeg")]

    async def example_files(example: str, project: str | None) -> list[bytes]:
        """Example pictures, and photos of the library as their adjustments show them."""
        files, photos = [], []
        for entry in filter(None, (part.strip() for part in example.split(","))):
            if path := turn.pictures.get(entry):
                files.append(await asyncio.to_thread(Path(path).read_bytes))
            elif entry.startswith("example-"):
                known = ", ".join(turn.pictures) or "none, the user has to attach one"
                raise ToolError(f"There is no {entry}. Known: {known}")
            else:
                photos.append(entry)
        ids = await resolve(",".join(photos)) if photos else []
        if len(files) + len(ids) > 12:
            raise ToolError("Choose up to 12 examples.")
        for photo in await api.photos(ids) if ids else []:
            projects = [p["project_id"] for p in photo["projects"]]
            adjustments = None
            if project or turn.project_id in projects or len(projects) == 1:
                [(_, place)] = await in_projects([photo["asset_id"]], project)
                adjustments = await api.adjustments(photo["asset_id"], place)
            files.append(await render(photo["asset_id"], adjustments, 1024))
        if not files:
            raise ToolError("There is no such example.")
        return files

    async def unknown_photographer(name: str) -> str:
        async with turn.step(f"{_quoted(name)} is not in the library of photographers"):
            known = ", ".join(knowledge.photographers())
            return (
                f"{_quoted(name)} is not in the library yet, so you cannot help with this "
                "style. Say so, and ask the user to attach an example picture with the "
                "paper clip, from which you can derive the look. Do not describe or "
                f"imitate it from memory. In the library: {known}"
            )

    async def find_look(name: str) -> dict[str, Any]:
        looks = await api.json("GET", "/v1/looks")
        for entry in looks:
            if entry["name"].casefold() == name.strip().casefold():
                return entry
        names = ", ".join(entry["name"] for entry in looks)
        raise ToolError(f"There is no such look. Known: {names or 'none'}")

    @tool
    async def change_looks(
        save_as: Annotated[str | None, Field(max_length=60)] = None,
        from_photo: _Photos | None = None,
        remove: str | None = None,
        project: str | None = None,
    ) -> str:
        """Save the adjustments of a photo as a new look, or remove a look by its name."""
        if save_as and from_photo:
            [source] = await in_projects([await one(from_photo)], project)
            async with change(f"Saved the look {_quoted(save_as)}") as step:
                known = await api.json("GET", "/v1/looks")
                if save_as.strip().casefold() in {k["name"].casefold() for k in known}:
                    raise ToolError("There is a look with this name already.")
                adjustments = await api.adjustments(*source)
                # A look contains no other one, so the server puts both into this one.
                over = adjustments.pop("look", None)
                body = {"name": save_as, "adjustments": adjustments, "over": over}
                saved = await api.json("PUT", "/v1/looks", json=body)
                turn.can_undo(kind="look", name=saved["name"])
                if over:
                    return (
                        f"{step.label}. The photo had a look already, which is part of "
                        "the new one, as strong as it was."
                    )
                return step.label
        if not remove:
            raise ToolError("Give save_as and from_photo, or remove.")
        found = await find_look(remove)
        async with change(f"Removed the look {_quoted(found['name'])}") as step:
            await api("DELETE", f"/v1/looks/{found['id']}")
            kept = ("name", "category", "adjustments", "own")
            body = {name: found[name] for name in kept}
            _call(turn, "PUT", "/v1/looks", body)
            return step.label

    @tool
    async def turn_photos(
        photos: _Photos, clockwise: Literal[90, 180, 270] | None = None
    ) -> str:
        """Turn photos, in all projects. Without an angle, each photo is measured and
        turned upright if it is not."""
        path = "/v1/image-hub/assets"

        async def work(batch: list[Place]) -> list[str]:
            ids, turns = [photo for photo, _ in batch], {}
            if clockwise:
                turns[clockwise // 90] = ids
            for part in [] if clockwise else batches(ids, 8):
                body = {"asset_ids": part}
                for found in await api.json("POST", f"{path}:find-turns", json=body):
                    turns.setdefault(found["quarters"], []).append(found["asset_id"])
            done: list[str] = []
            for quarters, wanted in turns.items():
                body = {"asset_ids": wanted, "quarters": quarters}
                turned = await api.json("POST", f"{path}:turn", json=body)
                if back := [photo["asset_id"] for photo in turned]:
                    done += back
                    body = {"asset_ids": back, "quarters": 4 - quarters}
                    _call(turn, "POST", f"{path}:turn", body)
            return done

        words = {
            "doing": "Turning {}",
            "asking": "Turn {}?",
            "done": "Turned {}",
        }
        # To turn a photo twice would be wrong, unless it is measured again.
        action = {"kind": "turn", "clockwise": clockwise, "once": bool(clockwise)}
        ids = await resolve(photos)
        size = 40 if clockwise else 24
        return summary_of(
            await bulk(action, words, [(id_, None) for id_ in ids], size, work)
        )

    # Sorting

    @tool
    async def rate_photos(
        photos: _Photos,
        project: str | None = None,
        stars: Annotated[int | None, Field(ge=0, le=5)] = None,
        suggested_stars: bool = False,
        picked: bool | None = None,
        rejected: bool | None = None,
        color_label: _Color | None = None,
        reason: Annotated[str | None, Field(max_length=600)] = None,
    ) -> dict[str, Any]:
        """Set stars, pick, reject or color label of photos in a project. suggested_stars
        takes over what the AI suggested, for photos the user has not rated. reason: why,
        in English, if you chose the stars; it is kept with the photo. Leave it out if the
        user named the stars."""
        if suggested_stars:
            return await take_suggested(photos, project)
        wanted = {
            "rating": stars,
            "picked": picked,
            "rejected": rejected,
            "color_label": color_label,
        }
        wanted = {name: value for name, value in wanted.items() if value is not None}
        if not wanted:
            raise ToolError("Give at least one value.")
        places, homeless = await assign(photos, project)
        names = {
            "rating": f"{stars} stars" if stars != 1 else "1 star",
            "picked": "picked" if picked else "not picked",
            "rejected": "rejected" if rejected else "not rejected",
            "color_label": _LABELS.get(color_label or ""),
        }
        earlier: dict[str, dict[str, Any]] = {}

        async def before(place: str) -> dict[str, Any]:
            if place not in earlier:
                listed = await api.json("GET", f"/v1/projects/{place}/assets")
                earlier[place] = {
                    photo["id"]: {
                        "rating": photo.get("rating") or 0,
                        "picked": bool(photo.get("picked")),
                        "rejected": bool(photo.get("rejected")),
                        "color_label": photo.get("color_label") or "None",
                    }
                    for photo in listed
                }
            return earlier[place]

        async def work(batch: list[Place]) -> list[str]:
            changed: list[str] = []
            for place, own in agent_orders.groups(batch).items():
                known = await before(place or "")
                path = f"/v1/projects/{place}/assets/interactions:apply"
                body = {"asset_ids": own, **wanted, "rating_reason": reason}
                # Photos that had the same values get them back together.
                same: dict[str, list[str]] = {}
                for photo in (await api.json("POST", path, json=body))["items"]:
                    old = known.get(photo["id"]) or {}
                    same.setdefault(json.dumps(old), []).append(photo["id"])
                    if any(old.get(name) != value for name, value in wanted.items()):
                        changed.append(photo["id"])
                for values, ids in same.items():
                    _call(turn, "POST", path, {"asset_ids": ids, **json.loads(values)})
            return changed

        said = ", ".join(names[name] for name in wanted)
        words = {
            "doing": "Rating {}",
            "asking": "Rate {}?",
            "done": f"Marked {{all}}: {said}",
        }
        action = {"kind": "rate", "values": wanted}
        return summary_of(
            await bulk(action, words, places, _PAGE, work, homeless=homeless)
        )

    async def take_suggested(photos: str, project: str | None) -> str:
        ids = await resolve(photos)
        place = (await project_of(project))["id"] if project else None
        kept = {"kept": 0, "without_project": 0}

        async def work(batch: list[Place]) -> int:
            body = {"asset_ids": [photo for photo, _ in batch], "project_id": place}
            done = await api.json("POST", "/v1/ai/ratings:accept", json=body)
            for name in kept:
                kept[name] += done[name]
            if done["links"]:
                path = "/v1/ai/ratings:take-back"
                _call(turn, "POST", path, {"links": done["links"]})
            return done["photos"]

        words = {
            "doing": "Taking over the suggested stars of {}",
            "asking": "Take over the suggested stars of {}?",
            "done": "Took over the stars of {}",
        }
        action = {"kind": "take suggested", "project": place}
        order = await bulk(action, words, [(id_, None) for id_ in ids], _PAGE, work)
        return (
            f"{done_label(order)}. {kept['kept']} have stars of the user, "
            f"{kept['without_project']} are in no project."
        )

    @tool
    async def change_photo_dates(
        photos: _Photos,
        taken_at: str | None = None,
        shift_seconds: int | None = None,
        from_file: bool = False,
    ) -> dict[str, Any]:
        """Correct capture dates in one of three ways: the same local date and time for
        all (2026-05-31T14:30:00), a shift for a camera with a wrong clock, or back to
        the date in the file."""
        ids = await resolve(photos)
        values = {"from_file": from_file}
        values |= {"taken_at": taken_at, "shift_seconds": shift_seconds}
        path = "/v1/image-hub/assets:date"

        async def work(batch: list[Place]) -> list[str]:
            body = {"asset_ids": [photo for photo, _ in batch], **values}
            done = await api.json("POST", path, json=body)
            if done:
                dates = [
                    {
                        "asset_id": photo["asset_id"],
                        "taken_at": photo["previous"],
                        "chosen": photo["previous_chosen"],
                    }
                    for photo in done
                ]
                _call(turn, "POST", path, {"dates": dates})
            return [photo["asset_id"] for photo in done]

        words = {
            "doing": "Changing the date of {}",
            "asking": "Change the date of {}?",
            "done": "Changed the date of {}",
        }
        # A clock must not be corrected twice.
        action = {"kind": "date", **values, "once": bool(shift_seconds)}
        return summary_of(
            await bulk(action, words, [(id_, None) for id_ in ids], _PAGE, work)
        )

    @tool
    async def change_photo_places(
        photos: _Photos,
        latitude: float | None = None,
        longitude: float | None = None,
        from_file: bool = False,
    ) -> dict[str, Any]:
        """Set where photos were taken, for the map: the same place for all in degrees
        (south and west below 0), or back to the place in the file. Without values the
        photos have no place."""
        ids = await resolve(photos)
        values: dict[str, Any] = {"from_file": from_file}
        if not from_file:
            values["place"] = {"latitude": latitude, "longitude": longitude}
        path = "/v1/image-hub/assets:place"

        async def work(batch: list[Place]) -> list[str]:
            body = {"asset_ids": [photo for photo, _ in batch], **values}
            done = await api.json("POST", path, json=body)
            if done:
                before = [
                    {"asset_id": photo["asset_id"], "place": photo["previous"]}
                    for photo in done
                ]
                _call(turn, "POST", path, {"photos": before})
            return [photo["asset_id"] for photo in done]

        words = {
            "doing": "Changing the place of {}",
            "asking": "Change the place of {}?",
            "done": "Changed the place of {}",
        }
        action = {"kind": "place", **values}
        return summary_of(
            await bulk(action, words, [(id_, None) for id_ in ids], _PAGE, work)
        )

    # Projects

    @tool
    async def sort_into_projects(
        projects: list[ProjectPhotos], keep_edits: bool = True
    ) -> str:
        """Put photos of the library into projects, for one project or many in a single
        call. project: the title or number of an existing project, or the title of a new
        one, which is created. photos may be empty for a new project. keep_edits takes
        over stars and adjustments the photos have in another project."""
        plan = []
        for wanted in projects:
            ids = await resolve(wanted.photos) if wanted.photos.strip() else []
            title = wanted.project.strip()
            if not title:
                raise ToolError("A project needs a title.")
            plan.append((title[:200], await find_project(title), ids))
        everything = list(dict.fromkeys(id_ for _, _, ids in plan for id_ in ids))
        where = f"{count(len(plan), 'project')}"
        lines, new = [], []
        async with change(f"Sorting {count(everything)} into {where}") as step:
            label = step.label
            # A single project is what the user asked for. More are a plan to agree to.
            if len(plan) > 1 and len(everything) > MANY:
                *parts, last = [(_quoted(t), f"{len(ids):,}") for t, _, ids in plan]
                question = [
                    f"Sort {count(everything)} into {where}?",
                    *(f"{title} ({number})," for title, number in parts),
                    f"{last[0]} ({last[1]})",
                ]
                await turn.confirm(question, "Sort", everything)
            for done, (title, project, ids) in enumerate(plan, start=1):
                turn.check()
                if len(plan) > 1:
                    step.label = f"{label} ({done} of {len(plan)})"
                if project is None:
                    body = {"title": title}
                    project = await api.json("POST", "/v1/projects", json=body)
                    new.append(project)
                    turn.can_undo(
                        kind="project", project_id=project["id"], title=project["title"]
                    )
                added = await _add(ids, project["id"], keep_edits) if ids else 0
                state = "new, " if project in new else ""
                there = f", {len(ids) - added} were there" if added < len(ids) else ""
                number = turn.projects.of(project["id"])
                lines.append(
                    f"P{number} {_quoted(project['title'])}: {state}{added} added{there}"
                )
            if len(plan) > 1:
                step.label = f"Sorted {count(everything)} into {where}"
            elif new:
                title = _quoted(project["title"])
                step.label = (
                    f"Created the project {title} with {count(added)}"
                    if ids
                    else f"Created the project {title}"
                )
            else:
                step.label = f"Added {count(added)} to {_quoted(project['title'])}"
            if len(new) == 1 and len(plan) == 1:
                turn.open(project_id=new[0]["id"])
            elif new:
                turn.open(page="projects")
        return "\n".join(lines)

    async def _add(ids: list[str], project_id: str, keep_edits: bool) -> int:
        place = f"/v1/projects/{project_id}"
        present = set(await api.json("GET", f"{place}/assets/order?sort=added"))
        new = [(photo, project_id) for photo in ids if photo not in present]
        if not new:
            return 0
        action = {"kind": "add", "project": project_id}
        await turn.supersede(action)
        words = {"doing": "Adding {}"}
        order = await agent_orders.create(turn, action, words, new, agreed=True)
        while order.left:
            turn.check()
            batch = await agent_orders.begin(turn, order, _PAGE)
            body = {"asset_ids": [photo for photo, _ in batch]}
            linked = {**body, "inherit_latest": keep_edits}
            await api.json("POST", f"{place}/assets:link", json=linked)
            _call(turn, "POST", f"{place}/assets:remove", body)
            await agent_orders.note(turn, order, batch, len(batch))
        return len(new)

    @tool
    async def remove_from_project(photos: _Photos, project: str) -> str:
        """Remove photos from a project. They stay in the library. Asks the user."""
        ids = await resolve(photos)
        found = await project_of(project)
        place, title = f"/v1/projects/{found['id']}", _quoted(found["title"])
        present = set(await api.json("GET", f"{place}/assets/order?sort=added"))
        ids = [photo for photo in ids if photo in present]
        if not ids:
            raise ToolError("None of these photos are in the project.")

        async def work(batch: list[Place]) -> int:
            body = {"asset_ids": [photo for photo, _ in batch]}
            done = await api.json("POST", f"{place}/assets:remove", json=body)
            _call(turn, "POST", f"{place}/assets:restore", body)
            return done["changed"]

        words = {
            "doing": f"Removing {{}} from {title}",
            "asking": f"Remove {{}} from {title}?",
            "done": f"Removed {{}} from {title}",
            "button": "Remove",
        }
        action = {"kind": "remove", "project": found["id"]}
        return summary_of(
            await bulk(action, words, [(id_, None) for id_ in ids], _PAGE, work)
        )

    @tool
    async def change_project(
        project: str,
        title: Annotated[str | None, Field(min_length=1, max_length=200)] = None,
        client_name: str | None = None,
        note: str | None = None,
        tags: list[str] | None = None,
        archived: bool | None = None,
        stack_raw_pairs: bool | None = None,
        cover: _Photos | None = None,
    ) -> str:
        """Rename a project, change its client, note, tags or cover photo, archive it, or
        show RAW and JPEG of the same shot as one, here and everywhere else."""
        body = {
            "title": title,
            "client": client_name,
            "note": note,
            "tags": tags,
            "archived": archived,
            "stack_pairs_enabled": stack_raw_pairs,
        }
        body = {name: value for name, value in body.items() if value is not None}
        if not body and not cover:
            raise ToolError("Give at least one value.")
        old = await project_of(project)
        path = f"/v1/projects/{old['id']}"
        said = [_SAID.get(name, name) for name in body]
        if archived is not None:
            said[list(body).index("archived")] = (
                "archived" if archived else "taken from the archive"
            )
        async with change("Changing a project") as step:
            if body:
                await api.json("PATCH", path, json=body)
                # An empty text removes client and note.
                before = {name: old.get(name) or _EMPTY.get(name) for name in body}
                _call(turn, "PATCH", path, before)
            if cover:
                await set_cover(path, await one(cover))
                said.append("cover")
            step.label = (
                f"Changed the project {_quoted(old['title'])}: {', '.join(said)}"
            )
        return step.label

    async def set_cover(project: str, photo_id: str) -> None:
        listed = await api.json("GET", f"{project}/assets")
        if photo_id not in {photo["id"] for photo in listed}:
            raise ToolError("The cover must be a photo of the project.")
        shown = [photo for photo in listed if photo.get("is_preview")]
        shown.sort(key=lambda photo: photo.get("preview_order") or 0)
        path = f"{project}/assets/{{}}/preview"
        first = {"is_preview": True, "make_primary": True}
        await api.json("PUT", path.format(photo_id), json=first)
        if photo_id not in {photo["id"] for photo in shown}:
            _call(turn, "PUT", path.format(photo_id), {"is_preview": False})
        elif shown[0]["id"] != photo_id:
            _call(turn, "PUT", path.format(shown[0]["id"]), first)

    # Trash and export

    @tool
    async def move_to_trash(photos: _Photos) -> str:
        """Move photos to the trash, out of all projects. Asks the user. Only the user can
        delete them for good."""
        ids = await resolve(photos)

        async def work(batch: list[Place]) -> int:
            body = {"asset_ids": [photo for photo, _ in batch]}
            done = await api.json("POST", "/v1/trash", json=body)
            _call(turn, "POST", "/v1/trash/restore", body)
            return done["changed"]

        words = {
            "doing": "Moving {} to the trash",
            "asking": "Move {} to the trash?",
            "done": "Moved {} to the trash",
            "button": "Move to trash",
        }
        places = [(id_, None) for id_ in ids]
        return summary_of(await bulk({"kind": "trash"}, words, places, _PAGE, work))

    @tool
    async def restore_from_trash(photos: _Photos) -> str:
        """Bring photos back from the trash, into their projects too. Find them with
        find_photos, only trash."""
        ids = await resolve(photos)

        async def work(batch: list[Place]) -> int:
            body = {"asset_ids": [photo for photo, _ in batch]}
            done = await api.json("POST", "/v1/trash/restore", json=body)
            if done["changed"]:
                _call(turn, "POST", "/v1/trash", body)
            return done["changed"]

        words = {
            "doing": "Restoring {}",
            "asking": "Restore {}?",
            "done": "Restored {}",
        }
        places = [(id_, None) for id_ in ids]
        return summary_of(await bulk({"kind": "restore"}, words, places, _PAGE, work))

    @tool
    async def export_photos(
        photos: _Photos,
        project: str | None = None,
        file_format: Literal["JPEG", "PNG", "TIFF", "AVIF"] = "JPEG",
        long_edge: Annotated[int | None, Field(ge=32, le=20_000)] = None,
        jpeg_quality: Annotated[int, Field(ge=10, le=100)] = 90,
        contact_sheet_pdf: bool = False,
        include_location: bool = False,
    ) -> dict[str, Any]:
        """Prepare finished photos as a download the user finds below the answer.
        long_edge in pixels makes them smaller. The location is only included if the user
        asked for it."""
        ids = await resolve(photos)
        settings = {
            "output_format": file_format,
            "size_mode": "resize" if long_edge else "original",
            "long_edge": long_edge,
            "jpeg_quality": jpeg_quality,
            "include_location": include_location,
            "contact_sheet_enabled": contact_sheet_pdf,
        }
        place = (await project_of(project))["id"] if project else None
        body = {"project_id": place, "photo_ids": ids, "settings": settings}
        async with turn.step(f"Exporting {count(ids)}") as step:
            if len(ids) > MANY:
                await turn.confirm([f"Export {count(ids)}?"], "Continue", ids)
            job = await api.json("POST", "/v1/export-jobs", json=body)
            path = f"/v1/export-jobs/{job['id']}"
            try:
                while job["status"] in ("queued", "running"):
                    turn.check()
                    done = job["exported_files"]
                    step.label = f"Exporting {count(ids)} ({done} done)"
                    job = await api.json("GET", path, params={"known_files": done})
            except BaseException:
                await asyncio.shield(api("POST", f"{path}:cancel"))
                raise
            if job["status"] != "completed" or not job.get("download_url"):
                raise ToolError(job.get("error_message") or "The export did not work.")
            turn.offer_file(job["download_url"], job["artifact_filename"] or "Photos")
            step.label = f"Exported {count(ids)}"
        return "The download is below your answer."

    # Knowledge

    @tool
    async def photographer(name: str | None = None) -> str:
        """What made the pictures of a known photographer special, what has to be done
        while photographing, and what editing can add. Without a name: who is in the
        library."""
        if not name:
            async with turn.step("Looked at the library of photographers"):
                known = knowledge.photographers().items()
                return "\n".join(f"{who}: {entry['years']}" for who, entry in known)
        found = knowledge.find_photographer(name)
        if not found:
            return await unknown_photographer(name)
        async with turn.step(f"Read about {found}"):
            entry = knowledge.photographers()[found]
            turn.cite(found, entry["sources"])
            return (
                f"{found}, {entry['years']}\nSpecial: {entry['special']}\n"
                f"In camera: {entry['in_camera']}\nEditing: {entry['editing']} (The "
                f"values used here are an interpretation of Arciva.)\n"
                f"Suits: {entry['suits']}"
            )

    @tool
    async def photo_knowledge(
        topics: Annotated[
            list[Literal[tuple(knowledge.photography())]], Field(max_length=4)
        ],
    ) -> str:
        """Checked facts about photography."""
        async with turn.step(f"Looked up: {', '.join(topics)}"):
            parts = []
            for topic in dict.fromkeys(topics):
                entry = knowledge.photography()[topic]
                turn.cite(topic[:1].upper() + topic[1:], entry["sources"])
                parts.append(f"{topic}: {entry['text']}")
            return "\n\n".join(parts)

    @tool
    async def photo_calculator(
        sensor: Literal[tuple(knowledge.SENSORS)] = "full frame",
        focal_length: Annotated[float | None, Field(ge=1, le=3000)] = None,
        apertures: Annotated[
            list[Annotated[float, Field(ge=0.7, le=128)]], Field(max_length=6)
        ] = [],
        distance: Annotated[float | None, Field(gt=0, le=100_000)] = None,
        shutter: Annotated[float | None, Field(gt=0, le=100_000)] = None,
        stops: Annotated[float | None, Field(ge=0, le=30)] = None,
    ) -> str:
        """Depth of field, hyperfocal distance, angle of view, crop factor, longest times,
        and times with an ND filter. The real focal length in mm, distance in m, shutter
        in seconds. Compare several apertures in one call."""
        lines: list[str] = []
        for aperture in apertures or [None]:
            values = (focal_length, aperture, distance, shutter, stops)
            if len(apertures) > 1:
                lines.append(f"At f/{aperture:g}:")
            found = knowledge.camera_math(sensor, *values)
            lines += [line for line in found if line not in lines]
        if not lines:
            raise ToolError("Give at least focal_length, an aperture or stops.")
        async with turn.step("Calculated it"):
            return "\n".join(lines)

    # The page of the user, and help

    @tool
    async def show_photos(photos: _Photos) -> str:
        """Show photos below the answer. Photos you changed are there already."""
        ids = await resolve(photos)
        found = {photo["asset_id"] for photo in await api.photos(ids)}
        turn.show([photo for photo in ids if photo in found])
        return f"{count(len(found))} shown."

    async def _is_owner() -> bool:
        async with database.SessionLocal() as db:
            user = await db.get(models.User, turn.user_id)
        return bool(user and user.is_owner)

    async def _seen_part(part: str | None) -> str | None:
        """Two parts are about the whole server."""
        if part in ("sharing", "server") and not await _is_owner():
            raise ToolError("Only the owner of the server has this part. Say so.")
        return part

    @tool
    async def open_page(
        page: (
            Literal[
                "projects",
                "library",
                "people",
                "archive",
                "trash",
                "similar",
                "settings",
            ]
            | None
        ) = None,
        project: str | None = None,
        photo: _Photos | None = None,
        theme: Literal["light", "dark", "system"] | None = None,
        part: (
            Literal["general", "account", "ai", "photos", "sharing", "server"] | None
        ) = None,
    ) -> str:
        """Lead the user to a page, a part of the settings, a project or a photo, or
        switch the colors of the application."""
        place: dict[str, Any] = {"theme": theme} if theme else {}
        label = _THEMES[theme] if theme else ""
        if project or photo:
            if photo:
                place["photo_id"] = await one(photo)
                known = (await api.photos([place["photo_id"]])) or [{"projects": []}]
                ids = [p["project_id"] for p in known[0]["projects"]]
            if project:
                found = await project_of(project)
                place["project_id"] = found["id"]
                label = f"Opened the project {_quoted(found['title'])}"
            elif ids:
                place["project_id"] = (
                    turn.project_id if turn.project_id in ids else ids[0]
                )
            label = "Opened a photo" if photo else label
        elif page or part:
            place["page"] = page = "settings" if part else page
            place["section"] = await _seen_part(part)
            label = _PAGES[page]
        if not place:
            raise ToolError("Say what to open.")
        async with turn.step(label):
            turn.open(**place)
        return "The user sees it as soon as you have answered."

    @tool
    async def how_to(topic: Literal[tuple(TOPICS)], show: bool = False) -> str:
        """How the application works and where its controls are. show: also lead the user
        there and highlight what to press, for questions such as "where is" and "show
        me"."""
        guide = TOPICS[topic]
        async with turn.step(f"Looked at the guide: {topic}") as step:
            text = guide.text
            if guide.section == "sharing" and not await _is_owner():
                text += (
                    "\nThis user is not the owner of the server and does not have this "
                    "part of the settings. Say that the owner has to do it."
                )
                show = False
            if not show:
                return text
            place: dict[str, Any] = {"point_at": [n.split("|") for n in guide.press]}
            if guide.place in ("project", "photo"):
                project_id, photo_id = turn.project_id, None
                if not project_id:
                    known = await api.json("GET", "/v1/projects")
                    used = [p["id"] for p in known if p.get("asset_count")]
                    project_id = used[0] if used else None
                if project_id and guide.place == "photo":
                    opened = turn.lists.get("open")
                    if opened and turn.project_id:
                        photo_id = (await resolve("open"))[0]
                    else:
                        order = f"/v1/projects/{project_id}/assets/order?sort=added"
                        photo_id = next(iter(await api.json("GET", order)), None)
                place |= {"project_id": project_id, "photo_id": photo_id}
                if not project_id:
                    place = {"page": "projects"}
            else:
                place |= {"page": guide.place, "section": guide.section}
            turn.open(**place)
            step.label = f"Shows you: {topic}"
        then = "opens and highlights what to press" if guide.press else "opens"
        return f"{guide.text}\nThe page {then} as soon as you have answered."

    @tool
    async def storage_space() -> str:
        """How full the disk of the server is, what the photos of the user take, and how
        many more can be imported."""
        async with turn.step("Checked the storage"):
            disk = await api.json("GET", "/v1/storage-space")
            mine = await api.json("GET", "/v1/image-hub/originals")
        lines = [
            f"Disk: {_size(disk['used_bytes'])} of {_size(disk['total_bytes'])} used, "
            f"{_size(disk['free_bytes'])} free. All accounts and programs share it.",
            f"Originals of the user: {count(mine['photos'])}, {_size(mine['bytes'])}.",
        ]
        if disk["photos_left"] is None:
            lines.append(
                "No photos yet to estimate from how many fit. Assume 10 MB for a JPEG and "
                "40 MB for a RAW, and say so."
            )
        else:
            lines.append(
                f"Room for about {count(disk['photos_left'])} like the latest ones, which "
                f"take {_size(disk['photo_bytes'])} each with previews. An estimate."
            )
        return "\n".join(lines)

    @tool
    async def describe_photos(again: _Photos | None = None) -> str:
        """Have photos described and judged in the background that were not yet, so that
        they can be found and sorted by what they show. again: photos to judge once more,
        with reasons, or "without reasons" for all that have none. Asks the user."""
        if again:
            return await judge_again(again)
        async with turn.step("Looked for photos without a description") as step:
            state = await api.json("GET", "/v1/ai")
            missing = state["new"] + state["failed"]
            if state["waiting"]:
                return f"{count(state['waiting'])} are being described right now."
            if not missing:
                return "All photos have a description."
            await turn.confirm(
                [
                    f"Have {count(missing)} described by {state['company']}?",
                    "This counts towards your plan.",
                ],
                "Describe",
                [],
            )
            await api.json("POST", "/v1/ai/photos")
            step.label = f"Has {count(missing)} described in the background"
        return "Started. It takes some seconds for each photo and goes on by itself."

    async def judge_again(photos: str) -> str:
        async with turn.step("Looked for photos to judge again") as step:
            state = await api.json("GET", "/v1/ai")
            everything = photos.strip().lower() == "without reasons"
            ids = None if everything else await resolve(photos)
            number = state["unexplained"] if ids is None else len(ids)
            if not number:
                return "All judged photos have reasons."
            await turn.confirm(
                [
                    f"Have {count(number)} judged again by {state['company']}?",
                    "This counts towards your plan.",
                    "Your own stars stay.",
                ],
                "Judge again",
                ids or [],
            )
            body = {"again": True, "asset_ids": ids}
            await api.json("POST", "/v1/ai/photos", json=body)
            step.label = f"Has {count(number)} judged again in the background"
        return "Started. It takes some seconds for each photo and goes on by itself."

    return server


def example_jpeg(path: str) -> bytes:
    with PILImage.open(path) as image:
        image.thumbnail((LOOK_WIDTH, LOOK_WIDTH))
        target = io.BytesIO()
        image.save(target, "JPEG", quality=90)
    return target.getvalue()


def check_advanced(
    advanced: _Adjustments, model: type[BaseModel] = schemas.QuickFixAdjustments
) -> None:
    """Says what is wrong. The API would ignore a value it does not know."""

    def check(given: dict[str, Any], model: type[BaseModel], where: str) -> None:
        known = {info.alias or key: info for key, info in model.model_fields.items()}
        for name, value in given.items():
            if name not in known:
                names = ", ".join(known)
                raise ToolError(f"{where} has no {name!r}. It has: {names}")
            inner = known[name].annotation
            for part in (inner, *get_args(inner)):
                if isinstance(part, type) and issubclass(part, BaseModel):
                    if isinstance(value, dict):
                        check(value, part, f"{where}.{name}")

    check(advanced, model, "advanced")
    profile = advanced.get("profile")
    if profile is not None and profile not in camera_profiles.PROFILES:
        names = ", ".join(p.id for p in camera_profiles.CURRENT.values())
        raise ToolError(f"There is no profile {profile!r}, but: {names}")
    try:
        model.model_validate(advanced)
    except ValidationError as exc:
        first = exc.errors()[0]
        place = ".".join(map(str, first["loc"]))
        raise ToolError(f"advanced.{place}: {first['msg']}") from exc


_EMPTY: dict[str, Any] = {
    "client": "",
    "note": "",
    "tags": [],
    "archived": False,
    "stack_pairs_enabled": False,
}
#: What the tools of an adjustment are called, if it is not their name in the API. The
#: page translates them, so all it should know have to be written here or in SLIDERS.
_TOOLS = {
    "hsl": "HSL",
    "levels": "levels",
    "splitToning": "split toning",
    "colorGrading": "color grading",
    "blackWhite": "black and white",
    "pointColors": "point color",
    "look": "strength of the look",
}
_LABELS = {
    "None": "no color label",
    "Red": "red label",
    "Green": "green label",
    "Blue": "blue label",
    "Yellow": "yellow label",
    "Purple": "purple label",
}
_THEMES = {
    "light": "Switched to light colors",
    "dark": "Switched to dark colors",
    "system": "Switched to the colors of the device",
}
_PAGES = {
    "projects": "Opened the projects",
    "library": "Opened the library",
    "people": "Opened people and things",
    "archive": "Opened the archive",
    "trash": "Opened the trash",
    "similar": "Opened the similar photos",
    "settings": "Opened the settings",
}
_SAID = {"title": "title", "stack_pairs_enabled": "stacked pairs"}


def _call(turn: Turn, method: str, path: str, body: Any = None) -> None:
    turn.can_undo(kind="call", method=method, path=path, json=body)
