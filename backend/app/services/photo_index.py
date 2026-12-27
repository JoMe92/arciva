"""What the search and the filters of the library know about a photo."""

from __future__ import annotations

import calendar
import re
import unicodedata
from collections.abc import Collection, Mapping, Sequence
from types import MappingProxyType
from typing import Any, NamedTuple
from uuid import UUID

from sqlalchemy import ColumnElement, and_, func, or_, select

from .. import models
from ..sql import has_word, on_server_clock
from .photo_source import KIND_WORDS, PHONE, SEARCH_WORDS, source_condition
from .word_forms import is_in, is_short, other_forms, without_fillers

# Capture date, or the import date for photos without one. The first is the time on the
# clock of the camera, so the second must be the time on the clock here, not UTC.
PHOTO_DATE = func.coalesce(
    models.Asset.taken_at, on_server_clock(models.Asset.created_at)
)

_LENS_TAGS = ("EXIF:LensModel", "XMP:Lens", "Composite:LensID", "MakerNotes:LensType")
_KEYWORD_TAGS = ("IPTC:Keywords", "XMP:Subject")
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
_TITLE_TAGS = ("XMP:Title", "IPTC:ObjectName")
_COPYRIGHT_TAGS = ("XMP:Rights", "IPTC:CopyrightNotice", "EXIF:Copyright")
DESCRIPTION_TAG = "XMP:Description"
_DESCRIPTION_TAGS = (DESCRIPTION_TAG, "IPTC:Caption-Abstract")
#: What the search must not find any more if the user wrote something else.
_REPLACED_TAGS = {
    "title": _TITLE_TAGS,
    "caption": (*_DESCRIPTION_TAGS, "EXIF:ImageDescription"),
    "keywords": _KEYWORD_TAGS,
}
#: Besides camera and lens. A number alone would match far too much.
_FILM_WORDS = ("stock", "format", "roll", "process", "lab", "scanner")
_MAX_NAME = 255
_MAX_WORDS = 10
_GERMAN_MONTHS = (
    "januar jan jänner jaenner",
    "februar feb feber",
    "märz mär mrz maerz",
    "april apr",
    "mai",
    "juni jun",
    "juli jul",
    "august aug",
    "september sep sept",
    "oktober okt",
    "november nov",
    "dezember dez",
)


class PhotoIndex(NamedTuple):
    camera: str | None
    lens: str | None
    #: Everything the search finds in the photo, in the form of the words searched
    #: for. SQLite itself ignores the case of ASCII letters only.
    search_terms: str
    latitude: float | None = None
    longitude: float | None = None


def _degrees(metadata: Mapping[str, Any], name: str, limit: int) -> float | None:
    for group in ("Composite", "XMP", "EXIF"):
        value = metadata.get(f"{group}:{name}")
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            continue
        # Only the EXIF tag has the direction in a tag of its own.
        if group == "EXIF" and metadata.get(f"EXIF:{name}Ref") in ("S", "W"):
            value = -abs(value)
        if abs(value) <= limit:
            return float(value)
    return None


def photo_place(
    metadata: Mapping[str, Any] | None,
    chosen: Mapping[str, Any] | None = None,
) -> tuple[float, float] | tuple[None, None]:
    """Latitude and longitude, chosen by the user or in the file."""
    if chosen:
        return chosen["latitude"], chosen["longitude"]
    latitude = _degrees(metadata or {}, "GPSLatitude", 90)
    longitude = _degrees(metadata or {}, "GPSLongitude", 180)
    # Cameras without a signal write zeros, a place in the sea.
    if latitude is None or longitude is None or not (latitude or longitude):
        return None, None
    return latitude, longitude


def _text(value: Any) -> str:
    if isinstance(value, list):
        return " ".join(filter(None, map(_text, value)))
    return " ".join(str(value).split()) if isinstance(value, (str, int, float)) else ""


def normalize(text: str) -> str:
    return unicodedata.normalize("NFKC", text).casefold()


def search_form(text: str) -> str:
    """How the search compares words: "umlaut" and "Ümläut" are the same.

    Only accents of Latin letters and the like go. Signs that make another letter of
    other scripts stay.
    """
    letters = unicodedata.normalize("NFD", normalize(text))
    return unicodedata.normalize("NFC", _ACCENTS.sub("", letters))


_ACCENTS = re.compile("[\u0300-\u036f]")
#: In both languages at any time. What a user types is often not that of the interface.
_MONTHS = {
    search_form(name): number
    for number in range(1, 13)
    for name in (
        calendar.month_name[number],
        calendar.month_abbr[number],
        *_GERMAN_MONTHS[number - 1].split(),
    )
}


def _first_text(metadata: Mapping[str, Any] | None, tags: Sequence[str]) -> str | None:
    texts = (_text((metadata or {}).get(tag)) for tag in tags)
    return next(filter(None, texts), None)


def photo_title(
    metadata: Mapping[str, Any] | None, texts: Mapping[str, Any] | None = None
) -> str | None:
    if texts and "title" in texts:
        return texts["title"] or None
    return _first_text(metadata, _TITLE_TAGS)


def photo_copyright(
    metadata: Mapping[str, Any] | None, texts: Mapping[str, Any] | None = None
) -> str | None:
    if texts and "copyright" in texts:
        return texts["copyright"] or None
    return _first_text(metadata, _COPYRIGHT_TAGS)


def photo_description(
    metadata: Mapping[str, Any] | None, texts: Mapping[str, Any] | None = None
) -> str | None:
    """Written by a person or by Claude. Cameras use another tag for their name."""
    if texts and "caption" in texts:
        return texts["caption"] or None
    for tag in _DESCRIPTION_TAGS:
        text = (metadata or {}).get(tag)
        if isinstance(text, str) and text.strip():
            return text.strip()
    return None


def keep_description(
    metadata: dict[str, Any] | None, known: Mapping[str, Any] | None
) -> dict[str, Any] | None:
    """The metadata read from a file, with a description only the library has.

    That of a RAW file is in a sidecar, which is not read.
    """
    text = photo_description(known)
    if not text or photo_description(metadata):
        return metadata
    return {**(metadata or {}), DESCRIPTION_TAG: text}


def photo_keywords(
    metadata: Mapping[str, Any] | None,
    more: Sequence[str] | None,
    texts: Mapping[str, Any] | None = None,
) -> list[str]:
    """Those of the user, or those in the file and those another program had."""
    if texts and "keywords" in texts:
        return list(texts["keywords"])
    words: dict[str, str] = {}
    for tag in _KEYWORD_TAGS:
        value = (metadata or {}).get(tag)
        for word in value if isinstance(value, list) else [value]:
            if text := _text(word):
                words.setdefault(normalize(text), text)
    for word in more or []:
        words.setdefault(normalize(word), word)
    return list(words.values())


def build_index(
    filename: str,
    metadata: Mapping[str, Any] | None,
    keywords: Sequence[str] | None = None,
    texts: Mapping[str, Any] | None = None,
    place: Mapping[str, Any] | None = None,
    film: Mapping[str, Any] | None = None,
) -> PhotoIndex:
    data = metadata or {}
    replaced = {tag for name in texts or () for tag in _REPLACED_TAGS.get(name, ())}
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
    found = [_text(data.get(tag)) for tag in _TEXT_TAGS if tag not in replaced]
    if "keywords" not in (texts or {}):
        found += keywords or []
    for value in (texts or {}).values():
        found += value if isinstance(value, list) else [_text(value)]
    if film:
        # The file only knows the scanner, which can still be found.
        found += [model, lens]
        model = _text(film.get("camera")) or model
        lens = _text(film.get("lens")) or lens
        found += [_text(film.get(name)) for name in _FILM_WORDS]
    words = dict.fromkeys(filter(None, found))
    return PhotoIndex(
        model[:_MAX_NAME] or None,
        lens[:_MAX_NAME] or None,
        # A word has no line break, so it never matches across two of them.
        search_form("\n".join(filter(None, (filename, model, lens, *words)))),
        *photo_place(data, place),
    )


def index_photo(asset: models.Asset) -> None:
    index = build_index(
        asset.original_filename,
        asset.metadata_json,
        asset.keywords,
        asset.texts,
        asset.place,
        asset.film,
    )
    for name, value in index._asdict().items():
        setattr(asset, name, value)


def _wanted(text: str) -> list[str]:
    typed = {word: search_form(word) for word in normalize(text).split()}
    left = set(without_fillers(list(typed.values())))
    return [word for word, form in typed.items() if form in left][:_MAX_WORDS]


def _has_form(form: str) -> ColumnElement[bool]:
    terms = models.Asset.search_terms
    if is_short(form):
        return has_word(terms, form)
    return terms.contains(form, autoescape=True)


def _names(word: str, others: Collection[str], name: str) -> bool:
    return word in name or any(is_in(other, name) for other in others)


def search_condition(
    text: str,
    photo_date: ColumnElement[Any],
    projects: Sequence[tuple[UUID, str, list[str] | None]],
    folders: Sequence[str] = (),
    shown: Mapping[str, ColumnElement[bool]] = MappingProxyType({}),
    readable: Sequence[ColumnElement[bool]] = (),
) -> list[ColumnElement[bool]]:
    """Every word must match something: a name, a word of the metadata or the date.

    Articles and the like do not count, and "women" also finds "woman".

    The projects are those of the user, with title and tags, and the folders those the
    photos came from. Words may match different projects of a photo. `shown` has the
    photos that show what a word means. What is written about a photo only counts for
    those that are `readable`. All others are found by their name, camera and lens.
    """
    asset = models.Asset
    names = [
        (id_, search_form("\n".join([title, *(tags or [])])))
        for id_, title, tags in projects
    ]
    paths = [(path, search_form(path)) for path in folders]
    conditions = []
    for typed in _wanted(text):
        word = search_form(typed)
        others = other_forms(word)
        written = or_(
            asset.search_terms.contains(word, autoescape=True),
            *(_has_form(other) for other in sorted(others)),
        )
        if readable:
            named = (asset.original_filename, asset.camera, asset.lens)
            written = or_(
                and_(written, *readable),
                *(name.icontains(typed, autoescape=True) for name in named),
            )
        matches: list[ColumnElement[bool]] = [
            written,
            # A photo that is not indexed yet can at least be found by its name.
            and_(
                models.Asset.search_terms.is_(None),
                models.Asset.original_filename.icontains(typed, autoescape=True),
            ),
        ]
        if found := [id_ for id_, name in names if _names(word, others, name)]:
            matches.append(
                models.Asset.id.in_(
                    select(models.ProjectAsset.asset_id).where(
                        models.ProjectAsset.project_id.in_(found),
                        models.ProjectAsset.removed_at.is_(None),
                    )
                )
            )
        if not SEARCH_WORDS.isdisjoint({word, *others}):
            matches.append(source_condition(PHONE))
        kinds = {KIND_WORDS[form] for form in {word, *others} if form in KIND_WORDS}
        matches += [source_condition(kind) for kind in sorted(kinds)]
        if typed in shown:
            matches.append(shown[typed])
        if within := [path for path, name in paths if _names(word, others, name)]:
            matches.append(
                models.Asset.id.in_(
                    select(models.AssetFolder.asset_id).where(
                        # The names alone could be those of another account.
                        models.AssetFolder.user_id == models.Asset.user_id,
                        models.AssetFolder.path.in_(within),
                    )
                )
            )
        if month := _MONTHS.get(word.rstrip(".,")):
            matches.append(func.extract("month", photo_date) == month)
        if len(word) == 4 and word.isascii() and word.isdigit():
            matches.append(func.extract("year", photo_date) == int(word))
        conditions.append(or_(*matches))
    return conditions
