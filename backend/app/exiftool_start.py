"""Starts exiftool with a filter for its system calls.

`exiftool_guard.py` decides what the filter lets through, and why. This is a program of
its own, because a filter stays for good, and because Python must not run code between
fork and exec while it has threads.

`python exiftool_start.py <connection> <filter> <program> <arguments>`
"""

from __future__ import annotations

import ctypes
import errno
import os
import platform
import socket
import sys

_PR_SET_NO_NEW_PRIVS = 38
_PR_SET_SECCOMP, _WITH_FILTER = 22, 2
_SECCOMP = {"x86_64": 317, "aarch64": 277}
_SET_FILTER, _NEW_LISTENER = 1, 8
#: Instead of a connection: nobody answers questions.
ALONE = "-"


class _Program(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ushort), ("lines", ctypes.c_char_p)]


def _without_more_rights() -> ctypes.CDLL:
    libc = ctypes.CDLL(None, use_errno=True)
    word = ctypes.c_ulong
    if libc.prctl(_PR_SET_NO_NEW_PRIVS, word(1), word(0), word(0), word(0)):
        raise OSError(ctypes.get_errno(), "no_new_privs")
    return libc


def _install_with_questions(lines: bytes) -> int:
    """Returns where the questions of this process arrive."""
    libc = _without_more_rights()
    word = ctypes.c_ulong
    libc.syscall.restype = ctypes.c_long
    result = libc.syscall(
        ctypes.c_long(_SECCOMP[platform.machine()]),
        word(_SET_FILTER),
        word(_NEW_LISTENER),
        ctypes.byref(_Program(len(lines) // 8, lines)),
    )
    if result < 0:
        problem = ctypes.get_errno()
        raise OSError(problem, f"seccomp: {os.strerror(problem)}")
    return result


def _hand_over_questions(connection: socket.socket, lines: bytes) -> None:
    try:
        listener = _install_with_questions(lines)
    except OSError as exc:
        connection.send(f"{exc.errno} {exc.strerror}".encode())
        sys.exit(1)
    socket.send_fds(connection, [b"ready"], [listener])
    # Otherwise the next question would wait forever if nobody is there to answer it.
    os.close(listener)


def _alone(lines: bytes) -> None:
    # Some containers forbid `seccomp`, but not this older way.
    libc = _without_more_rights()
    program = ctypes.byref(_Program(len(lines) // 8, lines))
    if libc.prctl(_PR_SET_SECCOMP, ctypes.c_ulong(_WITH_FILTER), program):
        problem = ctypes.get_errno()
        # The kernels of some network storages were built without it.
        if problem not in (errno.ENOSYS, errno.EINVAL):
            raise OSError(problem, "seccomp")


if __name__ == "__main__":
    number, rules, *command = sys.argv[1:]
    if number == ALONE:
        _alone(bytes.fromhex(rules))
    else:
        with socket.socket(fileno=int(number)) as arciva:
            _hand_over_questions(arciva, bytes.fromhex(rules))
    os.execv(command[0], command)
