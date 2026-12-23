"""Catalogs of Capture One, which are SQLite databases, and their edits.

Capture One does not document them. Tables and columns that a version lacks are left
out.
"""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterator
from datetime import datetime, timezone
from typing import Any, Mapping

from .catalog import CatalogFile, CatalogNotes, CatalogPhoto, tree_paths
from .edits import PhotoFacts, crop_to_rect, curve_through, tidy
from .light import adjustment_for
from .record import PhotoRecord, Version, clean_keywords, clean_text, number

_COLORS = (None, "Red", "Orange", "Yellow", "Green", "Blue", "Pink", "Purple")
_ALBUMS = {"AlbumCollection", "ProjectCollection"}
_SMART = "SmartCollection"
_TRASH = "TrashCollection"
_VIDEOS = {"mov", "mp4", "m4v", "avi", "mts"}
#: The one above replaces values of those below it.
_LAYERS = ("VariantDefaultLayer", "VariantStyleLayer", "VariantAdjustmentLayer")
_LOCAL = "LocalAdjustmentsLayer"
_VALUES = (
    "ZEXPOSURE",
    "ZBRIGHTNESS",
    "ZCONTRAST",
    "ZSATURATION",
    "ZHIGHLIGHTRECOVERY",
    "ZSHADOWRECOVERY",
)
_CURVES = {
    "ZGRADATIONCURVE": "master",
    "ZGRADATIONCURVERED": "red",
    "ZGRADATIONCURVEGREEN": "green",
    "ZGRADATIONCURVEBLUE": "blue",
}
_FRAME = ("ZROTATION", "ZCROP", "ZFLIP")
_LAYER_COLUMNS = " ".join(
    ("Z_PK", "Z_ENT", "ZVARIANT", "ZWHITEBALANCE", *_FRAME, *_VALUES, *_CURVES)
)


def is_catalog(file: CatalogFile) -> bool:
    return file.has("ZIMAGE", "Z_PK", "ZIMAGEFILENAME") and file.has(
        "ZVARIANT", "Z_PK", "ZIMAGE"
    )


class CaptureOneCatalog:
    app = "capture-one"

    def __init__(self, file: CatalogFile) -> None:
        self._file = file
        self.notes = CatalogNotes()
        self._kinds = {
            row["Z_ENT"]: row["ZNAME"] for row in file.rows("ZENTITIES", "Z_ENT ZNAME")
        }
        self._places = {}
        for row in file.rows(
            "ZPATHLOCATION", "Z_PK ZRELATIVEPATH ZMACROOT ZWINROOT ZVOLUME"
        ):
            root = row["ZMACROOT"] or row["ZWINROOT"] or row["ZVOLUME"] or ""
            self._places[row["Z_PK"]] = (
                root.replace("\\", "/").rstrip("/"),
                (row["ZRELATIVEPATH"] or "").replace("\\", "/").strip("/"),
            )
        self._albums: dict[Any, str] = {}
        self._trash: set[Any] = set()
        collections, albums = {}, []
        for row in file.rows("ZCOLLECTION", "Z_PK Z_ENT ZNAME ZPARENT"):
            collections[row["Z_PK"]] = (row["ZNAME"], row["ZPARENT"])
            kind = self._kinds.get(row["Z_ENT"])
            if kind == _TRASH:
                self._trash.add(row["Z_PK"])
            elif kind == _SMART and row["ZNAME"]:
                self.notes.left["smart_albums"] += 1
            elif kind in _ALBUMS:
                albums.append(row["Z_PK"])
        # The list of all photos and the last import are collections, too.
        system = {
            row[name]
            for row in file.rows(
                "ZDOCUMENTCONTENT",
                "ZROOTCOLLECTION ZLASTIMPORTSCOLLECTION ZALLIMAGESCOLLECTION "
                "ZRECENTIMPORTSCOLLECTION ZRECENTCAPTURESCOLLECTION ZTRASHCOLLECTION",
            )
            for name in row.keys()
        }
        for id_ in system & set(collections):
            collections[id_] = (None, collections[id_][1])
        for id_ in albums:
            if id_ not in system and (names := tree_paths(collections, id_)):
                self._albums[id_] = "/".join(names)

    def close(self) -> None:
        self._file.close()

    def _links(self, table: str, column: str) -> dict[Any, list[Any]]:
        links: dict[Any, list[Any]] = defaultdict(list)
        for row in self._file.rows(table, f"ZCOLLECTION {column}"):
            links[row[column]].append(row["ZCOLLECTION"])
        return links

    def photos(self) -> Iterator[CatalogPhoto]:
        file = self._file
        variants: dict[Any, list[Any]] = defaultdict(list)
        for row in file.rows("ZVARIANT", "Z_PK ZIMAGE ZINDEX ZADJUSTMENTLAYER"):
            variants[row["ZIMAGE"]].append(row)
        metadata = {
            row["ZLAYER"]: row
            for row in file.rows(
                "ZVARIANTMETADATA",
                "ZLAYER ZBASIC_RATING ZCOLOR_TAG_INDEX ZCONTENT_KEYWORDS "
                "ZCONTENT_DESCRIPTION",
            )
        }
        of_image = self._links("ZIMAGEINCOLLECTION", "ZIMAGE")
        of_variant = self._links("ZVARIANTINCOLLECTION", "ZVARIANT")
        layers_of = file.places("ZVARIANTLAYER", "ZVARIANT")

        for image in file.rows(
            "ZIMAGE", "Z_PK ZIMAGEFILENAME ZIMAGELOCATION ZEXP_DATE ZISTRASHED"
        ):
            name = image["ZIMAGEFILENAME"]
            members = of_image.get(image["Z_PK"], [])
            if not name or number(image["ZISTRASHED"]) or self._trash & set(members):
                continue
            if name.rpartition(".")[2].lower() in _VIDEOS:
                self.notes.left["videos"] += 1
                continue
            versions: list[PhotoRecord] = []
            for variant in sorted(
                variants.get(image["Z_PK"], []), key=lambda row: row["ZINDEX"] or 0
            ):
                layers = [
                    layer
                    for place in layers_of.get(variant["Z_PK"], [])
                    for layer in file.rows(
                        "ZVARIANTLAYER", _LAYER_COLUMNS, "WHERE rowid = ?", (place,)
                    )
                ]
                versions.append(self._version(layers, metadata))
                members = [*members, *of_variant.get(variant["Z_PK"], [])]
            record = versions[0] if versions else PhotoRecord()
            for other in versions[1:]:
                record.keywords = clean_keywords([*record.keywords, *other.keywords])
                copy = Version(
                    **{key: getattr(other, key) for key in Version.__dataclass_fields__}
                )
                if not copy.is_empty:
                    record.copies.append(copy)
            record.albums = [
                self._albums[id_]
                for id_ in dict.fromkeys(members)
                if id_ in self._albums
            ]
            if (taken := number(image["ZEXP_DATE"])) and abs(taken) < 1e11:
                record.year = datetime.fromtimestamp(taken, timezone.utc).year
            root, folder = self._places.get(image["ZIMAGELOCATION"], ("", ""))
            self.notes.folders["/".join(filter(None, (root, folder)))] += 1
            yield CatalogPhoto("/".join(filter(None, (root, folder, name))), record)

    def _version(self, layers: list[Any], metadata: Mapping[Any, Any]) -> PhotoRecord:
        by_kind = {self._kinds.get(layer["Z_ENT"]): layer for layer in layers}
        record = PhotoRecord()
        for layer in reversed(layers):
            if row := metadata.get(layer["Z_PK"]):
                rating = int(number(row["ZBASIC_RATING"]) or 0)
                color = int(number(row["ZCOLOR_TAG_INDEX"]) or 0)
                record.rating = record.rating or max(rating, 0) or None
                if 0 < color < len(_COLORS):
                    record.label = record.label or _COLORS[color]
                record.keywords = record.keywords or _keywords(row["ZCONTENT_KEYWORDS"])
                record.description = record.description or clean_text(
                    row["ZCONTENT_DESCRIPTION"]
                )
        if _LOCAL in by_kind:
            self.notes.left["masks"] += 1
        settings = _settings([by_kind[kind] for kind in _LAYERS if kind in by_kind])
        if settings:
            record.edits, record.edits_of = settings, "capture-one"
        return record


def _keywords(text: Any) -> list[str]:
    """From rows like "Travel|Norway|Oslo||3", which name all levels."""
    words: list[str] = []
    for entry in str(text or "").split(","):
        path = entry.partition("||")[0].split("|")
        words += reversed(path)
    return clean_keywords(words)


def _numbers(text: Any, count: int) -> list[float] | None:
    values = [number(part) for part in re.split(r"[;,]", str(text or ""))][:count]
    if len(values) < count or None in values:
        return None
    return [value for value in values if value is not None]


def _settings(layers: list[Any]) -> dict[str, Any]:
    """What differs from the photo as the camera took it. The lowest layer comes
    first."""
    used: dict[str, Any] = {}
    for name in (*_VALUES, "ZWHITEBALANCE", *_FRAME, *_CURVES):
        for layer in reversed(layers):
            if layer[name] is not None and layer[name] != "":
                used[name] = layer[name]
                break
    default = layers[0] if layers else None
    for name in _VALUES:
        if name in used:
            value = number(used[name])
            if value is None or abs(value) < 0.001:
                del used[name]
            else:
                used[name] = value
    for name in _CURVES:
        points = [
            number(part) for part in re.split(r"[;,]", str(used.pop(name, "") or ""))
        ]
        if len(points) >= 4 and len(points) % 2 == 0 and None not in points:
            if max(point or 0 for point in points) <= 1:
                points = [255 * (point or 0) for point in points]
            if points[::2] == points[1::2] and points[0] == 0 and points[-1] == 255:
                continue
            used[name] = points
    if "ZWHITEBALANCE" in used:
        balance = _numbers(used.pop("ZWHITEBALANCE"), 3)
        camera = _numbers(default["ZWHITEBALANCE"], 3) if default is not None else None
        if balance and min(balance) > 0 and balance != camera:
            used["balance"] = balance
            if camera and min(camera) > 0:
                used["camera_balance"] = camera
    # Every photo has a frame. It says nothing alone, but is needed for a turn.
    frame = {name: used.pop(name) for name in _FRAME if name in used}
    if default is not None:
        original = {name: default[name] for name in _FRAME}
        if any(original.get(name) != value for name, value in frame.items()):
            used |= frame
            used["camera_rotation"] = number(original["ZROTATION"]) or 0
    return used


def quarters_of(settings: Mapping[str, Any]) -> int | None:
    """Quarters of a full turn, clockwise, from the file to what the user sees."""
    if "ZROTATION" not in settings:
        return None
    return round((number(settings["ZROTATION"]) or 0) / 90) % 4


def to_adjustments(
    settings: Mapping[str, Any], photo: PhotoFacts
) -> dict[str, Any] | None:
    """The adjustments for the photo as it is stored in its file, before any turn."""

    def get(name: str) -> float:
        return number(settings.get(name)) or 0.0

    result: dict[str, Any] = {
        "exposure": {
            "exposure": get("ZEXPOSURE") / 2.2 + get("ZBRIGHTNESS") / 100,
            "contrast": 1 + get("ZCONTRAST") / 100,
            # Both sliders rescue details, whatever their sign.
            "highlights": min(0.35 * get("ZHIGHLIGHTRECOVERY") / 100, 0),
            "shadows": 0.4 * get("ZSHADOWRECOVERY") / 100,
        }
    }
    temperature = tint = 0.0
    camera = photo.balance or settings.get("camera_balance")
    if (balance := settings.get("balance")) and camera:
        red, green, blue = (
            max(wanted / assumed, 0.01) ** (1 / 2.2)
            for wanted, assumed in zip(balance, camera)
        )
        temperature, tint = adjustment_for(red, green, blue)
    saturation = get("ZSATURATION") / 100
    result["color"] = {
        "temperature": temperature,
        "tint": tint,
        "saturation": min(saturation, 0),
        # Colors that are strong already hardly change there.
        "vibrance": min(1.5 * max(saturation, 0), 1),
    }
    curves = {
        channel: curve_through(settings.get(name) or [])
        for name, channel in _CURVES.items()
    }
    result["curves"] = {
        channel: {"points": points} for channel, points in curves.items() if points
    }

    size = photo.stored_size
    turn = get("ZROTATION")
    straighten = turn - 90 * round(turn / 90)
    frame = _numbers(settings.get("ZCROP"), 4)
    if frame:
        center, (width, height) = (frame[0], frame[1]), (frame[2], frame[3])
        if round(turn / 90) % 2:
            # Measured in the turned photo, but it is cropped before the turn here.
            width, height = height, width
        whole = (
            not straighten
            and abs(width - size[0]) < 0.01 * size[0]
            and abs(height - size[1]) < 0.01 * size[1]
        )
        if not whole:
            # The photo turns clockwise there, so the frame turns the other way.
            result["crop"] = crop_to_rect(center, (width, height), -straighten, size)
    elif straighten:
        center = (size[0] / 2, size[1] / 2)
        result["crop"] = crop_to_rect(center, size, -straighten, size)
    flip = int(get("ZFLIP"))
    if flip:
        result["geometry"] = {
            "flipHorizontal": bool(flip & 1),
            "flipVertical": bool(flip & 2),
        }
    return tidy(result)
