"""What the search and the filters of the library know about a photo."""

from __future__ import annotations

import calendar
from collections.abc import Mapping, Sequence
from typing import Any, NamedTuple
from uuid import UUID

from sqlalchemy import ColumnElement, func, or_, select

from .. import models

_LENS_TAGS = ("EXIF:LensModel", "XMP:Lens", "Composite:LensID", "MakerNotes:LensType")
_TEXT_TAGS = (
    "IPTC:Keywords",
    "XMP:Subject",
    "IPTC:ObjectName",
    "XMP:Title",
    "IPTC:Caption-Abstract",
    "XMP:Description",
    "EXIF:ImageDescription",
    "EXIF:Artist",
)
_MAX_NAME = 255
_MAX_WORDS = 10
_MONTHS = {
    name.lower(): number
    for names in (calendar.month_name, calendar.month_abbr)
    for number, name in enumerate(names)
    if name
}


class PhotoIndex(NamedTuple):
    camera: str | None
    lens: str | None
    #: Never None, so that a missing value means "not read yet".
    search_terms: str


def _text(value: Any) -> str:
    if isinstance(value, list):
        return " ".join(filter(None, map(_text, value)))
    return " ".join(str(value).split()) if isinstance(value, (str, int, float)) else ""


def build_index(metadata: Mapping[str, Any] | None) -> PhotoIndex:
    data = metadata or {}
    make, model = _text(data.get("EXIF:Make")), _text(data.get("EXIF:Model"))
    # Many models repeat the maker: "Canon" and "Canon EOS R5".
    if make and not model.lower().startswith(make.split()[0].lower()):
        model = f"{make} {model}".strip()
    lens = next(
        # Some cameras store the number of the lens only.
        (
            name
            for tag in _LENS_TAGS
            if (name := _text(data.get(tag))) and any(c.isalpha() for c in name)
        ),
        "",
    )
    words = dict.fromkeys(filter(None, (_text(data.get(tag)) for tag in _TEXT_TAGS)))
    return PhotoIndex(
        model[:_MAX_NAME] or None, lens[:_MAX_NAME] or None, " ".join(words)
    )


def index_photo(asset: models.Asset) -> None:
    index = build_index(asset.metadata_json)
    asset.camera, asset.lens, asset.search_terms = index


def search_condition(
    text: str,
    photo_date: ColumnElement[Any],
    projects: Sequence[tuple[UUID, str, list[str] | None]],
) -> list[ColumnElement[bool]]:
    """Every word must match something: a name, a word of the metadata or the date.

    The projects are those of the user, with title and tags. Words may match
    different projects of a photo.
    """
    columns = (
        models.Asset.original_filename,
        models.Asset.camera,
        models.Asset.lens,
        models.Asset.search_terms,
    )
    names = [
        (id_, "\n".join([title, *(tags or [])]).casefold())
        for id_, title, tags in projects
    ]
    conditions = []
    for word in text.split()[:_MAX_WORDS]:
        matches = [column.icontains(word, autoescape=True) for column in columns]
        if found := [id_ for id_, name in names if word.casefold() in name]:
            matches.append(
                models.Asset.id.in_(
                    select(models.ProjectAsset.asset_id).where(
                        models.ProjectAsset.project_id.in_(found),
                        models.ProjectAsset.removed_at.is_(None),
                    )
                )
            )
        if month := _MONTHS.get(word.lower().rstrip(".,")):
            matches.append(func.extract("month", photo_date) == month)
        if len(word) == 4 and word.isascii() and word.isdigit():
            matches.append(func.extract("year", photo_date) == int(word))
        conditions.append(or_(*matches))
    return conditions
