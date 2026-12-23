"""The color of light, to carry over a white balance that is given in Kelvin."""

from __future__ import annotations

import math
from typing import Sequence

import numpy as np

#: Tint of Adobe for one unit in the CIE 1960 diagram, towards magenta.
_TINT_SCALE = -3000
_RGB_FROM_XYZ = np.array(
    [
        [3.2406, -1.5372, -0.4986],
        [-0.9689, 1.8758, 0.0415],
        [0.0557, -0.2040, 1.0570],
    ]
)


def _black_body(kelvin: float) -> tuple[float, float]:
    """Place of a glowing body in the CIE 1960 diagram, after Krystek."""
    t = kelvin
    u = (0.860117757 + 1.54118254e-4 * t + 1.28641212e-7 * t * t) / (
        1 + 8.42420235e-4 * t + 7.08145163e-7 * t * t
    )
    v = (0.317398726 + 4.22806245e-5 * t + 4.20481691e-8 * t * t) / (
        1 - 2.89741816e-5 * t + 1.61456053e-7 * t * t
    )
    return u, v


def light_of(kelvin: float, tint: float) -> np.ndarray:
    """XYZ of a light with a brightness of 1."""
    kelvin = min(max(kelvin, 1700.0), 25000.0)
    u, v = _black_body(kelvin)
    next_u, next_v = _black_body(kelvin * 1.01)
    du, dv = next_u - u, next_v - v
    length = math.hypot(du, dv)
    # Along the line of equal temperature.
    away = tint / _TINT_SCALE
    u, v = u - away * dv / length, v + away * du / length
    if v < 0:
        u, v = -u, -v
    below = 2 * u - 8 * v + 4
    x, y = 3 * u / below, 2 * v / below
    return np.array([x / y, 1.0, (1 - x - y) / y])


def light_of_camera(
    balance: Sequence[float], camera_from_xyz: Sequence[Sequence[float]]
) -> np.ndarray | None:
    """XYZ of the light the camera assumed, from the factors for its colors."""
    matrix = np.array(camera_from_xyz, dtype=float)
    factors = np.array(balance, dtype=float)
    if matrix.shape != (3, 3) or factors.shape != (3,) or not (factors > 0).all():
        return None
    if abs(np.linalg.det(matrix)) < 1e-6:
        return None
    xyz = np.linalg.inv(matrix) @ (1 / factors)
    return xyz / xyz[1] if xyz[1] > 0 and (xyz > 0).all() else None


def balance_change(assumed: np.ndarray, wanted: np.ndarray) -> tuple[float, float]:
    """Temperature and tint of Arciva for a photo that is to look as if another light
    had been assumed."""
    before = np.maximum(_RGB_FROM_XYZ @ assumed, 0.02)
    after = np.maximum(_RGB_FROM_XYZ @ wanted, 0.02)
    # Arciva changes values that are encoded for a screen.
    red, green, blue = (before / after) ** (1 / 2.2)
    return adjustment_for(red, green, blue)


def adjustment_for(red: float, green: float, blue: float) -> tuple[float, float]:
    """Temperature and tint that change the colors by these factors, apart from the
    brightness."""
    warm = red / blue
    temperature = 4 * (warm - 1) / (warm + 1)
    magenta = math.sqrt(red * blue) / green
    tint = (magenta - 1) / (0.1 + 0.2 * magenta)
    return _limit(temperature), _limit(tint)


def _limit(value: float) -> float:
    return round(min(max(value, -1.0), 1.0), 3)
