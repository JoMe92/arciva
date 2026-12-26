"""Starts the processes that read photos on Windows, in a container for applications.

Windows keeps such a process away from the files of the user, from the network and from
all other processes. Browsers use the same for their pages. It may only read folders
that let the container in, so the program itself has to do that once.
"""

from __future__ import annotations

import contextlib
import ctypes
import logging
import os
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from ctypes import wintypes
from pathlib import Path
from typing import Any, BinaryIO, Iterator, TypeVar

logger = logging.getLogger("arciva.decoding")

#: The container of the process that reads photos.
PHOTOS = "Arciva.Photos"
_EXISTS_ALREADY = 0x800700B7
#: Containers of all applications, which folders such as "Program Files" let in.
_ALL_CONTAINERS = "S-1-15-2-1"
_READ_AND_RUN = 0x1200A9
_A_FILE, _ITS_LIST = 1, 4
_CONTAINER_OPTION, _HANDLES_OPTION = 0x20009, 0x20002
_DETACHED, _UNICODE, _WITH_OPTIONS = 0x8, 0x400, 0x80000
_USE_HANDLES = 0x100
_SAME_ACCESS = 0x2
_FOREVER = 0xFFFFFFFF
_STILL_RUNS = 0x102
_IS_FREE, _WAS_LEFT = 0x0, 0x80
#: Letting a container in takes up to a minute, and several processes may wait for it.
_LET_IN_SECONDS = 300

_ATTEMPTS = 5
_PAUSE_SECONDS = 0.1

_HANDLE = wintypes.HANDLE
_POINTER = ctypes.c_void_p


class NoRights(OSError):
    """The container was not let into the folders of the program."""


class _Startup(ctypes.Structure):
    _fields_ = [
        ("size", wintypes.DWORD),
        ("reserved", wintypes.LPWSTR),
        ("desktop", wintypes.LPWSTR),
        ("title", wintypes.LPWSTR),
        ("numbers", wintypes.DWORD * 7),
        ("flags", wintypes.DWORD),
        ("show", wintypes.WORD),
        ("reserved_size", wintypes.WORD),
        ("reserved_bytes", _POINTER),
        ("stdin", _HANDLE),
        ("stdout", _HANDLE),
        ("stderr", _HANDLE),
        ("options", _POINTER),
    ]


class _Started(ctypes.Structure):
    _fields_ = [
        ("process", _HANDLE),
        ("thread", _HANDLE),
        ("process_id", wintypes.DWORD),
        ("thread_id", wintypes.DWORD),
    ]


class _Container(ctypes.Structure):
    """Without any capability, such as the one for the network."""

    _fields_ = [
        ("sid", _POINTER),
        ("capabilities", _POINTER),
        ("count", wintypes.DWORD),
        ("reserved", wintypes.DWORD),
    ]


def library(name: str, functions: dict[str, tuple[Any, list[Any]]]) -> Any:
    library = ctypes.WinDLL(name, use_last_error=True)  # type: ignore[attr-defined]
    for function, (result, arguments) in functions.items():
        getattr(library, function).restype = result
        getattr(library, function).argtypes = arguments
    return library


def _kernel() -> Any:
    yes, number, text = wintypes.BOOL, wintypes.DWORD, wintypes.LPCWSTR
    size = ctypes.c_size_t
    return library(
        "kernel32",
        {
            "GetCurrentProcess": (_HANDLE, []),
            "CreateMutexW": (_HANDLE, [_POINTER, yes, text]),
            "ReleaseMutex": (yes, [_HANDLE]),
            "TerminateProcess": (yes, [_HANDLE, wintypes.UINT]),
            "WaitForSingleObject": (number, [_HANDLE, number]),
            "CloseHandle": (yes, [_HANDLE]),
            "LocalFree": (_POINTER, [_POINTER]),
            "DuplicateHandle": (
                yes,
                [_HANDLE, _HANDLE, _HANDLE, _POINTER, number, yes, number],
            ),
            "InitializeProcThreadAttributeList": (
                yes,
                [_POINTER, number, number, _POINTER],
            ),
            "UpdateProcThreadAttribute": (
                yes,
                [_POINTER, number, size, _POINTER, size, _POINTER, _POINTER],
            ),
            "DeleteProcThreadAttributeList": (None, [_POINTER]),
            "CreateProcessW": (
                yes,
                [text, wintypes.LPWSTR, _POINTER, _POINTER, yes, number]
                + [_POINTER, text, _POINTER, _POINTER],
            ),
        },
    )


def _security() -> Any:
    yes, number, text = wintypes.BOOL, wintypes.DWORD, wintypes.LPCWSTR
    return library(
        "advapi32",
        {
            "ConvertSidToStringSidW": (yes, [_POINTER, _POINTER]),
            "GetNamedSecurityInfoW": (
                number,
                [text, ctypes.c_int, number] + [_POINTER] * 5,
            ),
            "GetAce": (yes, [_POINTER, number, _POINTER]),
        },
    )


def check(result: int, what: str) -> None:
    if not result:
        code = ctypes.get_last_error()  # type: ignore[attr-defined]
        raise OSError(f"{what}: error {code}")


_Result = TypeVar("_Result")


def _patiently(work: Callable[[], _Result]) -> _Result:
    """The API and the worker share the container, and may prepare it at once."""
    for _ in range(_ATTEMPTS - 1):
        try:
            return work()
        except OSError:
            time.sleep(_PAUSE_SECONDS)
    return work()


_preparing = threading.Lock()
_known: dict[str, Any] = {}


def _container(name: str) -> Any:
    """The number under which Windows knows the container.

    Only asked for once: Windows fails if two threads do that at the same time, and
    then does not start processes in the container either.
    """
    with _preparing:
        if name not in _known:
            _known[name] = _patiently(lambda: _make_container(name))
        return _known[name]


def own_folder(name: str) -> Path:
    """The only folder in which processes of this container can write."""
    functions = library(
        "userenv", {"GetAppContainerFolderPath": (ctypes.c_uint32, [_POINTER] * 2)}
    )
    path = wintypes.LPWSTR()
    sid = ctypes.create_unicode_buffer(_as_text(_container(name)))
    problem = functions.GetAppContainerFolderPath(sid, ctypes.byref(path))
    if problem or not path.value:
        raise OSError(f"folder of the container: error {problem:#x}")
    try:
        return Path(path.value)
    finally:
        memory = library("ole32", {"CoTaskMemFree": (None, [_POINTER])})
        memory.CoTaskMemFree(path)


def _make_container(name: str) -> Any:
    """Made at the first start, and found again at later ones."""
    text = wintypes.LPCWSTR
    functions = library(
        "userenv",
        {
            "CreateAppContainerProfile": (
                ctypes.c_uint32,
                [text, text, text, _POINTER, wintypes.DWORD, _POINTER],
            ),
            "DeriveAppContainerSidFromAppContainerName": (
                ctypes.c_uint32,
                [text, _POINTER],
            ),
        },
    )
    sid = _POINTER()
    problem = functions.CreateAppContainerProfile(
        name, "Arciva", "Reads photos", None, 0, ctypes.byref(sid)
    )
    if problem == _EXISTS_ALREADY:
        problem = functions.DeriveAppContainerSidFromAppContainerName(
            name, ctypes.byref(sid)
        )
    if problem:
        raise OSError(f"container: error {problem:#x}")
    return sid


def _as_text(sid: Any) -> str:
    text = wintypes.LPWSTR()
    check(_security().ConvertSidToStringSidW(sid, ctypes.byref(text)), "sid")
    try:
        return text.value or ""
    finally:
        _kernel().LocalFree(text)


def _let_in(folder: Path) -> Iterator[str]:
    """Who may read this folder. A disk without such a list lets everybody."""
    security = _security()
    rules, memory = _POINTER(), _POINTER()
    problem = security.GetNamedSecurityInfoW(
        str(folder),
        _A_FILE,
        _ITS_LIST,
        None,
        None,
        ctypes.byref(rules),
        None,
        ctypes.byref(memory),
    )
    if problem:
        raise OSError(f"rights of {folder}: error {problem}")
    try:
        if not rules:
            yield _ALL_CONTAINERS
            return
        count = ctypes.c_uint16.from_address((rules.value or 0) + 4).value
        for index in range(count):
            rule = _POINTER()
            check(security.GetAce(rules, index, ctypes.byref(rule)), "rule")
            start = rule.value or 0
            is_allowed = ctypes.c_uint8.from_address(start).value == 0
            rights = ctypes.c_uint32.from_address(start + 4).value
            if is_allowed and rights & _READ_AND_RUN == _READ_AND_RUN:
                yield _as_text(_POINTER(start + 8))
    finally:
        _kernel().LocalFree(memory)


def program_folders() -> dict[Path, bool]:
    """What the process has to load, and whether that is everything in the folder."""
    if getattr(sys, "frozen", False):
        return {Path(sys.executable).parent: True}
    backend = Path(__file__).resolve().parents[2]
    # The main folder can have a `.env` file, so only its names are shown.
    return {
        Path(sys.base_prefix): True,
        Path(sys.prefix): True,
        backend: True,
        backend.parent: False,
    }


def _is_let_in(container: str, folder: Path) -> bool:
    return bool({container, _ALL_CONTAINERS} & set(_let_in(folder)))


#: Containers and folders that were looked at since the start.
_open: set[tuple[str, Path]] = set()


@contextlib.contextmanager
def _one_at_a_time() -> Iterator[None]:
    """Among all processes of the user. If one of them ends in between, the next goes on:
    whoever comes later looks for itself what is missing."""
    kernel = _kernel()
    mutex = kernel.CreateMutexW(None, False, "Local\\Arciva.Folders")
    check(mutex, "mutex")
    try:
        state = kernel.WaitForSingleObject(mutex, _LET_IN_SECONDS * 1000)
        if state not in (_IS_FREE, _WAS_LEFT):
            logger.error(
                "Another process of Arciva has been changing the rights of its folders "
                "for %d seconds. Photos are not read until it has finished.",
                _LET_IN_SECONDS,
            )
            raise NoRights(f"cannot let the container in: state {state:#x}")
        try:
            yield
        finally:
            kernel.ReleaseMutex(mutex)
    finally:
        kernel.CloseHandle(mutex)


def _open_folders(container: str, folders: dict[Path, bool]) -> None:
    missing = {
        folder: with_content
        for folder, with_content in folders.items()
        if (container, folder) not in _open
    }
    if not missing:
        return
    # icacls reads the list of a folder and all its files, and writes it with one more.
    # Of two at the same time, one would take away what the other has just added.
    with _one_at_a_time():
        _let_container_in(container, missing)


def _let_container_in(container: str, folders: dict[Path, bool]) -> None:
    for folder, with_content in folders.items():
        if not _is_let_in(container, folder):
            rights = f"*{container}:{'(OI)(CI)' if with_content else ''}(RX)"
            program = Path(os.environ["SYSTEMROOT"], "System32", "icacls.exe")
            done = subprocess.run(
                [str(program), str(folder), "/grant", rights, "/Q"],
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if done.returncode:
                raise OSError(f"cannot let the container read {folder}")
            if not _is_let_in(container, folder):
                logger.error("Windows did not keep the right to read %s", folder)
                raise NoRights(f"the container still cannot read {folder}")
        _open.add((container, folder))


class Process:
    """Like `subprocess.Popen`, as far as it is needed here.

    ``folders`` are those the process may read, and whether with their content. With
    ``messages``, what it says about problems is a part of its output.
    """

    def __init__(
        self,
        command: list[str],
        environment: dict[str, str],
        container_name: str = PHOTOS,
        folders: dict[Path, bool] | None = None,
        messages: bool = False,
    ) -> None:
        self._kernel = _kernel()
        container = _container(container_name)
        _open_folders(_as_text(container), folders or program_folders())
        # Windows wants this one, and replaces it by a folder of the container.
        usual = str(Path.home() / "AppData" / "Local")
        environment = {
            **environment,
            "LOCALAPPDATA": os.environ.get("LOCALAPPDATA", usual),
        }
        if command[0] == sys.executable and sys.prefix != sys.base_prefix:
            # In a virtual environment, that is a program which starts the real Python.
            command = [sys._base_executable, *command[1:]]  # type: ignore[attr-defined]
            environment["__PYVENV_LAUNCHER__"] = sys.executable
        their_input, our_output = os.pipe()
        our_input, their_output = os.pipe()
        nothing = os.open(os.devnull, os.O_RDWR)
        self.stdin: BinaryIO = os.fdopen(our_output, "wb")
        self.stdout: BinaryIO = os.fdopen(our_input, "rb")
        problems = their_output if messages else nothing
        try:
            started = _patiently(
                lambda: self._start(
                    container,
                    command,
                    environment,
                    (their_input, their_output, problems),
                )
            )
        except BaseException:
            self.stdin.close()
            self.stdout.close()
            raise
        finally:
            for number in (their_input, their_output, nothing):
                os.close(number)
        self._kernel.CloseHandle(started.thread)
        self.pid = started.process_id
        # Closed when nobody needs it any more.
        self._handle = subprocess.Handle(started.process)  # type: ignore[attr-defined]

    def _start(
        self,
        container: Any,
        command: list[str],
        environment: dict[str, str],
        numbers: tuple[int, int, int],
    ) -> _Started:
        import msvcrt

        kernel = self._kernel
        opened = [msvcrt.get_osfhandle(n) for n in numbers]  # type: ignore
        for handle in opened:
            os.set_handle_inheritable(handle, True)  # type: ignore[attr-defined]
        # Windows refuses a list that names one twice.
        different = list(dict.fromkeys(opened))
        handles = (_HANDLE * len(different))(*different)
        rules = _Container(sid=container)
        size = ctypes.c_size_t()
        kernel.InitializeProcThreadAttributeList(None, 2, 0, ctypes.byref(size))
        options = ctypes.create_string_buffer(size.value)
        check(
            kernel.InitializeProcThreadAttributeList(options, 2, 0, ctypes.byref(size)),
            "options",
        )
        started = _Started()
        try:
            for option, value in (
                (_CONTAINER_OPTION, rules),
                # Nothing else that this process has open.
                (_HANDLES_OPTION, handles),
            ):
                check(
                    kernel.UpdateProcThreadAttribute(
                        options,
                        0,
                        option,
                        ctypes.byref(value),
                        ctypes.sizeof(value),
                        None,
                        None,
                    ),
                    "option",
                )
            startup = _Startup(flags=_USE_HANDLES)
            startup.size = ctypes.sizeof(startup)
            startup.stdin, startup.stdout, startup.stderr = opened
            startup.options = ctypes.addressof(options)
            variables = "".join(f"{name}={environment[name]}\0" for name in environment)
            check(
                kernel.CreateProcessW(
                    None,
                    ctypes.create_unicode_buffer(subprocess.list2cmdline(command)),
                    None,
                    None,
                    True,
                    _DETACHED | _UNICODE | _WITH_OPTIONS,
                    ctypes.create_unicode_buffer(variables),
                    None,
                    ctypes.byref(startup),
                    ctypes.byref(started),
                ),
                "start",
            )
        finally:
            kernel.DeleteProcThreadAttributeList(options)
        return started

    def hand_over(self, file: BinaryIO) -> int:
        """Opens the same file in the process. Returns its number there."""
        import msvcrt

        theirs = _HANDLE()
        check(
            self._kernel.DuplicateHandle(
                self._kernel.GetCurrentProcess(),
                msvcrt.get_osfhandle(file.fileno()),  # type: ignore[attr-defined]
                int(self._handle),
                ctypes.byref(theirs),
                0,
                False,
                _SAME_ACCESS,
            ),
            "hand over",
        )
        return int(theirs.value or 0)

    @property
    def handle(self) -> int:
        return int(self._handle)

    def poll(self) -> int | None:
        state = self._kernel.WaitForSingleObject(int(self._handle), 0)
        return None if state == _STILL_RUNS else 0

    def kill(self) -> None:
        # Fails if it has ended already.
        self._kernel.TerminateProcess(int(self._handle), 1)

    def wait(self) -> None:
        self._kernel.WaitForSingleObject(int(self._handle), _FOREVER)
