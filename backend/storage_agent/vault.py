"""The folder with the originals at home, and all that may happen in it.

Nothing here replaces a photo or deletes it at once. What the server does not want any
more stays for 30 days, and goes when this program says so.
"""

from __future__ import annotations

import errno
import hashlib
import logging
import os
import re
import shutil
import stat
import time
import unicodedata
import uuid
import zipfile
from collections.abc import Iterator
from datetime import date, datetime, timedelta
from pathlib import Path

from backend.app.constants import PHOTO_EXTENSIONS
from backend.app.files import replace_patiently
from backend.app.originals import MARKER
from backend.app.storage import ORIGINALS_KEY

logger = logging.getLogger("arciva.storage")

REMOVED, INCOMING = "arciva-removed", "arciva-incoming"
BACKUPS = "arciva-backups"
#: Files from `INCOMING` whose picture the library has, but not exactly this file.
TWICE = "arciva-twice"
#: Earlier versions of the .xmp files. Not in a folder of a day, as they stay longer.
_NOTES = "xmp"
_WORK = ".arciva-work"
EXPORTS = "arciva-exports"
_EXPORTS_KEY = "exports"
_EXPORTED = PHOTO_EXTENSIONS | {
    ".avif",
    ".jpg",
    ".pdf",
    ".png",
    ".tif",
    ".tiff",
    ".mp4",
}
_ARCHIVE = ".zip"
_MOST_EXPORTED = 100_000
KEEP_REMOVED = timedelta(days=30)
KEEP_NOTES = 10
MOST_NOTE_BYTES = 1024 * 1024
#: Parts of files that nobody has gone on with.
_FORGET_PARTS = 3 * 24 * 3600.0

# What some file system does not accept, or reads as something else.
_FORBIDDEN = re.compile(r'[<>:"\\|?*\x00-\x1f\x7f]')
_RESERVED = re.compile(r"(con|prn|aux|nul|com\d|lpt\d)(\.|$)", re.IGNORECASE)
#: On Windows, ARCIVA~1 can be a second name of `arciva-removed`.
_SHORT = re.compile(r"~\d")
_LONGEST = 1000
_CHUNK = 1024 * 1024


class Refused(Exception):
    """Nothing was changed. Says why, for the log here and at the server."""


class Taken(Refused):
    """Another file has this name."""


class Missing(Refused):
    """There is no such file."""


class Other(Refused):
    """There is a file with this name, but it is not the one that is meant."""


class NotThere(Exception):
    """The folder is gone, or belongs to another server now."""

    def __init__(self, state: str) -> None:
        super().__init__(state)
        self.state = state


def new_mark() -> str:
    return uuid.uuid4().hex


def _same_name(name: str) -> str:
    # Some drives ignore capitals, and store accents in another way.
    return unicodedata.normalize("NFC", name).casefold()


def checksum(path: Path) -> str:
    """Of what is really on the drive, and not of what is still in memory."""
    with path.open("rb") as file:
        if hasattr(os, "posix_fadvise"):
            os.posix_fadvise(file.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)
        return hashlib.file_digest(file, "sha256").hexdigest()


def write_through(path: Path) -> None:
    with path.open("rb+") as file:
        os.fsync(file.fileno())


def _note_names(folder: Path) -> None:
    """So that a new name is still there after a power failure."""
    if os.name == "nt":
        return
    descriptor = os.open(folder, os.O_RDONLY)
    try:
        os.fsync(descriptor)
    except OSError:
        # Not all network drives can do that.
        pass
    finally:
        os.close(descriptor)


def put(source: Path, target: Path) -> None:
    """Rename, but never over another file. Raises `Taken`."""
    _rename(source, target)
    _note_names(target.parent)


def _rename(source: Path, target: Path) -> None:
    try:
        # The only way in which the system itself makes sure of that.
        os.link(source, target)
    except FileExistsError as exc:
        raise Taken("Another file has this name.") from exc
    except OSError as exc:
        if exc.errno in (errno.ENOENT, errno.ENOSPC, errno.EIO, errno.EROFS):
            raise
        # Not all drives know links. Only this program writes here.
        if os.path.lexists(target):
            raise Taken("Another file has this name.") from exc
        os.rename(source, target)
        return
    source.unlink()


def _check_name(part: str) -> None:
    if (
        not part
        or part.startswith(".")
        or part != part.strip(" .")
        or _FORBIDDEN.search(part)
        or _RESERVED.match(part)
    ):
        raise Refused("This name is not allowed.")


class Vault:
    def __init__(self, folder: Path, mark: str) -> None:
        self.folder = folder
        self._mark = mark

    # --- is it the right one? ---

    @staticmethod
    def marks_of(folder: Path) -> list[str]:
        """Its own, and those of the servers that had it before."""
        try:
            return (folder / MARKER).read_text(encoding="utf-8").split()
        except FileNotFoundError:
            return []

    @classmethod
    def prepare(cls, folder: Path, *, take_over: bool) -> str:
        """Returns the mark of the folder. ``take_over`` ends the work of the server
        that uses the folder now, like `arciva restore` does."""
        marks = cls.marks_of(folder)
        if not marks or take_over:
            marks = [new_mark(), *marks]
            partial = folder / f"{MARKER}.{uuid.uuid4().hex}.part"
            partial.write_text("\n".join(marks) + "\n", encoding="utf-8")
            replace_patiently(partial, folder / MARKER)
        return marks[0]

    def check(self) -> None:
        """Before anything is written or read. Raises `NotThere`.

        An empty folder is what is left when a drive is not connected.
        """
        try:
            marks = self.marks_of(self.folder)
            is_writable = os.access(self.folder, os.R_OK | os.W_OK | os.X_OK)
        except OSError as exc:
            raise NotThere("drive_gone") from exc
        if self._mark in marks[1:]:
            raise NotThere("taken_over")
        if marks[:1] != [self._mark] or not is_writable:
            raise NotThere("drive_gone")

    # --- names ---

    def _parts(self, key: str) -> list[str]:
        """Raises `Refused` for everything that is not clearly a photo in the folder."""
        if not isinstance(key, str) or not 0 < len(key) <= _LONGEST:
            raise Refused("This is not a name.")
        parts = key.split("/")
        if parts[0] != ORIGINALS_KEY or len(parts) < 2:
            raise Refused("This is not in the folder of the originals.")
        for part in parts[1:]:
            _check_name(part)
        if _same_name(parts[1]).startswith("arciva-") or _SHORT.search(parts[1]):
            raise Refused("This folder is not for photos.")
        if Path(parts[-1]).suffix.lower() not in PHOTO_EXTENSIONS:
            raise Refused("This is not a kind of file that Arciva stores.")
        return parts[1:]

    def inside(self, parts: list[str]) -> Path:
        """Follows no link, so that nobody gets out of the folder with one."""
        path = self.folder
        for part in parts:
            path = path / part
            try:
                if stat.S_ISLNK(path.lstat().st_mode):
                    raise Refused("There is a link on the way.")
            except (FileNotFoundError, NotADirectoryError):
                continue
        return path

    def place_of(self, key: str) -> Path:
        return self.inside(self._parts(key))

    def find(self, key: str) -> Path:
        """Raises `Missing`."""
        path = self.place_of(key)
        if not path.is_file():
            raise Missing("There is no such file.")
        return path

    def find_moved(self, key: str, target: str, size: int, sha256: str) -> str:
        """Where the photo is, if nobody knows whether it was moved."""
        if target and not self.has(key, size, sha256):
            if self.has(target, size, sha256):
                return target
        return key

    def _find_same(self, key: str, size: int, sha256: str) -> Path:
        """Raises `Missing`, or `Other`. The server may be older than this folder, for
        example after a restore, and then mean a photo that is not there any more."""
        path = self.find(key)
        if not self.has(key, size, sha256):
            raise Other("This is another file than the server means.")
        return path

    @staticmethod
    def _is_taken(path: Path) -> bool:
        if os.path.lexists(path):
            return True
        wanted = _same_name(path.name)
        try:
            return any(_same_name(name) == wanted for name in os.listdir(path.parent))
        except FileNotFoundError:
            return False

    @staticmethod
    def note_of(path: Path) -> Path:
        # As in `services/annotations.py`, which needs more than is here.
        return path.with_suffix(f"{path.suffix}.xmp")

    def _new(self, key: str) -> Path:
        """A place for a photo. Raises `Taken`."""
        path = self.place_of(key)
        if self._is_taken(path) or self._is_taken(self.note_of(path)):
            raise Taken("Another file has this name.")
        path.parent.mkdir(parents=True, exist_ok=True)
        # Again, as another kind of capitals may have led to another folder.
        return self.place_of(key)

    # --- receiving ---

    def work(self) -> Path:
        folder = self.inside([_WORK])
        folder.mkdir(exist_ok=True)
        return folder

    def part_for(self, name: str, sha256: str) -> Path:
        """The same for each attempt, so that an interrupted one goes on."""
        # Two accounts may have the same photo, and both come at once.
        both = hashlib.sha256(f"{name}\n{sha256}".encode("utf-8")).hexdigest()
        return self.work() / f"{both}.part"

    @staticmethod
    def verify(part: Path, size: int, sha256: str) -> None:
        """Raises `Refused`, and deletes what is wrong."""
        write_through(part)
        if part.stat().st_size != size or checksum(part) != sha256:
            part.unlink(missing_ok=True)
            raise Refused("What has arrived is not what was announced.")

    def has(self, key: str, size: int, sha256: str) -> bool:
        """Whether exactly this photo is there already."""
        path = self.place_of(key)
        return (
            path.is_file() and path.stat().st_size == size and checksum(path) == sha256
        )

    def is_free(self, key: str) -> bool:
        path = self.place_of(key)
        return not (self._is_taken(path) or self._is_taken(self.note_of(path)))

    def store(self, part: Path, key: str) -> None:
        self.check()
        put(part, self._new(key))

    # --- exports ---

    def export_place(self, key: str) -> Path:
        """`exports/<account>/<name>`. An archive becomes a folder."""
        parts = key.split("/") if 0 < len(key) <= _LONGEST else []
        if len(parts) != 3 or parts[0] != _EXPORTS_KEY:
            raise Refused("This is not an export.")
        for part in parts[1:]:
            _check_name(part)
        name = Path(parts[2])
        if name.suffix.lower() == _ARCHIVE:
            _check_name(name.stem)
            return self.inside([EXPORTS, parts[1], name.stem])
        if name.suffix.lower() not in _EXPORTED:
            raise Refused("This is not a kind of file that Arciva exports.")
        return self.inside([EXPORTS, *parts[1:]])

    def store_export(self, part: Path, key: str) -> None:
        self.check()
        place = self.export_place(key)
        place.parent.mkdir(parents=True, exist_ok=True)
        if key.lower().endswith(_ARCHIVE):
            self._unpack(part, place)
            return
        name, number = place, 1
        while self._is_taken(place):
            if place.is_file() and checksum(place) == checksum(part):
                # Only the answer got lost.
                part.unlink()
                return
            number += 1
            place = name.with_stem(f"{name.stem}-{number}")
        put(part, place)

    def _unpack(self, part: Path, place: Path) -> None:
        """Its name has the number of the export, so an existing folder is the same."""
        if self._is_taken(place):
            part.unlink()
            return
        folder = part.with_suffix(".unpacked")
        shutil.rmtree(folder, ignore_errors=True)
        folder.mkdir()
        try:
            with zipfile.ZipFile(part) as archive:
                files = archive.infolist()
                # The server does not compress them, so they need as much as they had.
                size = sum(file.file_size for file in files)
                if len(files) > _MOST_EXPORTED or size > part.stat().st_size:
                    raise Refused("The archive is larger than it says.")
                for file in files:
                    _check_name(file.filename)
                    if (
                        "/" in file.filename
                        or Path(file.filename).suffix.lower() not in _EXPORTED
                        or file.compress_type != zipfile.ZIP_STORED
                    ):
                        raise Refused("The archive contains something else.")
                    with archive.open(file) as source:
                        with (folder / file.filename).open("xb") as target:
                            shutil.copyfileobj(source, target, _CHUNK)
            os.rename(folder, place)
        except (zipfile.BadZipFile, FileExistsError, RuntimeError) as exc:
            raise Refused("The archive is damaged.") from exc
        finally:
            shutil.rmtree(folder, ignore_errors=True)
            part.unlink(missing_ok=True)

    # --- the other orders ---

    def move(self, key: str, target: str, size: int, sha256: str) -> None:
        self.check()
        if not self.has(key, size, sha256):
            if self.has(target, size, sha256):
                # Only the answer got lost.
                return
            self.find(key)
            raise Other("This is another file than the server means.")
        source = self.place_of(key)
        same = self._same_file(source, target)
        place = self.place_of(target) if same else self._new(target)
        note = self.note_of(source)
        if same:
            # Only other capitals, on a drive that ignores them.
            os.rename(source, place)
        else:
            put(source, place)
        if note.is_file() and not note.is_symlink():
            if same:
                os.rename(note, self.note_of(place))
            else:
                put(note, self.note_of(place))
        self._tidy(source.parent)

    def _same_file(self, source: Path, target: str) -> bool:
        place = self.place_of(target)
        return (
            place != source
            and _same_name(str(place)) == _same_name(str(source))
            and place.exists()
            and os.path.samefile(place, source)
        )

    def write_note(self, key: str, part: Path) -> None:
        """The .xmp file beside a photo. Earlier versions are kept."""
        self.check()
        content = part.read_bytes()
        if len(content) > MOST_NOTE_BYTES or b"xmpmeta" not in content[:4096]:
            part.unlink(missing_ok=True)
            raise Refused("This is not an .xmp file.")
        note = self.note_of(self.find(key))
        if note.is_symlink():
            raise Refused("There is a link on the way.")
        if note.exists():
            if note.read_bytes() == content:
                part.unlink()
                return
            self._keep_note(note, self._parts(key))
        replace_patiently(part, note)

    def _keep_note(self, note: Path, parts: list[str]) -> None:
        earlier = self.inside([REMOVED, _NOTES, *parts])
        earlier.mkdir(parents=True, exist_ok=True)
        moment = datetime.now()
        # The clock of Windows stands still for up to 16 ms, but the order must be right.
        while (place := earlier / f"{moment:%Y-%m-%dT%H%M%S.%f}.xmp").exists():
            moment += timedelta(microseconds=1)
        shutil.copyfile(note, place)
        # Not only by their number, or a bad server could push out the good one.
        last = time.time() - KEEP_REMOVED.total_seconds()
        for old in sorted(earlier.glob("*.xmp"))[:-KEEP_NOTES]:
            if old.stat().st_mtime < last:
                old.unlink()

    def _free_place(self, parts: list[str]) -> Path:
        target = self.inside(parts)
        target.parent.mkdir(parents=True, exist_ok=True)
        name, number = target, 1
        while self._is_taken(target) or self._is_taken(self.note_of(target)):
            number += 1
            target = name.with_stem(f"{name.stem}-{number}")
        return target

    def take_away(self, path: Path, *, is_stored: bool) -> None:
        """A file from `INCOMING` that is not needed. Only one that is certainly in the
        library goes after 30 days, whatever the server says."""
        self.check()
        folders = (
            [REMOVED, date.today().isoformat(), INCOMING] if is_stored else [TWICE]
        )
        below = path.relative_to(self.folder / INCOMING).parts
        put(path, self._free_place([*folders, *below]))

    def put_aside(self, key: str, size: int, sha256: str) -> None:
        self.check()
        path = self._find_same(key, size, sha256)
        target = self._free_place(
            [REMOVED, date.today().isoformat(), *self._parts(key)]
        )
        note = self.note_of(path)
        put(path, target)
        if note.is_file() and not note.is_symlink():
            put(note, self.note_of(target))
        self._tidy(path.parent)

    def _tidy(self, folder: Path) -> None:
        """Takes away empty folders."""
        while folder != self.folder and folder.is_relative_to(self.folder):
            try:
                folder.rmdir()
            except OSError:
                return
            folder = folder.parent

    # --- what happens without an order ---

    def purge(self, today: date | None = None) -> int:
        """Photos that were put aside 30 days ago. The clock of this computer counts."""
        self.check()
        removed = self.inside([REMOVED])
        last = (today or date.today()) - KEEP_REMOVED
        gone = 0
        for day in removed.iterdir() if removed.is_dir() else []:
            try:
                is_old = date.fromisoformat(day.name) < last
            except ValueError:
                continue
            if is_old and day.is_dir() and not day.is_symlink():
                shutil.rmtree(day)
                gone += 1
                logger.info("deleted for good what was put aside on %s", day.name)
        return gone

    def forget_parts(self, now: float) -> None:
        for part in self.work().iterdir():
            if now - part.stat().st_mtime <= _FORGET_PARTS:
                continue
            if part.is_dir():
                shutil.rmtree(part, ignore_errors=True)
            else:
                part.unlink(missing_ok=True)

    def photos(self) -> Iterator[Path]:
        """All that are there now."""
        for path, folders, names in os.walk(self.folder):
            here = Path(path)
            folders[:] = [
                name
                for name in folders
                if not name.startswith(".")
                and not (here == self.folder and name.startswith("arciva-"))
            ]
            for name in names:
                if name.startswith("."):
                    continue
                if Path(name).suffix.lower() in PHOTO_EXTENSIONS:
                    yield here / name

    def space(self) -> tuple[int, int]:
        """Free and in all."""
        usage = shutil.disk_usage(self.folder)
        return usage.free, usage.total
