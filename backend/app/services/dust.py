"""Finding the dust on the sensor of a camera, and what to cover it with.

The model is our own and small enough to come with Arciva. It learned from photos to
which the shadows of dust were added, see tools/dust_model. Each spot becomes a repair
like those that a user paints, so that it can be moved, changed and deleted.
"""

from __future__ import annotations

import asyncio
import math
import os
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from typing import Any, NamedTuple

import numpy as np
from PIL import Image

MODEL = Path(__file__).resolve().parents[1] / "data" / "dust.onnx"
#: The long edge in which the model knows the sizes of dust.
LONG_EDGE = 3072
#: As many repairs as a photo can have.
MAX_SPOTS = 500
#: Less certain ones are not offered at all.
LEAST_CONFIDENCE = 0.25

#: Side of the parts the model sees at once. The whole photo needs too much memory.
_TILE = 1024
#: What it sees around a part, but does not answer for.
_MARGIN = 96
#: The sides of what the model sees are multiples of this.
_GRID = 32
#: The answer has half the size of the photo.
_SCALE = 2
#: Spots end where the model is less certain than this.
_EDGE = 0.25
#: How much larger than its core a repair is, as the shadow of dust fades slowly.
_GROW, _GROW_BY = 1.3, 2.5
#: What is longer than this many times its width is a fibre and not a spot.
_FIBRE = 2.5

#: Into how many directions one looks from a spot.
_SIDES = 8
#: What a spot loses that is not darker than its surroundings.
_NO_SHADOW = 0.35
#: A shadow that is so faint, of 255, is dust if the model is that certain.
_FAINT, _CERTAIN = 3.0, 0.75
#: From here on, the model is right even where the surroundings cannot be judged.
_SURE = 0.9

# One photo at a time, as each takes several cores.
_worker = ThreadPoolExecutor(max_workers=1, thread_name_prefix="dust")


class Spot(NamedTuple):
    """Lengths are pixels of the image that was searched."""

    #: One point, or several along a fibre.
    points: list[tuple[float, float]]
    radius: float
    confidence: float


class Repair(NamedTuple):
    """Lengths are fractions, as in the repairs of a photo."""

    points: list[float]
    radius: float
    offset: tuple[float, float]
    confidence: float


def _session() -> Any:
    # Takes a while to load, and most processes never need it.
    import onnxruntime

    options = onnxruntime.SessionOptions()
    # Leaves room for requests and photos.
    options.intra_op_num_threads = max(1, (os.cpu_count() or 2) // 2)
    options.enable_cpu_mem_arena = False
    return onnxruntime.InferenceSession(
        str(MODEL), options, providers=["CPUExecutionProvider"]
    )


def _certainty(pixels: np.ndarray) -> np.ndarray:
    """How certain it is that there is dust, for each square of 2 x 2 pixels."""
    session = _session()
    height, width = pixels.shape[:2]
    answer = np.zeros((-(-height // _SCALE), -(-width // _SCALE)), np.float32)
    for top in range(0, height, _TILE):
        for left in range(0, width, _TILE):
            y0, x0 = max(0, top - _MARGIN), max(0, left - _MARGIN)
            y1 = min(height, top + _TILE + _MARGIN)
            x1 = min(width, left + _TILE + _MARGIN)
            part = pixels[y0:y1, x0:x1]
            missing = [(0, -side % _GRID) for side in part.shape[:2]]
            part = np.pad(part, (*missing, (0, 0)), "edge")
            batch = part.transpose(2, 0, 1)[None].astype(np.float32) / 255
            found = session.run(None, {"image": batch})[0][0, 0]
            inside = answer[
                top // _SCALE : (top + _TILE) // _SCALE,
                left // _SCALE : (left + _TILE) // _SCALE,
            ]
            y, x = (top - y0) // _SCALE, (left - x0) // _SCALE
            inside[:] = found[y : y + inside.shape[0], x : x + inside.shape[1]]
    return answer


def _groups(marked: np.ndarray) -> list[np.ndarray]:
    """The rows and columns of the pixels that touch each other."""
    left = set(zip(*(axis.tolist() for axis in np.nonzero(marked))))
    groups = []
    while left:
        waiting = [left.pop()]
        group = []
        while waiting:
            y, x = waiting.pop()
            group.append((y, x))
            for near in ((y + dy, x + dx) for dy in (-1, 0, 1) for dx in (-1, 0, 1)):
                if near in left:
                    left.remove(near)
                    waiting.append(near)
        groups.append(np.array(group))
    return groups


def _outline(group: np.ndarray) -> tuple[list[tuple[float, float]], float]:
    """A dot or a line that covers a group, as points and radius."""
    places = (group[:, ::-1] + 0.5) * _SCALE
    middle = (places.min(0) + places.max(0)) / 2
    away = places - middle
    reach = float(np.hypot(*away.T).max()) + _SCALE / 2
    if len(group) >= 6:
        # The direction in which the group is longest.
        along = np.linalg.eigh(np.cov(away.T))[1][:, 1]
        position = away @ along
        across = away @ np.array([-along[1], along[0]])
        count = max(2, min(8, round(float(np.ptp(position)) / 12)))
        edges = np.linspace(position.min(), position.max() + 1e-6, count + 1)
        steps = np.digitize(position, edges) - 1
        parts = [steps == step for step in range(count) if (steps == step).any()]
        radius = max(float(np.ptp(across[part])) for part in parts) / 2 + _SCALE / 2
        if reach > _FIBRE * radius:
            line = [places[part].mean(0) for part in parts]
            return [(float(x), float(y)) for x, y in line], radius
    return [(float(middle[0]), float(middle[1]))], reach


def _spots(certainty: np.ndarray) -> list[Spot]:
    spots = []
    for group in _groups(certainty > _EDGE):
        confidence = float(certainty[group[:, 0], group[:, 1]].max())
        if confidence < LEAST_CONFIDENCE:
            continue
        points, radius = _outline(group)
        spots.append(Spot(points, radius * _GROW + _GROW_BY, confidence))
    return sorted(spots, key=lambda spot: -spot.confidence)[:MAX_SPOTS]


def _distance(spot: Spot, xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
    """From each pixel to the line through the points of a spot."""
    ends = list(zip(spot.points, spot.points[1:])) or [(spot.points[0],) * 2]
    nearest = np.full(np.broadcast(xs, ys).shape, np.inf, np.float32)
    for (x0, y0), (x1, y1) in ends:
        dx, dy = x1 - x0, y1 - y0
        length = dx * dx + dy * dy
        at = ((xs - x0) * dx + (ys - y0) * dy) / length if length else 0.0
        at = np.clip(at, 0, 1)
        nearest = np.minimum(nearest, np.hypot(xs - x0 - at * dx, ys - y0 - at * dy))
    return nearest


def _window(spot: Spot, margin: float, size: tuple[int, int]) -> tuple[int, ...]:
    """Left, top, right and bottom of a spot and what is around it."""
    xs, ys = zip(*spot.points)
    reach = spot.radius + margin
    return (
        max(0, math.floor(min(xs) - reach)),
        max(0, math.floor(min(ys) - reach)),
        min(size[0], math.ceil(max(xs) + reach) + 1),
        min(size[1], math.ceil(max(ys) + reach) + 1),
    )


def _covered(spots: list[Spot], size: tuple[int, int]) -> np.ndarray:
    covered = np.zeros((size[1], size[0]), bool)
    for spot in spots:
        x0, y0, x1, y1 = _window(spot, 1, size)
        ys, xs = np.mgrid[y0:y1, x0:x1] + 0.5
        covered[y0:y1, x0:x1] |= _distance(spot, xs, ys) <= spot.radius
    return covered


def _surroundings(angles: np.ndarray, means: np.ndarray) -> tuple[float, float]:
    """How bright a spot would be without dust, and how much its sides differ.

    An even slope, as in the sky, does not count as a difference.
    """
    slope = np.stack([np.ones_like(angles), np.cos(angles), np.sin(angles)], 1)
    weights = np.ones(len(means))
    level, left = float(means.mean()), means
    for _ in range(8):
        found = np.linalg.lstsq(slope * weights[:, None], means * weights, rcond=None)
        level = float(found[0][0])
        left = np.abs(means - slope @ found[0])
        # Sides with something else on them, such as a roof, count less.
        weights = 1 / np.sqrt(np.maximum(left, 0.3))
    return level, float(np.sort(left)[int(len(left) * 0.6)])


def _noise(pixels: np.ndarray) -> float:
    """How much the pixels differ in the smoothest places of a photo."""
    height, width = (side // 16 * 16 for side in pixels.shape[:2])
    light = pixels[:height, :width].astype(np.float32).mean(2)
    blocks = light.reshape(height // 16, 16, width // 16, 16).std((1, 3))
    return float(np.percentile(blocks, 10)) if blocks.size else 0.0


def _check(pixels: np.ndarray, dusty: np.ndarray, noise: float, spot: Spot) -> Spot:
    """The spot, less certain where it does not look like the shadow of dust.

    The model also sees dust in leaves, cloth and at the edges of clouds, where nobody
    would. A shadow is darker than what is around it on almost all sides.
    """
    core = (spot.radius - _GROW_BY) / _GROW
    ring = max(4.0, core * 0.7)
    x0, y0, x1, y1 = _window(spot, ring, (pixels.shape[1], pixels.shape[0]))
    ys, xs = np.mgrid[y0:y1, x0:x1] + 0.5
    distance = _distance(spot, xs, ys)
    light = pixels[y0:y1, x0:x1].astype(np.float32).mean(2)
    inside = distance <= max(1.5, core * 0.6)
    around = (distance > spot.radius) & ~dusty[y0:y1, x0:x1]
    middle = np.mean(spot.points, axis=0)
    turn = np.arctan2(ys - middle[1], xs - middle[0]) / (2 * math.pi) + 0.5
    side = (turn * _SIDES).astype(int) % _SIDES
    sides = {number: light[around & (side == number)] for number in range(_SIDES)}
    sides = {number: values for number, values in sides.items() if values.size >= 4}
    if len(sides) < 5 or not inside.any():
        # Too close to the border or to other dust to say.
        return spot
    even = max(2.0, 1.7 * noise)
    smooth = {
        key: values for key, values in sides.items() if values.std() <= 1.5 * even
    }
    if len(smooth) >= 4:
        # Trees or a roof on the other sides say nothing about the sky here.
        sides = smooth
    means = np.array([values.mean() for values in sides.values()])
    angles = (np.array(list(sides)) + 0.5) * 2 * math.pi / _SIDES
    level, unevenness = _surroundings(angles, means)
    contrast = level - float(light[inside].mean())
    # Something with structure may be next to dust, so the smoother sides count.
    grain = float(np.percentile([values.std() for values in sides.values()], 30))
    structure = max(0.0, grain - 2 * noise)
    rough = max(0.0, grain - even)
    if spot.confidence >= _CERTAIN and not rough and 0.4 < contrast < _FAINT:
        # What is mistaken for dust is darker. So it need not stand alone.
        return spot
    # Dust is seen in smooth and even places. Elsewhere, only what is very certain counts.
    doubt = min(0.4, 0.15 * rough)
    doubt += min(0.3, 0.1 * max(0.0, unevenness - 1))
    if contrast <= max(0.4, 0.7 * structure, 2.5 * unevenness):
        # Only what the model is very certain of remains.
        doubt += _NO_SHADOW
    # What the model takes for dust can always be reached with the sensitivity, and what
    # it is sure of is covered from the start.
    least = 0.0
    if spot.confidence >= 0.5:
        least = 0.5 if spot.confidence >= _SURE else LEAST_CONFIDENCE
    return spot._replace(confidence=max(least, spot.confidence - doubt))


def _source(
    pixels: np.ndarray, dusty: np.ndarray, spot: Spot
) -> tuple[int, int] | None:
    """From a spot to a clean place nearby that looks like its surroundings."""
    height, width = pixels.shape[:2]
    ring = max(3.0, spot.radius * 0.5)
    x0, y0, x1, y1 = _window(spot, ring, (width, height))
    ys, xs = np.mgrid[y0:y1, x0:x1] + 0.5
    distance = _distance(spot, xs, ys)
    inside = distance <= spot.radius
    # Other dust says nothing about what belongs here.
    around = ~inside & (distance <= spot.radius + ring) & ~dusty[y0:y1, x0:x1]
    if not around.any():
        return None
    wanted = pixels[y0:y1, x0:x1][around].astype(np.float32)
    roughness = float(wanted.var(0).sum())
    size = max(x1 - x0, y1 - y0)
    best: tuple[float, tuple[int, int]] | None = None
    # With a lot of dust, it has to be enough that what is copied is clean.
    for clean in (inside | around, inside):
        for reach in (1.05, 1.4, 1.9, 2.6, 3.6, 5.0):
            turns = 12 if reach < 2 else 20
            for turn in range(turns):
                angle = 2 * math.pi * (turn + (reach > 1.2) / 2) / turns
                dx = round(reach * size * math.cos(angle))
                dy = round(reach * size * math.sin(angle))
                if min(x0 + dx, y0 + dy) < 0 or x1 + dx > width or y1 + dy > height:
                    continue
                place = np.s_[y0 + dy : y1 + dy, x0 + dx : x1 + dx]
                if dusty[place][clean].any():
                    continue
                found = pixels[place].astype(np.float32)
                edge = float(((found[around] - wanted) ** 2).sum(1).mean())
                # Something that stands out there would be copied as well.
                extra = max(0.0, float(found[inside].var(0).sum()) - roughness)
                score = (edge + extra + 4) * (1 + 0.05 * reach)
                if best is None or score < best[0]:
                    best = score, (dx, dy)
        if best:
            return best[1]
    return None


def _look(photo: bytes) -> list[Repair]:
    with Image.open(BytesIO(photo)) as file:
        pixels = np.asarray(file.convert("RGB"))
    height, width = pixels.shape[:2]
    spots = _spots(_certainty(pixels))
    dusty = _covered(spots, (width, height))
    noise = _noise(pixels)
    spots = [_check(pixels, dusty, noise, spot) for spot in spots]
    spots = [spot for spot in spots if spot.confidence >= LEAST_CONFIDENCE]
    repairs = []
    for spot in spots:
        source = _source(pixels, dusty, spot)
        if source is None:
            # Nothing nearby is clean, so covering it would make things worse.
            continue
        repairs.append(
            Repair(
                [share for x, y in spot.points for share in (x / width, y / height)],
                spot.radius / max(width, height),
                (source[0] / width, source[1] / height),
                spot.confidence,
            )
        )
    return sorted(repairs, key=lambda repair: -repair.confidence)


async def find(photo: bytes) -> list[Repair]:
    """The dust in a photo, most certain first. Its long edge is `LONG_EDGE` at most."""
    return await asyncio.get_running_loop().run_in_executor(_worker, _look, photo)
