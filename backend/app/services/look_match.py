"""Gives a photo the look of another picture, with the adjustments of Chroma Lab.

A look is measured: how bright the darkest to the brightest parts are, which tint shadows,
middle tones and highlights have, and how strong, bright and shifted single colors are.
Then the photo is developed again and again, on a small version of it, until its own
measurements come as close as the adjustments allow. So the values suit the photo, instead
of being copied from a photo that was taken in another light.

What the pictures show is not compared. A judgement by eye is still needed afterwards.
"""

from __future__ import annotations

import io
import json
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any

import arciva_imaging
import numpy as np
from PIL import Image

Adjustments = dict[str, Any]

#: Large enough for tones and colors, small enough for hundreds of attempts in a second.
FIT_SIZE = 120
_ROUNDS = 9

_STEPS = (0.01, 0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95, 0.99)
_CHROMA_STEPS = (0.5, 0.8, 0.95)
#: The ranges of the HSL adjustment with their hue in Oklab, in degrees.
FAMILIES = {
    "red": 29,
    "orange": 57,
    "yellow": 110,
    "green": 142,
    "aqua": 195,
    "blue": 264,
    "purple": 294,
    "magenta": 328,
}
_BANDS = ("shadows", "middle tones", "highlights")
#: Colors with a smaller share of the photo do not count.
_MIN_SHARE = 0.025

_LINEAR = np.arange(256) / 255
_LINEAR = np.where(
    _LINEAR <= 0.04045, _LINEAR / 12.92, ((_LINEAR + 0.055) / 1.055) ** 2.4
).astype(np.float32)
_TO_LMS = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ],
    dtype=np.float32,
)
_TO_LAB = np.array(
    [
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ],
    dtype=np.float32,
)


def oklab(pixels: np.ndarray) -> np.ndarray:
    """Lightness from 0 to 1 and two color axes, close to how people see differences."""
    linear = _LINEAR[pixels.reshape(-1, 3)]
    return np.cbrt(linear @ _TO_LMS.T) @ _TO_LAB.T


@dataclass
class Look:
    """What makes the look of one or several pictures."""

    #: Lightness of the darkest hundredth up to the brightest one, see _STEPS.
    tones: np.ndarray
    #: How colorful the picture is: the middle, the stronger and the strongest colors.
    chroma: np.ndarray
    #: The tint of near-gray parts in shadows, middle tones and highlights (a, b).
    tints: np.ndarray
    #: How far each of these can be trusted, by how much gray there is.
    tint_trust: np.ndarray
    #: For each of FAMILIES: share of the picture, chroma, lightness, hue in degrees.
    families: np.ndarray
    monochrome: bool = False
    #: Noise in steps of 255, seen in a picture of `width` pixels.
    grain: float = 0.0
    width: int = 0
    #: The share of the picture without detail in the highlights.
    burnt: float = 0.0
    #: How much darker the corners are than the center, in lightness.
    corners: float = 0.0
    #: Fixed adjustments of a style, such as grain.
    extras: Adjustments = field(default_factory=dict)
    #: Changes the strength of single colors compared to the photo, for a style.
    families_by: dict[str, float] = field(default_factory=dict)
    #: Described in numbers by somebody, and not measured in a picture.
    style: bool = False


def _hue_distance(hue: np.ndarray, center: float) -> np.ndarray:
    return (hue - center + 180) % 360 - 180


def measure_pixels(pixels: np.ndarray) -> Look:
    lab = oklab(pixels)
    light, a, b = lab.T
    chroma = np.hypot(a, b)
    hue = np.degrees(np.arctan2(b, a)) % 360

    # Bands overlap softly, so a small change never makes a jump.
    dark = np.clip((0.55 - light) / 0.25, 0, 1)
    bright = np.clip((light - 0.6) / 0.2, 0, 1)
    gray = np.exp(-((chroma / 0.05) ** 2))
    tints, trust = np.zeros((3, 2)), np.zeros(3)
    for band, inside in enumerate((dark, (1 - dark) * (1 - bright), bright)):
        weight = inside * gray + 1e-9
        tints[band] = (weight @ a, weight @ b) / weight.sum()
        trust[band] = min(1, weight.mean() / 0.08)

    families = np.zeros((len(FAMILIES), 4))
    colored = np.clip((chroma - 0.02) / 0.03, 0, 1)
    for row, center in enumerate(FAMILIES.values()):
        away = _hue_distance(hue, center)
        weight = np.clip(1 - np.abs(away) / 32, 0, 1) * colored
        total = weight.sum() + 1e-9
        families[row] = (
            weight.mean(),
            weight @ chroma / total,
            weight @ light / total,
            weight @ away / total,
        )
    return Look(
        tones=np.quantile(light, _STEPS),
        chroma=np.quantile(chroma, _CHROMA_STEPS),
        tints=tints,
        tint_trust=trust,
        families=families,
        monochrome=_is_monochrome(light, a, b),
    )


def _is_monochrome(light: np.ndarray, a: np.ndarray, b: np.ndarray) -> bool:
    """Black and white, also if toned: then the tint only depends on the brightness."""
    bins = np.minimum((light * 12).astype(int), 11)
    count = np.maximum(np.bincount(bins, minlength=12), 1)
    off = [values - (np.bincount(bins, values, 12) / count)[bins] for values in (a, b)]
    return float(np.quantile(np.hypot(*off), 0.95)) < 0.012


def _without_frame(image: Image.Image) -> Image.Image:
    """Without a plain border, as pictures from books and screenshots have it."""
    pixels = np.asarray(image.convert("RGB"), dtype=np.int16)
    height, width = pixels.shape[:2]
    corner = pixels[0, 0]

    def plain(lines: np.ndarray, limit: int) -> int:
        """How many lines from the edge have the color of the corner."""
        off = np.abs(lines - corner).max(axis=2)
        inside = np.quantile(off, 0.98, axis=1) > 14
        first = int(np.argmax(inside)) if inside.any() else 0
        return first if first <= limit else 0

    top = plain(pixels, height // 3)
    bottom = plain(pixels[::-1], height // 3)
    across = pixels.transpose(1, 0, 2)
    left = plain(across, width // 3)
    right = plain(across[::-1], width // 3)
    # A bright sky or a dark floor is no frame. That has at least three sides.
    if sum(side > 0 for side in (top, bottom, left, right)) < 3:
        return image
    # The edge itself is often blurred.
    more = max(2, min(width, height) // 200)
    box = (left + more, top + more, width - right - more, height - bottom - more)
    return image.crop(box)


def _grain(gray: np.ndarray) -> float:
    """Noise in the calmest parts of the picture that are neither black nor white."""
    gray = gray.astype(np.float32)
    rough = (
        gray[:-2, :-2]
        + gray[:-2, 2:]
        + gray[2:, :-2]
        + gray[2:, 2:]
        - 2 * (gray[:-2, 1:-1] + gray[2:, 1:-1] + gray[1:-1, :-2] + gray[1:-1, 2:])
        + 4 * gray[1:-1, 1:-1]
    )
    size = 16
    rows, columns = (side // size for side in rough.shape)
    if rows * columns < 16:
        return 0.0

    def blocks(values: np.ndarray) -> np.ndarray:
        cut = values[: rows * size, : columns * size]
        return cut.reshape(rows, size, columns, size).mean(axis=(1, 3))

    noise = blocks(np.abs(rough)) * np.sqrt(np.pi / 2) / 6
    level = blocks(gray[1:-1, 1:-1])
    usable = noise[(level > 40) & (level < 215)]
    return float(np.quantile(usable, 0.2)) if usable.size > 15 else 0.0


def measure(data: bytes) -> Look:
    """The look of a picture file."""
    with Image.open(io.BytesIO(data)) as opened:
        image = _without_frame(opened.convert("RGB"))
    gray = np.asarray(image.convert("L"))
    small = image.copy()
    small.thumbnail((FIT_SIZE, FIT_SIZE), Image.Resampling.BOX)
    pixels = np.asarray(small)
    look = measure_pixels(pixels)
    look.grain, look.width, look.burnt = _grain(gray), image.width, _burnt(pixels)
    light = oklab(pixels)[:, 0].reshape(pixels.shape[:2])
    high, wide = (max(1, side // 6) for side in light.shape)
    corners = (
        light[:high, :wide],
        light[:high, -wide:],
        light[-high:, :wide],
        light[-high:, -wide:],
    )
    middle = light[2 * high : -2 * high or None, 2 * wide : -2 * wide or None]
    # The brightest corner: content makes one corner dark, a vignette all of them.
    look.corners = max(
        0.0, float(np.mean(middle)) - max(float(c.mean()) for c in corners)
    )
    return look


def average(looks: Sequence[Look]) -> Look:
    """What several pictures have in common."""
    if len(looks) == 1:
        return looks[0]
    shares = np.array([look.families[:, 0] for look in looks])
    families = np.array([look.families for look in looks])
    weights = shares / np.maximum(shares.sum(axis=0), 1e-9)
    trust = np.array([look.tint_trust for look in looks])
    tints = np.array([look.tints for look in looks])
    known = trust / np.maximum(trust.sum(axis=0), 1e-9)
    merged = (families * weights[:, :, None]).sum(axis=0)
    merged[:, 0] = shares.mean(axis=0)
    return Look(
        tones=np.mean([look.tones for look in looks], axis=0),
        chroma=np.mean([look.chroma for look in looks], axis=0),
        tints=(tints * known[:, :, None]).sum(axis=0),
        tint_trust=trust.mean(axis=0),
        families=merged,
        monochrome=sum(look.monochrome for look in looks) * 2 > len(looks),
        grain=float(np.median([look.grain for look in looks])),
        burnt=float(np.mean([look.burnt for look in looks])),
        width=int(np.median([look.width for look in looks])),
        corners=min(look.corners for look in looks),
    )


# Developing


class _Photo:
    """A small version that can be developed with any adjustments."""

    def __init__(self, data: bytes) -> None:
        with Image.open(io.BytesIO(data)) as opened:
            image = opened.convert("RGB")
        image.thumbnail((FIT_SIZE, FIT_SIZE), Image.Resampling.BOX)
        self._width = image.width
        target = io.BytesIO()
        image.save(target, "PNG", compress_level=1)
        self._source = target.getvalue()

    def develop(self, adjustments: Adjustments | None) -> np.ndarray:
        photo = arciva_imaging.FinishedPhoto(
            self._source, json.dumps(adjustments) if adjustments else None, 0
        )
        with Image.open(io.BytesIO(photo.region((0, 0, 1, 1), self._width))) as image:
            return np.asarray(image.convert("RGB"))


@dataclass(frozen=True)
class _Knob:
    """One value the search may change. `scale` is what counts as a large change."""

    path: tuple[str | int, ...]
    low: float
    high: float
    scale: float
    start: float = 0.0


_CURVE_X = (0.0, 0.25, 0.5, 0.75, 1.0)


def _knobs(photo: Look, target: Look) -> list[_Knob]:
    knobs = [
        _Knob(("exposure", "exposure"), -1.5, 1.5, 0.5),
        _Knob(("color", "temperature"), -0.6, 0.6, 0.3),
        _Knob(("color", "tint"), -0.5, 0.5, 0.3),
    ]
    for place, x in enumerate(_CURVE_X):
        low, high = (0.0, 0.25) if place == 0 else (x - 0.22, min(1.0, x + 0.22))
        knobs.append(_Knob(("curves", "master", place), low, high, 0.12, x))
    if target.monochrome:
        # Temperature and tint work like a color filter in front of the film then.
        for part in ("shadow", "highlight"):
            knobs.append(_Knob(("splitToning", f"{part}Sat"), 0.0, 0.5, 0.3, 0.05))
        return knobs
    knobs += [
        _Knob(("color", "saturation"), -0.7, 0.3, 0.35),
        _Knob(("color", "vibrance"), -0.5, 0.25, 0.35),
    ]
    for color in ("red", "blue"):
        for place, x in enumerate(_CURVE_X):
            low, high = max(0.0, x - 0.06), min(1.0, x + 0.06)
            knobs.append(_Knob(("curves", color, place), low, high, 0.05, x))
    for row, family in enumerate(FAMILIES):
        if photo.families[row, 0] < _MIN_SHARE:
            continue
        # A stronger single color would also color what is almost gray.
        up = 0.08 if target.style else 0.0
        knobs.append(_Knob(("hsl", family, "saturation"), -0.4, up, 0.2))
        if target.families[row, 0] >= _MIN_SHARE:
            hue = 0.2 if family in ("red", "orange") else 0.4
            knobs.append(_Knob(("hsl", family, "hue"), -hue, hue, 0.4))
            knobs.append(_Knob(("hsl", family, "luminance"), -0.06, 0.06, 0.06))
    return knobs


def _adjustments(
    knobs: list[_Knob], values: np.ndarray, fixed: Adjustments
) -> Adjustments:
    result: Adjustments = {name: dict(group) for name, group in fixed.items()}
    curves: dict[str, list[float]] = {}
    for knob, value in zip(knobs, values.tolist()):
        if knob.path[0] == "curves":
            curves.setdefault(str(knob.path[1]), []).append(value)
            continue
        *groups, name = knob.path
        place = result
        for group in groups:
            place = place.setdefault(group, {})
        if knob.path[0] == "hsl" and not place:
            place |= {"hue": 0.0, "saturation": 0.0, "luminance": 0.0}
        place[name] = round(value, 3)
    for color, heights in curves.items():
        # A curve that falls would turn light and dark around.
        rising = np.maximum.accumulate(heights).tolist()
        points = [
            {"x": x, "y": round(y, 3)} for x, y in zip(_CURVE_X, rising, strict=True)
        ]
        result.setdefault("curves", {"intensity": 1})[color] = {"points": points}
    return result


def _burnt(pixels: np.ndarray) -> float:
    return float((pixels.max(axis=2) >= 253).mean())


def _roughness(knobs: list[_Knob], values: np.ndarray) -> np.ndarray:
    """Curves with steep and flat parts turn a clear sky into rings."""
    curves: dict[str | int, list[float]] = {}
    for knob, value in zip(knobs, values.tolist()):
        if knob.path[0] == "curves":
            curves.setdefault(knob.path[1], []).append(value)
    rough = []
    for color, heights in curves.items():
        slopes = np.diff(heights) / np.diff(_CURVE_X)
        if color == "master":
            rough += [
                0.12 * np.maximum(0, slopes - 1.7),
                0.12 * np.maximum(0, 0.5 - slopes),
                0.045 * np.diff(slopes),
            ]
        else:
            rough.append(0.09 * (slopes - 1))
    return np.concatenate(rough) if rough else np.zeros(0)


def _features(look: Look) -> np.ndarray:
    return np.concatenate(
        [
            look.tones,
            look.tints.ravel(),
            look.chroma,
            look.families[:, 1],
            look.families[:, 2],
            np.radians(look.families[:, 3]),
        ]
    )


#: Where the groups of _features are.
_TONES = slice(0, 9)
_TINTS = slice(9, 15)
_CHROMA = slice(15, 18)
_COLORS = slice(18, 42)


def _goal(photo: Look, look: Look, tone: float, color: float) -> tuple[np.ndarray, ...]:
    """The measurements to reach, and how much each of them matters."""
    own, wanted = _features(photo), _features(look)
    weights = np.zeros_like(own)
    weights[_TONES] = (1.3, 1.2, 1, 0.8, 0.8, 0.8, 1, 1.2, 1.3)
    trust = np.sqrt(np.minimum(photo.tint_trust, look.tint_trust))
    # A cast on gray must never be the way to more color.
    weights[_TINTS] = np.repeat(trust, 2) * 15
    weights[_CHROMA] = (3, 3, 2.5)
    # Colors that are hardly there only turn into blotches when they are forced.
    wanted[_CHROMA] = np.minimum(wanted[_CHROMA], own[_CHROMA] * 1.6 + 0.005)
    weights[_CHROMA] *= np.where(wanted[_CHROMA] > own[_CHROMA], 0.5, 1)
    count = len(FAMILIES)
    for row, name in enumerate(FAMILIES):
        chroma, light, hue = (18 + row + part * count for part in range(3))
        if photo.families[row, 0] < _MIN_SHARE:
            continue
        if by := look.families_by.get(name):
            wanted[chroma] = own[chroma] * by
            weights[chroma] = 2.5
        elif look.families[row, 0] >= _MIN_SHARE:
            both = min(photo.families[row, 0], look.families[row, 0])
            weight = min(1.0, np.sqrt(both / 0.15))
            weights[chroma], weights[light], weights[hue] = (
                2.5 * weight,
                0.35 * weight,
                0.25 * weight,
            )
        else:
            # Not in the example. Then it should at least not stand out.
            wanted[chroma] = min(own[chroma], look.chroma[2 if look.style else 1])
            weights[chroma] = 0.8
    if look.monochrome:
        weights[_CHROMA] = 0
        weights[_COLORS] = 0
        weights[_TINTS] = 5
    strength = np.full_like(own, color)
    strength[_TONES] = tone
    # Tones and tints of a photo without color are not on the way to the ones wanted.
    if look.monochrome:
        strength[_TINTS] = 1
    return own + strength * (wanted - own), weights


@dataclass
class Match:
    adjustments: Adjustments
    #: How far tones and colors were from the example, and how far they are now.
    before: tuple[float, float]
    after: tuple[float, float]
    look: Look


def distance(photo: Look, look: Look) -> tuple[float, float]:
    """How different tones and colors are: 0 is the same, 10 is clearly different."""
    goal, weights = _goal(photo, look, 1, 1)
    off = (_features(photo) - goal) * weights
    tones = float(np.sqrt(np.mean(off[_TONES] ** 2)))
    count = max(1, np.count_nonzero(weights[9:]))
    colors = float(np.sqrt(np.sum(off[9:] ** 2) / count))
    if look.monochrome and not photo.monochrome:
        colors = max(colors, 0.1)
    return round(tones * 100, 1), round(colors * 100, 1)


def match(
    photo: bytes, look: Look, tone: float = 1, color: float = 1, width: int = 0
) -> Match:
    """Finds the adjustments that bring a photo as close as possible to a look.

    photo: without adjustments, only with its crop. tone and color: 0 leaves them, 1 goes
    all the way. width: of the original photo in pixels, for grain that can be seen.
    """
    small = _Photo(photo)
    pixels = small.develop(None)
    own, allowed = measure_pixels(pixels), max(_burnt(pixels), look.burnt)
    goal, weights = _goal(own, look, tone, color)
    knobs = _knobs(own, look)
    fixed: Adjustments = {}
    if look.monochrome:
        fixed["color"] = {"saturation": -1.0}
        hues = [_hue_of(tint) for tint in (look.tints[0], look.tints[2])]
        fixed["splitToning"] = {
            "shadowHue": hues[0],
            "highlightHue": hues[1],
            "balance": 0.0,
        }
        if np.abs(look.tints).max() < 0.004:
            knobs = [knob for knob in knobs if knob.path[0] != "splitToning"]
            del fixed["splitToning"]
    if not tone:
        knobs = [k for k in knobs if k.path[0] != "exposure" and "master" not in k.path]
    if not color and not look.monochrome:
        knobs = [k for k in knobs if k.path[0] == "exposure" or "master" in k.path]
    low = np.array([knob.low for knob in knobs])
    high = np.array([knob.high for knob in knobs])
    scale = np.array([knob.scale for knob in knobs])
    neutral = np.array([knob.start for knob in knobs])

    def attempt(values: np.ndarray) -> np.ndarray:
        """What is still off. Large changes count as well, so that none is made in vain."""
        developed = small.develop(_adjustments(knobs, values, fixed))
        off = (_features(measure_pixels(developed)) - goal) * weights
        burnt = max(0.0, _burnt(developed) - allowed)
        return np.concatenate(
            [
                off,
                0.035 * (values - neutral) / scale,
                [burnt],
                _roughness(knobs, values),
            ]
        )

    values = np.clip(neutral, low, high)
    off = attempt(values)
    damping = 0.05
    for _ in range(_ROUNDS):
        slopes = np.empty((off.size, values.size))
        for place, knob in enumerate(knobs):
            # Eight bits need a step that can be seen.
            step = 0.12 * knob.scale
            if values[place] + step > knob.high:
                step = -step
            tried = values.copy()
            tried[place] += step
            slopes[:, place] = (attempt(tried) - off) / step
        # In units of what counts as a large change, all values can be compared.
        slopes *= scale
        square = slopes.T @ slopes
        better = False
        for _ in range(4):
            move = np.linalg.solve(
                square + damping * np.eye(len(knobs)), -slopes.T @ off
            )
            tried = np.clip(values + np.clip(move, -1, 1) * scale, low, high)
            tried_off = attempt(tried)
            if tried_off @ tried_off < off @ off:
                gain = 1 - (tried_off @ tried_off) / max(off @ off, 1e-12)
                values, off = tried, tried_off
                damping = max(damping / 3, 1e-4)
                better = gain > 0.01
                break
            damping *= 4
        if not better:
            break
    adjustments = _tidy(_adjustments(knobs, values, fixed))
    result = measure_pixels(small.develop(adjustments))
    if grain := _grain_like(look, width):
        adjustments["grain"] = grain
    for name, group in look.extras.items():
        adjustments[name] = {**adjustments.get(name, {}), **group}
    return Match(adjustments, distance(own, look), distance(result, look), result)


def _hue_of(tint: np.ndarray) -> float:
    """The hue of a tint in the form split toning expects."""
    a, b = tint / max(np.hypot(*tint), 1e-6) * 0.08
    lms = np.linalg.inv(_TO_LAB) @ np.array([0.65, a, b])
    red, green, blue = np.clip(np.linalg.inv(_TO_LMS) @ lms**3, 0, 1) ** (1 / 2.2)
    top, bottom = max(red, green, blue), min(red, green, blue)
    if top == bottom:
        return 0.0
    if top == red:
        sixth = (green - blue) / (top - bottom) % 6
    elif top == green:
        sixth = (blue - red) / (top - bottom) + 2
    else:
        sixth = (red - green) / (top - bottom) + 4
    return round(float(sixth * 60), 0)


def _grain_like(look: Look, width: int) -> Adjustments | None:
    """Grain that looks as strong when both pictures have the same size on the screen."""
    if look.grain < 3 or not width or not look.width:
        return None
    # The grain of Chroma Lab has at most four pixels. Seen smaller, it averages out.
    seen = min(1.0, 4 * look.width / width)
    amount = look.grain * 255 / 255 / 25 / seen
    return {"amount": round(min(0.6, amount), 2), "size": "coarse"}


def _tidy(adjustments: Adjustments) -> Adjustments:
    """Without values that do nothing anybody could see."""
    curves = adjustments.get("curves", {})
    for color in ("master", "red", "blue"):
        points = curves.get(color, {}).get("points", [])
        if all(abs(point["x"] - point["y"]) < 0.006 for point in points):
            curves.pop(color, None)
    for family, values in list(adjustments.get("hsl", {}).items()):
        if all(abs(value) < 0.015 for value in values.values()):
            del adjustments["hsl"][family]
    if set(curves) <= {"intensity"}:
        adjustments.pop("curves", None)
    if not adjustments.get("hsl", True):
        del adjustments["hsl"]
    return adjustments


# In words


def _tint_words(a: float, b: float) -> str:
    strength = float(np.hypot(a, b))
    if strength < 0.006:
        return "neutral"
    names = ("reddish", "orange", "yellow", "green", "cyan", "blue", "violet", "pink")
    angle = np.degrees(np.arctan2(b, a)) % 360
    centers = np.array([25, 60, 100, 145, 200, 255, 300, 345])
    name = names[int(np.argmin(np.abs(_hue_distance(centers, angle))))]
    return f"{'slightly' if strength < 0.015 else 'clearly'} {name}"


def describe(look: Look) -> str:
    """The measurements for somebody who has to judge them, 0 black to 100 white."""
    tones = [round(float(value) * 100) for value in look.tones]
    parts = [
        f"tones: black {tones[0]}, dark {tones[2]}, middle {tones[4]}, "
        f"light {tones[6]}, white {tones[8]}"
    ]
    tints = [
        f"{band} {_tint_words(*tint)}"
        for band, tint, trust in zip(_BANDS, look.tints, look.tint_trust)
        if trust > 0.15
    ]
    if look.monochrome:
        parts.append("black and white")
    else:
        middle, _, strong = (round(float(value) * 100) for value in look.chroma)
        parts.append(f"colorfulness: usual {middle}, strongest {strong}")
        order = np.argsort(-look.families[:, 0])
        names = list(FAMILIES)
        shown = [
            f"{names[row]} {look.families[row, 0]:.0%} of the picture, "
            f"strength {look.families[row, 1] * 100:.0f}"
            for row in order[:4]
            if look.families[row, 0] >= _MIN_SHARE
        ]
        parts += [f"colors: {', '.join(shown)}"] if shown else []
    parts += [f"tint: {', '.join(tints)}"] if tints else []
    if look.grain >= 3:
        parts.append(f"grain or noise {look.grain:.0f} of 255")
    if look.corners > 0.08:
        parts.append(
            f"corners {look.corners * 100:.0f} darker than the center, by a vignette "
            "or by what is shown"
        )
    return "; ".join(parts)
