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
import copy
import inspect
import io
import itertools
import json
import re
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any, Literal, Protocol, get_args
from uuid import uuid4

import httpx
from mcp.server.mcpserver import Context, Image, MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from PIL import Image as PILImage
from pydantic import (
    BaseModel,
    BeforeValidator,
    Field,
    TypeAdapter,
    ValidationError,
)

from .. import schemas
from ..imaging import common_jpeg
from . import camera_profiles, knowledge, look_match, quick_fixes, series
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
_SLIDERS = {
    "exposure": ("exposure", "exposure", -2, 2),
    "contrast": ("exposure", "contrast", 0.2, 2),
    "highlights": ("exposure", "highlights", -1, 1),
    "shadows": ("exposure", "shadows", -1, 1),
    "temperature": ("color", "temperature", -1, 1),
    "tint": ("color", "tint", -1, 1),
    "vibrance": ("color", "vibrance", -1, 1),
    "saturation": ("color", "saturation", -1, 1),
    "clarity": ("clarity", "amount", 0, 1),
    "dehaze": ("dehaze", "amount", 0, 1),
    "sharpen": ("sharpen", "amount", 0, 1),
    "vignette": ("vignette", "amount", -1, 1),
}
#: Sliders that a layer has as well.
_PART_SLIDERS = {name: x for name, x in _SLIDERS.items() if name != "vignette"}
_AREA: TypeAdapter[Any] = TypeAdapter(schemas.MaskPart)
#: They move the content, and places are those before that.
_PLACED = ("crop", "geometry", "distortion")
#: These depend on the single photo.
_LIGHT = ("calibration", "neutral")
_FRAMING = ("film", *_LIGHT, "crop", "geometry", "distortion", "retouch")
_PROFILES = ("profile", "ownProfile")
#: What the edits of the look build on. The profile develops a RAW photo.
_BASIS = (*_FRAMING, *_PROFILES, "layers")
#: They only make sense as a whole.
_WHOLE = ("crop", "pointColors", "calibration", "neutral", "lut", *_PROFILES)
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


class Step(Protocol):
    label: str


class Turn(Protocol):
    """The answer that is being worked on, see ``agent``."""

    #: The project the user has open.
    project_id: str | None
    #: Photos behind the names of lists, or how to find them.
    lists: dict[str, list[str] | Callable[[], Awaitable[list[str]]]]
    photos: Numbers
    projects: Numbers
    #: Files of example pictures by their names, such as example-1.
    pictures: dict[str, str]

    def step(self, label: str) -> Any: ...
    def check(self) -> None: ...
    def can_undo(self, **change: Any) -> None: ...
    def show(self, photo_ids: list[str], project_id: str | None = None) -> None: ...
    def open(self, **place: Any) -> None: ...
    def cite(self, title: str, urls: list[str]) -> None: ...
    def offer_file(self, url: str, name: str) -> None: ...
    async def confirm(self, question: str, button: str, photos: list[str]) -> None: ...


class Api:
    """The API of Arciva with the errors as sentences."""

    def __init__(self, client: httpx.AsyncClient) -> None:
        self._client = client

    async def __call__(self, method: str, path: str, **kwargs: Any) -> httpx.Response:
        response = await self._client.request(method, path, **kwargs)
        if response.is_error:
            try:
                detail = response.json()["detail"]
            except (ValueError, KeyError, TypeError):
                detail = response.reason_phrase
            raise ToolError(f"Arciva refused this: {detail}")
        return response

    async def json(self, method: str, path: str, **kwargs: Any) -> Any:
        response = await self(method, path, **kwargs)
        return response.json() if response.content else None

    async def page(self, filters: dict[str, Any], **params: Any) -> dict[str, Any]:
        params = {"mode": "all", "filters": json.dumps(filters), **params}
        return await self.json("GET", "/v1/image-hub/assets", params=params)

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
    if short.get("default", 0) is None:
        del short["default"]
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
    async def call_tool(
        self,
        name: str,
        arguments: dict[str, Any],
        context: Context[Any, Any] | None = None,
    ) -> Any:
        signs = asyncio.create_task(_show_life(context)) if context else None
        try:
            return await super().call_tool(name, arguments, context)
        finally:
            if signs:
                signs.cancel()

    async def list_tools(self) -> list[Any]:
        tools = await super().list_tools()
        for tool in tools:
            schema = tool.input_schema
            tool.input_schema = _short_schema(schema, schema.get("$defs", {}))
        return tools


def build_server(client: httpx.AsyncClient, turn: Turn) -> MCPServer:
    api = Api(client)
    server = _Server("arciva", log_level="WARNING")
    tool = server.tool(structured_output=False)
    # The assistant may call several tools at once. Two changes of one photo at the same
    # time would lose one of them.
    changing = asyncio.Lock()

    @asynccontextmanager
    async def change(label: str) -> AsyncIterator[Step]:
        async with changing, turn.step(label) as step:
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
                if callable(known):
                    known = turn.lists[entry] = await known()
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
        wanted = (await project_of(project))["id"] if project else None
        places, unclear = [], []
        ids = await resolve(photos) if isinstance(photos, str) else photos
        for photo in await api.photos(ids):
            projects = [p["project_id"] for p in photo["projects"]]
            if wanted:
                chosen = wanted if wanted in projects else None
            elif turn.project_id in projects:
                chosen = turn.project_id
            else:
                chosen = projects[0] if len(projects) == 1 else None
            if chosen:
                places.append((photo["asset_id"], chosen))
            else:
                unclear.append(photo)
        if unclear:
            number = turn.photos.of(unclear[0]["asset_id"])
            known = [
                f"P{turn.projects.of(p['project_id'])} {_quoted(p['title'])}"
                for p in unclear[0]["projects"]
            ]
            raise ToolError(
                f"Edits and stars belong to a project. Give one that has all photos; "
                f"{count(unclear)} cannot be assigned. Photo {number} is in: "
                f"{', '.join(known) or 'no project, so add it to one first'}"
            )
        if not places:
            raise ToolError("There are no such photos.")
        return places

    async def agree_to_many(ids: list[str], action: str) -> None:
        if len(ids) > MANY:
            await turn.confirm(f"{action} {count(ids)}?", "Continue", ids)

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

    async def adjust_each(
        step: Step,
        places: list[tuple[str, str]],
        edit: Callable[[str, _Adjustments], Any],
        done: str,
    ) -> list[Any] | str:
        """Edit photo by photo. What was done until an error can be taken back."""
        changed, after = [], {}
        label = step.label
        for number, (photo_id, project_id) in enumerate(places, start=1):
            turn.check()
            if len(places) > 3:
                step.label = f"{label} ({number} of {len(places)})"
            before = await api.adjustments(photo_id, project_id)
            wanted = edit(photo_id, copy.deepcopy(before))
            if inspect.isawaitable(wanted):
                wanted = await wanted
            if wanted is None:
                continue
            after = await api.save_adjustments(photo_id, project_id, wanted)
            if after == before:
                continue
            turn.can_undo(
                kind="adjustments",
                photo_id=photo_id,
                project_id=project_id,
                before=before,
                after=after,
            )
            turn.show([photo_id], project_id)
            changed.append(photo_id)
        step.label = done.replace("{}", count(changed))
        if len(places) > 1:
            return step.label
        # Spares the assistant another look.
        now = f"{step.label}. All adjustments now: {_compact(after)}. The result:"
        return [now, await picture(places[0][0], after or None)]

    # Finding and looking

    @tool
    async def overview() -> str:
        """The projects and what the library has: numbers by year, stars and camera, looks,
        and what is still to do. A good start for open tasks such as tidying up."""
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
        minimum_stars: int | None = None,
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
        the first ones. show=0 is enough if you only need the list. The lines tell what
        the photos show, so sort and choose with them instead of looking at each photo.

        meaning: what photos show, in any language, such as "children by the water". Not
        for what is missing in photos; read the lines of all photos for that.
        words: each must occur in file name, camera, date, project or description.
        Dates look like 2026-05-31. best_first: by the AI score instead of the date.
        minimum_stars: counts the stars the AI suggests for photos the user has not
        rated as well. The lines show only the stars of the user.
        """
        filters: dict[str, Any] = {
            "search": words,
            "ratings": minimum_stars and [minimum_stars],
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
        said = _quoted(meaning or words or "") if meaning or words else "your photos"
        async with turn.step(f"Searching {said}") as step:
            if only == "trash":
                params = {"limit": _PAGE}
                page = await api.json("GET", "/v1/trash", params=params)
                photos = page["assets"][start : start + show]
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
            where = f" in {_quoted(found['title'])}" if found else ""
            where = " in the trash" if only == "trash" else where
            about = f" for {said}" if meaning or words else ""
            step.label = f"Searched{about}{where}: {count(total)}"
            end = start + len(photos)
            if photos and (start or end < total):
                step.label += f", read {start + 1} to {end}"
            lines = await lines_of(photos)

        async def all_results() -> list[str]:
            ids: list[str] = []
            while True:
                part = await api.page(filters, limit=_PAGE, cursor=len(ids), **place)
                ids += [photo["asset_id"] for photo in part["assets"]]
                if not part["next_cursor"]:
                    return ids

        if not total:
            return "No photos."
        if only == "trash":
            name = remember("trash", [photo["asset_id"] for photo in page["assets"]])
        else:
            name = remember("found", all_results)
        summary = f"{count(total)}, all in the list {name}."
        if photos and end < total:
            summary += f" Lines {start + 1} to {end}, more with start={end}."
        return f"{summary}\n{lines}".strip()

    @tool
    async def find_similar_photos() -> str:
        """Groups of photos that show nearly the same, such as bursts, with the best of
        each, and a list of all others for tidying up."""
        async with turn.step("Looked for similar photos") as step:
            path = "/v1/image-hub/similar"
            found = await api.json("GET", path, params={"limit": 100})
            step.label += f": {count(found['total'], 'group')}"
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
        if not others:
            return "No similar photos."
        name = remember("similar", others)
        more = found["total"] - len(lines)
        lines.append(f"{more} more groups after these are tidied up." if more else "")
        head = f"{count(found['total'], 'group')}. All but the best: list {name}."
        return "\n".join([head, *lines]).strip()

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
        """Everything about one photo: file name, full description, camera, size, its stars
        and adjustments in the project, who gave the stars, and ai_rating: the suggested
        stars with the score, the reasons and what would improve the photo."""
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
                "stars_by": stars_by(detail),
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
                sheet = []
                for photo in found:
                    turn.check()
                    id_ = photo["asset_id"]
                    try:
                        small = (
                            await api("GET", f"/v1/assets/{id_}/thumbs/256")
                        ).content
                    except ToolError:
                        small = None
                    sheet.append((turn.photos.of(id_), small))
                step.label = f"Looked at {count(found)} together"
                jpeg = await asyncio.to_thread(contact_sheet, sheet)
                return Image(data=jpeg, format="jpeg")
            step.label = f"Looked at {found[0].get('original_filename') or 'a photo'}"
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
        """Develop photos with sliders. Everything not given stays as it is. For a single
        photo the answer has the finished picture, so no other look is needed.

        exposure: -2 to 2 stops, 0.3 is a little brighter. contrast: 0.2 to 2, neutral 1.
        Others: -1 to 1, neutral 0; clarity, dehaze and sharpen only 0 to 1. temperature
        above 0 is warmer. saturation -1 is black and white.

        relative: adds the values to those each photo has now. Use it for "a bit
        brighter", and for several photos.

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
        {amount: 0 to 1, size: fine|medium|coarse}, denoise {luminance, color: 0 to 1},
        vignette {amount: below 0 darkens, midpoint, roundness, feather}, sharpen
        {amount, radius, threshold, masking: 0 to 1, 1 only for edges}, crop {rotation
        in degrees, aspect_ratio, rect {x, y, width, height} as fractions}, geometry
        {vertical, horizontal: -1 to 1, flipVertical, flipHorizontal}, distortion {k1,
        k2}.
        profile: the look of the camera, only for RAW photos, such as
        fujifilm-classic-chrome or sony-neutral; a wrong name lists all.
        """
        given = locals()
        values = {name: given[name] for name in _SLIDERS if given[name] is not None}
        if not values and not advanced:
            raise ToolError("Give at least one value.")
        for name, value in values.items():
            low, high = _SLIDERS[name][2:]
            if not relative and not low <= value <= high:
                raise ToolError(f"{name} must be from {low} to {high}.")

        check_advanced(advanced or {})

        def edit(_: str, adjustments: _Adjustments) -> _Adjustments:
            for name, value in values.items():
                group, field, low, high = _SLIDERS[name]
                own = adjustments.setdefault(group, {})
                if relative:
                    value += own.get(field, 1 if name == "contrast" else 0)
                own[field] = round(min(high, max(low, value)), 3)
            put_advanced(adjustments, advanced or {})
            return adjustments

        sign = "+" if relative else ""
        parts = [f"{name} {value:{sign}g}" for name, value in values.items()]
        parts += list(advanced or {})
        places = await in_projects(photos, project)
        async with change(f"Adjusting {count(places)}") as step:
            await agree_to_many([photo for photo, _ in places], "Adjust")
            return await adjust_each(
                step, places, edit, f"Adjusted {{}}: {', '.join(parts)}"
            )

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

        async def edit(_: str, adjustments: _Adjustments) -> _Adjustments:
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
            answer = await adjust_each(step, places, edit, done)
            if made and isinstance(answer, list):
                try:
                    answer += await mask_view(photo_id, made, None)
                except ToolError as exc:
                    # The layer is there already.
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
                finished = await render(photo_id, after or None, 512)
                cells.append((turn.photos.of(photo_id), finished))
            files = {number: file for number, file in cells if file}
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
        that suit it. The best way to make many photos look good, without looking."""
        places = await in_projects(photos, project)
        async with change(f"Correcting {count(places)}") as step:
            await agree_to_many([photo for photo, _ in places], "Correct")
            suggested: dict[str, dict[str, Any]] = {}
            for project in {project for _, project in places}:
                own = [photo for photo, place in places if place == project]
                path = f"/v1/projects/{project}/assets/suggested-adjustments"
                for batch in batches(own, 24):
                    turn.check()
                    suggested |= await api.json("POST", path, json={"asset_ids": batch})

            def edit(photo_id: str, adjustments: _Adjustments) -> _Adjustments | None:
                found = suggested.get(photo_id)
                if found is None:
                    return None
                if exposure and found.get("exposure"):
                    adjustments["exposure"] = found["exposure"]
                if white_balance and found.get("color"):
                    adjustments["color"] = {
                        **adjustments.get("color", {}),
                        **found["color"],
                    }
                # A crop that somebody chose is not replaced.
                if straighten and found.get("crop") and not adjustments.get("crop"):
                    adjustments["crop"] = found["crop"]
                return adjustments

            return await adjust_each(step, places, edit, "Corrected {}")

    @tool
    async def apply_style(
        photos: _Photos,
        from_photo: _Photos | None = None,
        look: str | None = None,
        original: bool = False,
        project: str | None = None,
    ) -> Any:
        """Copy exactly the slider values of another photo or a saved look, by its name.
        Their crop stays. Or original: remove all adjustments."""
        if sum(map(bool, (from_photo, look, original))) != 1:
            raise ToolError("Give either from_photo, look or original.")
        places = await in_projects(photos, project)
        if original:
            doing, asking, done = "Resetting", "Reset", "Reset {}"
            edit: Any = _without_edits
        elif from_photo:
            [source] = await in_projects([await one(from_photo)], project)
            places = [place for place in places if place != source]
            edit = _with_style(await api.adjustments(*source))
            doing, asking = "Copying adjustments to", "Copy adjustments to"
            done = "Copied adjustments to {}"
        else:
            found = await find_look(look or "")
            edit = _with_style(found["adjustments"])
            doing = f"Applying {_quoted(found['name'])} to"
            asking = "Apply the look to"
            done = f"Applied {_quoted(found['name'])} to {{}}"
        async with change(f"{doing} {count(places)}") as step:
            await agree_to_many([photo for photo, _ in places], asking)
            return await adjust_each(step, places, edit, done)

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
        photographer. The look is measured, and each photo gets the values that suit it.
        The answer shows the example, the photo before and now, and what is still
        different. It replaces the adjustments of the photos except for their crop.

        example: example-1, or a photo of the library with its adjustments; several, such
        as "example-1,example-2", are averaged. photographer: a name of the library, see
        photographer. tone, color: how far to go, 1 is all the way; less if it looks
        forced. compare_only: changes nothing, for checking after own corrections.
        """
        if bool(example) == bool(photographer):
            raise ToolError("Give either example or photographer.")
        places = await in_projects(photos, project)
        shown: list[tuple[int | str, bytes | None]] = []
        if photographer:
            name = knowledge.find_photographer(photographer)
            if not name:
                return await unknown_photographer(photographer)
            look, strength = knowledge.look_of(name)
            said = f"the style of {name}"
        else:
            files = await example_files(example or "", project)
            measured = [await asyncio.to_thread(look_match.measure, f) for f in files]
            look, strength = look_match.average(measured), 1.0
            said = "the look of the example"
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
            framing = {k: v for k, v in after.items() if k in _BASIS}
            before = await render(place[0], framing, _COMPARED[0])
            now = await render(place[0], after, _COMPARED[0])
            cells = [*shown, ("before", before), ("now", now)]
            jpeg = await asyncio.to_thread(contact_sheet, cells, _COMPARED)
            return Image(data=jpeg, format="jpeg")

        if compare_only:
            if len(places) > 1:
                raise ToolError("Compare a single photo.")
            async with turn.step(f"Compared with {said}"):
                after = await api.adjustments(*places[0])
                file = await render(places[0][0], after)
                now = await asyncio.to_thread(look_match.measure, file)
                sheet = await compared(places[0], after)
                return [f"{about}\n{report('Photo now', now)}", sheet]

        found: dict[str, look_match.Match] = {}

        async def edit(photo_id: str, adjustments: _Adjustments) -> _Adjustments:
            framing = {k: v for k, v in adjustments.items() if k in _BASIS}
            source = await render(photo_id, framing)
            [photo] = await api.photos([photo_id])
            result = await asyncio.to_thread(
                look_match.match, source, look, tone, color, photo.get("width") or 0
            )
            found[photo_id] = result
            kept = (
                {"denoise": adjustments["denoise"]} if "denoise" in adjustments else {}
            )
            return {**result.adjustments, **kept, **framing}

        async with change(f"Matching {count(places)} to {said}") as step:
            await agree_to_many([photo for photo, _ in places], "Change the look of")
            answer = await adjust_each(step, places, edit, f"Matched {{}} to {said}")
            if len(places) == 1:
                photo_id = places[0][0]
                after = await api.adjustments(*places[0])
                parts = [step.label, f"All adjustments now: {_compact(after)}", about]
                if photo_id in found:
                    parts.append(report("Photo now", found[photo_id].look))
                return ["\n".join(parts), await compared(places[0], after)]
            cells = list(shown[:1])
            for photo_id, place in places[:_SHOWN_RESULTS]:
                after = await api.adjustments(photo_id, place)
                now = await render(photo_id, after, 256)
                cells.append((turn.photos.of(photo_id), now))
            jpeg = await asyncio.to_thread(contact_sheet, cells)
            more = " The first results:" if len(places) > _SHOWN_RESULTS else ""
            return [f"{answer}\n{about}{more}", Image(data=jpeg, format="jpeg")]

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
                body = {"name": save_as, "adjustments": await api.adjustments(*source)}
                saved = await api.json("PUT", "/v1/looks", json=body)
                turn.can_undo(kind="look", name=saved["name"])
                return step.label
        if not remove:
            raise ToolError("Give save_as and from_photo, or remove.")
        found = await find_look(remove)
        async with change(f"Removed the look {_quoted(found['name'])}") as step:
            await api("DELETE", f"/v1/looks/{found['id']}")
            body = {name: found[name] for name in ("name", "adjustments")}
            _call(turn, "PUT", "/v1/looks", body)
            return step.label

    @tool
    async def turn_photos(
        photos: _Photos, clockwise: Literal[90, 180, 270] | None = None
    ) -> str:
        """Turn photos, in all projects. Without an angle, each photo is measured and
        turned upright if it is not."""
        ids = await resolve(photos)
        async with change(f"Turning {count(ids)}") as step:
            await agree_to_many(ids, "Turn")
            turns = {quarters: [] for quarters in (1, 2, 3)}
            if clockwise:
                turns[clockwise // 90] = ids
            else:
                for batch in batches(ids, 8):
                    turn.check()
                    path = "/v1/image-hub/assets:find-turns"
                    for found in await api.json(
                        "POST", path, json={"asset_ids": batch}
                    ):
                        turns[found["quarters"]].append(found["asset_id"])
            done: list[str] = []
            path = "/v1/image-hub/assets:turn"
            for quarters, wanted in turns.items():
                for batch in batches(wanted, 50):
                    turn.check()
                    body = {"asset_ids": batch, "quarters": quarters}
                    turned = await api.json("POST", path, json=body)
                    if not turned:
                        continue
                    back = [photo["asset_id"] for photo in turned]
                    done += back
                    body = {"asset_ids": back, "quarters": 4 - quarters}
                    _call(turn, "POST", path, body)
                    turn.show(back)
            step.label = f"Turned {count(done)}"
        return f"{step.label}, {len(ids) - len(done)} stay as they were."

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
        places = await in_projects(photos, project)
        names = {
            "rating": f"{stars} stars" if stars != 1 else "1 star",
            "picked": "picked" if picked else "not picked",
            "rejected": "rejected" if rejected else "not rejected",
            "color_label": f"{color_label} label".replace("None", "no"),
        }
        changed = 0
        async with change(f"Rating {count(places)}") as step:
            await agree_to_many([photo for photo, _ in places], "Rate")
            for place in {place for _, place in places}:
                own = [photo for photo, other in places if other == place]
                listed = await api.json("GET", f"/v1/projects/{place}/assets")
                before = {photo["id"]: photo for photo in listed}
                path = f"/v1/projects/{place}/assets/interactions:apply"
                body = {"asset_ids": own, **wanted, "rating_reason": reason}
                done = (await api.json("POST", path, json=body))["items"]
                # Photos that had the same values get them back together.
                groups: dict[str, list[str]] = {}
                for photo in done:
                    old = before.get(photo["id"]) or {}
                    values = {
                        "rating": old.get("rating") or 0,
                        "picked": bool(old.get("picked")),
                        "rejected": bool(old.get("rejected")),
                        "color_label": old.get("color_label") or "None",
                    }
                    groups.setdefault(json.dumps(values), []).append(photo["id"])
                for values, ids in groups.items():
                    _call(turn, "POST", path, {"asset_ids": ids, **json.loads(values)})
                changed += len(own)
                turn.show(own, place)
            said = ", ".join(names[name] for name in wanted)
            step.label = f"Marked {count(changed)}: {said}"
        return step.label

    async def take_suggested(photos: str, project: str | None) -> str:
        ids = await resolve(photos)
        place = (await project_of(project))["id"] if project else None
        async with change("Taking over suggested stars") as step:
            await agree_to_many(ids, "Take over the suggested stars of")
            body = {"asset_ids": ids, "project_id": place}
            done = await api.json("POST", "/v1/ai/ratings:accept", json=body)
            if done["links"]:
                path = "/v1/ai/ratings:take-back"
                _call(turn, "POST", path, {"links": done["links"]})
            step.label = f"Took over the stars of {count(done['photos'])}"
        return (
            f"{step.label}. {done['kept']} have stars of the user, "
            f"{done['without_project']} are in no project."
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
        async with change(f"Changing the date of {count(ids)}") as step:
            await agree_to_many(ids, "Change the date of")
            body: dict[str, Any] = {"asset_ids": ids, "from_file": from_file}
            body |= {"taken_at": taken_at, "shift_seconds": shift_seconds}
            path = "/v1/image-hub/assets:date"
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
                turn.show([photo["asset_id"] for photo in done])
            step.label = f"Changed the date of {count(done)}"
        return step.label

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
        async with change(f"Changing the place of {count(ids)}") as step:
            await agree_to_many(ids, "Change the place of")
            body: dict[str, Any] = {"asset_ids": ids, "from_file": from_file}
            if not from_file:
                body["place"] = {"latitude": latitude, "longitude": longitude}
            path = "/v1/image-hub/assets:place"
            done = await api.json("POST", path, json=body)
            if done:
                before = [
                    {"asset_id": photo["asset_id"], "place": photo["previous"]}
                    for photo in done
                ]
                _call(turn, "POST", path, {"photos": before})
                turn.show([photo["asset_id"] for photo in done])
            step.label = f"Changed the place of {count(done)}"
        return step.label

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
                parts = ", ".join(f"{_quoted(t)} ({len(ids):,})" for t, _, ids in plan)
                question = f"Sort {count(everything)} into {where}? {parts}"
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
                step.label = f"Created the project {_quoted(project['title'])}"
                step.label += f" with {count(added)}" if ids else ""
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
        new = [photo for photo in ids if photo not in present]
        for batch in batches(new, _PAGE):
            turn.check()
            body = {"asset_ids": batch, "inherit_latest": keep_edits}
            await api.json("POST", f"{place}/assets:link", json=body)
            _call(turn, "POST", f"{place}/assets:remove", {"asset_ids": batch})
        turn.show(new, project_id)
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
        async with change(f"Removing {count(ids)} from {title}") as step:
            await turn.confirm(f"Remove {count(ids)} from {title}?", "Remove", ids)
            body = {"asset_ids": ids}
            await api.json("POST", f"{place}/assets:remove", json=body)
            _call(turn, "POST", f"{place}/assets:restore", body)
            step.label = f"Removed {count(ids)} from {title}"
        return step.label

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
        async with change(f"Moving {count(ids)} to the trash") as step:
            await turn.confirm(f"Move {count(ids)} to the trash?", "Move to trash", ids)
            body = {"asset_ids": ids}
            done = await api.json("POST", "/v1/trash", json=body)
            _call(turn, "POST", "/v1/trash/restore", body)
            step.label = f"Moved {count(done['changed'])} to the trash"
        return step.label

    @tool
    async def restore_from_trash(photos: _Photos) -> str:
        """Bring photos back from the trash, into their projects too. Find them with
        find_photos, only trash."""
        ids = await resolve(photos)
        async with change(f"Restoring {count(ids)}") as step:
            body = {"asset_ids": ids}
            done = await api.json("POST", "/v1/trash/restore", json=body)
            if done["changed"]:
                _call(turn, "POST", "/v1/trash", body)
            step.label = f"Restored {count(done['changed'])}"
        return step.label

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
            await agree_to_many(ids, "Export")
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
        """Checked facts about photography. Read the topics that fit before you answer a
        question about it."""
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

    @tool
    async def open_page(
        page: (
            Literal["projects", "library", "archive", "trash", "similar", "settings"]
            | None
        ) = None,
        project: str | None = None,
        photo: _Photos | None = None,
        theme: Literal["light", "dark", "system"] | None = None,
    ) -> str:
        """Lead the user to a page, a project or a photo, or switch the colors of the
        application."""
        place: dict[str, Any] = {"theme": theme} if theme else {}
        label = f"Switched to the {theme} theme" if theme else ""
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
        elif page:
            place["page"] = page
            label = "Opened the settings" if page == "settings" else f"Opened: {page}"
        if not place:
            raise ToolError("Say what to open.")
        async with turn.step(label):
            turn.open(**place)
        return "The user sees it as soon as you have answered."

    @tool
    async def how_to(topic: Literal[tuple(TOPICS)], show: bool = False) -> str:
        """How the application works and where its controls are. Read this before you
        explain anything about it. show: also lead the user there and highlight what to
        press, for questions such as "where is" and "show me"."""
        guide = TOPICS[topic]
        async with turn.step(f"Looked up: {topic}") as step:
            if not show:
                return guide.text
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
                f"Have {count(missing)} described by {state['company']}? This counts "
                "towards your plan.",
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
                f"Have {count(number)} judged again by {state['company']}? This counts "
                "towards your plan. Your own stars stay.",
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


def put_advanced(adjustments: _Adjustments, advanced: _Adjustments) -> None:
    for group, settings in advanced.items():
        if settings is None:
            adjustments.pop(group, None)
        elif group in _WHOLE:
            adjustments[group] = settings
            if group == "profile":
                # An own one counts first.
                adjustments.pop("ownProfile", None)
        else:
            adjustments[group] = {**(adjustments.get(group) or {}), **settings}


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
        names = ", ".join(camera_profiles.PROFILES)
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
_SAID = {"title": "title", "stack_pairs_enabled": "stacked pairs"}


def _call(turn: Turn, method: str, path: str, body: Any = None) -> None:
    turn.can_undo(kind="call", method=method, path=path, json=body)


def _without_edits(_: str, adjustments: _Adjustments) -> _Adjustments:
    """Without its film, a negative would be all that is left."""
    return {k: v for k, v in adjustments.items() if k == "film"}


def _with_style(
    style: _Adjustments,
) -> Callable[[str, _Adjustments], _Adjustments]:
    """Replaces everything that does not depend on the single photo."""

    def edit(_: str, adjustments: _Adjustments) -> _Adjustments:
        framing = {k: v for k, v in adjustments.items() if k in _FRAMING}
        copied = {k: v for k, v in style.items() if k not in _FRAMING}
        # Layers that were painted or found belong to their photo.
        layers = [x for x in copied.pop("layers", []) if not schemas.is_drawn(x)]
        layers += filter(schemas.is_drawn, adjustments.get("layers", []))
        if layers:
            copied["layers"] = layers[-schemas.MAX_LAYERS :]
        if not any(name in copied for name in _PROFILES):
            copied |= {k: v for k, v in adjustments.items() if k in _PROFILES}
        return {**copied, **framing}

    return edit
