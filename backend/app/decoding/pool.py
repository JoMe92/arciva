"""Starts the processes that read photos, and hands them the files."""

from __future__ import annotations

import logging
import os
import socket
import subprocess
import sys
import threading
import time
from collections.abc import Iterator
from collections import Counter
from pathlib import Path
from typing import Any, BinaryIO
from uuid import UUID

from .. import photo_owner
from ..child_environment import without_secrets
from ..deps import get_settings
from . import protocol

logger = logging.getLogger("arciva.decoding")

#: Of each kind. More would only take turns with the processor.
_MOST_PROCESSES = 2
#: Whose processes stay for the next photo. With one, two imports at the same time would
#: start a new process for most of their photos.
_MOST_ACCOUNTS = 2
#: The largest photos take a small computer about a minute.
_ANSWER_SECONDS = 300
#: For all parts of a long answer, without the time in which they are used.
_PARTS_SECONDS = 1800
_START_SECONDS = 60
#: Each needs about 100 MB, which a small computer can use otherwise.
_IDLE_SECONDS = 60
#: Then a new one takes over, in case a photo has changed something in it.
_MOST_PHOTOS = 200
#: In a packed application there is no Python that could run a module.
FROZEN_OPTION = "--read-photos"

_background = threading.local()


class DecodingError(RuntimeError):
    """The photo cannot be read. `kind` is the name of the error in the process."""

    def __init__(self, text: str, kind: str = "") -> None:
        super().__init__(text)
        self.kind = kind


def work_in_background() -> None:
    """What this thread asks for from now on gives way to everything else."""
    import arciva_imaging

    _background.active = True
    arciva_imaging.work_in_background()


class _Process:
    def __init__(self, kind: str, background: bool, owner: UUID | None) -> None:
        self.owner = owner
        pixels = str(get_settings().max_megapixels * 1_000_000)
        arguments = [kind, pixels, *(["background"] if background else [])]
        if getattr(sys, "frozen", False):
            command = [sys.executable, FROZEN_OPTION, *arguments]
        else:
            command = [sys.executable, "-m", f"{__package__}.child", *arguments]
        self._connection: socket.socket | None = None
        if sys.platform == "win32":
            from . import windows

            try:
                self._process: Any = windows.Process(command, _environment())
            except OSError as exc:
                raise DecodingError(f"cannot lock in the process: {exc}") from exc
            self._target: BinaryIO = self._process.stdin
            self._source: BinaryIO = self._process.stdout
        else:
            ours, theirs = socket.socketpair()
            with theirs:
                self._process = subprocess.Popen(
                    command,
                    stdin=theirs,
                    stdout=subprocess.DEVNULL,
                    env=_environment(),
                    # Ctrl+C in a terminal is meant for Arciva, which then ends it.
                    start_new_session=True,
                )
            self._connection = ours
            self._target = ours.makefile("wb")
            self._source = ours.makefile("rb")
        self.photos = 0
        self.idle_since = 0.0
        try:
            info, _ = self._receive(_START_SECONDS)
        except (EOFError, OSError) as exc:
            self.end()
            raise DecodingError(f"cannot start the process for photos: {exc}") from exc
        if "ready" not in info:
            self.end()
            raise DecodingError(f"no protection for photos: {info.get('text')}")
        logger.info("reads %s with %s", kind, ", ".join(info["ready"]) or "no limits")
        if sys.platform == "linux" and "seccomp" not in info["ready"]:
            logger.warning("this system cannot lock in the process that reads photos")

    def ask(
        self, source: Path | bytes, request: dict[str, Any]
    ) -> tuple[dict[str, Any], bytes]:
        self.photos += 1
        turn_taken, turns = False, _developing
        try:
            self._send(source, request)
            while True:
                info, data = self._receive(_ANSWER_SECONDS)
                if "turn" not in info:
                    return info, data
                if turn_taken:
                    raise protocol.BrokenMessage("it asks twice for its turn")
                turns.acquire()
                turn_taken = True
                protocol.send(self._target, {})
        finally:
            if turn_taken:
                turns.release()

    def parts(
        self, source: Path | bytes, request: dict[str, Any]
    ) -> Iterator[tuple[dict[str, Any], bytes]]:
        """The last one has no `more`."""
        self.photos += 1
        self._send(source, request)
        left = float(_PARTS_SECONDS)
        while True:
            begun = time.monotonic()
            info, data = self._receive(min(_ANSWER_SECONDS, left))
            left -= time.monotonic() - begun
            yield info, data
            if "more" not in info:
                return

    def _send(self, source: Path | bytes, request: dict[str, Any]) -> None:
        if isinstance(source, bytes):
            self._target.write(protocol.WITHOUT_FILE)
            protocol.send(self._target, request, source)
        elif self._connection is None:
            with source.open("rb") as file:
                number = self._process.hand_over(file)
            self._target.write(protocol.WITH_FILE)
            protocol.send(self._target, {**request, "handle": number})
        else:
            with source.open("rb") as file:
                socket.send_fds(self._connection, [protocol.WITH_FILE], [file.fileno()])
            protocol.send(self._target, request)

    def _receive(self, seconds: float) -> tuple[dict[str, Any], bytes]:
        # Ends the reading if a file keeps the process busy forever.
        timer = threading.Timer(seconds, self._process.kill)
        timer.daemon = True
        timer.start()
        try:
            return protocol.receive(self._source)
        finally:
            timer.cancel()

    @property
    def is_alive(self) -> bool:
        return self._process.poll() is None

    def end(self) -> None:
        self._process.kill()
        self._process.wait()
        for opened in (self._target, self._source, self._connection):
            try:
                if opened:
                    opened.close()
            except OSError:
                pass


#: One RAW photo at a time. They use all cores and a lot of memory.
_developing = threading.BoundedSemaphore(1)


def develop_at_once(photos: int) -> None:
    """For computers with many cores and much memory. Before the first photo only."""
    global _developing, _MOST_PROCESSES
    _developing = threading.BoundedSemaphore(photos)
    _MOST_PROCESSES = max(_MOST_PROCESSES, photos)


class _Pool:
    """Thread-safe. Processes start when they are needed and stop when idle."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._busy: Counter[tuple[str, bool]] = Counter()
        self._idle: dict[tuple[str, bool], list[_Process]] = {}
        self._places: dict[tuple[str, bool], threading.BoundedSemaphore] = {}
        self._timer: threading.Timer | None = None

    def ask(
        self, kind: str, source: Path | bytes, request: dict[str, Any]
    ) -> tuple[dict[str, Any], bytes]:
        key = (kind, getattr(_background, "active", False))
        with self._places_for(key):
            process = self._take(key)
            is_usable = False
            try:
                answer = process.ask(source, request)
                is_usable = True
            except FileNotFoundError:
                # Nothing was sent.
                is_usable = True
                raise
            except (EOFError, OSError) as exc:
                logger.warning("the process that reads %s has ended", kind)
                raise DecodingError("the file cannot be read") from exc
            finally:
                self._give_back(key, process, is_usable)
        if "error" in answer[0]:
            raise DecodingError(str(answer[0].get("text")), str(answer[0]["error"]))
        return answer

    def stream(
        self, kind: str, source: Path | bytes, request: dict[str, Any]
    ) -> Iterator[tuple[dict[str, Any], bytes]]:
        """A long answer in parts. The process is taken until it ends or is closed.

        Whoever reads two of the same kind at once can wait for itself.
        """
        key = (kind, getattr(_background, "active", False))
        with self._places_for(key):
            process = self._take(key)
            complete = False
            info: dict[str, Any] = {}
            try:
                for info, data in process.parts(source, request):
                    if "more" in info:
                        yield info, data
                complete = True
            except (EOFError, OSError) as exc:
                logger.warning("the process that reads %s has ended", kind)
                raise DecodingError("the file cannot be read") from exc
            finally:
                self._give_back(key, process, complete)
        if "error" in info:
            raise DecodingError(str(info.get("text")), str(info["error"]))

    def _places_for(self, key: tuple[str, bool]) -> threading.BoundedSemaphore:
        with self._lock:
            return self._places.setdefault(
                key, threading.BoundedSemaphore(_MOST_PROCESSES)
            )

    def _take(self, key: tuple[str, bool]) -> _Process:
        """A process that has only read photos of the same account."""
        owner = photo_owner.current()
        with self._lock:
            idle = self._idle.setdefault(key, [])
            ended = [process for process in idle if not process.is_alive]
            for process in ended:
                idle.remove(process)
            known = [process for process in idle if process.owner == owner]
            if known:
                idle.remove(known[-1])
            # A new one takes the place of the one that has waited longest.
            alive = len(idle) + self._busy[key]
            surplus = 0 if known else alive + 1 - _MOST_ACCOUNTS * _MOST_PROCESSES
            ended += [idle.pop(0) for _ in range(min(surplus, len(idle)))]
            self._busy[key] += 1
        for process in ended:
            process.end()
        if known:
            return known[-1]
        try:
            return _Process(*key, owner)
        except BaseException:
            with self._lock:
                self._busy[key] -= 1
            raise

    def _give_back(
        self, key: tuple[str, bool], process: _Process, is_usable: bool
    ) -> None:
        # Without an owner, nobody can say whose photos may come next.
        is_kept = (
            is_usable and process.owner is not None and process.photos < _MOST_PHOTOS
        )
        if not is_kept:
            process.end()
        process.idle_since = time.monotonic()
        with self._lock:
            self._busy[key] -= 1
            if is_kept:
                self._idle[key].append(process)
                if self._timer is None:
                    self._wait_for_idle()

    def _wait_for_idle(self) -> None:
        self._timer = threading.Timer(_IDLE_SECONDS, self._end_idle)
        self._timer.daemon = True
        self._timer.start()

    def _end_idle(self) -> None:
        oldest = time.monotonic() - _IDLE_SECONDS
        with self._lock:
            for processes in self._idle.values():
                for process in [p for p in processes if p.idle_since <= oldest]:
                    processes.remove(process)
                    process.end()
            self._timer = None
            if any(self._idle.values()):
                self._wait_for_idle()

    def end_all(self) -> None:
        with self._lock:
            for processes in self._idle.values():
                while processes:
                    processes.pop().end()


_pool = _Pool()
ask = _pool.ask
stream = _pool.stream
end_all = _pool.end_all


def _environment() -> dict[str, str]:
    kept = without_secrets()
    # The folders of a virtual environment and of this checkout.
    kept["PYTHONPATH"] = os.pathsep.join(path or os.getcwd() for path in sys.path)
    # It would reserve memory for each core and has next to nothing to calculate.
    kept["OPENBLAS_NUM_THREADS"] = "1"
    # This process has compared it already, and the other one cannot read the sources.
    kept["ARCIVA_NATIVE_CHECKED"] = "1"
    # The packed application starts itself, but as another program.
    kept["PYINSTALLER_RESET_ENVIRONMENT"] = "1"
    return kept
