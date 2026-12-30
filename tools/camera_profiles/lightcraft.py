"""Generate Arciva's relative Fujifilm corrections from LightCraft (MIT).

https://github.com/storytold/lightcraft, copyright 2026 ArtCraft Team and
the LightCraft contributors. X-T4 measurements by JackalCOB. Paul Pound's
X-T5 model serves only as an independent comparison.

Use --generate to rebuild fuji.bin or --check to reproduce and evaluate it.
Pass --source-dir with local copies of the pinned JSON files to work offline.
Neither Arciva nor the unit tests need the source files or network access.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import logging
import zlib
from collections.abc import Callable
from pathlib import Path
from urllib.request import urlopen

import numpy as np

if __package__:
    from . import model
else:
    import model


URL = (
    "https://raw.githubusercontent.com/storytold/lightcraft/"
    "30f5707c8f7067c697d347fcc22b85cd462fee09/assets/camera-looks/"
)
SHA256 = {
    "X-T4.json": "b289b2c35ac1ca3979ebdb7ebded41d9fe457f9872f20d6d197a3ff4da9886b5",
    "X-T5.json": "b20dd4be24b6eead213cdd6659d106214c9f9858fbe5ecf8d509e4806e214cfe",
}

OUTPUT = Path(__file__).resolve().parents[2] / "native/src/fuji.bin"
# Headerless little-endian i16, in this order, then R, G, B and channel.
LOOKS = (
    "astia",
    "velvia",
    "pro-neg-hi",
    "pro-neg-std",
    "eterna",
    "classic-neg",
    "eterna-bleach-bypass",
)
SIZE = 17
SCALE = 32767

ADOBE_TO_SRGB = np.array(
    [[1.398357, -0.398357, 0], [0, 1, 0], [0, -0.042936, 1.042936]]
)
SRGB_TO_XYZ_D50 = np.array(
    [
        [0.436075, 0.385065, 0.143080],
        [0.222505, 0.716879, 0.060616],
        [0.013932, 0.097105, 0.714173],
    ]
)


def unpack(packed: str) -> np.ndarray:
    """Reverse LightCraft v2's byte planes, zigzag and 3D differences."""
    planes = np.frombuffer(zlib.decompress(base64.b64decode(packed)), np.uint8)
    hi, lo = planes.reshape(2, -1)
    codes = hi.astype(np.int64) * 256 + lo
    delta = ((codes >> 1) ^ -(codes & 1)).reshape(3, 17, 29, 29)
    nodes = delta.cumsum(3).cumsum(2).cumsum(1) % 65536
    return np.moveaxis(nodes, 0, -1)


def load(name: str, folder: Path | None) -> dict[str, np.ndarray]:
    """Read only the pinned data, checking before decoding any grids."""
    digest = SHA256[name]
    if folder is None:
        with urlopen(URL + name, timeout=45) as response:
            data = response.read()
    else:
        data = (folder / name).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch for {name}")
    source = json.loads(data)
    tables = {
        look["id"]: unpack(look["packed"]) * source["node_step"] + source["node_offset"]
        for look in source["looks"]
        if look["id"] in ("provia", *LOOKS)
    }
    tables["white"] = np.array(source["input"]["white"])
    tables["forward"] = np.array(source["input"]["forward_matrix"])
    return tables


def interpolate(grid: np.ndarray, points: np.ndarray) -> np.ndarray:
    """Trilinear sampling at fractional node indices, including upper faces."""
    end = np.array(grid.shape[:3]) - 1
    x = np.clip(points, 0, end)
    lower = np.minimum(x.astype(int), end - 1)
    frac = x - lower
    out = np.zeros_like(x, dtype=float)
    for corner in np.ndindex(2, 2, 2):
        weights = np.prod(np.where(corner, frac, 1 - frac), axis=1, keepdims=True)
        out += grid[tuple((lower + corner).T)] * weights
    return out


def render(grid: np.ndarray, points: np.ndarray) -> np.ndarray:
    """LightCraft's encoded Adobe RGB to linear sRGB, retaining gamut excursions."""
    adobe = np.clip(interpolate(grid, points), 0, 1)
    return adobe ** (563 / 256) @ ADOBE_TO_SRGB.T


def solve(
    lab: Callable[[np.ndarray], np.ndarray],
    q: np.ndarray,
    target: np.ndarray,
    low: float,
    high: float | list[int],
    limit: float,
) -> np.ndarray:
    """Damped Newton steps in OKLab. Clipping can make the Jacobian singular."""
    eps = 0.0005
    for _ in range(12):
        now = lab(q)
        jac = np.stack([(lab(q + b) - now) / eps for b in eps * np.eye(3)], axis=2)
        step = (np.linalg.pinv(jac) @ (target - now)[:, :, None])[:, :, 0]
        q = np.clip(q + np.clip(step, -limit, limit), low, high)
    return q


def invert(
    source: dict[str, np.ndarray], rgb: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """Find source CIELAB grid coordinates for a given encoded PROVIA color."""
    provia = source["provia"]
    target = model.srgb_to_lab(model.decode(rgb))  # OKLab
    # Start with PROVIA's neutral tone response, up to its first clipped white.
    neutral = np.full((17, 3), 14.0)
    neutral[:, 0] = np.arange(17)
    tone = model.srgb_to_lab(render(provia, neutral))[:, 0]
    tone = tone[: np.argmax(tone) + 1]
    if not np.all(np.diff(tone) > 0):
        raise ValueError("Non-monotone PROVIA neutral axis")
    # Estimate chroma in the source space (D50 CIELAB, a/b step 12).
    xyz = (model.decode(rgb) @ SRGB_TO_XYZ_D50.T) / source["white"]
    d = 6 / 29
    x, y, z = np.where(xyz > d**3, np.cbrt(xyz), xyz / (3 * d * d) + 4 / 29).T
    q = np.column_stack(
        (
            np.interp(target[:, 0], tone, np.arange(len(tone))),
            14 + 500 * (x - y) / 12,
            14 + 200 * (y - z) / 12,
        )
    )

    def lab(points: np.ndarray) -> np.ndarray:
        return model.srgb_to_lab(render(provia, points))

    q = solve(lab, q, target, 0, [16, 28, 28], 1.2)

    # Require both a tight round trip and a realizable unclipped camera color.
    error = np.max(abs(model.encode(render(provia, q)) - rgb), axis=1)
    fy = (q[:, 0] * 6.25 + 16) / 116
    t = np.column_stack(
        (fy + (q[:, 1] - 14) * 12 / 500, fy, fy - (q[:, 2] - 14) * 12 / 200)
    )
    xyz = np.where(t > d, t**3, 3 * d * d * (t - 4 / 29)) * source["white"]
    camera = xyz @ np.linalg.inv(source["forward"]).T
    valid = (error < 0.25 / 255) & ((camera > 0) & (camera < 1)).all(axis=1)
    return q, valid


def extend(delta: np.ndarray, valid: np.ndarray) -> np.ndarray:
    """Diffuse differences into unsupported regions, keeping black and white."""
    fixed = valid[..., None].copy()
    out = np.where(fixed, delta, 0.0)
    for i in (0, -1):
        fixed[i, i, i] = True
        out[i, i, i] = 0
    for _ in range(32):
        total = np.zeros_like(out)
        for axis in range(3):
            for step in (-1, 1):
                indices = np.arange(out.shape[axis]) + step
                total += np.take(out, indices, axis=axis, mode="clip")
        out = np.where(fixed, out, total / 6)
    # Diffusion alone can overshoot on the gray ramp near the endpoints.
    # In just those two cells, connect each channel linearly to black or white.
    corners = np.moveaxis(np.indices((2, 2, 2)), 0, -1)
    out[:2, :2, :2] = corners * out[1, 1, 1]
    out[-2:, -2:, -2:] = (1 - corners) * out[-2, -2, -2]
    return out


def generate(source: dict[str, np.ndarray]) -> np.ndarray:
    shape = (SIZE,) * 3
    rgb = np.indices(shape).reshape(3, -1).T / (SIZE - 1)
    # On a clipped PROVIA channel many source colors can give the same result.
    # Even a tiny residual there can hide a wildly different target color.
    interior = ((rgb > 0) & (rgb < 1)).all(axis=1)
    points, supported = invert(source, rgb[interior])
    valid = np.zeros(len(rgb), dtype=bool)
    valid[interior] = supported
    logging.warning(
        "X-T4: %d/%d nodes supported. Other nodes use neighboring corrections. "
        "Black and white are fixed.",
        valid.sum(),
        len(valid),
    )
    grids = []
    for name in LOOKS:
        ref = np.clip(model.encode(render(source[name], points)), 0, 1)
        delta = np.zeros_like(rgb)
        delta[valid] = ref[supported] - rgb[valid]
        grids.append(extend(delta.reshape(*shape, 3), valid.reshape(shape)))
    return np.rint(np.stack(grids) * SCALE).astype("<i2")


def linear_input(
    provia: dict[str, np.ndarray], rgb: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """Match the same starting PROVIA colors in Arciva for a fair v1 comparison."""
    levels = 0.18 * 2.0 ** np.linspace(-10, 2, 1200)
    linear = model.decode(rgb) @ np.linalg.inv(model.REC2020_TO_SRGB).T
    mixed = np.interp(
        model.encode(linear), model.curve(provia["curve"], levels), levels
    )
    first = np.log2(
        np.maximum(1e-5, mixed @ np.linalg.inv(model.matrix(provia["matrix"])).T)
    )

    def lab(stops: np.ndarray) -> np.ndarray:
        return model.corrected(provia, model.toned(provia, 2.0**stops))

    target = model.srgb_to_lab(model.decode(rgb))
    values = 2.0 ** solve(lab, first, target, -16, 3, 0.75)
    valid = np.max(abs(model.apply(provia, values) - rgb), axis=1) < 0.25 / 255
    return values, valid


def compare(grids: np.ndarray, source: dict[str, np.ndarray]) -> None:
    """Check relative colors on a different model. No real photos are involved."""
    rgb = np.random.default_rng(8).uniform(0.045, 0.955, (6000, 3))
    # Half of the test set is deliberately less saturated.
    rgb[::2] = 0.75 * rgb[::2].mean(axis=1, keepdims=True) + 0.25 * rgb[::2]
    points, valid = invert(source, rgb)
    profiles = {
        p["id"].removeprefix("fujifilm-"): p
        for p in json.loads(OUTPUT.with_name("profiles.json").read_bytes())
        if p["maker"] == "fujifilm"
    }
    linear, matched = linear_input(profiles["provia"], rgb)
    logging.info("X-T5 synthetic colors: look, count, v1 and v2 median/p95 OKLab x100")
    regressions = []
    for name, grid in zip(LOOKS, grids):
        ref = render(source[name], points)
        use = valid & matched & ((ref > 0.0005) & (ref < 0.995)).all(axis=1)
        p = rgb[use]
        old = np.clip(model.apply(profiles[name], linear[use]), 0, 1)
        new = np.clip(p + interpolate(grid / SCALE, p * (SIZE - 1)), 0, 1)
        error = model.srgb_to_lab(
            model.decode(np.stack([old, new]))
        ) - model.srgb_to_lab(ref[use])
        before, after = np.percentile(
            np.linalg.norm(error, axis=2) * 100, [50, 95], axis=1
        ).T
        logging.info("%s %d %.3f/%.3f -> %.3f/%.3f", name, len(p), *before, *after)
        if not np.all(after < before):
            regressions.append(name)
    if regressions:
        raise SystemExit("No improvement for " + ", ".join(regressions))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument(
        "--generate", action="store_true", help="write native/src/fuji.bin"
    )
    mode.add_argument("--check", action="store_true", help="verify bytes and compare")
    parser.add_argument(
        "--source-dir", type=Path, help="read locally without downloads"
    )
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    grids = generate(load("X-T4.json", args.source_dir))
    if args.generate:
        OUTPUT.write_bytes(grids.tobytes())
    else:
        if OUTPUT.read_bytes() != grids.tobytes():
            raise SystemExit("Generated corrections differ from native/src/fuji.bin")
        compare(grids, load("X-T5.json", args.source_dir))


if __name__ == "__main__":
    main()
