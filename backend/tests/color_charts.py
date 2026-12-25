"""Photos of a color chart, drawn because the repository has no real ones."""

from __future__ import annotations

from io import BytesIO

import numpy as np
from PIL import Image

#: The patches as they should be, in 8 bit sRGB, from dark skin to black.
PATCHES = np.array(
    [
        *[(115, 82, 68), (194, 150, 130), (98, 122, 157), (87, 108, 67)],
        *[(133, 128, 177), (103, 189, 170), (214, 126, 44), (80, 91, 166)],
        *[(193, 90, 99), (94, 60, 108), (157, 188, 64), (224, 163, 46)],
        *[(56, 61, 150), (70, 148, 73), (175, 54, 60), (231, 199, 31)],
        *[(187, 86, 149), (8, 133, 161), (243, 243, 242), (200, 200, 200)],
        *[(160, 160, 160), (122, 122, 121), (85, 85, 85), (52, 52, 52)],
    ],
    float,
)
SIZE = (900, 600)
#: Left, top and distance of the patches.
PLACE = (130, 90, 108)
#: Red, green and blue of the camera are not those of the chart.
MIXED = np.array([[0.78, 0.17, 0.05], [0.08, 0.84, 0.08], [0.02, 0.2, 0.78]])


def linear(encoded: np.ndarray) -> np.ndarray:
    return np.where(
        encoded <= 0.04045, encoded / 12.92, ((encoded + 0.055) / 1.055) ** 2.4
    )


def encoded(linear: np.ndarray) -> np.ndarray:
    linear = np.clip(linear, 0, 1)
    return np.where(
        linear <= 0.0031308, linear * 12.92, 1.055 * linear ** (1 / 2.4) - 0.055
    )


def chart(change=lambda colors: colors) -> np.ndarray:
    """Linear sRGB, as height x width x 3. `change` gets the linear colors."""
    width, height = SIZE
    left, top, step = PLACE
    colors = change(linear(PATCHES / 255))
    scene = np.full((height, width, 3), 0.25)
    border = step // 6
    scene[top - border : top + 4 * step, left - border : left + 6 * step] = change(
        np.array([[0.02, 0.02, 0.02]])
    )[0]
    for i, color in enumerate(colors):
        x, y = left + i % 6 * step, top + i // 6 * step
        scene[y : y + step - border, x : x + step - border] = color
    # Even the best sensor has a little noise.
    noise = np.random.default_rng(1).normal(1, 0.01, scene.shape)
    return np.clip(scene * noise, 0, 1)


def mixed(colors: np.ndarray) -> np.ndarray:
    return colors @ MIXED.T


def patches_of(picture: np.ndarray) -> np.ndarray:
    """The means of the patches in a photo of `chart`, whatever its size is."""
    scale = picture.shape[1] / SIZE[0]
    left, top, step = PLACE
    found = []
    for i in range(24):
        x, y = left + i % 6 * step, top + i // 6 * step
        area = [round(v * scale) for v in (y + 25, y + 65, x + 25, x + 65)]
        found.append(picture[area[0] : area[1], area[2] : area[3]].mean(axis=(0, 1)))
    return np.array(found)


def picture(scene: np.ndarray, kind: str = "PNG") -> bytes:
    pixels = (encoded(scene) * 255).round().astype(np.uint8)
    with BytesIO() as file:
        Image.fromarray(pixels).save(file, kind, quality=95)
        return file.getvalue()
