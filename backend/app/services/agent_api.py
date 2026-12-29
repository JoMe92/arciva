"""Account-bound chat state and API calls, also used without the MCP server."""

from __future__ import annotations

import base64
import json
import re
from collections.abc import Iterable
from contextvars import ContextVar
from typing import Any
from uuid import UUID

import httpx

from . import ai_consent, quick_fixes
from .agent_orders import Order, State

_PAGE = 500
_Adjustments = dict[str, Any]


class ToolError(Exception):
    """A message that the assistant may see."""


# The assistant only calls local API routes. Pass query values via params.
_API_PATH = re.compile(r"/v1/[a-zA-Z0-9_:/-]+")
_PHOTO_PATH = re.compile(r"/v1/assets/([0-9a-fA-F-]{32,36})/")
#: The photos whose pictures the present call of a tool has got.
_shown: ContextVar[set[UUID] | None] = ContextVar("shown", default=None)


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
        if not _API_PATH.fullmatch(path):
            raise ToolError("This is not a local Arciva API path.")
        url = self._client.base_url.copy_with(path=path)
        response = await self._client.request(
            method, url, follow_redirects=False, **kwargs
        )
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

    async def project_order(self, project: str) -> list[str]:
        return await self.json(
            "GET", f"{project}/assets/order", params={"sort": "added"}
        )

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


def count(photos: int | list[Any], thing: str = "photo") -> str:
    number = photos if isinstance(photos, int) else len(photos)
    return f"1 {thing}" if number == 1 else f"{number:,} {thing}s"


def adjustments_of(detail: dict[str, Any]) -> _Adjustments:
    edits = (detail.get("metadata_state") or {}).get("edits") or {}
    return edits.get("quick_fix") or {}
