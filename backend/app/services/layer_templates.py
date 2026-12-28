"""Templates for layers as the assistant uses them: those of Arciva and of the user.

The interface has the ones of Arciva in `layers/templates.ts`. A test of it compares both.
What a template needs decides what the assistant can do with it: some apply at once, some
need a place in the photo, and some are painted, which only the user does.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Literal, NamedTuple
from uuid import uuid4

from .. import schemas

_FILE = Path(__file__).resolve().parents[1] / "knowledge" / "layer_templates.json"

Mask = list[dict[str, Any]]
Need = Literal["nothing", "place", "paint"]

#: Says how strong a layer is where the user has not painted yet: not at all.
_WAITING = {"type": "brush", "strokes": []}
#: With what the assistant can say where a layer applies. It never paints.
PLACES = ("linear", "radial", "sky", "object", "outline")


class TemplateLayer(NamedTuple):
    #: What the interface knows the brush and its hint by.
    preset: str
    settings: schemas.PresetLayer
    need: Need
    #: How soft a circle is, if nothing else was said.
    feather: float | None = None


class Template(NamedTuple):
    name: str
    own: bool
    #: What the user does next, if it is painted.
    next: str
    layers: list[TemplateLayer]

    def needs(self, need: Need) -> bool:
        return any(layer.need == need for layer in self.layers)

    @property
    def names(self) -> list[str]:
        return [layer.settings.name for layer in self.layers]


def _need_of(settings: schemas.PresetLayer, own: bool) -> Need:
    if settings.start == "brush":
        return "paint"
    if settings.start in ("object", "background"):
        return "place"
    # Gradients and ranges are saved with the templates of users.
    return "nothing" if own or settings.start == "whole" else "place"


def _built_in() -> list[Template]:
    templates = []
    for entry in json.loads(_FILE.read_text("utf-8")):
        layers = []
        for layer in entry["layers"]:
            settings = schemas.PresetLayer.model_validate(layer)
            need = _need_of(settings, own=False)
            feather = layer.get("feather")
            layers.append(TemplateLayer(layer["preset"], settings, need, feather))
        templates.append(Template(entry["name"], False, entry["next"], layers))
    return templates


BUILT_IN = _built_in()


def of_user(preset: dict[str, Any]) -> Template:
    """From an answer of `/v1/layer-presets`."""
    saved = schemas.LayerPresetOut.model_validate(preset)
    layers = [
        TemplateLayer(str(saved.id), settings, _need_of(settings, own=True))
        for settings in saved.group
        or [schemas.PresetLayer.model_validate(saved.model_dump())]
    ]
    return Template(saved.name, True, "Paint where it applies.", layers)


def _free_name(name: str, taken: set[str]) -> str:
    """As `freeName` of the interface: `Sky`, then `Sky 2`."""
    found = re.fullmatch(r"(.*\S) (\d{1,3})", name)
    base, number = (found[1], int(found[2])) if found else (name, 1)
    while name in taken:
        number += 1
        name = f"{base[:56]} {number}"
    return name


def _all_but(parts: Mask) -> Mask:
    """The opposite of a mask. Not (a or b) is the same as not a and not b."""
    turned: Mask = []
    for part in parts:
        op, invert = "add", not part["invert"]
        if turned and part["op"] == "add":
            op = "intersect"
        elif turned and part["op"] == "subtract":
            # What was taken away from the object is background as it is.
            invert = part["invert"]
        turned.append({**part, "op": op, "invert": invert})
    return turned


def softened(template: Template, area: Mask) -> Mask:
    """The circles of the assistant are as soft as those that a user draws."""
    feather = next((x.feather for x in template.layers if x.feather is not None), None)
    if feather is None:
        return area
    return [
        {"feather": feather, **part} if part.get("type") == "radial" else part
        for part in area
    ]


def layers_of(
    template: Template, names: list[str], place: Mask, there: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """New layers for a photo that has the layers `there`, the lowest first."""
    taken = {layer.get("name") or "" for layer in there}
    made = []
    for number, (preset, settings, need, _) in enumerate(template.layers):
        wanted = names[number].strip() if number < len(names) else ""
        name = _free_name(wanted[:60] or settings.name, taken)
        taken.add(name)
        saved = settings.model_dump(mode="json", exclude_none=True)
        first: Mask = []
        if need == "paint":
            first = [dict(_WAITING)]
        elif need == "place":
            first = _all_but(place) if settings.start == "background" else place
        made.append(
            {
                "id": uuid4().hex[:12],
                "name": name,
                "enabled": True,
                "opacity": settings.opacity,
                "adjustments": saved["adjustments"],
                "mask": [*first, *saved["mask"]],
                "preset": preset,
            }
        )
    return made
