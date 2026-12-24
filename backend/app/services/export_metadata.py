"""Metadata of exported photos, written by an exiftool process that stays open."""

from __future__ import annotations

import atexit
import json
import logging
import mmap
import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from ..exiftool import OWN_NAMESPACE, OWN_TAGS, ExifTool, ExifToolError
from ..imaging import _get_exiftool_cmd

logger = logging.getLogger("arciva.exports")

# Apart from the one that reads, because that one hides its messages.
_WRITER = ExifTool(lambda: [*_get_exiftool_cmd(), *OWN_TAGS], messages=True)
atexit.register(_WRITER.close)
_FAILED = re.compile(r"^(Warning: )?Error", re.MULTILINE)
_WRITTEN = re.compile(r"[1-9]\d* image files? (updated|unchanged)")

# Orientation, dimensions, thumbnails and maker notes describe the original pixels
# and are not on this list. Neither are places.
_KEPT_TAGS = (
    "-ExifIFD:All",
    "--ExifIFD:ExifImageWidth",
    "--ExifIFD:ExifImageHeight",
    "-IFD0:Make",
    "-IFD0:Model",
    "-IFD0:Artist",
    "-IFD0:Copyright",
    "-IFD0:ImageDescription",
    "-XMP-dc:Creator",
    "-XMP-dc:Description",
    "-XMP-dc:Rights",
    "-XMP-dc:Subject",
    "-XMP-dc:Title",
    "-IPTC:By-line",
    "-IPTC:Caption-Abstract",
    "-IPTC:CopyrightNotice",
    "-IPTC:Keywords",
    "-IPTC:ObjectName",
)
#: Where the texts of the user go, instead of those of the original.
_TEXT_TAGS = {
    "title": ("-XMP-dc:Title", "-IPTC:ObjectName"),
    "caption": (
        "-IFD0:ImageDescription",
        "-XMP-dc:Description",
        "-IPTC:Caption-Abstract",
    ),
    "keywords": ("-XMP-dc:Subject", "-IPTC:Keywords"),
    "copyright": ("-IFD0:Copyright", "-XMP-dc:Rights", "-IPTC:CopyrightNotice"),
}
_LOCATION_TAGS = ("-GPS:All", "-XMP-exif:GPS*")
_LOCATION_REMOVAL = (
    "-GPS:All=",
    "-XMP:GPS*=",
    "-XMP-iptcCore:Location=",
    "-XMP-iptcExt:Location*=",
    "-XMP-photoshop:City=",
    "-XMP-photoshop:State=",
    "-XMP-photoshop:Country=",
    "-IPTC:Sub-location=",
    "-IPTC:City=",
    "-IPTC:Province-State=",
    "-IPTC:Country-PrimaryLocation*=",
    "-QuickTime:GPSCoordinates=",
    "-QuickTime:LocationInformation=",
)


@dataclass(frozen=True, slots=True)
class ExportedFile:
    source: Path
    path: Path
    #: The original itself instead of a rendered image.
    copied: bool
    #: Corrected capture date.
    taken_at: datetime | None = None
    #: See `Asset.texts`.
    texts: Mapping[str, Any] | None = None
    #: See `Asset.place`.
    place: Mapping[str, Any] | None = None
    #: Not every video can be changed, which is no problem for those without a place.
    may_have_place: bool = True


def _text_tags(file: ExportedFile) -> list[str]:
    arguments = []
    for name, value in (file.texts or {}).items():
        # An empty value removes the tag. Every argument is a line.
        values = value if isinstance(value, list) else [value]
        lines = [" ".join(text.split()) for text in values] or [""]
        arguments += [f"{tag}={line}" for tag in _TEXT_TAGS[name] for line in lines]
    if arguments:
        # Without it, other programs do not know how to read umlauts in IPTC.
        arguments.append("-IPTC:CodedCharacterSet=UTF8")
    return arguments


def _kept_tags(file: ExportedFile) -> list[str]:
    replaced = {tag for name in file.texts or () for tag in _TEXT_TAGS[name]}
    return [tag for tag in _KEPT_TAGS if tag not in replaced]


def text_bytes(texts: Mapping[str, Any] | None) -> int:
    """At most this much space the texts need in a file, in all three standards."""
    if not texts:
        return 0
    return 3 * len(json.dumps(texts, ensure_ascii=False).encode()) + 1024


def _place_tags(file: ExportedFile) -> list[str]:
    if not file.place or file.place["latitude"] is None:
        return []
    latitude, longitude = file.place["latitude"], file.place["longitude"]
    return [
        f"-GPS:GPSLatitude={abs(latitude)}",
        f"-GPS:GPSLatitudeRef={'S' if latitude < 0 else 'N'}",
        f"-GPS:GPSLongitude={abs(longitude)}",
        f"-GPS:GPSLongitudeRef={'W' if longitude < 0 else 'E'}",
    ]


def _date_tags(file: ExportedFile) -> list[str]:
    if not file.taken_at:
        return []
    date = file.taken_at.strftime("%Y:%m:%d %H:%M:%S")
    return [
        f"-ExifIFD:DateTimeOriginal={date}",
        f"-ExifIFD:CreateDate={date}",
        # They belong to the previous time.
        "-ExifIFD:SubSecTime*=",
        "-ExifIFD:OffsetTime*=",
    ]


class ExportFailed(RuntimeError):
    """Its text is for the user. Details belong into the log."""


def write_metadata(files: list[ExportedFile], include_location: bool) -> None:
    """Copies the metadata of the originals into rendered files.

    Without ``include_location``, places are also removed from copied originals.
    Raises ``RuntimeError`` if that is not possible.
    """
    rendered = [file for file in files if not file.copied]
    if rendered:
        problem = _run(
            [
                [
                    "-tagsFromFile",
                    str(file.source),
                    *_kept_tags(file),
                    *(_LOCATION_TAGS if include_location and not file.place else ()),
                    *(_place_tags(file) if include_location else ()),
                    *_date_tags(file),
                    *_text_tags(file),
                    str(file.path),
                ]
                for file in rendered
            ]
        )
        if problem:
            logger.warning("Exported photos without some metadata: %s", problem)

    copied = [file for file in files if file.copied]
    changed = [
        [*tags, str(file.path)]
        for file in copied
        if (
            tags := [
                # What the file says about another place must go, also the town.
                *(_LOCATION_REMOVAL if include_location and file.place else ()),
                *(_place_tags(file) if include_location else ()),
                *_date_tags(file),
                *_text_tags(file),
                # What the AI finds weak in a photo is only for its owner.
                *(["-XMP-arciva:All="] if _has_own_tags(file.path) else ()),
            ]
        )
    ]
    if changed and (problem := _run(changed)):
        logger.warning("Exported originals without some changes: %s", problem)
    placed = [file for file in copied if file.may_have_place]
    if placed and not include_location:
        problem = _run([[*_LOCATION_REMOVAL, str(file.path)] for file in placed])
        if problem:
            raise ExportFailed(f"Could not remove the location: {problem}")


def _has_own_tags(path: Path) -> bool:
    try:
        with (
            path.open("rb") as file,
            mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as content,
        ):
            return content.find(OWN_NAMESPACE) >= 0
    except (OSError, ValueError):
        # Missing or empty. exiftool says so when it is asked to remove something.
        return True


def _run(commands: list[list[str]]) -> str | None:
    """Runs all commands and returns what went wrong."""
    problems = []
    for command in commands:
        try:
            answer = _WRITER.run(
                ["-charset", "filename=utf8", "-m", "-overwrite_original", *command]
            ).decode(errors="replace")
        except (OSError, ExifToolError) as exc:
            problems.append(str(exc))
            continue
        # Silence is no success: places must not slip through.
        if _FAILED.search(answer) or not _WRITTEN.search(answer):
            problems.append(answer.strip() or "exiftool gave no answer")
    return "\n".join(problems) or None
