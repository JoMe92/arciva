"""Starts the process that reads photos on Windows, without rights of its own.

Its token matches no user and no group, so it can open nothing: no file, no connection
and no other process. To load Python and the libraries, its first thread borrows the
rights of the user. `sandbox.enter` gives them back for good. Browsers start the
processes for their pages in the same way.
"""

from __future__ import annotations

import ctypes
import os
import subprocess
import sys
from ctypes import wintypes
from typing import Any, BinaryIO

_DISABLE_PRIVILEGES = 0x1
_FULL_ACCESS = 0x02000000  # Whatever this process may have.
_USER, _GROUPS = 1, 2
_IS_INTEGRITY = 0x20
_IMPERSONATION = 2
_SUSPENDED, _DETACHED, _UNICODE = 0x4, 0x8, 0x400
_USE_HANDLES = 0x100
_SAME_ACCESS = 0x2
_FOREVER = 0xFFFFFFFF
_STILL_RUNS = 0x102

_HANDLE = wintypes.HANDLE
_POINTER = ctypes.c_void_p


class _Sid(ctypes.Structure):
    _fields_ = [("sid", _POINTER), ("attributes", wintypes.DWORD)]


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
    ]


class _Started(ctypes.Structure):
    _fields_ = [
        ("process", _HANDLE),
        ("thread", _HANDLE),
        ("process_id", wintypes.DWORD),
        ("thread_id", wintypes.DWORD),
    ]


def _library(name: str, functions: dict[str, tuple[Any, list[Any]]]) -> Any:
    library = ctypes.WinDLL(name, use_last_error=True)  # type: ignore[attr-defined]
    for function, (result, arguments) in functions.items():
        getattr(library, function).restype = result
        getattr(library, function).argtypes = arguments
    return library


def _libraries() -> tuple[Any, Any]:
    yes, number, text = wintypes.BOOL, wintypes.DWORD, wintypes.LPCWSTR
    kernel = _library(
        "kernel32",
        {
            "GetCurrentProcess": (_HANDLE, []),
            "ResumeThread": (number, [_HANDLE]),
            "TerminateProcess": (yes, [_HANDLE, wintypes.UINT]),
            "WaitForSingleObject": (number, [_HANDLE, number]),
            "CloseHandle": (yes, [_HANDLE]),
            "DuplicateHandle": (
                yes,
                [_HANDLE, _HANDLE, _HANDLE, _POINTER, number, yes, number],
            ),
        },
    )
    security = _library(
        "advapi32",
        {
            "OpenProcessToken": (yes, [_HANDLE, number, _POINTER]),
            "GetTokenInformation": (
                yes,
                [_HANDLE, ctypes.c_int, _POINTER, number, _POINTER],
            ),
            "ConvertStringSidToSidW": (yes, [text, _POINTER]),
            "CreateRestrictedToken": (
                yes,
                [_HANDLE, number, number, _POINTER, number, _POINTER]
                + [number, _POINTER, _POINTER],
            ),
            "DuplicateTokenEx": (
                yes,
                [_HANDLE, number, _POINTER, ctypes.c_int, ctypes.c_int, _POINTER],
            ),
            "SetThreadToken": (yes, [_POINTER, _HANDLE]),
            "CreateProcessAsUserW": (
                yes,
                [_HANDLE, text, wintypes.LPWSTR, _POINTER, _POINTER, yes, number]
                + [_POINTER, text, _POINTER, _POINTER],
            ),
        },
    )
    return kernel, security


def _check(result: int, what: str) -> None:
    if not result:
        code = ctypes.get_last_error()  # type: ignore[attr-defined]
        raise OSError(f"{what}: error {code}")


def _sids(security: Any, token: Any, kind: int) -> tuple[list[_Sid], Any]:
    """The user or the groups of a token, and the memory they are in."""
    size = wintypes.DWORD()
    security.GetTokenInformation(token, kind, None, 0, ctypes.byref(size))
    memory = ctypes.create_string_buffer(size.value)
    _check(
        security.GetTokenInformation(token, kind, memory, size, ctypes.byref(size)),
        "groups",
    )
    count, start = 1, 0
    if kind == _GROUPS:
        count = wintypes.DWORD.from_buffer(memory).value
        start = ctypes.sizeof(_POINTER)
    return list((_Sid * count).from_buffer(memory, start)), memory


def _tokens(kernel: Any, security: Any, opened: list[Any]) -> tuple[Any, Any]:
    """One that opens nothing, and one to borrow while the process loads."""

    def token() -> Any:
        opened.append(_HANDLE())
        return opened[-1]

    own, locked, usual, borrowed = token(), token(), token(), token()
    process = kernel.GetCurrentProcess()
    _check(
        security.OpenProcessToken(process, _FULL_ACCESS, ctypes.byref(own)), "own token"
    )
    user, _keep_user = _sids(security, own, _USER)
    groups, _keep_groups = _sids(security, own, _GROUPS)
    everybody = user + [g for g in groups if not g.attributes & _IS_INTEGRITY]
    # Windows wants no attributes here.
    sids = (_Sid * len(everybody))(*(_Sid(entry.sid, 0) for entry in everybody))
    nobody = _POINTER()
    _check(security.ConvertStringSidToSidW("S-1-0-0", ctypes.byref(nobody)), "nobody")
    only_nobody = (_Sid * 1)(_Sid(nobody.value, 0))
    _check(
        security.CreateRestrictedToken(
            own,
            _DISABLE_PRIVILEGES,
            len(sids),
            sids,
            0,
            None,
            1,
            only_nobody,
            ctypes.byref(locked),
        ),
        "locked token",
    )
    # A process with a restricted token can only borrow one that is restricted as well,
    # here to everything that the user is.
    _check(
        security.CreateRestrictedToken(
            own, 0, 0, None, 0, None, len(sids), sids, ctypes.byref(usual)
        ),
        "usual token",
    )
    _check(
        security.DuplicateTokenEx(
            usual,
            _FULL_ACCESS,
            None,
            _IMPERSONATION,
            _IMPERSONATION,
            ctypes.byref(borrowed),
        ),
        "borrowed token",
    )
    return locked, borrowed


class Process:
    """Like `subprocess.Popen`, as far as it is needed here."""

    def __init__(self, command: list[str], environment: dict[str, str]) -> None:
        self._kernel, security = _libraries()
        if command[0] == sys.executable and sys.prefix != sys.base_prefix:
            # In a virtual environment, that is a program which starts the real Python.
            command = [sys._base_executable, *command[1:]]  # type: ignore[attr-defined]
            environment = {**environment, "__PYVENV_LAUNCHER__": sys.executable}
        opened: list[Any] = []
        their_input, our_output = os.pipe()
        our_input, their_output = os.pipe()
        nothing = os.open(os.devnull, os.O_RDWR)
        self.stdin: BinaryIO = os.fdopen(our_output, "wb")
        self.stdout: BinaryIO = os.fdopen(our_input, "rb")
        try:
            tokens = _tokens(self._kernel, security, opened)
            started = self._start(
                security,
                tokens,
                command,
                environment,
                their_input,
                their_output,
                nothing,
            )
        except BaseException:
            self.stdin.close()
            self.stdout.close()
            raise
        finally:
            for number in (their_input, their_output, nothing):
                os.close(number)
            for handle in opened:
                if handle:
                    self._kernel.CloseHandle(handle)
        self.pid = started.process_id
        # Closed when nobody needs it any more.
        self._handle = subprocess.Handle(started.process)  # type: ignore[attr-defined]

    def _start(
        self,
        security: Any,
        tokens: tuple[Any, Any],
        command: list[str],
        environment: dict[str, str],
        *numbers: int,
    ) -> _Started:
        import msvcrt

        locked, borrowed = tokens
        handles = [msvcrt.get_osfhandle(n) for n in numbers]  # type: ignore
        for handle in handles:
            os.set_handle_inheritable(handle, True)  # type: ignore[attr-defined]
        startup = _Startup(flags=_USE_HANDLES)
        startup.size = ctypes.sizeof(startup)
        startup.stdin, startup.stdout, startup.stderr = handles
        variables = "".join(f"{name}={value}\0" for name, value in environment.items())
        started = _Started()
        _check(
            security.CreateProcessAsUserW(
                locked,
                None,
                ctypes.create_unicode_buffer(subprocess.list2cmdline(command)),
                None,
                None,
                True,
                _SUSPENDED | _DETACHED | _UNICODE,
                ctypes.create_unicode_buffer(variables),
                None,
                ctypes.byref(startup),
                ctypes.byref(started),
            ),
            "start",
        )
        thread = _HANDLE(started.thread)
        try:
            _check(security.SetThreadToken(ctypes.byref(thread), borrowed), "borrow")
            if self._kernel.ResumeThread(thread) == _FOREVER:
                _check(0, "resume")
        except BaseException:
            self._kernel.TerminateProcess(started.process, 1)
            self._kernel.CloseHandle(started.process)
            raise
        finally:
            self._kernel.CloseHandle(thread)
        return started

    def hand_over(self, file: BinaryIO) -> int:
        """Opens the same file in the process. Returns its number there."""
        import msvcrt

        theirs = _HANDLE()
        _check(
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

    def poll(self) -> int | None:
        state = self._kernel.WaitForSingleObject(int(self._handle), 0)
        return None if state == _STILL_RUNS else 0

    def kill(self) -> None:
        # Fails if it has ended already.
        self._kernel.TerminateProcess(int(self._handle), 1)

    def wait(self) -> None:
        self._kernel.WaitForSingleObject(int(self._handle), _FOREVER)
