"""Metadata of exported photos, written with one exiftool process per job."""

from __future__ import annotations

import logging
import subprocess
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from ..imaging import _get_exiftool_cmd

logger = logging.getLogger("arciva.exports")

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
)


@dataclass(frozen=True, slots=True)
class ExportedFile:
    source: Path
    path: Path
    #: The original itself instead of a rendered image.
    copied: bool
    #: Corrected capture date.
    taken_at: datetime | None = None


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
    if copied and not include_location:
        problem = _run([[*_LOCATION_REMOVAL, str(file.path)] for file in copied])
        if problem:
            raise RuntimeError(f"Could not remove the location: {problem}")


def _run(commands: list[list[str]]) -> str | None:
    """Runs all commands in one process and returns what went wrong."""
    arguments = [
        argument
        for command in commands
        for argument in ("-q", "-m", "-overwrite_original", *command, "-execute")
    ]
    if any("\n" in argument for argument in arguments):
        return "Unsupported file name"
    try:
        result = subprocess.run(
            [*_get_exiftool_cmd(), "-charset", "filename=utf8", "-@", "-"],
            input="\n".join(arguments) + "\n",
            capture_output=True,
            text=True,
            timeout=60 + 10 * len(commands),
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return str(exc)
    if result.returncode or "Error" in result.stderr:
        return result.stderr.strip() or f"exiftool returned {result.returncode}"
    return None
