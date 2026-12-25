"""Photos that somebody has copied to the folder `arciva-incoming`.

They are read here, and only previews and data go to the server. It says where each file
belongs, which then moves there, on the same drive.
"""

from __future__ import annotations

import logging
import os
import time
from pathlib import Path
from typing import Any, NamedTuple
from uuid import NAMESPACE_URL, uuid5

from backend.app import photo_owner
from backend.app.constants import PHOTO_EXTENSIONS
from backend.app.services import broken_photos

from .vault import INCOMING, Refused, Vault, checksum

logger = logging.getLogger("arciva.storage")

#: A copy from a card pauses for less.
SETTLED_SECONDS = 30.0
#: The same for a file that seems to be only a part.
_PART_SECONDS = 15 * 60.0
_LATER_SECONDS = 3600.0
#: Some programs make all folders of a card first, and then copy for a long time.
_EMPTY_SECONDS = 24 * 3600.0
#: The folder of another account than that of the owner begins like this.
_ACCOUNT = "@"


class _State(NamedTuple):
    size: int
    changed: int


class Incoming:
    def __init__(self, vault: Vault) -> None:
        self._vault = vault
        #: How a file looked, and since when it has looked like that.
        self._seen: dict[Path, tuple[_State, float]] = {}
        self._later: dict[Path, float] = {}

    @property
    def folder(self) -> Path:
        return self._vault.inside([INCOMING])

    def look(self) -> list[Path]:
        """Photos that nobody writes any more. Makes the folder, so that it is found."""
        self._vault.check()
        folder = self.folder
        folder.mkdir(exist_ok=True)
        found, now = {}, time.monotonic()
        for here, folders, names in os.walk(folder):
            folders[:] = [name for name in folders if not name.startswith(".")]
            if not folders and not names:
                self._tidy(Path(here))
            for name in names:
                path = Path(here, name)
                if name.startswith(".") or path.suffix.lower() not in PHOTO_EXTENSIONS:
                    continue
                if path.is_symlink():
                    continue
                try:
                    state = _state(path)
                except OSError:
                    continue
                before, since = self._seen.get(path, (None, now))
                found[path] = state, since if state == before else now
        self._seen = found
        self._later = {
            path: until
            for path, until in self._later.items()
            if path in found and until > now
        }
        return sorted(
            path
            for path, (state, since) in found.items()
            if state.size and now - since >= SETTLED_SECONDS and path not in self._later
        )

    def _tidy(self, folder: Path) -> None:
        """Takes away an empty folder, but not one that a copy has just made."""
        try:
            if (
                folder != self.folder
                and time.time() - folder.stat().st_mtime > _EMPTY_SECONDS
            ):
                folder.rmdir()
        except OSError:
            pass

    def describe(self, path: Path) -> dict[str, Any]:
        """What the server has to know to say whether it is new."""
        folders = list(path.relative_to(self.folder).parts[:-1])
        account = ""
        if folders and folders[0].startswith(_ACCOUNT):
            account = folders.pop(0).removeprefix(_ACCOUNT)
            if not account:
                raise Refused("The folder names no account.")
        photo = {
            "account": account,
            "folder": "/".join(folders),
            "name": path.name,
            "size": path.stat().st_size,
            "sha256": checksum(path),
        }
        self.is_same(path, photo)
        return photo

    def is_same(self, path: Path, photo: dict[str, Any]) -> None:
        """Raises `Refused` if somebody has written to it since `look`."""
        known = self._seen.get(path)
        state = _state(path)
        if known is None or known[0] != state or state.size != photo["size"]:
            raise Refused("It has changed while it was read.")

    def read(self, path: Path) -> Any:
        """A `Reading`, or None if the file may still be on its way."""
        # Needs the decoders, which nobody else here does.
        from backend.app.services.photo_readings import read_photo

        # Only the name of the account is known here, and it is enough to tell them apart.
        first = path.relative_to(self.folder).parts[0]
        account = first if first.startswith(_ACCOUNT) else ""
        with photo_owner.photos_of(uuid5(NAMESPACE_URL, account)):
            reading = read_photo(path)
        is_whole = not {"DERIVATIVES_FAILED", broken_photos.INCOMPLETE}.intersection(
            reading.facts["warnings"]
        )
        waited = time.monotonic() - self._seen[path][1]
        return reading if is_whole or waited >= _PART_SECONDS else None

    def store(self, path: Path, key: str) -> None:
        if Path(key).suffix.lower() != path.suffix.lower():
            raise Refused("The server wants to change the kind of file.")
        self._vault.store(path, key)

    def done(self, path: Path) -> None:
        self._seen.pop(path, None)
        self._later.pop(path, None)

    def postpone(self, path: Path) -> None:
        """The others go first. Tried again when the file changes, or in an hour."""
        known = self._seen.get(path)
        waited = time.monotonic() - known[1] if known else 0
        pause = _LATER_SECONDS if waited >= _PART_SECONDS else 60.0
        self._later[path] = time.monotonic() + pause


def _state(path: Path) -> _State:
    found = path.stat()
    return _State(found.st_size, found.st_mtime_ns)
