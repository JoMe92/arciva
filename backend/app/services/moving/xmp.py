"""XMP, which many programs write into photos or into files next to them."""

from __future__ import annotations

import re
import xml.etree.ElementTree as ElementTree
from typing import Any, Mapping

from . import adobe
from .record import (
    PhotoRecord,
    clean_keywords,
    clean_text,
    label_color,
    number,
)

_RDF = "{http://www.w3.org/1999/02/22-rdf-syntax-ns#}"
#: By the names exiftool gives them.
_NAMESPACES = {
    "http://ns.adobe.com/xap/1.0/": "xmp",
    "http://purl.org/dc/elements/1.1/": "dc",
    "http://ns.adobe.com/lightroom/1.0/": "lr",
    "http://ns.adobe.com/camera-raw-settings/1.0/": "crs",
    "http://ns.adobe.com/tiff/1.0/": "tiff",
    "http://ns.adobe.com/exif/1.0/": "exif",
    "http://ns.adobe.com/xmp/1.0/DynamicMedia/": "xmpDM",
    "http://darktable.sf.net/": "darktable",
}
_DARKTABLE_COLORS = ("Red", "Yellow", "Green", "Blue", "Purple")


class XmpError(ValueError):
    """The text is no XMP."""


def _name(tag: str) -> str | None:
    namespace, _, name = tag.removeprefix("{").partition("}")
    prefix = _NAMESPACES.get(namespace)
    return f"{prefix}:{name}" if prefix else None


def _value(element: ElementTree.Element) -> Any:
    """A text, or a list of texts. Of deeper structures only that they are there."""
    for kind in ("Bag", "Seq", "Alt"):
        if (entries := element.find(f"{_RDF}{kind}")) is not None:
            return [entry.text or "?" for entry in entries.findall(f"{_RDF}li")]
    if len(element):
        return ["?"]
    return element.text or ""


def read_xmp(text: str) -> PhotoRecord:
    # Entities could grow without limit, and no program writes them here.
    if "<!DOCTYPE" in text or "<!ENTITY" in text:
        raise XmpError("unexpected declaration")
    try:
        root = ElementTree.fromstring(re.sub(r"^\s*<\?xml[^>]*\?>", "", text.strip()))
    except (ElementTree.ParseError, ValueError) as exc:
        raise XmpError("not readable") from exc
    values: dict[str, Any] = {}
    for description in root.iter(f"{_RDF}Description"):
        for tag, value in description.attrib.items():
            if name := _name(tag):
                values.setdefault(name, value)
        for child in description:
            if name := _name(child.tag):
                values.setdefault(name, _value(child))
    return _record(values)


def _first(value: Any) -> Any:
    return value[0] if isinstance(value, list) and value else value


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else [value] if value else []


def _record(values: Mapping[str, Any]) -> PhotoRecord:
    rating = number(_first(values.get("xmp:Rating")))
    label = clean_text(_first(values.get("xmp:Label")))
    if not label_color(label):
        for index in _list(values.get("darktable:colorlabels")):
            if str(index).isdigit() and int(index) < len(_DARKTABLE_COLORS):
                label = _DARKTABLE_COLORS[int(index)]
                break
    pick = 0
    for name in ("xmpDM:pick", "lr:Pick"):
        pick = pick or int(number(_first(values.get(name))) or 0)
    if rating is not None and rating < 0:
        pick = -1
    settings = {
        name.removeprefix("crs:"): value
        for name, value in values.items()
        if name.startswith("crs:")
    }
    edits = adobe.used_settings(settings)
    orientation = number(_first(values.get("tiff:Orientation")))
    keywords = _list(values.get("dc:subject"))
    if not keywords:
        for path in _list(values.get("lr:hierarchicalSubject")):
            keywords += str(path).split("|")[::-1]
    return PhotoRecord(
        rating=min(int(rating), 5) if rating and rating > 0 else None,
        label=label,
        pick=max(min(pick, 1), -1),
        edits_of="adobe" if edits else None,
        edits=edits,
        orientation=int(orientation) if orientation in range(1, 9) else None,
        keywords=clean_keywords(
            word for word in keywords if not str(word).startswith("darktable|")
        ),
        description=clean_text(_first(values.get("dc:description"))),
    )


#: Names exiftool uses, if they are not the last part of ours.
_EXIFTOOL = {
    "XMP:Rating": "xmp:Rating",
    "XMP:Label": "xmp:Label",
    "XMP:Subject": "dc:subject",
    "XMP:HierarchicalSubject": "lr:hierarchicalSubject",
    "XMP:Pick": "xmpDM:pick",
    "XMP:Colorlabels": "darktable:colorlabels",
}
_NOT_EDITS = {
    "XMP:Rating",
    "XMP:Label",
    "XMP:Orientation",
    "XMP:Subject",
    "XMP:Description",
}


def record_in_photo(metadata: Mapping[str, Any] | None) -> PhotoRecord:
    """What is in the photo itself, from the tags exiftool found."""
    data = metadata or {}
    values: dict[str, Any] = {
        ours: data[name] for name, ours in _EXIFTOOL.items() if name in data
    }
    if "XMP:ProcessVersion" in data or "XMP:HasSettings" in data:
        values |= {
            f"crs:{name.removeprefix('XMP:')}": value
            for name, value in data.items()
            if name.startswith("XMP:") and name not in _NOT_EDITS
        }
        if "XMP:ColorTemperature" in data:
            values["crs:Temperature"] = data["XMP:ColorTemperature"]
    if "xmp:Rating" not in values and "EXIF:Rating" in data:
        values["xmp:Rating"] = data["EXIF:Rating"]
    record = _record(values)
    if not record.keywords:
        record.keywords = clean_keywords(_list(data.get("IPTC:Keywords")))
    return record
