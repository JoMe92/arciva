"""How a camera profile turns linear RAW colors into a picture.

`native/src/profile.rs` computes the same; `tests` there compare both.

    linear Rec.2020, 1.0 = white of the sensor
      -> exposure (middle gray of the photo becomes 0.18)
      -> matrix (keeps gray gray)
      -> tone curve per channel
      -> corrections of chroma, hue and lightness that depend on the hue (OkLCh)
      -> toning of gray
"""

from __future__ import annotations

import numpy as np

GRAY = 0.18
#: Tone curves are given at these stops around middle gray, as encoded sRGB values.
STOPS = np.array(
    [-9, -7, -5.5, -4.25, -3.25, -2.25, -1.5, -0.75, 0, 0.75, 1.5, 2.25, 3, 4, 5.5]
)
#: Every profile shows middle gray like this, so that the brightness stays when the
#: profile changes.
GRAY_SHOWN = 0.46
ORDER = 4
TERMS = 1 + 2 * ORDER

REC2020_TO_SRGB = np.array(
    [
        [1.660491, -0.587641, -0.072850],
        [-0.124550, 1.132900, -0.008349],
        [-0.018151, -0.100579, 1.118730],
    ]
)
SRGB_TO_LMS = np.array(
    [
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ]
)
LMS_TO_LAB = np.array(
    [
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ]
)
LAB_TO_LMS = np.linalg.inv(LMS_TO_LAB)
LMS_TO_SRGB = np.linalg.inv(SRGB_TO_LMS)


def decode(v):
    """sRGB to linear."""
    v = np.maximum(v, 0)
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def encode(v):
    v = np.maximum(v, 0)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def srgb_to_lab(rgb):
    return np.cbrt(rgb @ SRGB_TO_LMS.T) @ LMS_TO_LAB.T


def lab_to_srgb(lab):
    return (lab @ LAB_TO_LMS.T) ** 3 @ LMS_TO_SRGB.T


def slopes(x, y):
    """Of a monotone cubic curve (Fritsch-Carlson, harmonic mean)."""
    h = np.diff(x)
    d = np.diff(y) / h
    m = np.empty_like(y)
    m[0], m[-1] = d[0], d[-1]
    w1, w2 = 2 * h[1:] + h[:-1], h[1:] + 2 * h[:-1]
    with np.errstate(divide="ignore", invalid="ignore"):
        inner = (w1 + w2) / (w1 / d[:-1] + w2 / d[1:])
    m[1:-1] = np.where(d[:-1] * d[1:] > 0, inner, 0)
    return m


def curve(values, x):
    """The encoded value for linear `x`, flat beyond both ends."""
    values = np.asarray(values, float)
    s = np.clip(np.log2(np.maximum(x, 1e-9) / GRAY), STOPS[0], STOPS[-1])
    m = slopes(STOPS, values)
    i = np.clip(np.searchsorted(STOPS, s, side="right") - 1, 0, len(STOPS) - 2)
    h = STOPS[i + 1] - STOPS[i]
    t = (s - STOPS[i]) / h
    return (
        (1 + 2 * t) * (1 - t) ** 2 * values[i]
        + t * (1 - t) ** 2 * h * m[i]
        + t * t * (3 - 2 * t) * values[i + 1]
        + t * t * (t - 1) * h * m[i + 1]
    )


def waves(hue):
    """1, cos h, sin h, cos 2h, sin 2h, ..."""
    parts = [np.ones_like(hue)]
    for k in range(1, ORDER + 1):
        parts += [np.cos(k * hue), np.sin(k * hue)]
    return np.stack(parts, -1)


def matrix(values):
    """Three rows of (green or red, blue ...) shares; gray stays gray."""
    a, b, c, d, e, f = values
    return np.array([[1 - a - b, a, b], [c, 1 - c - d, d], [e, f, 1 - e - f]])


def toned(profile, rgb):
    """The first half, up to the tone curve. In OkLab."""
    rgb = np.maximum(rgb, 0)
    if profile.get("mix") is not None:
        rgb = np.repeat((rgb @ np.asarray(profile["mix"]))[..., None], 3, -1)
    else:
        rgb = np.maximum(rgb @ matrix(profile["matrix"]).T, 0)
    return srgb_to_lab(decode(curve(profile["curve"], rgb)) @ REC2020_TO_SRGB.T)


def corrected(profile, lab, w=None):
    """The second half, which depends on the hue. From OkLab to OkLab.

    `w` are the `waves` of the hues, if they are known.
    """
    light, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
    if profile.get("mix") is not None:
        a, b = np.zeros_like(a), np.zeros_like(b)
    else:
        hue, chroma = np.arctan2(b, a), np.hypot(a, b)
        w, tilt = waves(hue) if w is None else w, 2 * light - 1
        factor = np.exp(
            np.clip(
                w @ profile["chroma"] + tilt * (w @ profile["chroma_tilt"]), -3, 1.5
            )
        )
        hue = hue + w @ profile["hue"] + tilt * (w @ profile["hue_tilt"])
        light = light + chroma * (w @ profile["light"])
        a, b = chroma * factor * np.cos(hue), chroma * factor * np.sin(hue)
    # Shadows, middle and highlights; black and white stay clean.
    t = np.clip(light, 0, 1)
    shares = np.stack(
        [
            t * (1 - t) ** 3 * 9.4815,
            6 * (t * (1 - t)) ** 2 * 2.6667,
            t**3 * (1 - t) * 9.4815,
        ],
        -1,
    )
    tone = np.asarray(profile["toning"])
    return np.stack([light, a + shares @ tone[:3], b + shares @ tone[3:]], -1)


def apply(profile, rgb):
    """Linear, already exposed Rec.2020 to encoded sRGB, not limited to 0..1."""
    return encode(lab_to_srgb(corrected(profile, toned(profile, rgb))))
