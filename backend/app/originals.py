"""Where the originals are, which may be a network drive that is not always there.

Arciva does not mount anything. It gets a folder and has to notice when the drive behind
it is gone: the folder is then empty, and photos would silently go to the wrong disk. So
the folder has a file with an identity, which is also noted next to the previews.
"""

from __future__ import annotations

import logging
import os
import threading
import time
import uuid
from enum import Enum
from pathlib import Path

logger = logging.getLogger("arciva.originals")

MARKER = ".arciva-originals"
NOTE = "originals-location"
#: On a server that is not the one any more, also while the drive is gone.
TAKEN_OVER = "taken-over"
#: How long an answer counts. Every access to an original asks.
FRESH_SECONDS = 5
#: A network drive that is gone can block a program for minutes.
FIRST_ANSWER_SECONDS = 3
ANSWER_SECONDS = 20


class LocationState(str, Enum):
    CONNECTED = "connected"
    # The folder was set, but nobody has run the command that brings the photos there.
    NOT_PREPARED = "not_prepared"
    NOT_CONNECTED = "not_connected"
    NOT_WRITABLE = "not_writable"
    # Another computer has brought a backup back, and is the server now.
    TAKEN_OVER = "taken_over"


class OriginalsUnavailable(OSError):
    """The photos still exist, but cannot be reached now."""

    def __init__(
        self, text: str = "The storage with the originals is not connected."
    ) -> None:
        super().__init__(text)


class OriginalLost(OSError):
    """The storage at home does not have it any more, or has another file instead."""


class OriginalAtHome(OriginalsUnavailable):
    """Only at the other place, see `services/home_files.py`. It can be fetched."""

    def __init__(
        self, text: str = "This photo is at home, and has to be fetched first."
    ) -> None:
        super().__init__(text)


def _read_identities(path: Path) -> list[str]:
    """The one that counts, and those of the servers that had the folder before."""
    try:
        return path.read_text(encoding="utf-8").split()
    except FileNotFoundError:
        return []


def _write_identities(path: Path, identities: list[str]) -> None:
    path.write_text("\n".join(identities) + "\n", encoding="utf-8")


class OriginalsLocation:
    """The folder with the originals. ``chosen`` if it is not the one in the media."""

    def __init__(self, folder: Path, media_root: Path, *, chosen: bool) -> None:
        self.folder = folder
        self.chosen = chosen
        self.marker = folder / MARKER
        self.note = media_root / NOTE
        self.taken_over = media_root / TAKEN_OVER
        self._lock = threading.Lock()
        self._known: LocationState | None = None
        self._asked = 0.0
        self._looking: threading.Thread | None = None
        self._looking_since = 0.0

    def look(self) -> LocationState:
        """Asks the disk, which may take long."""
        try:
            if self.taken_over.exists():
                return LocationState.TAKEN_OVER
            expected = next(iter(_read_identities(self.note)), None)
            if expected is None:
                if self.chosen:
                    return LocationState.NOT_PREPARED
                return LocationState.CONNECTED
            # With a note but without the setting, the photos are somewhere else.
            if not self.chosen:
                return LocationState.NOT_CONNECTED
            found = _read_identities(self.marker)
            if expected in found[1:]:
                self.taken_over.touch()
                return LocationState.TAKEN_OVER
            if found[:1] != [expected]:
                return LocationState.NOT_CONNECTED
            if not os.access(self.folder, os.R_OK | os.W_OK | os.X_OK):
                return LocationState.NOT_WRITABLE
        except OSError as exc:
            logger.warning("originals: %s", exc)
            return LocationState.NOT_CONNECTED
        return LocationState.CONNECTED

    def _look_and_note(self) -> LocationState:
        state = self.look()
        with self._lock:
            if state != self._known:
                logger.info("originals: folder=%s state=%s", self.folder, state.value)
            self._known = state
            self._asked = time.monotonic()
            self._looking = None
        return state

    def state(self) -> LocationState:
        """What is known, without waiting for the disk except for the first time."""
        with self._lock:
            now = time.monotonic()
            if self._known and now - self._asked < FRESH_SECONDS:
                return self._known
            if self._looking is None:
                # A thread of its own: one that never returns must not block a pool.
                self._looking = threading.Thread(
                    target=self._look_and_note, name="originals", daemon=True
                )
                self._looking_since = now
                self._looking.start()
            looking, known = self._looking, self._known
            waited = now - self._looking_since
        if known is None:
            looking.join(max(0.0, FIRST_ANSWER_SECONDS - waited))
            return self._known or LocationState.NOT_CONNECTED
        # Disks that sleep need a while.
        return known if waited < ANSWER_SECONDS else LocationState.NOT_CONNECTED

    def check(self) -> None:
        """Raises OriginalsUnavailable."""
        if self.state() != LocationState.CONNECTED:
            raise OriginalsUnavailable()

    def check_now(self) -> None:
        """Before files are written or deleted. Waits for the disk, so not for requests.

        Raises OriginalsUnavailable.
        """
        if self._look_and_note() != LocationState.CONNECTED:
            raise OriginalsUnavailable()

    def mark(self) -> None:
        """Make the folder the place of the originals."""
        identities = _read_identities(self.marker) or [uuid.uuid4().hex]
        self._write(identities)

    def take_over(self) -> None:
        """Like `mark`, and lets the server that had the folder until now notice it."""
        self._write([uuid.uuid4().hex, *_read_identities(self.marker)])

    def _write(self, identities: list[str]) -> None:
        # Both alike, as earlier versions compare the whole texts.
        _write_identities(self.marker, identities)
        _write_identities(self.note, identities)
        self.taken_over.unlink(missing_ok=True)
        self._look_and_note()


_locations: dict[tuple[Path, Path, bool], OriginalsLocation] = {}


def location_for(folder: Path, media_root: Path, *, chosen: bool) -> OriginalsLocation:
    """One for each folder, so that everybody shares what is known about it."""
    key = (folder, media_root, chosen)
    return _locations.setdefault(
        key, OriginalsLocation(folder, media_root, chosen=chosen)
    )
