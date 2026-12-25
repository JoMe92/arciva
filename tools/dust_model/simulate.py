"""Adds the shadows of dust to photos, as they appear on the sensor of a camera.

Dust lies on the glass before the sensor and takes away part of the light, the same for
all colours. With a small aperture its shadow is small, dark and sharp, with a large one
wide, pale and soft. The camera then makes a photo out of the light, with its curve,
noise and JPEG. So the shadows are put into the linear light, and the rest comes after.
"""

from __future__ import annotations

import io

import numpy as np
from PIL import Image
from scipy import ndimage

Random = np.random.Generator


def _light(values: np.ndarray) -> np.ndarray:
    return np.where(
        values <= 0.04045, values / 12.92, ((values + 0.055) / 1.055) ** 2.4
    )


def _values(light: np.ndarray) -> np.ndarray:
    light = light.clip(0, 1)
    return np.where(
        light <= 0.0031308, light * 12.92, 1.055 * light ** (1 / 2.4) - 0.055
    )


def _blob(radius: float, soft: float, rough: float, rng: Random) -> np.ndarray:
    """An uneven dot, 1 in the middle and 0 outside."""
    reach = int(np.ceil(radius * 2.6)) + 4
    y, x = np.mgrid[-reach : reach + 1, -reach : reach + 1].astype(np.float32)
    angle = np.arctan2(y, x)
    edge = 1 + sum(
        rough / k * rng.normal() * np.cos(k * angle + rng.uniform(0, 6.3))
        for k in (2, 3, 4, 5)
    )
    stretch, turn = rng.uniform(1, 1 + rough * 1.5), rng.uniform(0, 3.14)
    along = (x * np.cos(turn) + y * np.sin(turn)) * stretch
    across = -x * np.sin(turn) + y * np.cos(turn)
    away = np.hypot(along, across) / np.maximum(edge, 0.4) / radius
    dot = 1 / (1 + np.exp(((away - 1) / max(soft, 0.03) * 2.2).clip(-50, 50)))
    if rng.random() < 0.25:
        # Light is bent around the dust and makes a bright ring.
        dot = dot - rng.uniform(0.02, 0.12) * np.exp(-(((away - 1.35) / 0.18) ** 2))
    return dot


def _fibre(width: float, rng: Random) -> np.ndarray:
    size = int(rng.uniform(12, 45))
    line = np.zeros((2 * size + 1, 2 * size + 1), np.float32)
    angle, bend = rng.uniform(0, 6.3), rng.normal(0, 0.05)
    place = np.array([size, size], float)
    for _ in range(int(size * rng.uniform(0.8, 1.6))):
        angle += bend
        place += [np.sin(angle) * 0.5, np.cos(angle) * 0.5]
        row, column = np.round(place).astype(int)
        if 0 <= row <= 2 * size and 0 <= column <= 2 * size:
            line[row, column] = 1
    line = ndimage.gaussian_filter(line, width)
    return line / max(line.max(), 1e-6)


def _places(shape: np.ndarray, y: float, x: float, size: tuple[int, int]):
    """Where a shape lies in the photo, and which part of it is inside."""
    top, left = int(y) - shape.shape[0] // 2, int(x) - shape.shape[1] // 2
    y0, x0 = max(top, 0), max(left, 0)
    y1 = max(y0, min(top + shape.shape[0], size[0]))
    x1 = max(x0, min(left + shape.shape[1], size[1]))
    return np.s_[y0:y1, x0:x1], shape[y0 - top : y1 - top, x0 - left : x1 - left]


def _add_other_things(light: np.ndarray, rng: Random) -> None:
    """What could be taken for dust: birds, bright dots, coloured dots, holes."""
    size = light.shape[:2]
    for _ in range(rng.integers(1, 8)):
        kind = rng.integers(4)
        radius = np.exp(rng.uniform(np.log(1.5), np.log(16)))
        if kind == 0:
            shape = _fibre(rng.uniform(0.6, 1.3), rng)
            color = rng.uniform(0, 0.06) * np.ones(3)
        elif kind == 1:
            shape = _blob(radius, rng.uniform(0.03, 0.8), 0.25, rng)
            color = rng.uniform(0.5, 1.2) * rng.dirichlet((6, 6, 6)) * 3
        elif kind == 2:
            shape = _blob(radius, rng.uniform(0.03, 0.3), 0.3, rng)
            color = rng.dirichlet((0.7, 0.7, 0.7)) * rng.uniform(0.1, 1)
        else:
            shape = _blob(min(radius, 7), 0.05, 0.6, rng)
            color = rng.uniform(0, 0.03) * np.ones(3)
        shape = shape * rng.uniform(0.6, 1)
        where, part = _places(
            shape, rng.uniform(0, size[0]), rng.uniform(0, size[1]), size
        )
        part = part[..., None]
        light[where] = light[where] * (1 - part) + part * color.astype(np.float32)


def add_dust(
    pixels: np.ndarray, rng: Random, count: int | None = None
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """A photo with dust, where the dust is, and where nobody could say if there is."""
    height, width = size = pixels.shape[:2]
    if rng.random() < 0.5:
        pixels = pixels[:, ::-1]
    if rng.random() < 0.15:
        pixels = np.rot90(pixels, rng.integers(4)).copy()
    light = _light(pixels.astype(np.float32) / 255).astype(np.float32)
    if rng.random() < 0.12:
        # An empty sky or a wall, a little brighter on one side.
        slope = np.linspace(0, rng.uniform(-0.2, 0.2), width, dtype=np.float32)
        light = (
            light * 0
            + light.mean((0, 1)) * rng.uniform(0.5, 1.5)
            + slope[None, :, None] * light.mean()
        )
    if rng.random() < 0.25:
        light = light.mean(2, keepdims=True).repeat(3, 2)
    light = light * np.exp(rng.normal(0, 0.35))
    if rng.random() < 0.35:
        _add_other_things(light, rng)

    if count is None:
        chance = rng.random()
        few = rng.integers(1, 6) if rng.random() < 0.8 else rng.integers(6, 16)
        count = 0 if chance < 0.25 else int(few)
    # The same for all dust of a photo. 0 is a small aperture, 1 a large one.
    aperture = rng.random()
    passes = np.ones(size, np.float32)
    spots = []
    for _ in range(count):
        radius = np.exp(rng.uniform(np.log(1.6), np.log(9))) * (1 + 2.6 * aperture**2)
        radius = min(float(radius), 34)
        soft = rng.uniform(0.12, 0.35) + aperture * rng.uniform(0.2, 0.9) + 0.5 / radius
        depth = np.exp(rng.normal(np.log(0.34 - 0.24 * aperture), 0.55))
        depth = float(np.clip(depth, 0.02, 0.85))
        if rng.random() < 0.05:
            shape = _fibre(rng.uniform(1, 2.5) + 3 * aperture, rng)
        else:
            shape = _blob(radius, np.clip(soft, 0.1, 1.1), rng.uniform(0.02, 0.28), rng)
        where, part = _places(
            shape, rng.uniform(0, height), rng.uniform(0, width), size
        )
        passes[where] *= 1 - depth * part
        spots.append((where, part))

    curve, contrast = rng.uniform(0.75, 1.3), rng.uniform(0.85, 1.3)
    strength = rng.choice(
        [0, rng.uniform(0, 0.012), rng.uniform(0.01, 0.035)], p=[0.4, 0.4, 0.2]
    )
    noise = rng.normal(0, 1, light.shape).astype(np.float32)
    if rng.random() < 0.5:
        noise = ndimage.gaussian_filter(noise, (0.7, 0.7, 0)) * 2

    def develop(light: np.ndarray) -> np.ndarray:
        values = _values(light) ** curve + noise * strength
        return ((values - 0.5) * contrast + 0.5).clip(0, 1)

    clean, dusty = develop(light), develop(light * passes[..., None])
    brightness = clean.mean(2)
    darker = brightness - dusty.mean(2)
    marked = np.zeros(size, bool)
    unclear = np.zeros(size, bool)
    for where, part in spots:
        spot = np.zeros(size, bool)
        spot[where] = part > 0.33
        if spot.sum() < 3:
            continue
        rows, columns = np.where(spot)
        reach = int(max(np.ptp(rows), np.ptp(columns)) // 2 + 6)
        near = np.s_[
            max(rows.min() - reach, 0) : rows.max() + reach,
            max(columns.min() - reach, 0) : columns.max() + reach,
        ]
        smooth = ndimage.uniform_filter(brightness[near], max(3, min(reach, 15)))
        texture = (brightness[near] - smooth).std()
        depth = darker[spot].mean()
        seen = depth / (texture + 0.0025) * min(np.sqrt(spot.sum() / 60), 2)
        if depth > 0.010 and seen > 1.6:
            marked |= spot
        elif depth > 0.003:
            unclear |= ndimage.binary_dilation(spot, iterations=2)
    unclear |= ndimage.binary_dilation(marked)
    unclear &= ~marked

    result = (dusty * 255 + rng.uniform(0, 1, dusty.shape)).clip(0, 255)
    result = result.astype(np.uint8)
    if rng.random() < 0.85:
        jpeg = io.BytesIO()
        Image.fromarray(result).save(
            jpeg,
            "JPEG",
            quality=int(rng.integers(72, 97)),
            subsampling=int(rng.choice([0, 2])),
        )
        result = np.asarray(Image.open(jpeg))
    return result, marked, unclear
