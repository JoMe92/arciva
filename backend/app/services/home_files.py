"""Originals that are only at home: noting them, fetching them, giving space back.

The folder of the originals stays what it always was. Once the storage at home has a
photo, a small file beside it says so. The photo itself can then go, and comes back
when somebody needs it. All of this works with files only, as API and worker are
different processes and much of the code that reads originals knows no database.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import time
from collections.abc import Iterable
from pathlib import Path
from typing import NamedTuple
from uuid import UUID, uuid4

from ..files import replace_patiently
from ..originals import OriginalAtHome, OriginalLost, OriginalsUnavailable
from ..storage import PosixStorage, has_content, placeholder
from .annotations import sidecar_path

logger = logging.getLogger("arciva.home")

#: The storage asks at least every 20 seconds, so it is gone after that.
PRESENT_SECONDS = 60
LOOK_SECONDS = 0.25
#: As long as a person looks at a page that loads.
WAIT_SECONDS = 90
_FORGET_FAILURE = 60

NOT_THERE = "The storage at home is not connected."


class Note(NamedTuple):
    """What the file beside an original says about it."""

    asset_id: str
    size: int
    sha256: str
    #: Of the file that was here, as downloads that go on compare it.
    changed: int


def _seen(storage: PosixStorage) -> Path:
    return storage.home / "seen"


def _wishes(storage: PosixStorage) -> Path:
    return storage.home / "wishes"


def _notes(storage: PosixStorage) -> Path:
    return storage.home / "notes"


def arriving(storage: PosixStorage) -> Path:
    return storage.home / "arriving"


def prepare(storage: PosixStorage) -> None:
    for folder in (_wishes(storage), _notes(storage), arriving(storage)):
        folder.mkdir(parents=True, exist_ok=True)


def is_used(storage: PosixStorage) -> bool:
    return storage.home.is_dir()


def note_seen(storage: PosixStorage) -> None:
    _seen(storage).touch()


def note_gone(storage: PosixStorage) -> None:
    _seen(storage).unlink(missing_ok=True)


def is_there(storage: PosixStorage) -> bool:
    try:
        return time.time() - _seen(storage).stat().st_mtime < PRESENT_SECONDS
    except OSError:
        return False


# --- the file beside an original ---


def read_note(path: Path) -> Note | None:
    try:
        return Note(**json.loads(placeholder(path).read_text("utf-8")))
    except (OSError, ValueError, TypeError):
        return None


def write_note(path: Path, asset_id: UUID, size: int, sha256: str) -> None:
    try:
        changed = path.stat().st_mtime_ns
    except OSError:
        changed = time.time_ns()
    target = placeholder(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(f".{uuid4().hex}.part")
    note = Note(str(asset_id), size, sha256, changed)
    with partial.open("w", encoding="utf-8") as file:
        json.dump(note._asdict(), file)
        file.flush()
        # The original may go after this.
        os.fsync(file.fileno())
    replace_patiently(partial, target)


def free(storage: PosixStorage, key: str, *, unused_since: float) -> bool:
    """Deletes the file here, if it is at home and nobody has used it lately."""
    path = storage.place_of(key)
    note = read_note(path) if path else None
    if path is None or note is None:
        return False
    try:
        found = path.stat()
    except FileNotFoundError:
        return True
    if found.st_size != note.size:
        logger.warning("free: %s was changed after it went home", key)
        return False
    if found.st_atime > unused_since:
        return False
    path.unlink()
    return True


# --- fetching ---


def _wish(storage: PosixStorage, asset_id: str) -> Path:
    # Only what a UUID can look like, as this becomes the name of a file.
    return _wishes(storage) / str(UUID(asset_id))


def wishes(storage: PosixStorage) -> list[UUID]:
    """What somebody waits for, the first one first."""
    found = []
    try:
        for entry in os.scandir(_wishes(storage)):
            if not entry.name.endswith(".failed"):
                found.append((entry.stat().st_mtime, UUID(entry.name)))
    except (OSError, ValueError):
        pass
    return [asset_id for _, asset_id in sorted(found)]


def cannot_fulfil(
    storage: PosixStorage, asset_id: UUID, reason: str, *, lost: bool = False
) -> None:
    wish = _wish(storage, str(asset_id))
    failure = json.dumps({"reason": reason, "lost": lost})
    wish.with_name(f"{wish.name}.failed").write_text(failure, "utf-8")
    wish.unlink(missing_ok=True)


def _failure(wish: Path) -> OSError | None:
    failed = wish.with_name(f"{wish.name}.failed")
    try:
        if time.time() - failed.stat().st_mtime < _FORGET_FAILURE:
            found = json.loads(failed.read_text("utf-8"))
            kind = OriginalLost if found["lost"] else OriginalAtHome
            return kind(found["reason"])
        failed.unlink()
    except (OSError, ValueError, KeyError):
        pass
    return None


def _look(storage: PosixStorage, key: str) -> Path | None:
    """The file, or None if it has to come. Then somebody has to ask again."""
    try:
        path = storage.path_from_key(key)
    except OriginalAtHome:
        path = None
    if path is not None:
        try:
            # Says when it was used last, also where the disk does not note that.
            os.utime(path, ns=(time.time_ns(), path.stat().st_mtime_ns))
        except OSError:
            pass
        return path
    note = read_note(storage.place_of(key))
    if note is None:
        # It has arrived just now, or was moved.
        return None
    wish = _wish(storage, note.asset_id)
    if failure := _failure(wish):
        raise failure
    if not is_there(storage):
        raise OriginalAtHome(NOT_THERE)
    if not wish.exists():
        wish.touch()
    return None


def _unless_reserved(path: Path | None, also_empty: bool) -> Path | None:
    if path is None or also_empty or has_content(path) or not path.exists():
        return path
    return None


async def bring(
    storage: PosixStorage,
    key: str | None,
    *,
    seconds: float = WAIT_SECONDS,
    also_empty: bool = False,
) -> Path | None:
    """The original on this disk. Fetches it from home if it is not here.

    None if there is only a reserved name, as while a photo is imported. With
    ``also_empty``, that counts as a file, for those who say what is wrong with it.
    Raises ValueError like `path_from_key`, OriginalsUnavailable if it does not come,
    and OriginalLost if it never will.
    """
    if not key:
        return None
    if not is_used(storage):
        return _unless_reserved(storage.path_from_key(key), also_empty)
    end = time.monotonic() + seconds
    while True:
        path = await asyncio.to_thread(_look, storage, key)
        if path is not None:
            return _unless_reserved(path, also_empty)
        if time.monotonic() >= end:
            raise OriginalAtHome("This photo is still on its way from home. Try again.")
        await asyncio.sleep(LOOK_SECONDS)


def bring_blocking(storage: PosixStorage, key: str) -> Path | None:
    """The same for threads, such as those that write archives."""
    return asyncio.run(bring(storage, key))


def ask_for(storage: PosixStorage, keys: Iterable[str | None]) -> None:
    """Several originals that are needed soon, so that they come at the same time."""
    if not is_used(storage):
        return
    for key in keys:
        try:
            if key:
                _look(storage, key)
        except (OSError, ValueError):
            # Said once more to whoever needs it.
            pass


class Found(NamedTuple):
    path: Path
    size: int
    changed: int


def measure(storage: PosixStorage, key: str) -> Found:
    """What an original is like, without fetching it. Raises OSError or ValueError."""
    path = storage.place_of(key)
    try:
        found = path.stat()
        if found.st_size or not is_used(storage):
            return Found(path, found.st_size, found.st_mtime_ns)
    except FileNotFoundError:
        if not is_used(storage):
            raise
    note = read_note(path)
    if note is None:
        raise FileNotFoundError(path)
    return Found(path, note.size, note.changed)


def arrive(storage: PosixStorage, key: str, received: Path) -> None:
    """What the storage has sent takes its place. Raises OriginalsUnavailable."""
    path = storage.place_of(key)
    note = read_note(path) if path else None
    if path is None or note is None:
        raise OriginalsUnavailable("This photo is gone.")
    with received.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    if received.stat().st_size != note.size or digest != note.sha256:
        raise OriginalLost("The file at home differs from the original.")
    os.utime(received, ns=(time.time_ns(), note.changed))
    path.parent.mkdir(parents=True, exist_ok=True)
    replace_patiently(received, path)
    _wish(storage, note.asset_id).unlink(missing_ok=True)


# --- .xmp files ---


def note_changed(storage: PosixStorage, asset_id: UUID) -> None:
    """The .xmp file beside an original is new, and has to go home as well."""
    if is_used(storage):
        _notes(storage).mkdir(exist_ok=True)
        (_notes(storage) / str(asset_id)).touch()


def take_changed_notes(storage: PosixStorage) -> list[UUID]:
    """Those since the last time."""
    found = []
    try:
        for path in list(_notes(storage).iterdir()):
            path.unlink(missing_ok=True)
            found.append(UUID(path.name))
    except (OSError, ValueError):
        logger.exception("take_changed_notes: some are skipped")
    return found


def note_file(storage: PosixStorage, key: str) -> Path | None:
    path = storage.place_of(key)
    if path is None:
        return None
    found = sidecar_path(path)
    return found if found.is_file() else None
