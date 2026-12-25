"""Runs exiftool on Windows in a container for applications, see `decoding/windows.py`.

exiftool opens files by itself, and a container can only be let into whole folders. So
it works on copies in the folder of its container, which is empty between two photos.
"""

from __future__ import annotations

import contextlib
import ctypes
import logging
import os
import shutil
import subprocess
import sys
from collections.abc import Iterable, Iterator
from ctypes import wintypes
from pathlib import Path
from typing import Any

from . import exiftool_perl
from .decoding import windows
from .files import replace_patiently

logger = logging.getLogger("arciva.exiftool")

#: Each process has a container of its own, as they work for different accounts.
_MOST_CONTAINERS = 16
_IN_USE = "in-use"
_UNFINISHED = "_exiftool_tmp"

_EXTENDED_LIMITS = 9
_ONE_PROCESS, _PROCESS_MEMORY, _END_WITH_US = 0x8, 0x100, 0x2000


def in_one_process(command: list[str]) -> list[str] | None:
    """exiftool.exe only starts the Perl next to it. None for other versions of it."""
    files = Path(command[0]).absolute().parent / "exiftool_files"
    library = next(files.glob("perl5*.dll"), None)
    script = files / "exiftool.pl"
    if library is None or not script.is_file():
        return None
    if getattr(sys, "frozen", False):
        program = [sys.executable, exiftool_perl.FROZEN_OPTION]
    else:
        # Alone, as the rest of Arciva has libraries that get in the way of Perl.
        program = [sys.executable, "-I", exiftool_perl.__file__]
    return [*program, str(library), str(script), *command[1:]]


class _Basic(ctypes.Structure):
    _fields_ = [
        ("process_time", ctypes.c_int64),
        ("job_time", ctypes.c_int64),
        ("flags", wintypes.DWORD),
        ("least_memory", ctypes.c_size_t),
        ("most_memory", ctypes.c_size_t),
        ("processes", wintypes.DWORD),
        ("affinity", ctypes.c_size_t),
        ("priority", wintypes.DWORD),
        ("scheduling", wintypes.DWORD),
    ]


class _Limits(ctypes.Structure):
    _fields_ = [
        ("basic", _Basic),
        ("counters", ctypes.c_uint64 * 6),
        ("process_memory", ctypes.c_size_t),
        ("job_memory", ctypes.c_size_t),
        ("peak_process", ctypes.c_size_t),
        ("peak_job", ctypes.c_size_t),
    ]


def limit(process: int, memory: int, *, is_alone: bool) -> Any:
    """Limits the memory of a process, and with ``is_alone`` also that it starts others.
    It ends when nobody has the result of this any more."""
    handle = wintypes.HANDLE
    kernel = windows.library(
        "kernel32",
        {
            "CreateJobObjectW": (handle, [ctypes.c_void_p, wintypes.LPCWSTR]),
            "SetInformationJobObject": (
                wintypes.BOOL,
                [handle, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD],
            ),
            "AssignProcessToJobObject": (wintypes.BOOL, [handle, handle]),
        },
    )
    number = kernel.CreateJobObjectW(None, None)
    windows.check(number, "job")
    job = subprocess.Handle(number)  # type: ignore[attr-defined]
    limits = _Limits(process_memory=memory)
    limits.basic.flags = _PROCESS_MEMORY | _END_WITH_US
    if is_alone:
        limits.basic.flags |= _ONE_PROCESS
        limits.basic.processes = 1
    windows.check(
        kernel.SetInformationJobObject(
            number, _EXTENDED_LIMITS, ctypes.byref(limits), ctypes.sizeof(limits)
        ),
        "limits",
    )
    windows.check(kernel.AssignProcessToJobObject(number, process), "assign job")
    return job


class Container:
    """Used by one process at a time. Raises OSError if Windows has none."""

    def __init__(self) -> None:
        for number in range(1, _MOST_CONTAINERS + 1):
            self._name = f"Arciva.Metadata.{number}"
            self._folder = windows.own_folder(self._name) / "photos"
            self._folder.mkdir(parents=True, exist_ok=True)
            self._real_folder = os.path.realpath(self._folder)
            lock = self._lock()
            if lock is not None:
                self._in_use: int | None = lock
                break
        else:
            raise OSError("all containers are in use")
        # From a process that was ended in the middle of a photo.
        self._clear()

    def start(
        self, command: list[str], environment: dict[str, str], messages: bool
    ) -> windows.Process:
        """The command is that of `in_one_process`."""
        script = next(part for part in command if part.endswith("exiftool.pl"))
        return windows.Process(
            command,
            environment,
            container_name=self._name,
            folders={**windows.program_folders(), Path(script).parent: True},
            messages=messages,
        )

    @contextlib.contextmanager
    def copies(
        self, arguments: list[str], reads: Iterable[Path], writes: Iterable[Path]
    ) -> Iterator[list[str]]:
        """The arguments with copies in the place of the files. What exiftool writes
        into the copies of ``writes`` is in the files afterwards."""
        names: dict[str, str] = {}
        copies: dict[Path, Path] = {}
        before: dict[Path, tuple[int, int] | None] = {}
        writes = list(writes)
        try:
            for number, path in enumerate(dict.fromkeys([*reads, *writes])):
                # exiftool looks at the extension.
                is_usual = path.suffix[1:].isalnum() and path.suffix.isascii()
                name = f"{number}{path.suffix if is_usual else ''}"
                # It makes the name of a new .xmp file from the one of its photo.
                photo = path.with_suffix("")
                if path.suffix == ".xmp" and photo in copies:
                    name = f"{copies[photo].name}.xmp"
                copy = self._folder / name
                with contextlib.suppress(FileNotFoundError):
                    shutil.copy2(path, copy)
                copies[path], before[path] = copy, _state(copy)
                names[str(path)] = str(copy)
            yield [names.get(argument, argument) for argument in arguments]
            for path in writes:
                if _state(copies[path]) not in (None, before[path]):
                    self._take_back(copies[path], path)
        finally:
            self._clear()

    def close(self) -> None:
        """Only after the process has ended."""
        if self._in_use is None:
            return
        self._clear()
        # Lets go of the file, too.
        os.close(self._in_use)
        self._in_use = None

    def _take_back(self, copy: Path, path: Path) -> None:
        # Whoever has taken over exiftool could put a link in the place of the copy.
        if os.path.realpath(copy) != os.path.join(self._real_folder, copy.name):
            raise OSError("exiftool has changed its folder")
        unfinished = path.with_name(path.name + _UNFINISHED)
        try:
            shutil.copyfile(copy, unfinished)
            replace_patiently(unfinished, path)
        except OSError:
            unfinished.unlink(missing_ok=True)
            raise

    def _clear(self) -> None:
        for file in self._folder.iterdir():
            try:
                file.unlink()
            except OSError as exc:
                logger.warning("A copy of a photo is left in %s: %s", file, exc)

    def _lock(self) -> int | None:
        import msvcrt

        file = os.open(self._folder.parent / _IN_USE, os.O_RDWR | os.O_CREAT)
        try:
            msvcrt.locking(file, msvcrt.LK_NBLCK, 1)  # type: ignore[attr-defined]
        except OSError:
            os.close(file)
            return None
        return file


def _state(file: Path) -> tuple[int, int] | None:
    try:
        found = file.lstat()
    except FileNotFoundError:
        return None
    return found.st_mtime_ns, found.st_size
