"""What another program knows about a photo, in the same form for all of them."""

from __future__ import annotations

import unicodedata
from dataclasses import asdict, dataclass, field
from pathlib import PurePosixPath
from typing import Any, Iterable, Mapping

#: The colors of Arciva by the names other programs use, which depend on their language.
_LABELS = {
    "Red": "red rot rouge rojo rosso vermelho rood röd czerwony",
    "Yellow": "yellow gelb jaune amarillo giallo amarelo geel gul żółty",
    "Green": "green grün gruen vert verde groen grön zielony",
    "Blue": "blue blau bleu azul blu blauw blå niebieski",
    "Purple": "purple lila violett violet morado púrpura purpura viola roxo paars",
}
LABELS = {name: label for label, names in _LABELS.items() for name in names.split()}
MAX_KEYWORDS = 200
MAX_KEYWORD = 200
MAX_DESCRIPTION = 5000


@dataclass
class Version:
    """Rating and edits. A photo can have several, like the virtual copies of
    Lightroom."""

    rating: int | None = None
    #: As the other program calls it.
    label: str | None = None
    #: 1 for picked, -1 for rejected.
    pick: int = 0
    #: "adobe" or "capture-one", with the settings in the form of that program.
    edits_of: str | None = None
    edits: dict[str, Any] = field(default_factory=dict)
    #: The orientation the photo has there, as in EXIF.
    orientation: int | None = None

    @property
    def is_empty(self) -> bool:
        return not (self.rating or self.label or self.pick or self.edits)


@dataclass
class PhotoRecord(Version):
    keywords: list[str] = field(default_factory=list)
    description: str | None = None
    #: Each with the folders it is in, like "Travel/Norway".
    albums: list[str] = field(default_factory=list)
    copies: list[Version] = field(default_factory=list)
    year: int | None = None

    def to_json(self) -> dict[str, Any]:
        """Without what is not known, because a catalog has many photos."""
        data = _known(asdict(self))
        if copies := [_known(asdict(copy)) for copy in self.copies]:
            data["copies"] = copies
        return data

    @classmethod
    def from_json(cls, data: Mapping[str, Any]) -> PhotoRecord:
        values = {key: data[key] for key in cls.__dataclass_fields__ if key in data}
        values["copies"] = [Version(**copy) for copy in data.get("copies", [])]
        return cls(**values)

    def add(self, other: PhotoRecord) -> None:
        """Fill in what is not known yet."""
        for name in ("rating", "label", "pick", "description", "orientation", "year"):
            if not getattr(self, name):
                setattr(self, name, getattr(other, name))
        if not self.edits:
            self.edits, self.edits_of = other.edits, other.edits_of
        self.keywords = clean_keywords([*self.keywords, *other.keywords])
        self.albums = list(dict.fromkeys([*self.albums, *other.albums]))


def _known(data: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in data.items() if value not in (None, 0, [], {})}


def label_color(name: str | None) -> str | None:
    """The label in Arciva, or None if it has no such color."""
    return LABELS.get((name or "").strip().casefold())


def _storable(value: Any) -> str:
    """Without what a database refuses."""
    return str(value).replace("\0", "").encode("utf-8", "replace").decode()


def clean_keywords(words: Iterable[Any]) -> list[str]:
    seen: dict[str, str] = {}
    for word in words:
        text = " ".join(_storable(word).split())[:MAX_KEYWORD]
        if text:
            seen.setdefault(text.casefold(), text)
    return list(seen.values())[:MAX_KEYWORDS]


def clean_text(value: Any) -> str | None:
    text = _storable(value).strip() if value else ""
    return text[:MAX_DESCRIPTION] or None


def normal_path(path: str) -> str:
    """The same for one file, whichever system and program wrote its path."""
    text = unicodedata.normalize("NFC", path.replace("\\", "/")).casefold()
    return "/".join(part for part in text.split("/") if part not in ("", "."))


def file_name(path: str) -> str:
    return PurePosixPath(normal_path(path)).name


def number(value: Any) -> float | None:
    """A finite number, whatever the other program stored it as."""
    if isinstance(value, bool) or value is None:
        return None
    try:
        result = float(value)
    except (TypeError, ValueError):
        return None
    return result if abs(result) < 1e12 else None
