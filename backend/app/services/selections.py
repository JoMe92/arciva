"""Masks for somebody who sees a photo but has no hand to paint: the assistant.

It says roughly where something is. The exact edge comes from the object model and from the
photo itself. All places are fractions of the upright photo before its crop.
"""

from __future__ import annotations

import asyncio
import io
import json
from collections.abc import Sequence
from pathlib import Path
from typing import NamedTuple

import arciva_imaging
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from .. import schemas
from . import object_tools
from .object_tools import Box

_ANSWER = (256, 256)
#: An object that fills less of the photo is looked at a second time, from close.
_CLOSE_UP_BELOW = 0.6
#: What is seen around an object then, as a share of its size.
_MARGIN = 0.2
#: How far refining may move an edge, as a share of the long edge.
_REACH = 0.006
#: The edge of the sky follows its color already.
_REACH_SKY = 0.003
#: A hand, or a model, is less exact than the object model.
_REACH_DRAWN = 0.015
#: The size in which the sky is looked for.
_SKY_SIDE = 160
_SKY_POINTS = 6


class NothingFound(ValueError):
    pass


class Selection(NamedTuple):
    png: bytes
    #: The share of the photo it covers.
    covered: float


def _answers(found: tuple[list[float], list[bytes]]) -> list[tuple[float, np.ndarray]]:
    scores, masks = found
    images = (np.frombuffer(mask, np.uint8).reshape(_ANSWER) for mask in masks)
    return [(score, image) for score, image in zip(scores, images) if image.max() > 127]


def _sharp(answer: np.ndarray, size: tuple[int, int]) -> np.ndarray:
    """The answer of the model in another size, with an edge and not a slope."""
    large = Image.fromarray(answer).resize(size, Image.Resampling.BICUBIC)
    values = (np.asarray(large, np.float32) - 127.5) * 4 + 127.5
    return values.clip(0, 255).round().astype(np.uint8)


def _bounds(mask: np.ndarray) -> Box | None:
    rows, columns = (np.flatnonzero((mask > 127).any(axis=axis)) for axis in (1, 0))
    if not rows.size:
        return None
    height, width = mask.shape
    return (
        columns[0] / width,
        rows[0] / height,
        (columns[-1] + 1) / width,
        (rows[-1] + 1) / height,
    )


def _around(box: Box, *others: Box) -> Box:
    boxes = (box, *others)
    x0, y0 = min(b[0] for b in boxes), min(b[1] for b in boxes)
    x1, y1 = max(b[2] for b in boxes), max(b[3] for b in boxes)
    # Both sides alike, or the model would see the object distorted.
    margin = _MARGIN * max(x1 - x0, y1 - y0) + 0.01
    return (
        max(0.0, x0 - margin),
        max(0.0, y0 - margin),
        min(1.0, x1 + margin),
        min(1.0, y1 + margin),
    )


def _inside(x: float, y: float, part: Box) -> tuple[float, float]:
    x0, y0, x1, y1 = part
    return (x - x0) / (x1 - x0), (y - y0) / (y1 - y0)


def _overlap(one: np.ndarray, other: np.ndarray) -> float:
    a, b = one > 127, other > 127
    return float((a & b).sum() / max(1, (a | b).sum()))


async def _object(
    key: str, preview: Path, wanted: schemas.ObjectSelection, size: tuple[int, int]
) -> np.ndarray:
    points = [(x, y, True) for x, y in wanted.points]
    points += [(x, y, False) for x, y in wanted.not_points]
    found = await object_tools.find_object(key, preview, points, wanted.box)
    answers = _answers(found)
    if not answers:
        raise NothingFound("There is no clear object at this place.")
    _, rough = max(answers, key=lambda answer: answer[0])
    bounds = _bounds(rough)
    if not bounds:
        raise NothingFound("There is no clear object at this place.")
    part = _around(bounds, *([wanted.box] if wanted.box else []))
    if max(part[2] - part[0], part[3] - part[1]) >= _CLOSE_UP_BELOW:
        return _sharp(rough, size)

    # The same object again, but it now fills what the model sees.
    near = [
        (*_inside(x, y, part), keep)
        for x, y, keep in points
        if part[0] <= x <= part[2] and part[1] <= y <= part[3]
    ]
    corners = wanted.box or bounds
    box = (*_inside(*corners[:2], part), *_inside(*corners[2:], part))
    closer = _answers(await object_tools.find_object(key, preview, near, box, part))
    width, height = size
    left, top = round(part[0] * width), round(part[1] * height)
    right, bottom = round(part[2] * width), round(part[3] * height)
    before = _sharp(rough, size)
    seen = before[top:bottom, left:right]
    exact = [_sharp(answer, (right - left, bottom - top)) for _, answer in closer]
    # From close, a part of the object can look like the whole.
    best = max(exact, key=lambda mask: _overlap(mask, seen), default=None)
    if best is None or _overlap(best, seen) < 0.6:
        return before
    mask = np.zeros((height, width), np.uint8)
    mask[top:bottom, left:right] = best
    return mask


def _calm_from_the_top(pixels: np.ndarray) -> np.ndarray:
    """What can be reached from the upper edge without crossing a line in the photo."""
    light = pixels.astype(np.float32).mean(axis=2)
    down = np.abs(np.diff(light, axis=0, prepend=light[:1]))
    across = np.abs(np.diff(light, axis=1, prepend=light[:, :1]))
    calm = np.maximum(down, across) < 7
    reached = np.zeros_like(calm)
    reached[0] = calm[0]
    while True:
        wider = reached.copy()
        wider[1:] |= reached[:-1]
        wider[:-1] |= reached[1:]
        wider[:, 1:] |= reached[:, :-1]
        wider[:, :-1] |= reached[:, 1:]
        wider &= calm
        if (wider == reached).all():
            return reached
        reached = wider


def _sky_points(reached: np.ndarray) -> list[tuple[float, float, bool]]:
    """Some places well inside, far from each other."""
    inner = reached.copy()
    for _ in range(2):
        shrunk = inner.copy()
        shrunk[1:] &= inner[:-1]
        shrunk[:-1] &= inner[1:]
        shrunk[:, 1:] &= inner[:, :-1]
        shrunk[:, :-1] &= inner[:, 1:]
        inner = shrunk
    rows, columns = np.nonzero(inner)
    if not rows.size:
        return []
    height, width = reached.shape
    places = np.stack([(columns + 0.5) / width, (rows + 0.5) / height], axis=1)
    chosen = [int(np.argmin(places[:, 1] + abs(places[:, 0] - 0.5)))]
    distance = np.full(len(places), np.inf)
    while len(chosen) < _SKY_POINTS:
        distance = np.minimum(
            distance, np.linalg.norm(places - places[chosen[-1]], axis=1)
        )
        if distance.max() < 0.12:
            break
        chosen.append(int(distance.argmax()))
    return [(float(places[i, 0]), float(places[i, 1]), True) for i in chosen]


def _up_to_the_edge(
    answer: np.ndarray, preview: Path, size: tuple[int, int]
) -> np.ndarray:
    """The sky without the gap the model leaves around everything that stands in it.

    Where it is not sure, the color of the sky close by decides. A gap would shine around
    a tower as soon as the sky gets darker.
    """
    # At the border of the photo the model is never sure.
    answer = np.pad(answer[3:, 3:-3], ((3, 0), (3, 3)), mode="edge")
    sharp = _sharp(answer, size).astype(np.float32)
    with Image.open(preview) as file:
        photo = file.convert("RGB")
    large = Image.fromarray(answer).resize(size, Image.Resampling.BICUBIC)
    known = Image.fromarray(np.where(np.asarray(large) > 170, 255, 0).astype(np.uint8))
    blur = ImageFilter.BoxBlur(max(size) * 0.03)
    share = np.asarray(known.filter(blur), np.float32) / 255
    only_sky = Image.composite(photo, Image.new("RGB", size), known).filter(blur)
    nearby = np.asarray(only_sky, np.float32) / np.maximum(share, 0.02)[..., None]
    different = np.abs(np.asarray(photo, np.float32) - nearby).max(axis=2)
    alike = np.clip((18 - different) / 10, 0, 1) * 255
    alike[(np.asarray(large) < 95) | (share < 0.02)] = 0
    mask = np.maximum(sharp, alike)
    # A bright cloud at the upper edge has another color, but sky below it.
    top = mask[: size[1] // 16]
    below = np.maximum.accumulate(top[::-1], axis=0)[::-1]
    unsure = np.asarray(large)[: len(top)] >= 60
    mask[: len(top)] = np.where(unsure, below, top)
    return mask.round().astype(np.uint8)


async def _sky(key: str, preview: Path, size: tuple[int, int]) -> np.ndarray:
    def reach() -> np.ndarray:
        with Image.open(preview) as file:
            small = file.convert("RGB").resize(
                (_SKY_SIDE, _SKY_SIDE), Image.Resampling.BOX
            )
        return _calm_from_the_top(np.asarray(small))

    reached = await asyncio.to_thread(reach)
    points = _sky_points(reached)
    problem = "No sky was found. Choose it as an object with points on it."
    if not points or reached.mean() < 0.01:
        raise NothingFound(problem)
    # Water and snow have the color of the sky, but begin at the lower edge.
    below = reached[-_SKY_SIDE // 20 :]
    for x in (0.15, 0.5, 0.85):
        if not below[:, round(x * _SKY_SIDE)].any():
            points.append((x, 0.97, False))
    answers = _answers(await object_tools.find_object(key, preview, points))
    rough = np.asarray(
        Image.fromarray(reached.astype(np.uint8) * 255).resize(
            _ANSWER, Image.Resampling.NEAREST
        )
    )
    # A sky begins at the upper edge, and has all of the calm places there.
    fitting = [
        (score + (answer[rough > 127] > 127).mean(), answer)
        for score, answer in answers
        if (answer[:3] > 127).mean() > 0.1
    ]
    if not fitting:
        raise NothingFound(problem)
    _, best = max(fitting, key=lambda entry: entry[0])
    return await asyncio.to_thread(_up_to_the_edge, best, preview, size)


def _drawn(
    wanted: schemas.OutlineSelection | schemas.BrushSelection, size: tuple[int, int]
) -> np.ndarray:
    width, height = size
    # Drawn twice as large, which gives a smooth edge.
    image = Image.new("L", (width * 2, height * 2))
    draw = ImageDraw.Draw(image)

    def place(x: float, y: float) -> tuple[float, float]:
        return x * width * 2, y * height * 2

    if isinstance(wanted, schemas.OutlineSelection):
        draw.polygon([place(x, y) for x, y in wanted.points], fill=255)
    else:
        for stroke in wanted.strokes:
            values = stroke.points
            line = [place(x, y) for x, y in zip(values[::2], values[1::2])]
            radius = stroke.radius * max(size) * 2
            fill = 0 if stroke.erase else 255
            if len(line) > 1:
                draw.line(line, fill=fill, width=max(1, round(radius * 2)))
            for x, y in line:
                box = (x - radius, y - radius, x + radius, y + radius)
                draw.ellipse(box, fill=fill)
    return np.asarray(image.resize(size, Image.Resampling.BOX))


async def select(key: str, preview: Path, wanted: schemas.SelectionIn) -> Selection:
    """The mask of what was asked for, as large as the preview.

    Raises NothingFound, or ModelUnavailable of ``edit_models``.
    """

    def read() -> tuple[int, int]:
        with Image.open(preview) as file:
            return file.size

    size = await asyncio.to_thread(read)
    reach = _REACH
    if isinstance(wanted, schemas.ObjectSelection):
        mask = await _object(key, preview, wanted, size)
    elif isinstance(wanted, schemas.SkySelection):
        mask = await _sky(key, preview, size)
        reach = _REACH_SKY
    else:
        mask = await asyncio.to_thread(_drawn, wanted, size)
        reach = _REACH_DRAWN

    def finish() -> Selection:
        refined = arciva_imaging.refine_mask(
            str(preview), mask.tobytes(), max(2, round(reach * max(size)))
        )
        image = Image.frombytes("L", size, refined)
        with io.BytesIO() as target:
            image.save(target, "PNG", compress_level=4)
            covered = float(np.asarray(image, np.float32).mean() / 255)
            return Selection(target.getvalue(), covered)

    selection = await asyncio.to_thread(finish)
    if selection.covered < 0.0002:
        raise NothingFound("Nothing is left of this selection.")
    return selection


# Looking


def with_grid(image: Image.Image, part: Box = (0, 0, 1, 1)) -> Image.Image:
    """Lines with the places they stand for, so that places can be read and not guessed."""
    image = image.convert("RGB")
    draw = ImageDraw.Draw(image, "RGBA")
    x0, y0, x1, y1 = part
    for start, length, side, down in (
        (x0, x1 - x0, image.width, True),
        (y0, y1 - y0, image.height, False),
    ):
        step = next(s for s in (0.01, 0.02, 0.05, 0.1) if length / s <= 10.01)
        for number in range(
            int(np.ceil(start / step)), int((start + length) / step) + 1
        ):
            at = round((number * step - start) / length * side)
            line = (at, 0, at, image.height) if down else (0, at, image.width, at)
            draw.line(line, fill=(255, 255, 255, 110))
            draw.line([value + 1 for value in line], fill=(0, 0, 0, 90))
            label = f"{number * step:.2f}".rstrip("0").rstrip(".")
            spot = (at + 3, 1) if down else (3, at + 1)
            draw.rectangle(draw.textbbox(spot, label), fill=(0, 0, 0, 170))
            draw.text(spot, label, fill="white")
    return image


def _view(
    preview: Path, mask: Sequence[schemas.MaskPart], images: Path, view: Box, side: int
) -> tuple[bytes, float]:
    parts = [part.model_dump(mode="json", by_alias=True) for part in mask]
    layer = {"layers": [{"id": "view", "mask": parts}]}
    width, height, values = arciva_imaging.layer_mask(
        str(preview), json.dumps(layer), images
    )
    covered = np.frombuffer(values, np.uint8).reshape(height, width)
    with Image.open(preview) as file:
        photo = file.convert("RGB")
    red = Image.new("RGB", photo.size, (255, 30, 30))
    strength = Image.fromarray((covered * 0.6).astype(np.uint8))
    photo.paste(red, mask=strength)
    x0, y0, x1, y1 = view
    box = (x0 * width, y0 * height, x1 * width, y1 * height)
    scale = side / max(box[2] - box[0], box[3] - box[1])
    size = (
        max(1, round((box[2] - box[0]) * scale)),
        max(1, round((box[3] - box[1]) * scale)),
    )
    shown = with_grid(photo.resize(size, Image.Resampling.LANCZOS, box=box), view)
    with io.BytesIO() as target:
        shown.save(target, "JPEG", quality=85)
        return target.getvalue(), float(covered.mean() / 255)


async def show(
    preview: Path, wanted: schemas.MaskViewIn, images: Path
) -> tuple[bytes, float]:
    """The photo with the mask in red and a grid, and the share the mask covers.

    Raises ValueError if the mask cannot be shown.
    """
    return await asyncio.to_thread(
        _view, preview, wanted.mask, images, wanted.part, wanted.size
    )
