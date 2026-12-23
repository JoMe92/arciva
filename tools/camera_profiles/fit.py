"""Finds the values of a profile from colors of RAW files and their JPEGs."""

from __future__ import annotations

import numpy as np

import model
from model import GRAY, GRAY_SHOWN, STOPS, TERMS

MIDDLE = int(np.argmin(abs(STOPS)))
# Encoded sRGB of a usual picture at STOPS, the start of the search.
START = np.array(
    [
        0.012,
        0.03,
        0.06,
        0.105,
        0.165,
        0.245,
        0.315,
        0.39,
        0.46,
        0.575,
        0.69,
        0.795,
        0.88,
        0.955,
        0.995,
    ]
)


def curve_from(steps):
    """Always rising, and middle gray where it belongs."""
    rise = np.exp(steps)
    below = np.cumsum(rise[:MIDDLE][::-1])[::-1]
    above = np.cumsum(rise[MIDDLE:])
    # `below` and `above` are how far the values are from middle gray.
    dark = GRAY_SHOWN * (1 - np.exp(-below))
    bright = (1 - GRAY_SHOWN) * (1 - np.exp(-above))
    return np.concatenate([GRAY_SHOWN - dark, [GRAY_SHOWN], GRAY_SHOWN + bright])


def steps_from(values):
    below = -np.log(1 - (GRAY_SHOWN - values[:MIDDLE]) / GRAY_SHOWN)
    above = -np.log(1 - (values[MIDDLE + 1 :] - GRAY_SHOWN) / (1 - GRAY_SHOWN))
    return np.log(
        np.concatenate([-np.diff(np.append(below, 0)), np.diff(np.insert(above, 0, 0))])
    )


def unpack(p, mono):
    q = {"curve": curve_from(p[:14])}
    if mono:
        w = np.exp(p[14:17])
        q |= {"mix": w / w.sum(), "toning": p[17:23]}
        return q, 23
    q |= {"matrix": p[14:20], "toning": p[20:26]}
    at = 26
    for name in ("chroma", "chroma_tilt", "hue", "hue_tilt", "light"):
        q[name] = p[at : at + TERMS]
        at += TERMS
    return q, at


def thin(x, y, count, rng):
    """An even choice from all colors and brightnesses, not only the common ones."""
    lab = model.srgb_to_lab(model.decode(y))
    cell = np.floor(lab * [12, 40, 40]).astype(int)
    _, inverse, counts = np.unique(
        cell, axis=0, return_inverse=True, return_counts=True
    )
    weight = 1 / counts[inverse.ravel()] ** 0.7
    if len(x) > count:
        pick = rng.choice(len(x), count, replace=False, p=weight / weight.sum())
        x, y = x[pick], y[pick]
    return x, y


def lab(rgb):
    return model.srgb_to_lab(model.decode(np.clip(rgb, 0, 1)))


def limited(seen):
    """What is left of OkLab colors in sRGB."""
    return model.srgb_to_lab(np.clip(model.lab_to_srgb(seen), 0, 1))


def packed(profile):
    """The reverse of `unpack`, for profiles with colors."""
    names = ("matrix", "toning", "chroma", "chroma_tilt", "hue", "hue_tilt", "light")
    # Rounded values may reach black and white, which are infinitely far away.
    curve = np.clip(profile["curve"], 1e-3, 1 - 1e-3) + np.linspace(
        -5e-4, 5e-4, len(STOPS)
    )
    return np.concatenate([steps_from(curve), *(profile[name] for name in names)])


def fit(photos, base=None, mono=False, count=4500, seed=1, rounds=30):
    """`photos` are `(linear, encoded)`. Returns the profile and the exposure of each.

    With few photos, the profile stays close to `base`.
    """
    rng = np.random.default_rng(seed)
    photos = [thin(x, y, min(900, count // len(photos)), rng) for x, y in photos]
    n = len(photos)
    start = steps_from(START)
    gains = []
    for x, y in photos:
        light = y @ [0.2126, 0.7152, 0.0722]
        middle = (light > 0.2) & (light < 0.75)
        wanted = np.interp(light, START, STOPS)
        have = np.log2(np.maximum(x @ [0.2627, 0.678, 0.0593], 1e-6) / GRAY)
        gains.append(
            np.median((wanted - have)[middle if middle.sum() > 30 else slice(None)])
        )
    shared = 23 if mono else 26 + 5 * TERMS
    first = 17 if mono else 20  # So many values belong to the first half of the model.
    p = np.concatenate([start, np.zeros(shared - 14), gains, np.zeros(2 * n)])
    if mono:
        p[14:17] = np.log([0.2627, 0.678, 0.0593])
    elif base is not None:
        p[:shared] = packed(base)
    plain_values = p[:shared].copy()
    strict = 1 if base is None else 2
    X = np.concatenate([x for x, _ in photos])
    goal = lab(np.concatenate([y for _, y in photos]))
    of = np.repeat(np.arange(n), [len(x) for x, _ in photos])
    weight = np.array([1, 1.6, 1.6]) * 60 / np.sqrt(len(X) / 100)
    # Fine waves and steep changes have to be worth it.
    wave = np.repeat(
        [0.5] + [k * 1.0 for k in range(1, model.ORDER + 1)], [1] + [2] * model.ORDER
    )

    def toned(p):
        gain, warm = p[shared : shared + n], p[shared + n :].reshape(-1, 2)
        stops = gain[of][:, None] + np.stack(
            [warm[of, 0], 0 * gain[of], warm[of, 1]], -1
        )
        return model.toned(unpack(p, mono)[0], X * 2.0**stops)

    def wishes(p):
        """Differences from the start, all linear in `p`."""
        d = p[:shared] - plain_values
        parts = [np.diff(d[:14], 2) * 0.6, d[:14] * 0.05 * strict, p[shared + n :] * 12]
        if mono:
            return np.concatenate([*parts, d[14:17] * 0.3, d[17:23] * 15])
        parts += [d[14:20] * 2, d[20:26] * 15]
        for i, share in enumerate((0.6, 1.2, 1.5, 3, 2)):
            parts.append(d[26 + i * TERMS :][:TERMS] * wave * share * strict)
        return np.concatenate(parts)

    def cost(p):
        miss = (limited(model.corrected(unpack(p, mono)[0], toned(p))) - goal) * weight
        # Outliers, such as things that moved or local contrast, count less.
        return (
            miss,
            2 * 0.25 * (np.sqrt(1 + (miss / 0.5) ** 2) - 1).sum()
            + (wishes(p) ** 2).sum(),
        )

    def slope(p, e=1e-5):
        """The derivative, in two halves, as each value changes only one of them."""
        profile, _ = unpack(p, mono)
        middle = toned(p)
        w = model.waves(np.arctan2(middle[:, 2], middle[:, 1]))
        end = model.corrected(profile, middle, w)
        plain = limited(end)
        axes = np.eye(3) * e
        last = np.stack([limited(end + axis) - plain for axis in axes], -1) / e
        through = (
            np.stack(
                [model.corrected(profile, middle + axis) - end for axis in axes], -1
            )
            / e
        )
        through = last @ through
        jacobian = np.zeros((*X.shape, len(p)))
        for i in range(first):
            q = p.copy()
            q[i] += e
            jacobian[..., i] = (through @ ((toned(q) - middle) / e)[..., None])[..., 0]
        for i in range(first, shared):
            q = p.copy()
            q[i] += e
            change = (model.corrected(unpack(q, mono)[0], middle, w) - end) / e
            jacobian[..., i] = (last @ change[..., None])[..., 0]
        # Each photo has its own values, so one step shows those of all photos.
        rows = np.arange(len(X))
        for at in (np.arange(n), n + 2 * np.arange(n), n + 2 * np.arange(n) + 1):
            q = p.copy()
            q[shared + at] += e
            change = (through @ ((toned(q) - middle) / e)[..., None])[..., 0]
            jacobian[rows, :, shared + at[of]] = change
        return jacobian * weight[:, None]

    wish_slope = np.stack([wishes(p + d) - wishes(p) for d in np.eye(len(p))], -1)
    damping = 1e-3
    miss, best = cost(p)
    for _ in range(rounds):
        J = slope(p).reshape(-1, len(p))
        r = miss.ravel()
        trust = 1 / np.sqrt(1 + (r / 0.5) ** 2)
        A = J.T @ (J * trust[:, None]) + wish_slope.T @ wish_slope
        g = J.T @ (r * trust) + wish_slope.T @ wishes(p)
        before = best
        for _ in range(8):
            q = p - np.linalg.solve(A + damping * np.diag(np.diag(A) + 1e-6), g)
            tried, value = cost(q)
            if value < best:
                p, miss, best, damping = q, tried, value, damping / 5
                break
            damping *= 5
        if before - best < 3e-4 * before:
            break
    profile, _ = unpack(p, mono)
    return (
        {k: np.round(v, 5) for k, v in profile.items()},
        p[shared : shared + n],
        p[shared + n :].reshape(-1, 2),
    )


def difference(profile, x, y, gain, warm=(0, 0)):
    """Differences in OkLab x 100, about the size of a Delta E."""
    seen = model.apply(profile, x * 2.0 ** (gain + np.array([warm[0], 0, warm[1]])))
    return np.linalg.norm(lab(seen) - lab(y), axis=-1) * 100
