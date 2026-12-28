"""Builds the map that comes with Arciva from Natural Earth, which is public domain.

    python tools/world_map/build.py FOLDER

The folder needs ne_50m_land, ne_50m_lakes, ne_50m_admin_0_boundary_lines_land and
ne_10m_populated_places as .geojson, from
https://github.com/nvkelso/natural-earth-vector/tree/master/geojson
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

TARGET = Path(__file__).parents[2] / "frontend/src/assets/world-map.json"
#: About 1 km, which is finer than the lines themselves.
DECIMALS = 2


def load(folder: Path, name: str) -> list[dict[str, Any]]:
    return json.loads((folder / f"{name}.geojson").read_text("utf-8"))["features"]


def line(points: list[list[float]]) -> list[list[float]]:
    """Latitude first, as Leaflet wants it, without points that are the same now."""
    result: list[list[float]] = []
    for longitude, latitude, *_ in points:
        point = [round(latitude, DECIMALS), round(longitude, DECIMALS)]
        if not result or point != result[-1]:
            result.append(point)
    return result


def shapes(features: list[dict[str, Any]]) -> list[Any]:
    found: list[Any] = []
    for feature in features:
        geometry = feature["geometry"]
        parts = geometry["coordinates"]
        if not geometry["type"].startswith("Multi"):
            parts = [parts]
        if geometry["type"].endswith("Polygon"):
            found += [[line(ring) for ring in part] for part in parts]
        else:
            found += [line(part) for part in parts]
    return found


def german(town: dict[str, Any]) -> list[str]:
    """The German name, if it is another one."""
    name = town["NAME_DE"]
    # Nobody calls it "New York City" on a map.
    if not name or name in (town["NAME"], f"{town['NAME']} City"):
        return []
    return [name]


def towns(folder: Path) -> list[list[Any]]:
    """The most important first, with the zoom from which they are shown."""
    found = sorted(
        (
            feature["properties"]
            for feature in load(folder, "ne_10m_populated_places")
        ),
        key=lambda town: (town["MIN_ZOOM"], -town["POP_MAX"]),
    )
    return [
        [
            town["NAME"],
            round(town["LATITUDE"], DECIMALS),
            round(town["LONGITUDE"], DECIMALS),
            town["MIN_ZOOM"],
            *german(town),
        ]
        for town in found
    ]


def main(folder: Path) -> None:
    world = {
        "land": shapes(load(folder, "ne_50m_land")),
        "lakes": shapes(load(folder, "ne_50m_lakes")),
        "borders": shapes(load(folder, "ne_50m_admin_0_boundary_lines_land")),
        "towns": towns(folder),
    }
    TARGET.write_text(
        json.dumps(world, ensure_ascii=False, separators=(",", ":")) + "\n", "utf-8"
    )


if __name__ == "__main__":
    main(Path(sys.argv[1]))
