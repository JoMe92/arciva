"""Which looks a camera has, and which one it used for a photo.

The looks are in native/src/profiles.json and the Fujifilm corrections in
native/src/fuji.bin.
"""

from __future__ import annotations

import json
import re
from typing import Any, Mapping, NamedTuple

import arciva_imaging

from .. import schemas

STANDARD = "arciva-standard"


class CameraProfile(NamedTuple):
    id: str
    name: str
    #: Of the cameras it is for, in lower case. Empty for all cameras.
    maker: str
    description: str
    #: Whether it was measured directly from photos of such cameras.
    measured: bool


PROFILES = {
    profile.id: profile
    for profile in (CameraProfile(*row) for row in arciva_imaging.camera_profiles())
}
# A camera setting has one entry in the catalog, in its original place. Saved
# edits use PROFILES directly, so their colors never change with a new edition.
CURRENT = {
    key: PROFILES.get(f"{key}-v2", profile)
    for key, profile in PROFILES.items()
    if not key.endswith("-v2")
}

# Looks of Fujifilm by generation, each with those of the line above.
_FUJI_FIRST = (
    "provia velvia astia monochrome monochrome-ye monochrome-r monochrome-g sepia"
)
_FUJI_PRO = f"{_FUJI_FIRST} pro-neg-hi pro-neg-std"
_FUJI_CHROME = f"{_FUJI_PRO} classic-chrome"
_FUJI_ACROS = f"{_FUJI_CHROME} acros acros-ye acros-r acros-g"
_FUJI_ETERNA = f"{_FUJI_ACROS} eterna"
_FUJI_NEGATIVE = f"{_FUJI_ETERNA} classic-neg"
_FUJI_BLEACH = f"{_FUJI_NEGATIVE} eterna-bleach-bypass"
_FUJI_NOSTALGIC = f"{_FUJI_BLEACH} nostalgic-neg"
_FUJI_REALA = f"{_FUJI_NOSTALGIC} reala-ace"
_FUJI_FORTE = f"{_FUJI_REALA} forte-chrome"

# With the newest firmware. The first match counts, newer cameras have all looks.
_FUJI_MODELS = (
    (r"X100|X-A1|X-A2|X-M1|X-S1|X10|XF1|XQ1|X20", _FUJI_FIRST),
    (r"X-Pro1|X-E1|X100S", _FUJI_PRO),
    (
        r"X-T1|X-T10|X-E2S?|X100T|X30|X70|XQ2|X-A(3|5|7|10|20)|X-T100|X-T200",
        _FUJI_CHROME,
    ),
    (r"XF10", _FUJI_CHROME),
    (r"X-Pro2|X-T2|X-T20|X-E3|X100F", _FUJI_ACROS),
    (r"X-H1|X-T3|X-T30|GFX ?50[SR]", _FUJI_ETERNA),
    (r"X-Pro3|X100V", _FUJI_NEGATIVE),
    (r"X-T4|X-S10|X-E4|X-T30 ?II", _FUJI_BLEACH),
    (r"GFX ?100|GFX ?100S|GFX ?50S ?II", _FUJI_NOSTALGIC),
    (
        r"X-(H2S?|T5|T50|S20|M5|E5)|X-T30 ?III|X100VI|X HALF|GFX ?100(RF| ?II|S ?II)",
        _FUJI_REALA,
    ),
)

# Sony replaced its Creative Styles by Creative Looks with the A7S III.
_SONY_STYLES = (
    "standard vivid neutral portrait landscape sunset clear deep light night autumn "
    "black-white sepia"
)
_SONY_LOOKS = (
    "standard portrait neutral vivid vivid-2 film instant soft-high-key "
    "black-white sepia"
)
_SONY_WITH_STYLES = (
    r"DSLR-.*|SLT-.*|ILCA-.*|NEX-.*|ILCE-(3000|3500|5000|5100|6000|6001|6100A?|6300|"
    r"6400A?|6500|6600|QX1|7|7R|7S|7M2|7M3|7RM2|7RM3A?|7RM4A?|7SM2|7C|9|9M2)|DSC-.*|"
    r"ZV-(1|E10|1F)"
)
_SONY_NEW_COMPACTS = r"DSC-RX1RM3"

_CANON = "standard portrait landscape fine-detail neutral faithful monochrome"
_NIKON = "standard neutral vivid monochrome portrait landscape flat"
_NIKON_NEWEST = f"{_NIKON} rich-tone-portrait deep-tone-monochrome flat-monochrome"

_MAKERS = ("fujifilm", "sony", "canon", "nikon")

_FUJI_USED = {
    "provia": "provia",
    "astia": "astia",
    "studio portrait": "astia",
    "velvia": "velvia",
    "fujichrome": "velvia",
    "f0/standard": "provia",
    "pro neg. std": "pro-neg-std",
    "pro neg. hi": "pro-neg-hi",
    "classic chrome": "classic-chrome",
    "bleach bypass": "eterna-bleach-bypass",
    "eterna": "eterna",
    "classic negative": "classic-neg",
    "nostalgic neg": "nostalgic-neg",
    "reala ace": "reala-ace",
    "forte chrome": "forte-chrome",
}
_FUJI_GRAY = {
    "acros red": "acros-r",
    "acros yellow": "acros-ye",
    "acros green": "acros-g",
    "acros": "acros",
    "b&w red": "monochrome-r",
    "b&w yellow": "monochrome-ye",
    "b&w green": "monochrome-g",
    "b&w sepia": "sepia",
    "b&w": "monochrome",
}
_SONY_USED = {
    "vivid 2": "vivid-2",
    "vv2": "vivid-2",
    "vivid": "vivid",
    "neutral": "neutral",
    "portrait": "portrait",
    "landscape": "landscape",
    "sunset": "sunset",
    "night": "night",
    "autumn": "autumn",
    "b&w": "black-white",
    "bw": "black-white",
    "sepia": "sepia",
    "clear": "clear",
    "deep": "deep",
    "light": "light",
    "fl": "film",
    "in": "instant",
    "sh": "soft-high-key",
    "standard": "standard",
}
_NIKON_USED = {
    "rich tone portrait": "rich-tone-portrait",
    "deep tone mono": "deep-tone-monochrome",
    "flat mono": "flat-monochrome",
    "standard": "standard",
    "neutral": "neutral",
    "vivid": "vivid",
    "mono": "monochrome",
    "portrait": "portrait",
    "landscape": "landscape",
    "flat": "flat",
}

# The metadata is stored as numbers. These are the tables of ExifTool.
_FUJI_FILM_MODES = {
    0x000: "provia",
    0x100: "studio portrait",
    0x110: "studio portrait",
    0x120: "astia",
    0x130: "studio portrait",
    0x200: "velvia",
    0x300: "studio portrait",
    0x400: "velvia",
    0x500: "pro neg. std",
    0x501: "pro neg. hi",
    0x600: "classic chrome",
    0x700: "eterna",
    0x800: "classic negative",
    0x900: "bleach bypass",
    0xA00: "nostalgic neg",
    0xB00: "reala ace",
}
_FUJI_SATURATIONS = {
    0x300: "b&w",
    0x301: "b&w red",
    0x302: "b&w yellow",
    0x303: "b&w green",
    0x310: "b&w sepia",
    0x500: "acros",
    0x501: "acros red",
    0x502: "acros yellow",
    0x503: "acros green",
}
# Only newer cameras note numbers. Those of the A-mount had other ones.
_SONY_STYLE_NUMBERS = {
    0: "standard",
    1: "vivid",
    2: "neutral",
    3: "portrait",
    4: "landscape",
    5: "b&w",
    6: "clear",
    7: "deep",
    8: "light",
    9: "sunset",
    10: "night",
    11: "autumn",
    13: "sepia",
    15: "fl",
    16: "vv2",
    17: "in",
    18: "sh",
}
_CANON_STYLES = {
    0x81: "standard",
    0x82: "portrait",
    0x83: "landscape",
    0x84: "neutral",
    0x85: "faithful",
    0x86: "monochrome",
    0x87: "auto",
    0x88: "fine detail",
}


def _tag(metadata: Mapping[str, Any] | None, *names: str) -> str:
    for name in names:
        value = (metadata or {}).get(name)
        if value not in (None, ""):
            return str(value).strip()
    return ""


def _maker(metadata: Mapping[str, Any] | None) -> str | None:
    make = _tag(metadata, "EXIF:Make").lower()
    return next((maker for maker in _MAKERS if maker in make), None)


def _looks(maker: str, model: str) -> str:
    """The names of the looks that a camera offers."""
    if maker == "fujifilm":
        found = (
            looks
            for pattern, looks in _FUJI_MODELS
            if re.fullmatch(pattern, model, re.IGNORECASE)
        )
        return next(found, _FUJI_FIRST if model.startswith("FinePix") else _FUJI_FORTE)
    if maker == "sony":
        old = re.fullmatch(_SONY_WITH_STYLES, model, re.IGNORECASE)
        if old and not re.fullmatch(_SONY_NEW_COMPACTS, model, re.IGNORECASE):
            return _SONY_STYLES
        return _SONY_LOOKS
    if maker == "nikon":
        newest = re.fullmatch(
            r"NIKON (Z ?f|Z ?6_3|Z ?5_2|Z ?50_2)", model, re.IGNORECASE
        )
        return _NIKON_NEWEST if newest else _NIKON
    return _CANON


def _named(value: str, names: Mapping[int, str]) -> str:
    """The name for a stored number. Names stay as they are."""
    return names.get(int(value), "") if value.isdigit() else value


def _matching(value: str, names: Mapping[str, str]) -> str | None:
    value = value.lower()
    # Short codes such as "IN" are part of other words.
    return next(
        (
            look
            for name, look in names.items()
            if (value == name if len(name) == 2 else name in value)
        ),
        None,
    )


def used_look(metadata: Mapping[str, Any] | None) -> str | None:
    """The profile for the look the camera was set to, if there is one."""
    maker = _maker(metadata)
    look: str | None = None
    if maker == "fujifilm":
        # Black and white is noted as the saturation.
        saturation = _tag(metadata, "MakerNotes:Saturation")
        film = _tag(metadata, "MakerNotes:FilmMode")
        look = _matching(_named(saturation, _FUJI_SATURATIONS), _FUJI_GRAY)
        look = look or _matching(_named(film, _FUJI_FILM_MODES), _FUJI_USED)
    elif maker == "sony":
        style = _tag(metadata, "MakerNotes:CreativeStyle")
        old = _tag(metadata, "EXIF:Model").startswith(("DSLR", "SLT"))
        look = _matching(_named(style, {} if old else _SONY_STYLE_NUMBERS), _SONY_USED)
    elif maker == "canon":
        style = _named(_tag(metadata, "MakerNotes:PictureStyle"), _CANON_STYLES)
        style = style.lower().replace(" ", "-")
        look = style if style in _CANON.split() else None
    elif maker == "nikon":
        name = _tag(
            metadata, "MakerNotes:PictureControlBase", "MakerNotes:PictureControlName"
        )
        look = _matching(name, _NIKON_USED)
    profile = CURRENT.get(f"{maker}-{look}")
    return profile.id if profile else None


def chose_itself(metadata: Mapping[str, Any] | None) -> bool:
    """Whether the camera chose a look for every photo, and does not say which one."""
    maker = _maker(metadata)
    name = ""
    if maker == "canon":
        name = _named(_tag(metadata, "MakerNotes:PictureStyle"), _CANON_STYLES)
    elif maker == "nikon":
        name = _tag(
            metadata, "MakerNotes:PictureControlBase", "MakerNotes:PictureControlName"
        )
    return name.lower() == "auto"


class OfferedProfile(NamedTuple):
    profile: CameraProfile
    #: Whether the camera itself has this look.
    in_camera: bool
    #: For the editor to show only when this version is already selected.
    previous: CameraProfile | None = None


def offered(
    metadata: Mapping[str, Any] | None, selected: str | None = None
) -> list[OfferedProfile]:
    """The standard, the camera's looks, then those of the maker's other cameras.

    On request, also identify one profile copied from a different maker.
    """
    maker = _maker(metadata)
    offers = [OfferedProfile(PROFILES[STANDARD], True)]
    own: set[str] = set()
    if maker:
        # Without the name of the company, which some put in front.
        model = re.sub(
            r"^(canon|fujifilm|sony) ", "", _tag(metadata, "EXIF:Model"), flags=re.I
        )
        own = {f"{maker}-{look}" for look in _looks(maker, model).split()}
    for key, profile in CURRENT.items():
        if key == STANDARD:
            continue
        if profile.maker == maker or selected in (key, profile.id):
            previous = PROFILES[key] if key != profile.id else None
            offers.append(OfferedProfile(profile, key in own, previous))
    return sorted(offers, key=lambda offer: not offer.in_camera)


def known(profile: str | None) -> str | None:
    """`None` for the standard and for profiles of another version of Arciva."""
    return profile if profile in PROFILES and profile != STANDARD else None


def development(wanted: schemas.Development | None) -> str | None:
    """What the RAW reader needs to develop a photo as wanted: the id of a profile, or
    JSON with the values of the user. `None` for the standard."""
    if wanted is None:
        return None
    if not (wanted.ownProfile or wanted.calibration or wanted.neutral):
        return known(wanted.profile)
    values: dict[str, Any] = {"profile": known(wanted.profile)}
    if wanted.ownProfile:
        values = {"look": wanted.ownProfile.look.model_dump(exclude_none=True)}
    if wanted.calibration:
        lights = wanted.calibration.lights
        values["calibration"] = [light.model_dump() for light in lights]
    if wanted.neutral:
        values["neutral"] = list(wanted.neutral)
    return json.dumps(values, sort_keys=True)


def is_film(edits: Mapping[str, Any] | None) -> bool:
    """Whether the photo is a scan of film that is developed."""
    return bool(((edits or {}).get("quick_fix") or {}).get("film"))


def chosen(edits: Mapping[str, Any] | None) -> str | None:
    """How to develop a photo with these edits, see `development`."""
    names = schemas.Development.model_fields
    quick_fix = (edits or {}).get("quick_fix") or {}
    values = {name: quick_fix[name] for name in names if name in quick_fix}
    return development(schemas.Development.model_validate(values))
