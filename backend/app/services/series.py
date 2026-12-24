"""Measures finished photos, so that a series can be judged by more than the eye."""

from __future__ import annotations

import io
from collections.abc import Mapping
from typing import NamedTuple

import numpy as np
from PIL import Image

from .look_match import FIT_SIZE, oklab

#: From these differences on, a photo stands out beside the others.
_BRIGHTNESS_OFF = 0.35
_COLOR_OFF = 1.2
#: With less gray in a photo, its colors say little about the white balance.
_ENOUGH_GRAY = 0.05


class Measured(NamedTuple):
    #: The middle brightness in stops, 0 is white.
    stops: float
    #: The middle lightness from 0 to 100, as people see it.
    light: float
    #: Between the darkest and the brightest twentieth, from 0 to 100.
    contrast: float
    #: Percent of the photo without detail.
    black: float
    white: float
    #: The tint of what is nearly gray: above 0 is yellow or green, below blue or magenta.
    warm: float
    green: float
    #: The share of the photo that is nearly gray.
    gray: float


def measure(data: bytes) -> Measured:
    with Image.open(io.BytesIO(data)) as opened:
        image = opened.convert("RGB")
    image.thumbnail((FIT_SIZE, FIT_SIZE), Image.Resampling.BOX)
    pixels = np.asarray(image)
    light, a, b = oklab(pixels).T
    # The strongest colors belong to things, the weakest show the light.
    near = np.exp(-((np.hypot(a, b) / 0.05) ** 2)) * ((light > 0.2) & (light < 0.97))
    total = float(near.sum()) + 1e-9
    low, middle, high = np.quantile(light, (0.05, 0.5, 0.95))
    flat = pixels.reshape(-1, 3)
    return Measured(
        # Lightness is the cube root of the amount of light.
        stops=float(3 * np.log2(max(middle, 0.02))),
        light=float(middle * 100),
        contrast=float((high - low) * 100),
        black=float((flat.max(axis=1) <= 2).mean() * 100),
        white=float((flat.min(axis=1) >= 253).mean() * 100),
        warm=float(near @ b / total * 100),
        green=float(-(near @ a) / total * 100),
        gray=float(near.mean()),
    )


def _signed(value: float) -> str:
    return f"{value:+.1f}".replace("-0.0", "0.0").replace("+0.0", "0.0")


def report(files: Mapping[int | str, bytes]) -> str:
    """A line for each photo, compared with the middle of all."""
    known = {number: measure(data) for number, data in files.items()}
    stops = float(np.median([m.stops for m in known.values()]))
    trusted = [m for m in known.values() if m.gray >= _ENOUGH_GRAY]
    warm = float(np.median([m.warm for m in trusted])) if trusted else 0.0
    green = float(np.median([m.green for m in trusted])) if trusted else 0.0
    lines = [
        "Measured in the finished photos. brightness and contrast: 0 to 100. exposure off: "
        "stops from the middle of these photos. warm (+ yellow, - blue) and green (+ "
        "green, - magenta): tint of the grays, 0 is neutral.",
        "number|brightness|exposure off|contrast|% black|% white|warm|green|stands out",
    ]
    for number, m in known.items():
        off = m.stops - stops
        notes = []
        if abs(off) >= _BRIGHTNESS_OFF:
            notes.append("brighter" if off > 0 else "darker")
        if m.gray < _ENOUGH_GRAY:
            notes.append("hardly any gray, so the tint is not certain")
        else:
            if abs(m.warm - warm) >= _COLOR_OFF:
                notes.append("warmer" if m.warm > warm else "cooler")
            if abs(m.green - green) >= _COLOR_OFF:
                notes.append("greener" if m.green > green else "more magenta")
        fields = (
            number,
            round(m.light),
            _signed(off),
            round(m.contrast),
            round(m.black, 1),
            round(m.white, 1),
            _signed(m.warm),
            _signed(m.green),
            ", ".join(notes),
        )
        lines.append("|".join(map(str, fields)))
    lines.append(
        "Different scenes may differ: night, snow and fog are not wrong. Look at the "
        "picture before you even them out."
    )
    return "\n".join(lines)
