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
_SECCOMP = {"x86_64": 317, "aarch64": 277}
_SET_FILTER, _NEW_LISTENER = 1, 8
#: Instead of a connection: nobody answers questions.
ALONE = "-"


class _Program(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ushort), ("lines", ctypes.c_char_p)]


def install(lines: bytes, flags: int) -> int:
    """With `_NEW_LISTENER`, returns where the questions of this process arrive."""
    libc = ctypes.CDLL(None, use_errno=True)
    word = ctypes.c_ulong
    if libc.prctl(_PR_SET_NO_NEW_PRIVS, word(1), word(0), word(0), word(0)):
        raise OSError(ctypes.get_errno(), "no_new_privs")
    libc.syscall.restype = ctypes.c_long
    result = libc.syscall(
        ctypes.c_long(_SECCOMP[platform.machine()]),
        word(_SET_FILTER),
        word(flags),
        ctypes.byref(_Program(len(lines) // 8, lines)),
    )
    if result < 0:
        problem = ctypes.get_errno()
        raise OSError(problem, f"seccomp: {os.strerror(problem)}")
    return result


def _hand_over_questions(connection: socket.socket, lines: bytes) -> None:
    try:
        listener = install(lines, _NEW_LISTENER)
    except OSError as exc:
        connection.send(str(exc).encode())
        sys.exit(1)
    socket.send_fds(connection, [b"ready"], [listener])
    # Otherwise the next question would wait forever if nobody is there to answer it.
    os.close(listener)


def _alone(lines: bytes) -> None:
    try:
        install(lines, 0)
    except OSError as exc:
        # The kernels of some network storages were built without it.
        if exc.errno not in (errno.ENOSYS, errno.EINVAL):
            raise


if __name__ == "__main__":
    number, rules, *command = sys.argv[1:]
    if number == ALONE:
        _alone(bytes.fromhex(rules))
    else:
        with socket.socket(fileno=int(number)) as arciva:
            _hand_over_questions(arciva, bytes.fromhex(rules))
    os.execv(command[0], command)
