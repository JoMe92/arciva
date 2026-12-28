"""Parts of finished photos in full size, for looking closely."""

from __future__ import annotations

import asyncio
import json
from collections import Counter, OrderedDict
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import NamedTuple

import arciva_imaging

from ..adapters.raw_py import RawPyAdapterError
from ..decoding.raw import RawDecoder
from ..resources import RENDERED_AT_ONCE

#: Moving around in a photo takes a few seconds, reading it again half of one.
KEEP_SECONDS = 60
#: Four photos with 24 megapixels, as in a comparison, need 288 MB.
MAX_PHOTOS = 4
MAX_PIXELS = 100_000_000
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


class FullPhotos:
    """The photos that were looked at last."""

    def __init__(self) -> None:
        self._photos: OrderedDict[
            PhotoKey, asyncio.Task[arciva_imaging.FinishedPhoto]
        ] = OrderedDict()
        self._timers: dict[PhotoKey, asyncio.TimerHandle] = {}
        self._waiting: Counter[PhotoKey] = Counter()
        self._started: set[PhotoKey] = set()
        self._rendering = asyncio.Semaphore(RENDERED_AT_ONCE)

    async def region(
        self,
        key: PhotoKey,
        part: tuple[float, float, float, float],
        photo_width: int,
        is_gone: Callable[[], Awaitable[bool]] | None = None,
    ) -> bytes:
        """A JPEG. Raises ValueError if the photo or the part cannot be shown.

        Raises NobodyWaits if `is_gone` says so. A photo that nobody else waits for
        is then not rendered, unless that has begun already.
        """
        adjustments, grain = without_film_grain(key.adjustments)
        photo = await self._photo(key._replace(adjustments=adjustments), is_gone)
        return await asyncio.to_thread(photo.region, part, photo_width, grain)

    async def whole(self, key: PhotoKey, long_edge: int) -> bytes:
        """The whole photo as a JPEG that is not larger than `long_edge`."""
        photo = await self._photo(key)
        width, height = photo.size
        photo_width = max(1, round(width * min(1, long_edge / max(width, height))))
        return await asyncio.to_thread(photo.region, (0, 0, 1, 1), photo_width)

    async def _photo(
        self, key: PhotoKey, is_gone: Callable[[], Awaitable[bool]] | None = None
    ) -> arciva_imaging.FinishedPhoto:
        task = self._photos.get(key)
        if task is None:
            task = self._photos[key] = asyncio.create_task(self._render(key))
        self._photos.move_to_end(key)
        if timer := self._timers.pop(key, None):
            timer.cancel()
        self._timers[key] = asyncio.get_running_loop().call_later(
            KEEP_SECONDS, self._forget, key
        )
        self._waiting[key] += 1
        try:
            # Others may wait for the same photo, so this does not cancel it.
            while not (await asyncio.wait({task}, timeout=LOOK_SECONDS))[0]:
                if is_gone and await is_gone():
                    raise NobodyWaits
            photo = task.result()
        except (RawPyAdapterError, ValueError, OSError):
            self._forget(key)
            raise
        finally:
            self._waiting[key] -= 1
            if not self._waiting[key]:
                del self._waiting[key]
                if not task.done() and key not in self._started:
                    task.cancel()
                    self._forget(key)
        width, height = photo.size
        self._make_room(key, width * height)
        return photo

    async def _render(self, key: PhotoKey) -> arciva_imaging.FinishedPhoto:
        async with self._rendering:
            self._started.add(key)
            try:
                return await asyncio.to_thread(self._finish, key)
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

    def _make_room(self, newest: PhotoKey, pixels: int) -> None:
        """Forgets older photos. One that is still being read stays."""
        count = 1
        for key, task in reversed(list(self._photos.items())):
            if key == newest or not task.done():
                continue
            if not task.exception():
                width, height = task.result().size
                pixels, count = pixels + width * height, count + 1
                if count <= MAX_PHOTOS and pixels <= MAX_PIXELS:
                    continue
            self._forget(key)
