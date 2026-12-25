"""Previews of RAW photos with a camera profile, made when somebody looks at them."""

from __future__ import annotations

import asyncio
import hashlib
import logging
from collections import OrderedDict
from pathlib import Path
from typing import NamedTuple

import arciva_imaging

from .. import models
from ..adapters import raw_colors
from ..adapters.raw_py import RawPyAdapterError
from ..decoding.raw import RawDecoder
from ..storage import PosixStorage
from . import derivatives

logger = logging.getLogger("arciva.developing")

#: Long edge of the images, as those of the standard profile.
SIZES = {
    "preview": derivatives.DERIVATIVE_SIZES[derivatives.LARGE_PREVIEW_VARIANT],
    "thumb": derivatives.DERIVATIVE_SIZES[derivatives.THUMB_VARIANT],
}
#: 17 MB each. Whoever compares profiles stays with a photo for a while.
MAX_PHOTOS = 4
KEEP_SECONDS = 300
#: Part of the file names. Change it when profiles look different than before.
REVISION = 2


class SmallPhoto(NamedTuple):
    """What is needed to show a RAW photo with any profile."""

    linear: arciva_imaging.LinearPhoto
    #: Smaller still, as the thumbnails of all profiles are shown at once.
    tiny: arciva_imaging.LinearPhoto
    reference: bytes | None
    #: False if the camera is so new that a similar one has to stand in.
    colors_known: bool
    light: raw_colors.Light | None = None


class Developer:
    """Keeps the colors of the photos that were looked at last."""

    def __init__(self) -> None:
        self._photos: OrderedDict[Path, asyncio.Task[SmallPhoto]] = OrderedDict()
        self._timers: dict[Path, asyncio.TimerHandle] = {}

    async def image(
        self, asset: models.Asset, source: Path, profile: str, size: str
    ) -> tuple[str, Path]:
        """The file and its name in URLs. `profile` is what
        `camera_profiles.development` returns. Raises RawPyAdapterError if LibRaw cannot
        read the photo."""
        storage = PosixStorage.from_env()
        turn = asset.turn or 0
        label = profile
        if profile.startswith("{"):
            label = "own-" + hashlib.sha256(profile.encode()).hexdigest()[:32]
        variant = f"{size}_{label}.{REVISION}"
        name = derivatives.file_variant(variant, turn)
        path = storage.derivative_path(asset.sha256, name, "jpg")
        if not path.exists():
            photo = await self._photo(source)
            jpeg = await asyncio.to_thread(
                self._render, photo, profile, SIZES[size], turn
            )
            await asyncio.to_thread(derivatives.replace_file, path, jpeg)
        return name, path

    async def read(self, source: Path) -> SmallPhoto | None:
        """None if it cannot be developed. The images of the photo are asked for next."""
        try:
            return await self._photo(source)
        except (RawPyAdapterError, OSError):
            return None

    @staticmethod
    def _render(photo: SmallPhoto, profile: str, long_edge: int, turn: int) -> bytes:
        linear = photo.tiny if long_edge <= SIZES["thumb"] else photo.linear
        wanted = raw_colors.for_photo(profile, photo.light)
        picture = linear.finish(photo.reference, profile=wanted)
        _, _, _, images = arciva_imaging.process_photo(picture, [long_edge], turn)
        return images[0][0]

    @staticmethod
    def _read(source: Path) -> SmallPhoto:
        linear, *rest = RawDecoder().small(source, SIZES["preview"])
        return SmallPhoto(linear, linear.small(SIZES["thumb"]), *rest)

    async def _photo(self, source: Path) -> SmallPhoto:
        task = self._photos.get(source)
        if task is None:
            read = asyncio.to_thread(self._read, source)
            task = self._photos[source] = asyncio.create_task(read)
        self._photos.move_to_end(source)
        while len(self._photos) > MAX_PHOTOS:
            self._forget(next(iter(self._photos)))
        if timer := self._timers.pop(source, None):
            timer.cancel()
        self._timers[source] = asyncio.get_running_loop().call_later(
            KEEP_SECONDS, self._forget, source
        )
        try:
            # The images of all profiles wait for the same photo.
            return await asyncio.shield(task)
        except (RawPyAdapterError, OSError):
            self._forget(source)
            raise

    def _forget(self, source: Path) -> None:
        self._photos.pop(source, None)
        if timer := self._timers.pop(source, None):
            timer.cancel()
