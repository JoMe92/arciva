"""What the assistant knows about photography and photographers.

The entries are files, each with the pages they were checked against. So the assistant
repeats them instead of relying on its memory, and says so where they end.
"""

from __future__ import annotations

import difflib
import math
import tomllib
import unicodedata
from functools import cache
from pathlib import Path
from typing import Any

import numpy as np

from .look_match import FAMILIES, Look

_FOLDER = Path(__file__).parent.parent / "knowledge"


@cache
def photography() -> dict[str, dict[str, Any]]:
    return tomllib.loads((_FOLDER / "photography.toml").read_text("utf-8"))


@cache
def photographers() -> dict[str, dict[str, Any]]:
    return tomllib.loads((_FOLDER / "photographers.toml").read_text("utf-8"))


def _plain(name: str) -> str:
    """Without accents, punctuation and capitals."""
    letters = unicodedata.normalize("NFKD", name).casefold()
    kept = (c if c.isalnum() else " " for c in letters if not unicodedata.combining(c))
    return " ".join("".join(kept).split())


@cache
def _names() -> dict[str, str]:
    names: dict[str, str] = {}
    for name, entry in photographers().items():
        # A last name is enough, as long as only one has it.
        for known in (name, *entry.get("aliases", ()), name.rsplit(" ", 1)[-1]):
            names.setdefault(_plain(known), name)
    return names


def find_photographer(name: str) -> str | None:
    """The name in the library, also with small mistakes in the spelling."""
    names, wanted = _names(), _plain(name)
    if wanted in names:
        return names[wanted]
    # Full names only. Among last names, somebody else is often just one letter away.
    full = [known for known in names if " " in known]
    close = difflib.get_close_matches(wanted, full, n=1, cutoff=0.88)
    return names[close[0]] if close and " " in wanted else None


def look_of(name: str) -> tuple[Look, float]:
    """How the photos of a photographer look, and how far to go towards that."""
    entry = photographers()[name]["look"]
    look = Look(
        tones=np.array(entry["tones"], dtype=float),
        chroma=np.array(entry.get("chroma", (0, 0, 0)), dtype=float),
        tints=np.array(entry["tints"], dtype=float),
        tint_trust=np.ones(3),
        families=np.zeros((len(FAMILIES), 4)),
        monochrome="chroma" not in entry,
        extras=entry.get("extras", {}),
        families_by=entry.get("families", {}),
        style=True,
    )
    return look, entry["strength"]


# Numbers that nobody should estimate

#: Crop factor and circle of confusion in millimeters.
SENSORS = {
    "full frame": (1.0, 0.030),
    "APS-C": (1.5, 0.020),
    "APS-C Canon": (1.6, 0.019),
    "Micro Four Thirds": (2.0, 0.015),
    "1 inch": (2.7, 0.011),
    "medium format 44x33": (0.79, 0.038),
}


def _meters(value: float) -> str:
    return f"{value:.2f} m" if value < 10 else f"{value:.0f} m"


def _seconds(value: float) -> str:
    if value >= 60:
        return f"{value / 60:.1f} min"
    return f"{value:.2g} s" if value >= 0.4 else f"1/{1 / value:.0f} s"


def camera_math(
    sensor: str,
    focal_length: float | None = None,
    aperture: float | None = None,
    distance: float | None = None,
    shutter: float | None = None,
    stops: float | None = None,
) -> list[str]:
    """Everything that follows from the given values. Lengths in mm, distance in m."""
    crop, blur = SENSORS[sensor]
    lines = []
    if focal_length:
        same = focal_length * crop
        across = 2 * math.degrees(math.atan(36 / crop / (2 * focal_length)))
        lines.append(f"Horizontal angle of view: {across:.0f} degrees")
        if crop != 1:
            lines.append(f"Same view as {same:.0f} mm on full frame")
        lines.append(f"Longest time by hand by the old rule: {_seconds(1 / same)}")
        lines.append(f"Stars as points by the rule of 500: {500 / same:.0f} s")
    if aperture and crop != 1:
        lines.append(
            f"Same depth of field as f/{aperture * crop:.1f} on full frame, "
            f"with the exposure of f/{aperture:g}"
        )
    if focal_length and aperture:
        hyperfocal = focal_length**2 / (aperture * blur) + focal_length
        lines.append(
            f"Hyperfocal distance: {_meters(hyperfocal / 1000)}; focused there, sharp "
            f"from {_meters(hyperfocal / 2000)} to infinity"
        )
        if distance and distance * 1000 > focal_length:
            away = distance * 1000
            near = away * (hyperfocal - focal_length)
            near /= hyperfocal + away - 2 * focal_length
            far = math.inf
            if away < hyperfocal:
                far = away * (hyperfocal - focal_length) / (hyperfocal - away)
            depth = "endless" if far == math.inf else _meters((far - near) / 1000)
            end = "infinity" if far == math.inf else _meters(far / 1000)
            lines.append(
                f"Focused at {distance:g} m: sharp from {_meters(near / 1000)} to {end}, "
                f"depth of field {depth}"
            )
        lines.append(f"Counted as sharp: blur up to {blur:.3f} mm on the sensor")
    if stops is not None:
        lines.append(f"{stops:g} stops are {2**stops:g} times the light")
        if shutter:
            lines.append(
                f"{_seconds(shutter)} becomes {_seconds(shutter * 2**stops)} with a "
                f"filter of {stops:g} stops"
            )
        if aperture and aperture * 2 ** (stops / 2) <= 64:
            lines.append(
                f"f/{aperture:g} closed by {stops:g} stops: "
                f"f/{aperture * 2 ** (stops / 2):.1f}"
            )
    return lines
