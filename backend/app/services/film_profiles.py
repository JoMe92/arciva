"""Films and print styles for scans, and how one develops a scan.

The interface has the same in `film/profiles.ts`. A test of it compares both.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Literal, NamedTuple

from .. import schemas

Kind = Literal["color", "bw", "slide"]

_FILE = Path(__file__).resolve().parents[1] / "knowledge" / "film_profiles.json"
_DATA = json.loads(_FILE.read_text("utf-8"))


class FilmProfile(NamedTuple):
    id: str
    name: str
    description: str
    kinds: tuple[Kind, ...]
    paper: dict[str, Any]

    @property
    def is_stock(self) -> bool:
        """Follows a known film instead of a way to print."""
        return self.id.startswith("film-")


PROFILES: dict[str, FilmProfile] = {
    entry["id"]: FilmProfile(
        entry["id"],
        entry["name"],
        entry["description"],
        tuple(entry["kinds"]),
        schemas.FilmPaper.model_validate(entry["paper"]).model_dump(mode="json"),
    )
    for entry in _DATA["profiles"]
}
#: What a scan gets when it is developed for the first time.
FIRST: dict[Kind, str] = _DATA["first"]


def named(name: str) -> list[FilmProfile]:
    """The profile with this name, or all whose names have all of its words."""
    words = name.casefold().replace("-", " ").split()
    found = []
    for profile in PROFILES.values():
        known = profile.name.casefold().replace("-", " ")
        if known == " ".join(words):
            return [profile]
        if words and set(words) <= set(known.split()):
            found.append(profile)
    return found


def with_profile(film: dict[str, Any], id_: str) -> dict[str, Any]:
    """The film with another profile. Its other values stay."""
    return {**film, "profile": id_, "paper": PROFILES[id_].paper}


def started(
    found: dict[str, Any], before: dict[str, Any] | None, id_: str | None
) -> dict[str, Any]:
    """A scan with the values that were found for it, as `startFilm` of the interface.
    What was chosen before stays if it suits the kind of film."""
    before, kind = before or {}, found["kind"]
    measured = ("kind", "black", "white", "brightness", "temperature", "tint")
    chosen = ("contrast", "blacks", "whites", "saturation")
    film = {name: found[name] for name in measured}
    film |= {name: before[name] for name in chosen if name in before}
    known = PROFILES.get(before.get("profile") or "")
    if not id_:
        id_ = known.id if known and kind in known.kinds else FIRST[kind]
    return with_profile(film, id_)
