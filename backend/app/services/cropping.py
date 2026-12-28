"""Frames for photos that are turned by some degrees.

Without a frame, a turned photo has empty corners, which are black in an export. The
interface always saves a frame, see ``fitFrame`` in ``cropUtils.ts``. This is the same
calculation for turns that do not come from there.
"""

from __future__ import annotations

import math
from typing import Any

from .. import schemas

#: Frames are rounded when they are saved, which must not make them shrink again.
_ROUNDING = 5e-5


def _extent(
    x: float, y: float, width: float, height: float, angle: float, shape: float
) -> float:
    """How much of the photo the frame needs. Above 1 it leaves the photo.

    ``x`` and ``y`` are its center, from that of the photo.
    """
    turn = math.radians(angle)
    sin, cos = math.sin(turn), math.cos(turn)
    x, half_width, half_height = x * shape, width * shape / 2, height / 2
    return max(
        (abs(x) + half_width) / (shape / 2),
        (abs(y) + half_height) / 0.5,
        (abs(x * cos + y * sin) + half_width * abs(cos) + half_height * abs(sin))
        / (shape / 2),
        (abs(y * cos - x * sin) + half_width * abs(sin) + half_height * abs(cos)) / 0.5,
    )


def without_empty_corners(crop: dict[str, Any], size: tuple[int, int]) -> dict:
    """The crop with a frame that has only parts of the photo.

    A frame that is given shrinks towards the center of the photo if it has to.
    """
    known = schemas.CropSettings.model_validate(crop)
    if not known.rotation:
        return crop
    shape = size[0] / size[1]
    if rect := known.rect:
        width, height = rect.width, rect.height
        x, y = rect.x + width / 2 - 0.5, rect.y + height / 2 - 0.5
    else:
        ratio = known.aspect_ratio or 0
        ratio = ratio if ratio > 0 else shape
        x, y, width, height = 0, 0, min(1, ratio / shape), min(1, shape / ratio)
    # The renderer counts against the clock.
    needed = _extent(x, y, width, height, -known.rotation, shape)
    if rect and needed <= 1 + _ROUNDING:
        return crop
    x, y, width, height = (value / max(1, needed) for value in (x, y, width, height))
    frame = {
        "x": 0.5 + x - width / 2,
        "y": 0.5 + y - height / 2,
        "width": width,
        "height": height,
    }
    rounded = {name: round(min(1, max(0, v)), 5) for name, v in frame.items()}
    return {**crop, "rect": rounded}
