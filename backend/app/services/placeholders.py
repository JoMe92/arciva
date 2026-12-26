"""The tiny blurred picture that a list carries for each photo.

It is a ThumbHash (https://github.com/evanw/thumbhash, MIT) as text: the average color
and a few waves of brightness and color, in about 25 bytes. A phone shows it where it has
no picture and may not load one.
"""

from __future__ import annotations

import base64
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

#: More points cost time and change nothing that can be seen.
LONG_EDGE = 100
#: Waves of the brightness along the long edge, and of the two color channels.
WAVES = 7
COLOR_WAVES = 3


def _round(value: float) -> int:
    # Like JavaScript, whose code reads this. Python rounds halves to the even number.
    return int(np.floor(value + 0.5))


def _waves(
    channel: np.ndarray, across: int, down: int
) -> tuple[float, list[float], float]:
    """The average, the strength of each wave from 0 to 1, and what they are times."""
    height, width = channel.shape

    def cosines(count: int, points: int) -> np.ndarray:
        steps = (np.arange(points) + 0.5) * np.pi / points
        return np.cos(np.outer(np.arange(count), steps))

    found = cosines(down, height) @ channel @ cosines(across, width).T
    found /= width * height
    # Only the slow waves: the corner of the table above its diagonal.
    strengths = [
        float(found[y, x])
        for y in range(down)
        for x in range(across)
        if (x or y) and x * down < across * (down - y)
    ]
    scale = max(map(abs, strengths))
    if scale:
        strengths = [0.5 + 0.5 / scale * strength for strength in strengths]
    return float(found[0, 0]), strengths, scale


def of_picture(picture: Image.Image) -> str:
    """The ThumbHash of a picture without transparency, in Base64."""
    small = picture.convert("RGB")
    small.thumbnail((LONG_EDGE, LONG_EDGE))
    red, green, blue = np.asarray(small, np.float64).transpose(2, 0, 1) / 255
    width, height = small.size
    longest = max(width, height)
    across = max(1, _round(WAVES * width / longest))
    down = max(1, _round(WAVES * height / longest))

    light, light_waves, light_scale = _waves(
        (red + green + blue) / 3, max(3, across), max(3, down)
    )
    yellow, yellow_waves, yellow_scale = _waves(
        (red + green) / 2 - blue, COLOR_WAVES, COLOR_WAVES
    )
    warm, warm_waves, warm_scale = _waves(red - green, COLOR_WAVES, COLOR_WAVES)

    wide = width > height
    colors = (
        _round(63 * light)
        | _round(31.5 + 31.5 * yellow) << 6
        | _round(31.5 + 31.5 * warm) << 12
        | _round(31 * light_scale) << 18
    )
    shape = (
        (down if wide else across)
        | _round(63 * yellow_scale) << 3
        | _round(63 * warm_scale) << 9
        | wide << 15
    )
    packed = bytearray(colors.to_bytes(3, "little") + shape.to_bytes(2, "little"))
    for index, wave in enumerate([*light_waves, *yellow_waves, *warm_waves]):
        if index % 2:
            packed[-1] |= _round(15 * wave) << 4
        else:
            packed.append(_round(15 * wave))
    return base64.b64encode(packed).decode()


def of_file(source: Path | bytes) -> str | None:
    """None for a file that cannot be read: a photo is fine without its placeholder."""
    try:
        with Image.open(
            BytesIO(source) if isinstance(source, bytes) else source
        ) as file:
            return of_picture(file)
    except (OSError, ValueError, Image.DecompressionBombError):
        return None
