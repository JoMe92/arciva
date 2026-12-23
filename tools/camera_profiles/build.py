"""Writes `native/src/profiles.json` from RAW files that contain the JPEG of the camera.

    python tools/camera_profiles/build.py FOLDER            download, measure and write
    python tools/camera_profiles/build.py FOLDER --check    only measure how good it is

`samples.txt` names the files, which are CC0 and come from https://raw.pixls.us. Your
own photos improve a look: put RAW files into FOLDER/own/MAKER/LOOK, for example
FOLDER/own/fujifilm/classic-neg. The camera must have used that look, with
the settings for tone, color and dynamic range at 0.

Needs numpy, scipy, pillow and rawpy.
"""

from __future__ import annotations

import hashlib
import json
import multiprocessing
import os
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from pathlib import Path

# One thread per process, as there is a process per core.
os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import numpy as np  # noqa: E402

import fit  # noqa: E402
import looks  # noqa: E402
import model  # noqa: E402
from pairs import pairs  # noqa: E402

HERE = Path(__file__).resolve().parent
TARGET = HERE.parents[1] / "native/src/profiles.json"
SAMPLES = HERE / "samples.txt"
URL = "https://raw.pixls.us/getfile.php/{number}/nice/sample"
MONO = {"canon/monochrome"}
#: With fewer photos, the words of the maker are the better guess.
ENOUGH_PHOTOS = 2
#: The errors of single photos differ more than this. Also, the profile itself is made
#: from all cameras, so it is better than those that the errors belong to.
CLEARLY = 1.15
#: The start for all others of their maker.
MAIN = (
    "fujifilm/provia",
    "fujifilm/velvia",
    "sony/standard",
    "sony/vivid",
    "canon/standard",
    "nikon/standard",
)
#: All photos with these looks were taken with another contrast or dynamic range than
#: usual, and with one camera. So only their colors count, and those only half.
CURVE_UNKNOWN = {"fujifilm/astia", "fujifilm/eterna"}


def samples():
    """`(sha256, number, maker/look, camera, file name)`"""
    for line in SAMPLES.read_text().splitlines():
        if line and not line.startswith("#"):
            sha256, number, look, name = line.split()
            yield sha256, number, look, name.rsplit(".", 1)[
                0
            ], f"{number}.{name.rsplit('.', 1)[1]}"


def download(folder, sha256, number, name):
    path = folder / name
    if path.exists():
        return
    request = urllib.request.Request(
        URL.format(number=number), headers={"User-Agent": "raw-samples"}
    )
    with urllib.request.urlopen(request, timeout=180) as response:
        data = response.read()
    if hashlib.sha256(data).hexdigest() != sha256:
        raise ValueError(f"{name}: wrong checksum")
    partial = path.with_suffix(".part")
    partial.write_bytes(data)
    partial.replace(path)


def colors(path, cache):
    """The pairs of a file, or why there are none."""
    kept = cache / f"{path.stem}.npz"
    if kept.exists() and kept.stat().st_mtime > path.stat().st_mtime:
        data = np.load(kept)
        return data["x"], data["y"]
    try:
        x, y, _ = pairs(path)
    except Exception as exc:  # Unusual files are left out, whatever the reason.
        return f"{path.name}: {exc}"
    np.savez(kept, x=x.astype("f4"), y=y.astype("f4"))
    return x, y


def measure(look, photos, base=None):
    """The profile, and its error for cameras that it was not made from."""
    mono = look in MONO
    profile, _, _ = fit.fit([p for _, p in photos], base, mono)
    cameras = sorted({camera for camera, _ in photos})
    errors = []
    for part in range(min(3, len(cameras))) if len(cameras) > 1 else []:
        left_out = cameras[part::3]
        used = [p for camera, p in photos if camera not in left_out]
        other, _, _ = fit.fit(used, base, mono)
        errors += [error(other, *p) for camera, p in photos if camera in left_out]
    plain = [error(base, *p) for _, p in photos] if base else []
    return look, profile, errors, plain


def error(profile, x, y):
    """The mean difference once the brightness is matched, as Arciva does it.

    Rare colors count as much as common ones, which are mostly gray.
    """
    x, y = fit.thin(x, y, 600, np.random.default_rng(5))
    gains = np.arange(-2, 5, 0.1)
    each = [np.median(fit.difference(profile, x[::3], y[::3], g)) for g in gains]
    return float(np.mean(fit.difference(profile, x, y, gains[np.argmin(each)])))


def tidy(profile):
    return {
        key: [round(float(v), 4) for v in value]
        for key, value in profile.items()
        if key == "mix" or np.any(value)
    }


def report(look, photos, errors, plain):
    def middle(values):
        return np.median(values) if values else float("nan")

    print(
        f"{look:26} {len(photos):3} photos  unseen cameras: {middle(errors):.1f}, "
        f"worst {max(errors, default=float('nan')):.1f}, "
        f"first guess: {middle(plain):.1f}",
        flush=True,
    )


def main():
    folder = Path(sys.argv[1])
    cache = folder / "pairs"
    cache.mkdir(parents=True, exist_ok=True)
    listed = list(samples())
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda s: download(folder, s[0], s[1], s[4]), listed))
    files = [(look, camera, folder / name) for _, _, look, camera, name in listed]
    for path in sorted((folder / "own").glob("*/*/*")):
        files.append((f"{path.parts[-3]}/{path.parts[-2]}", f"own-{path.stem}", path))

    photos = {}
    spawn = multiprocessing.get_context("spawn")
    with ProcessPoolExecutor(3, mp_context=spawn) as pool:
        found = pool.map(colors, [f[2] for f in files], [cache] * len(files))
        for (look, camera, _), result in zip(files, found):
            if isinstance(result, str):
                print("left out", look, camera, result, flush=True)
            elif len(result[0]) >= 300:
                photos.setdefault(look, []).append((camera, result))
        standards = []
        for look in (
            "fujifilm/provia",
            "sony/standard",
            "canon/standard",
            "nikon/standard",
        ):
            standards += photos.get(look, [])[:8]
        photos = {
            look: found for look, found in photos.items() if len(found) >= ENOUGH_PHOTOS
        }
        _, standard, errors, _ = measure("/arciva-standard", standards)
        report("/arciva-standard", standards, errors, [])
        measured, guesses = {}, {}

        def add(names, base_of):
            tasks = [
                pool.submit(measure, look, photos[look], base_of(look))
                for look in names
            ]
            for task in as_completed(tasks):
                look, profile, errors, plain = task.result()
                report(look, photos[look], errors, plain)
                if look in CURVE_UNKNOWN:
                    guess = guesses[look]
                    mixed = {
                        name: (value + profile[name]) / 2
                        for name, value in guess.items()
                    }
                    guesses[look] = {
                        **mixed,
                        "curve": guess["curve"],
                        "toning": guess["toning"],
                    }
                elif look in MAIN or np.median(errors or [99]) <= CLEARLY * np.median(
                    plain or [99]
                ):
                    measured[look] = profile
                else:
                    print(f"{look:26} the description is closer")

        add(MAIN, lambda look: standard)
        by_maker = {}
        for look, profile in measured.items():
            maker, name = look.split("/")
            by_maker.setdefault(maker, {})[name] = profile
        for maker, names in looks.derived(by_maker).items():
            guesses |= {f"{maker}/{name}": profile for name, profile in names.items()}
        add(
            [look for look in photos if look not in MAIN],
            lambda look: None if look in MONO else guesses[look],
        )
    if "--check" in sys.argv:
        return

    standard = looks.change(standard, 0.96, 0.95)
    profiles = [
        {
            "id": "arciva-standard",
            "name": "Arciva Standard",
            "maker": "",
            "description": "Neutral, for the RAW files of all cameras",
            "origin": "measured",
            **tidy(standard),
        }
    ]
    for maker, names in looks.LOOKS.items():
        for name, (title, description) in names.items():
            known = measured.get(f"{maker}/{name}")
            profiles.append(
                {
                    "id": f"{maker}-{name}",
                    "name": title,
                    "maker": maker,
                    "description": description,
                    "origin": "approximated" if known is None else "measured",
                    **tidy(guesses[f"{maker}/{name}"] if known is None else known),
                }
            )
    lines = ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in profiles)
    TARGET.write_text(f"[\n{lines}\n]\n")

    # What `native/src/profile.rs` has to compute as well.
    rng = np.random.default_rng(3)
    rgb = model.GRAY * 2.0 ** rng.uniform(-6, 3, (24, 3))
    rgb[:6] = rgb[:6, :1]
    cases = []
    for profile in profiles:
        full = {k: np.zeros(n) for k, n in [("matrix", 6), ("toning", 6)]}
        full |= {
            k: np.zeros(model.TERMS)
            for k in ("chroma", "chroma_tilt", "hue", "hue_tilt", "light")
        }
        full |= {k: np.array(v) for k, v in profile.items() if isinstance(v, list)}
        cases.append(
            {"id": profile["id"], "shown": np.round(model.apply(full, rgb), 4).tolist()}
        )
    (TARGET.parent / "profile_cases.json").write_text(
        json.dumps({"linear": np.round(rgb, 6).tolist(), "cases": cases}) + "\n"
    )


if __name__ == "__main__":
    main()
