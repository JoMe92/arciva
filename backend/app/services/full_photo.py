"""Parts of finished photos in full size, for looking closely."""

from __future__ import annotations

import asyncio
import json
from collections import Counter, OrderedDict
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import NamedTuple, TypeVar
from uuid import UUID

import arciva_imaging

from ..decoding.raw import RawDecoder
from . import render_slots

#: Moving around in a photo takes a few seconds, reading it again half of one.
KEEP_SECONDS = 60
#: Four photos with 24 megapixels, as in a comparison, need 288 MB.
MAX_PHOTOS = 4
PART_BYTES = min(16 * 1024**2, render_slots.CACHE_BYTES // 8)
MAX_PIXELS = (render_slots.CACHE_BYTES - PART_BYTES) // 3
_T = TypeVar("_T")
_Gone = Callable[[], Awaitable[bool]]
#: How often to look whether somebody still waits.
LOOK_SECONDS = 0.2


class NobodyWaits(Exception):
    """The browser has cancelled its request."""


class PhotoKey(NamedTuple):
    """Everything that decides what the finished photo looks like."""

    source: Path
    adjustments: str | None
    turn: int
    #: The camera profile if `source` is a RAW file.
    profile: str | None = None
    #: Where the images are that the adjustments refer to.
    images: Path | None = None
    #: Whether to develop a RAW file with more than 8 bits, which negatives need.
    deep: bool = False
    owner: UUID | None = None
    pixels: int = 0
    #: Only an original JPEG can take the shortcut. Its header is checked again.
    jpeg_width: int | None = None

    def working_bytes(self) -> int:
        return render_slots.photo_bytes(
            self.pixels,
            adjusted=bool(self.adjustments),
            raw=bool(self.profile or self.deep),
        )


def without_film_grain(adjustments: str | None) -> tuple[str | None, str | None]:
    """The adjustments without the grain of a film, and this grain.

    Grain is the last step and belongs to places of the photo. If only the visible part
    gets it, a change of it does not need the whole photo again.
    """
    edits = json.loads(adjustments) if adjustments else {}
    grain = edits.get("grain") or {}
    if not grain.get("profile"):
        return adjustments, None
    # Without any, the photo would have the grain of its look.
    edits["grain"] = {"amount": 0, "size": "medium"}
    return json.dumps(edits), json.dumps(grain) if grain.get("amount") else None


class _Part(NamedTuple):
    photo: PhotoKey
    rect: tuple[float, float, float, float]
    width: int


class FullPhotos:
    """The photos that were looked at last."""

    def __init__(self) -> None:
        self._photos: OrderedDict[
            PhotoKey, asyncio.Task[arciva_imaging.FinishedPhoto]
        ] = OrderedDict()
        self._timers: dict[PhotoKey, asyncio.TimerHandle] = {}
        self._waiting: Counter[PhotoKey | _Part] = Counter()
        self._started: set[PhotoKey | _Part] = set()
        self._parts: dict[_Part, asyncio.Task[bytes | None]] = {}
        self._recent: OrderedDict[_Part, tuple[bytes, asyncio.TimerHandle]] = (
            OrderedDict()
        )
        self._warming: PhotoKey | None = None

    async def region(
        self,
        key: PhotoKey,
        part: tuple[float, float, float, float],
        photo_width: int,
        is_gone: _Gone | None = None,
    ) -> bytes:
        """A JPEG. Keep pending work as long as somebody still needs it."""
        adjustments, grain = without_film_grain(key.adjustments)
        base = key._replace(adjustments=adjustments)
        if (
            key.jpeg_width == photo_width
            and key.pixels > 60_000_000
            and not key.profile
            and not key.deep
            and not key.turn
            and base == key
            and part[2] * part[3] <= 0.25
            and (key not in self._photos or key == self._warming)
        ):
            jpeg = await self._part(_Part(key, part, photo_width), is_gone)
            if jpeg is not None:
                return jpeg

        photo = await self._photo(base, is_gone)
        return await asyncio.to_thread(photo.region, part, photo_width, grain)

    async def _part(self, part: _Part, is_gone: _Gone | None) -> bytes | None:
        if cached := self._recent.get(part):
            self._recent.move_to_end(part)
            return cached[0]
        if part not in self._parts:
            # Even a tiny region has to decode the stripes above it. Around the
            # middle of a plain JPEG that already costs as much as a full decode
            # on the Pi. Keep using stripes when a full render would crowd out
            # other work, or an adjustment would touch millions of extra pixels.
            key = part.photo
            if (
                not key.adjustments
                and part.rect[1] + part.rect[3] >= 0.5
                and key not in self._photos
                and key.pixels <= MAX_PIXELS
                and render_slots.one_photo.spare(key.working_bytes())
            ):
                return None
            self._parts[part] = asyncio.create_task(self._read_part(part))
        return await self._wait(part, self._parts[part], is_gone)

    async def _read_part(self, part: _Part) -> bytes | None:
        key = part.photo
        try:
            jpeg = await render_slots.one_photo.run(
                lambda: arciva_imaging.try_jpeg_region(
                    str(key.source), key.adjustments, key.turn, part.rect, part.width
                ),
                visible=True,
                started=lambda: self._started.add(part),
            )
            if jpeg is not None and self._waiting[part]:
                self._remember(part, jpeg)
            return jpeg
        finally:
            if self._parts.get(part) is asyncio.current_task():
                self._parts.pop(part)
                self._started.discard(part)

    def _remember(self, part: _Part, jpeg: bytes) -> None:
        key = part.photo
        moved = any(previous.photo == key for previous in self._recent)
        if len(jpeg) <= PART_BYTES:
            timer = asyncio.get_running_loop().call_later(
                KEEP_SECONDS, self._recent.pop, part, None
            )
            self._recent[part] = jpeg, timer
            while (
                len(self._recent) > MAX_PHOTOS * 2
                or sum(len(data) for data, _ in self._recent.values()) > PART_BYTES
            ):
                _, (_, old_timer) = self._recent.popitem(last=False)
                old_timer.cancel()

        # Only a second position pays for a full decode. While it runs the next
        # part can still arrive independently, without waiting for the whole photo.
        if (
            moved
            and self._warming is None
            and key not in self._photos
            and key.pixels <= MAX_PIXELS
            and render_slots.one_photo.spare(key.working_bytes())
        ):
            self._warming = key
            self._start(key, visible=False)

    async def whole(self, key: PhotoKey, long_edge: int) -> bytes:
        """The whole photo as a JPEG that is not larger than `long_edge`."""
        photo = await self._photo(key)
        width, height = photo.size
        photo_width = max(1, round(width * min(1, long_edge / max(width, height))))
        return await asyncio.to_thread(photo.region, (0, 0, 1, 1), photo_width)

    async def _wait(
        self, key: PhotoKey | _Part, task: asyncio.Task[_T], is_gone: _Gone | None
    ) -> _T:
        self._waiting[key] += 1
        try:
            while not (await asyncio.wait({task}, timeout=LOOK_SECONDS))[0]:
                if is_gone and await is_gone():
                    raise NobodyWaits
            return task.result()
        finally:
            self._waiting[key] -= 1
            if not self._waiting[key]:
                del self._waiting[key]
                if not task.done() and key not in self._started:
                    task.cancel()
                    if isinstance(key, _Part):
                        self._parts.pop(key, None)
                    else:
                        self._forget(key)

    async def _photo(
        self, key: PhotoKey, is_gone: _Gone | None = None
    ) -> arciva_imaging.FinishedPhoto:
        if key not in self._photos:
            self._start(key, visible=True)
        self._photos.move_to_end(key)
        task = self._photos[key]
        if task.done():
            self._keep(key)
        return await self._wait(key, task, is_gone)

    def _start(self, key: PhotoKey, *, visible: bool) -> None:
        task = self._photos[key] = asyncio.create_task(self._render(key, visible))

        def finished(done: asyncio.Task[arciva_imaging.FinishedPhoto]) -> None:
            # Even the last viewer may have left before this render finished.
            failed = done.cancelled() or done.exception() is not None
            if not visible:
                self._warming = None
            if self._photos.get(key) is not done:
                return
            if failed:
                self._forget(key)
            else:
                self._keep(key)

        task.add_done_callback(finished)

    def _keep(self, key: PhotoKey) -> None:
        if timer := self._timers.pop(key, None):
            timer.cancel()
        self._timers[key] = asyncio.get_running_loop().call_later(
            KEEP_SECONDS, self._forget, key
        )
        count = pixels = 0
        for other, task in reversed(list(self._photos.items())):
            if not task.done() or task.cancelled() or task.exception():
                continue
            width, height = task.result().size
            if count >= MAX_PHOTOS or pixels + width * height > MAX_PIXELS:
                self._forget(other)
            else:
                pixels += width * height
                count += 1

    async def _render(
        self, key: PhotoKey, visible: bool
    ) -> arciva_imaging.FinishedPhoto:
        try:
            return await render_slots.one_photo.run(
                lambda: self._finish(key),
                size=key.working_bytes(),
                visible=visible,
                started=lambda: self._started.add(key),
            )
        finally:
            self._started.discard(key)

    @staticmethod
    def _finish(key: PhotoKey) -> arciva_imaging.FinishedPhoto:
        source: str | bytes = str(key.source)
        if key.profile:
            source = RawDecoder().develop(key.source, key.deep, key.profile)
        return arciva_imaging.FinishedPhoto(
            source, key.adjustments, key.turn, key.images
        )

    def _forget(self, key: PhotoKey) -> None:
        self._photos.pop(key, None)
        if timer := self._timers.pop(key, None):
            timer.cancel()
