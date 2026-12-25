"""Starts exiftool without a way out of this computer.

exiftool reads files that anybody can prepare, and has run code from them before
(CVE-2021-22204, CVE-2026-151084). It has to open and write files, so it cannot be locked
in as tightly as `decoding/sandbox.py` does it. Without connections, code from a photo
at least cannot send photos away, ask the database, or read the memory of Arciva.

A program of its own, because a filter for system calls stays for good, and because
Python must not run code between fork and exec while it has threads.
"""

from __future__ import annotations

import ctypes
import errno
import os
import platform
import struct
import sys

_ALLOW = 0x7FFF0000
_REFUSE = 0x00050000 | errno.EPERM
_LOAD, _IF_EQUAL, _IF_AT_LEAST, _RETURN = 0x20, 0x15, 0x35, 0x06
_NUMBER, _MACHINE = 0, 4
_PR_SET_NO_NEW_PRIVS, _PR_SET_SECCOMP, _MODE_FILTER = 38, 22, 2

#: The machine, and the numbers of: socket, socketpair, ptrace, process_vm_readv,
#: process_vm_writev, pidfd_getfd, io_uring_setup. The last one can open connections
#: without the first.
_REFUSED = {
    "x86_64": (0xC000003E, (41, 53, 101, 310, 311, 438, 425)),
    "aarch64": (0xC00000B7, (198, 199, 117, 270, 271, 438, 425)),
}
#: On x86_64, the same calls have second numbers from here on.
_SECOND_NUMBERS = 0x40000000


def _filter(machine: int, numbers: tuple[int, ...]) -> bytes:
    lines = [
        (_LOAD, 0, 0, _MACHINE),
        # Calls of 32-bit programs have other numbers.
        (_IF_EQUAL, 1, 0, machine),
        (_RETURN, 0, 0, _REFUSE),
        (_LOAD, 0, 0, _NUMBER),
        (_IF_AT_LEAST, 0, 1, _SECOND_NUMBERS),
        (_RETURN, 0, 0, _REFUSE),
    ]
    for number in numbers:
        lines += [(_IF_EQUAL, 0, 1, number), (_RETURN, 0, 0, _REFUSE)]
    lines.append((_RETURN, 0, 0, _ALLOW))
    return b"".join(struct.pack("=HBBI", *line) for line in lines)


class _Program(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ushort), ("lines", ctypes.c_char_p)]


def forbid_connections() -> None:
    """Raises ``OSError`` if the system knows the protection but refuses it."""
    known = _REFUSED.get(platform.machine())
    if known is None or sys.maxsize < 2**32:
        return
    libc = ctypes.CDLL(None, use_errno=True)
    lines = _filter(*known)
    program = _Program(len(lines) // 8, lines)
    word = ctypes.c_ulong
    if libc.prctl(_PR_SET_NO_NEW_PRIVS, word(1), word(0), word(0), word(0)):
        raise OSError(ctypes.get_errno(), "no_new_privs")
    if libc.prctl(
        _PR_SET_SECCOMP, word(_MODE_FILTER), ctypes.byref(program), word(0), word(0)
    ):
        problem = ctypes.get_errno()
        # The kernels of some network storages were built without it.
        if problem not in (errno.ENOSYS, errno.EINVAL):
            raise OSError(problem, "seccomp")


if __name__ == "__main__":
    forbid_connections()
    os.execvp(sys.argv[1], sys.argv[1:])
