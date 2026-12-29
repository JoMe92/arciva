"""Compare the first zoom and subsequent movement on a synthetic 99.5 MP JPEG.

    python -m backend.tools.benchmark_zoom --rounds 3

Each run uses its own process. Timings start at FullPhotos.region, after the source
and the adjustments are known. Allow about 2 GiB for rendering the entire photo.
"""

from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

WIDTH, HEIGHT = 11520, 8640


def _generate(path: Path) -> None:
    import numpy as np
    from PIL import Image

    # Regular edges and noise exercise the upsampling at block boundaries.
    rng = np.random.default_rng(42)
    pixels = np.empty((HEIGHT, WIDTH, 3), dtype="uint8")
    x = np.arange(WIDTH)[None, :]
    for top in range(0, HEIGHT, 64):
        y = np.arange(top, top + 64)[:, None]
        noise = rng.integers(-12, 13, size=(64, WIDTH), dtype="int16")
        for c in range(3):
            pixels[top : top + 64, :, c] = (
                28
                + ((x * (c + 1) // 7 + y // 4) % 167)
                + ((x // 65 + y // 43) % 2) * 30
                + noise
            )
    Image.fromarray(pixels).save(path, quality=94, subsampling=2)


def _peak_mib() -> float | None:
    if sys.platform != "linux":
        return None
    # getrusage can carry the parent's high water mark across exec, including
    # the much larger buffers used to generate the fixture. VmHWM starts anew.
    try:
        for line in Path("/proc/self/status").read_text().splitlines():
            if line.startswith("VmHWM:"):
                return round(int(line.split()[1]) / 1024, 1)
    except OSError:
        pass
    return None


async def _run(source: Path, partial: bool) -> dict[str, Any]:
    from .benchmark_library import use_folder

    use_folder(source.parent)
    from backend.app import schemas
    from backend.app.services import lookup_tables
    from backend.app.services.full_photo import FullPhotos, PhotoKey
    from backend.app.storage import PosixStorage

    edits = schemas.QuickFixAdjustments.model_validate(
        {"exposure": {"exposure": 0.3}, "crop": {"rect": None}}
    )
    key = PhotoKey(
        source,
        lookup_tables.for_renderer(PosixStorage.from_env(), edits),
        0,
        pixels=WIDTH * HEIGHT,
        jpeg_width=WIDTH if partial else None,
    )
    photos = FullPhotos()
    digest = hashlib.sha256()

    async def request(x: int, y: int) -> float:
        part = (x / WIDTH, y / HEIGHT, 1920 / WIDTH, 1080 / HEIGHT)
        start = time.perf_counter()
        jpeg = await photos.region(key, part, WIDTH)
        ms = (time.perf_counter() - start) * 1000
        digest.update(jpeg)
        return round(ms, 2)

    first = await request(4800, 3780)
    peak = _peak_mib()
    shortcut = bool(photos._recent)
    if partial and not shortcut:
        raise RuntimeError("The synthetic JPEG did not use the region decoder")
    repeated = await request(4800, 3780)
    second = await request(3200, 3000)
    # A user can continue moving during preparation. Measure the warm path separately.
    preparing = photos._photos.get(key)
    start = time.perf_counter()
    if preparing is not None:
        await preparing
    until_ready = (time.perf_counter() - start) * 1000
    moves = [
        await request(3200 + (j % 6) * 690, 3000 + (j // 6) * 420) for j in range(1, 12)
    ]
    return dict(
        shortcut=shortcut,
        first_ms=first,
        first_peak_mib=peak,
        same_ms=repeated,
        second_ms=second,
        until_ready_ms=round(until_ready, 2),
        retained=key in photos._photos,
        next_ms=statistics.median(moves),
        peak_mib=_peak_mib(),
        digest=digest.hexdigest(),
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rounds", default=3, type=int)
    parser.add_argument("--source", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--partial", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.source:
        print(json.dumps(asyncio.run(_run(args.source, args.partial))))
        return
    if args.rounds < 1:
        parser.error("Choose at least one round.")
    with tempfile.TemporaryDirectory() as folder:
        source = Path(folder) / "synthetic.jpg"
        _generate(source)
        base = [
            sys.executable,
            "-m",
            "backend.tools.benchmark_zoom",
            "--source",
            str(source),
        ]
        for i in range(args.rounds):
            results = []
            for partial in (i % 2, 1 - i % 2):
                command = base + (["--partial"] if partial else [])
                result = json.loads(subprocess.check_output(command))
                print(json.dumps(result), flush=True)
                results.append(result)
            if results[0]["digest"] != results[1]["digest"]:
                raise RuntimeError("The two render paths produced different JPEGs")


if __name__ == "__main__":
    main()
