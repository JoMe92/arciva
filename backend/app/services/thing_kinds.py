"""The kinds of things Arciva finds in photos, and the words people use for them."""

from __future__ import annotations

import re
import tomllib
from pathlib import Path
from typing import NamedTuple

PERSON = "person"
#: Not a thing, but the photo as a whole.
WHOLE = "photo"

_DATA = tomllib.loads(
    (Path(__file__).resolve().parents[1] / "knowledge" / "things.toml").read_text(
        "utf-8"
    )
)
#: The names the detector has for what it finds, in its order.
DETECTED: list[str] = _DATA["detected"]


class Group(NamedTuple):
    #: In filters and requests.
    key: str
    name: str
    animal: bool
    words: frozenset[str]
    labels: tuple[str, ...]


def _group(data: dict) -> Group:
    name = data["name"]
    return Group(
        key=re.sub(r"[^a-z]+", "-", name.lower()),
        name=name,
        animal=data.get("animal", False),
        words=frozenset(word.casefold() for word in (name, *data.get("words", []))),
        labels=tuple(data.get("labels", [name])),
    )


GROUPS = {group.key: group for group in map(_group, _DATA["group"])}
_BY_LABEL = {label: group for group in GROUPS.values() for label in group.labels}


def group_of(label: str) -> Group | None:
    return _BY_LABEL.get(label)


def kind_of(label: str) -> str:
    """``person``, ``animal`` or ``thing``."""
    group = group_of(label)
    if group and group.key == PERSON:
        return PERSON
    return "animal" if group and group.animal else "thing"


def mentioned(text: str) -> dict[str, set[str]]:
    """For each word of a search, the groups that it may mean, by their keys.

    "traffic light" means the group of this name, but "light" alone does not.
    """
    words = text.casefold().split()
    found: dict[str, set[str]] = {}
    for group in GROUPS.values():
        for term in group.words:
            parts = term.split()
            for start in range(len(words) - len(parts) + 1):
                if words[start : start + len(parts)] == parts:
                    for word in parts:
                        found.setdefault(word, set()).add(group.key)
    return found
