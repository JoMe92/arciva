"""Metadata of exported photos, written by an exiftool process that stays open."""

from __future__ import annotations

import atexit
import logging
import re
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from ..exiftool import ExifTool, ExifToolError
from ..imaging import _get_exiftool_cmd

logger = logging.getLogger("arciva.exports")

# Apart from the one that reads, because that one hides its messages.
_WRITER = ExifTool(_get_exiftool_cmd, messages=True)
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
    #: Not every video can be changed, which is no problem for those without a place.
    may_have_place: bool = True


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


def write_metadata(files: list[ExportedFile], include_location: bool) -> None:
    """Copies the metadata of the originals into rendered files.

    Without ``include_location``, places are also removed from copied originals.
    Raises ``RuntimeError`` if that is not possible.
    """
    rendered = [file for file in files if not file.copied]
    if rendered:
        tags = _KEPT_TAGS + (_LOCATION_TAGS if include_location else ())
        problem = _run(
            [
                [
                    "-tagsFromFile",
                    str(file.source),
                    *tags,
                    *_date_tags(file),
                    str(file.path),
                ]
                for file in rendered
            ]
        )
        if problem:
            logger.warning("Exported photos without some metadata: %s", problem)

    copied = [file for file in files if file.copied]
    dated = [[*_date_tags(file), str(file.path)] for file in copied if file.taken_at]
    if dated and (problem := _run(dated)):
        logger.warning("Exported originals without the corrected date: %s", problem)
    placed = [file for file in copied if file.may_have_place]
    if placed and not include_location:
        problem = _run([[*_LOCATION_REMOVAL, str(file.path)] for file in placed])
        if problem:
            raise RuntimeError(f"Could not remove the location: {problem}")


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
