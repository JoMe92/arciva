"""Bring the originals to the folder in ORIGINALS_DIR, such as a network drive.

Usage: python -m backend.tools.move_originals

Also needed without any photos: it marks the folder, so that Arciva notices when the
drive is gone. Can be repeated after an interruption. The old folder is only renamed.
"""

from __future__ import annotations

import argparse
import shutil
import sys
from collections.abc import Callable
from pathlib import Path

from backend.app.deps import get_settings
from backend.app.originals import MARKER, OriginalsLocation, location_for
from backend.app.storage import copy_checked, same_content

KEPT = "originals-before-move"


class MoveError(Exception):
    """Says what the user has to change."""


def _files(folder: Path) -> list[Path]:
    if not folder.is_dir():
        return []
    return sorted(path for path in folder.rglob("*") if path.is_file())


def _check_target(
    location: OriginalsLocation, media_root: Path, *, same_disk: bool, adopt: bool
) -> None:
    target = location.folder
    if not target.is_dir():
        raise MoveError(f"{target} does not exist. Is the drive connected?")
    if not same_disk and target.stat().st_dev == media_root.stat().st_dev:
        raise MoveError(
            f"{target} is on the same disk as the previews, so the drive is probably "
            "not connected. If this is what you want, add --same-disk."
        )
    marker = location.marker.read_text().strip() if location.marker.exists() else None
    note = location.note.read_text().strip() if location.note.exists() else None
    if note and marker != note:
        raise MoveError(
            f"The originals of this Arciva are on another drive than {target}."
        )
    if marker and not note and not adopt:
        raise MoveError(
            f"{target} already belongs to an Arciva. If it is this one, for example "
            "after a move to a new computer, add --adopt."
        )


def move_originals(
    location: OriginalsLocation,
    media_root: Path,
    *,
    same_disk: bool = False,
    adopt: bool = False,
    tell: Callable[[str], None] = print,
) -> int:
    """Returns the number of files in the old folder. Raises MoveError or OSError."""
    _check_target(location, media_root, same_disk=same_disk, adopt=adopt)
    old = media_root / "originals"
    files = _files(old)
    targets = {path: location.folder / path.relative_to(old) for path in files}
    missing = [path for path, target in targets.items() if not target.exists()]
    needed = sum(path.stat().st_size for path in missing)
    free = shutil.disk_usage(location.folder).free
    if needed > free:
        raise MoveError(
            f"The photos need {needed / 1e9:.1f} GB, but only {free / 1e9:.1f} GB "
            "are free."
        )
    kept = media_root / KEPT
    if files and kept.exists():
        raise MoveError(f"Remove or rename {kept} first. It is from an earlier move.")
    for number, (path, target) in enumerate(targets.items(), start=1):
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            copy_checked(path, target)
        elif not same_content(path, target):
            raise MoveError(f"{target} exists with another content than {path}.")
        if number % 100 == 0 or number == len(files):
            tell(f"{number} of {len(files)} files are there")
    if set(_files(old)) - set(files):
        raise MoveError("New photos arrived. Stop Arciva and run this again.")
    # The mark comes last: until then, Arciva does not use the new folder.
    if location.marker.exists() and not location.note.exists():
        # Of another server, which may still run. It must not go on writing.
        location.take_over()
    else:
        location.mark()
    if files:
        old.rename(kept)
        tell(f"The old files are in {kept}. Delete them when everything works.")
    return len(files)


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--same-disk",
        action="store_true",
        help="allow a folder on the disk that also has the previews",
    )
    parser.add_argument(
        "--adopt",
        action="store_true",
        help=f"use a folder that already has the file {MARKER}",
    )
    options = parser.parse_args(arguments)
    settings = get_settings()
    if not settings.originals_dir:
        print("Set ORIGINALS_DIR first.", file=sys.stderr)
        return 1
    media_root = Path(settings.fs_root)
    location = location_for(Path(settings.fs_originals_dir), media_root, chosen=True)
    try:
        move_originals(
            location, media_root, same_disk=options.same_disk, adopt=options.adopt
        )
    except (MoveError, OSError) as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"The originals are now in {location.folder}. You can start Arciva.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
