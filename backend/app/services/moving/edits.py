"""What the translations of edits have in common."""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any, Sequence

import numpy as np

from ... import schemas
from ..camera_profiles import PROFILES

_NEUTRAL = schemas.QuickFixAdjustments(
    exposure=schemas.ExposureSettings(),
    color=schemas.ColorSettings(),
    grain=schemas.GrainSettings(),
    vignette=schemas.VignetteSettings(),
    sharpen=schemas.SharpenSettings(),
    clarity=schemas.ClaritySettings(),
    dehaze=schemas.DehazeSettings(),
    denoise=schemas.DenoiseSettings(),
    texture=schemas.TextureSettings(),
    defringe=schemas.DefringeSettings(),
).model_dump(exclude_none=True)
#: What makes a group visible. The others only say how.
_AMOUNTS = {
    "exposure": ("exposure", "highlights", "shadows", "whites", "blacks"),
    "color": ("temperature", "tint", "saturation", "vibrance"),
    "grain": ("amount",),
    "vignette": ("amount",),
    "sharpen": ("amount",),
    "clarity": ("amount",),
    "dehaze": ("amount",),
    "denoise": ("luminance", "color"),
    "texture": ("amount",),
    "defringe": ("purple", "green"),
    "splitToning": ("shadowSat", "highlightSat"),
}
#: The ends of the sliders of Arciva, where they are not -1 and 1.
_LIMITS = {
    ("exposure", "exposure"): (-2, 2),
    ("exposure", "contrast"): (0.2, 2),
    ("sharpen", "radius"): (0.1, 3),
    ("defringe", "purple"): (0, 1),
    ("defringe", "green"): (0, 1),
    ("sharpen", "masking"): (0, 1),
    ("splitToning", "shadowHue"): (0, 360),
    ("splitToning", "highlightHue"): (0, 360),
}
#: Smaller differences cannot be seen.
_VISIBLE = 0.005


@dataclass(frozen=True)
class PhotoFacts:
    """What a translation has to know about the photo."""

    #: Before any orientation is applied.
    stored_size: tuple[int, int]
    is_raw: bool = False
    maker: str = ""
    #: XYZ of the light that the camera assumed, for a RAW photo.
    light: np.ndarray | None = None
    #: Factors for red, green and blue of the camera itself.
    balance: tuple[float, float, float] | None = None

    def profile_named(self, name: str) -> str | None:
        """The camera profile of Arciva with this name, for this camera."""

        def plain(text: str) -> str:
            return re.sub(r"[^a-z0-9]", "", text.lower())

        for profile in PROFILES.values():
            if profile.maker and profile.maker not in self.maker.lower():
                continue
            if plain(profile.name) == plain(name):
                return profile.id
        return None


def crop_to_rect(
    center: tuple[float, float],
    size: tuple[float, float],
    angle: float,
    photo: tuple[int, int],
    *,
    diagonal: bool = False,
) -> dict[str, Any] | None:
    """The crop of Arciva for a frame that was turned clockwise by some degrees.

    With ``diagonal``, the size is that of the line between two corners, measured along
    the edges of the photo, and not of the frame itself.
    """
    if min(photo) <= 0:
        return None
    turn = math.radians(angle)
    cos, sin = math.cos(turn), math.sin(turn)
    width, height = size
    if diagonal:
        width, height = width * cos + height * sin, height * cos - width * sin
    if not (abs(angle) <= 45 and width > 1 and height > 1):
        return None
    # From the center of the photo, about which Arciva turns it.
    dx, dy = center[0] - photo[0] / 2, center[1] - photo[1] / 2
    x, y = dx * cos + dy * sin, dy * cos - dx * sin
    left = 0.5 + (x - width / 2) / photo[0]
    top = 0.5 + (y - height / 2) / photo[1]
    right, bottom = left + width / photo[0], top + height / photo[1]
    left, top, right, bottom = (
        round(min(max(value, 0), 1), 5) for value in (left, top, right, bottom)
    )
    if right - left < 0.01 or bottom - top < 0.01:
        return None
    return {
        "rotation": round(angle, 3),
        "aspect_ratio": round(
            (right - left) * photo[0] / ((bottom - top) * photo[1]), 5
        ),
        "rect": {
            "x": left,
            "y": top,
            "width": round(right - left, 5),
            "height": round(bottom - top, 5),
        },
    }


def curve_through(
    points: Sequence[float],
    *,
    black: float = 0,
    white: float = 0,
    bumps: Sequence[float] = (),
) -> list[dict[str, float]]:
    """A curve from 0 to 1 through points from 0 to 255, or none if it does nothing.

    ``black`` and ``white`` lift the ends before that. ``bumps`` lift the four quarters
    of the curve.
    """
    xs = [value / 255 for value in points[::2]] or [0.0, 1.0]
    ys = [value / 255 for value in points[1::2]] or [0.0, 1.0]
    in_low, out_low = max(-black, 0), max(black, 0)
    in_high, out_high = 1 - max(white, 0), 1 - max(-white, 0)
    slope = (out_high - out_low) / (in_high - in_low)
    quarters = [0.125, 0.375, 0.625, 0.875] if any(bumps) else []

    def bump(x: float) -> float:
        if not quarters:
            return 0.0
        return float(np.interp(x, [0, *quarters, 1], [0, *bumps, 0]))

    inputs = {in_low, in_high, 0.0, 1.0}
    inputs |= {in_low + (x - out_low) / slope for x in [*xs, *quarters]}
    result = []
    for x in sorted(round(x, 4) for x in inputs):
        if not 0 <= x <= 1 or (result and x - result[-1]["x"] < 0.004):
            continue
        middle = min(max(out_low + (x - in_low) * slope, out_low), out_high)
        y = float(np.interp(middle, xs, ys)) + bump(middle)
        result.append({"x": x, "y": round(min(max(y, 0), 1), 4)})
    if all(abs(point["x"] - point["y"]) < _VISIBLE for point in result):
        return []
    return result


def tidy(adjustments: dict[str, Any]) -> dict[str, Any] | None:
    """Within the limits of Arciva, and without what changes nothing."""
    result: dict[str, Any] = {}
    for name, group in adjustments.items():
        if not group:
            continue
        if name in ("crop", "curves", "profile", "geometry"):
            result[name] = group
            continue
        if name == "blackWhite":
            result[name] = {key: _limited(name, key, group[key]) for key in group}
            continue
        if name == "colorGrading":
            if grading := _tidy_grading(group):
                result[name] = grading
            continue
        if name == "hsl":
            colors = {
                color: {key: _limited(name, key, value) for key, value in part.items()}
                for color, part in group.items()
                if any(abs(value) >= _VISIBLE for value in part.values())
            }
            if colors:
                result[name] = colors
            continue
        visible = any(abs(group.get(key, 0)) >= _VISIBLE for key in _AMOUNTS[name])
        if visible or abs(group.get("contrast", 1) - 1) >= _VISIBLE:
            result[name] = _NEUTRAL.get(name, {}) | {
                key: _limited(name, key, value) for key, value in group.items()
            }
    if not result:
        return None
    return schemas.QuickFixAdjustments.model_validate(result).model_dump(
        exclude_none=True
    )


def _tidy_grading(group: dict[str, Any]) -> dict[str, Any] | None:
    wheels: dict[str, Any] = {}
    for name in ("shadows", "midtones", "highlights", "global"):
        hue, saturation, luminance = (
            group[name][key] for key in ("hue", "saturation", "luminance")
        )
        if max(saturation, abs(luminance)) >= _VISIBLE:
            wheels[name] = {
                "hue": min(max(hue, 0), 360),
                "saturation": min(max(round(saturation, 4), 0), 1),
                "luminance": min(max(round(luminance, 4), -1), 1),
            }
    if not wheels:
        return None
    return wheels | {
        "blending": min(max(group["blending"], 0), 1),
        "balance": min(max(group["balance"], -1), 1),
    }


def _limited(group: str, key: str, value: Any) -> Any:
    if isinstance(value, str):
        return value
    low, high = _LIMITS.get((group, key), (-1, 1))
    return round(min(max(float(value), low), high), 4)
