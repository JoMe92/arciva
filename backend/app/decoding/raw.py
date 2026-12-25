"""RAW photos, read by a process of its own. The same as `adapters.raw_py` otherwise."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Optional

import arciva_imaging
import numpy as np

from ..adapters import raw_colors
from ..adapters.raw_py import (
    RawPyAdapterError,
    RawPyReadResult,
    RawPyThumbnail,
    SmallRaw,
)
from . import pool


def _ask(path: Path, operation: str, **options: Any) -> tuple[dict[str, Any], bytes]:
    try:
        return pool.ask("raw", path, {"operation": operation, **options})
    except pool.DecodingError as exc:
        raise RawPyAdapterError(str(exc)) from exc


def _size(value: Any) -> tuple[int, int]:
    width, height = value
    return int(width), int(height)


def _light(info: dict[str, Any]) -> Optional[raw_colors.Light]:
    light = info.get("light")
    return raw_colors.Light(*light) if light else None


class RawDecoder:
    """All methods raise RawPyAdapterError if LibRaw cannot read the file."""

    def read(self, path: Path) -> RawPyReadResult:
        info, data = _ask(path, "read")

        def number(name: str) -> Optional[int]:
            return None if info.get(name) is None else int(info[name])

        thumbnail = None
        if data:
            kind, width, height = info["thumbnail"]
            thumbnail = RawPyThumbnail(
                format=str(kind), data=data, width=width, height=height
            )
        colors, size = info.get("color_description"), info.get("photo_size")
        return RawPyReadResult(
            width=number("width"),
            height=number("height"),
            raw_width=number("raw_width"),
            raw_height=number("raw_height"),
            flip=number("flip"),
            color_description=str(colors) if colors else None,
            thumbnail=thumbnail,
            photo_size=_size(size) if size else None,
        )

    def develop(
        self, path: Path, deep: bool = False, profile: Optional[str] = None
    ) -> bytes:
        return _ask(path, "develop", deep=deep, profile=profile)[1]

    def white_balance(
        self, path: Path
    ) -> Optional[tuple[list[float], list[list[float]]]]:
        found = _ask(path, "white_balance")[0]["balance"]
        return (found[0], found[1]) if found else None

    def small(self, path: Path, long_edge: int) -> SmallRaw:
        info, data = _ask(path, "small", long_edge=long_edge)
        width, height = _size(info["size"])
        end = int(info["pixels"])
        pixels = np.frombuffer(data[:end], np.uint16).reshape(height, width, 3)
        return SmallRaw(
            arciva_imaging.LinearPhoto.from_pixels(pixels, width, height),
            data[end:] or None,
            bool(info["colors_known"]),
            _light(info),
        )

    def chart(self, path: Path, wanted: str) -> tuple[str, Optional[raw_colors.Light]]:
        info, data = _ask(path, "chart", wanted=wanted)
        return data.decode(), _light(info)
