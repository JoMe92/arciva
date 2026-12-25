"""Takes everything away from this process that decoding a photo does not need.

`enter` cannot be undone. Whoever takes over the process through a prepared photo can
still use the processor and answer with wrong pixels, but cannot open files or
connections or start programs.
"""

from __future__ import annotations

import ctypes
import errno
import os
import platform
import struct
import sys

#: 210 megapixels need about 4 GB, and most libraries reserve more than they use.
_MAX_MEMORY = 8 * 1024**3


class CannotLock(RuntimeError):
    """The system knows the protection but refused it."""


def enter() -> list[str]:
    """Returns which protections are active, for the log."""
    if sys.platform == "linux":
        return _enter_linux()
    if sys.platform == "darwin":
        return _enter_macos()
    if sys.platform == "win32":
        return _enter_windows()
    return []


# --- Linux ---------------------------------------------------------------------------

_ALLOW = 0x7FFF0000
_REFUSE = 0x00050000  # Together with the error that the caller sees.
_PR_SET_NO_NEW_PRIVS = 38
_PR_SET_NAME = 15
_SECCOMP_FILTER = 1
_ALL_THREADS = 1
_CLONE_THREAD = 0x00010000

# What Python, its allocator and threads need. Not `openat`, `socket`, `connect`,
# `execve`, `ptrace`, `process_vm_readv`, `kill` and hundreds of others.
#: name: (number on x86_64, number on aarch64)
_CALLS: dict[str, tuple[int, int]] = {
    "read": (0, 63),
    "write": (1, 64),
    "close": (3, 57),
    "fstat": (5, 80),
    "lseek": (8, 62),
    "mmap": (9, 222),
    "mprotect": (10, 226),
    "munmap": (11, 215),
    "brk": (12, 214),
    "rt_sigaction": (13, 134),
    "rt_sigprocmask": (14, 135),
    "rt_sigreturn": (15, 139),
    "readv": (19, 65),
    "writev": (20, 66),
    "sched_yield": (24, 124),
    "mremap": (25, 216),
    "madvise": (28, 233),
    "nanosleep": (35, 101),
    "getpid": (39, 172),
    "recvfrom": (45, 207),
    "recvmsg": (47, 212),
    "exit": (60, 93),
    "getrusage": (98, 165),
    "sigaltstack": (131, 132),
    "gettid": (186, 178),
    "futex": (202, 98),
    "sched_getaffinity": (204, 123),
    "restart_syscall": (219, 128),
    "clock_gettime": (228, 113),
    "clock_nanosleep": (230, 115),
    "exit_group": (231, 94),
    "set_robust_list": (273, 99),
    "getcpu": (309, 168),
    "getrandom": (318, 278),
    "membarrier": (324, 283),
    "rseq": (334, 293),
}
_CLONE = (56, 220)
_CLONE3 = (435, 435)
_PRCTL = (157, 167)
_SENDTO = (44, 206)
_TGKILL = (234, 131)
_SETPRIORITY = (141, 140)
_FCNTL = (72, 25)
# F_GETFD, F_SETFD, F_GETFL and F_DUPFD_CLOEXEC. Others can send signals to processes.
_FCNTL_COMMANDS = (1, 2, 3, 1030)
_SECCOMP = (317, 277)
_MACHINES = {"x86_64": (0, 0xC000003E), "aarch64": (1, 0xC00000B7)}

# Instructions of the filter: load a word, jump if equal, jump if bits are set, return.
_LOAD, _IF_EQUAL, _IF_SET, _RETURN = 0x20, 0x15, 0x45, 0x06
#: Where the number, the machine and the lower half of the arguments are.
_NUMBER, _MACHINE, _ARGUMENTS = 0, 4, 16


def _filter(column: int, machine: int) -> bytes:
    refused = _REFUSE | errno.EPERM
    lines: list[tuple[int, int, int, int]] = [
        (_LOAD, 0, 0, _MACHINE),
        (_IF_EQUAL, 1, 0, machine),
        (_RETURN, 0, 0, refused),
        (_LOAD, 0, 0, _NUMBER),
    ]
    for numbers in _CALLS.values():
        lines += [(_IF_EQUAL, 0, 1, numbers[column]), (_RETURN, 0, 0, _ALLOW)]
    # The C library then uses `clone`, whose flags a filter can read.
    lines += [
        (_IF_EQUAL, 0, 1, _CLONE3[column]),
        (_RETURN, 0, 0, _REFUSE | errno.ENOSYS),
    ]

    def only_if(number: int, argument: int, test: int, *values: int) -> None:
        checks = [
            line
            for value in values
            for line in ((test, 0, 1, value), (_RETURN, 0, 0, _ALLOW))
        ]
        lines.extend(
            [
                (_IF_EQUAL, 0, len(checks) + 2, number),
                (_LOAD, 0, 0, _ARGUMENTS + 8 * argument),
                *checks,
                (_RETURN, 0, 0, refused),
            ]
        )

    only_if(_CLONE[column], 0, _IF_SET, _CLONE_THREAD)
    # Over the connection that is open, not to an address.
    only_if(_SENDTO[column], 4, _IF_EQUAL, 0)
    only_if(_PRCTL[column], 0, _IF_EQUAL, _PR_SET_NAME)
    # Ends itself after an error in the C library.
    only_if(_TGKILL[column], 0, _IF_EQUAL, os.getpid())
    only_if(_FCNTL[column], 1, _IF_EQUAL, *_FCNTL_COMMANDS)
    # Its own threads, see native/src/background.rs.
    only_if(_SETPRIORITY[column], 1, _IF_EQUAL, 0)
    lines.append((_RETURN, 0, 0, refused))
    return b"".join(struct.pack("=HBBI", *line) for line in lines)


class _Program(ctypes.Structure):
    _fields_ = [("length", ctypes.c_ushort), ("lines", ctypes.c_char_p)]


def _enter_linux() -> list[str]:
    import resource

    try:
        # If memory runs out, this process ends and not the database.
        with open("/proc/self/oom_score_adj", "w") as file:
            file.write("1000")
    except OSError:
        pass
    active = _limit_resources(resource)
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.prctl(_PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0):
        raise CannotLock(f"no_new_privs: {os.strerror(ctypes.get_errno())}")
    column, machine = _MACHINES.get(platform.machine(), (None, None))
    if column is None or sys.maxsize < 2**32:
        return active
    lines = _filter(column, machine)
    program = _Program(len(lines) // 8, lines)
    libc.syscall.restype = ctypes.c_long
    result = libc.syscall(
        ctypes.c_long(_SECCOMP[column]),
        ctypes.c_ulong(_SECCOMP_FILTER),
        ctypes.c_ulong(_ALL_THREADS),
        ctypes.byref(program),
    )
    if result == 0:
        return [*active, "seccomp"]
    problem = ctypes.get_errno()
    # The kernels of some network storages were built without it.
    if result < 0 and problem in (errno.ENOSYS, errno.EINVAL):
        return active
    raise CannotLock(f"seccomp: {os.strerror(problem)}")


def _limit_resources(resource) -> list[str]:
    limits = {
        "RLIMIT_CORE": 0,
        "RLIMIT_FSIZE": 0,
        "RLIMIT_AS": _MAX_MEMORY,
    }
    for name, value in limits.items():
        kind = getattr(resource, name)
        _, most = resource.getrlimit(kind)
        if most != resource.RLIM_INFINITY:
            value = min(value, most)
        try:
            resource.setrlimit(kind, (value, value))
        except (OSError, ValueError):
            # macOS does not limit the memory.
            if sys.platform == "linux":
                raise
    return ["limits"]


# --- macOS ---------------------------------------------------------------------------


def _enter_macos() -> list[str]:
    import resource

    active = _limit_resources(resource)
    library = ctypes.CDLL("/usr/lib/libSystem.B.dylib")
    message = ctypes.c_char_p()
    # Allowed are only calculations and what is already open.
    named = ctypes.c_uint64(1)
    if library.sandbox_init(b"pure-computation", named, ctypes.byref(message)):
        raise CannotLock(f"sandbox: {(message.value or b'').decode(errors='replace')}")
    return [*active, "sandbox"]


# --- Windows -------------------------------------------------------------------------


def _enter_windows() -> list[str]:
    """Most of it comes from the container in which `windows.py` starts the process."""
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    security = ctypes.WinDLL("advapi32", use_last_error=True)
    handle = wintypes.HANDLE
    kernel.GetCurrentProcess.restype = handle
    kernel.CreateJobObjectW.restype = handle
    kernel.CreateJobObjectW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR]
    kernel.AssignProcessToJobObject.argtypes = [handle, handle]
    kernel.SetInformationJobObject.argtypes = [
        handle,
        ctypes.c_int,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]
    security.OpenProcessToken.argtypes = [
        handle,
        wintypes.DWORD,
        ctypes.POINTER(handle),
    ]
    security.ConvertStringSidToSidW.argtypes = [
        wintypes.LPCWSTR,
        ctypes.POINTER(ctypes.c_void_p),
    ]
    security.SetTokenInformation.argtypes = [
        handle,
        ctypes.c_int,
        ctypes.c_void_p,
        wintypes.DWORD,
    ]

    class Basic(ctypes.Structure):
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

    class Limits(ctypes.Structure):
        _fields_ = [
            ("basic", Basic),
            ("counters", ctypes.c_uint64 * 6),
            ("process_memory", ctypes.c_size_t),
            ("job_memory", ctypes.c_size_t),
            ("peak_process", ctypes.c_size_t),
            ("peak_job", ctypes.c_size_t),
        ]

    class Label(ctypes.Structure):
        _fields_ = [("sid", ctypes.c_void_p), ("attributes", wintypes.DWORD)]

    def check(result: int, what: str) -> None:
        if not result:
            raise CannotLock(f"{what}: error {ctypes.get_last_error()}")

    this = handle(kernel.GetCurrentProcess())
    one_process, process_memory = 0x8, 0x100
    limits = Limits()
    limits.basic.flags = one_process | process_memory
    limits.basic.processes = 1
    limits.process_memory = _MAX_MEMORY
    job = handle(kernel.CreateJobObjectW(None, None))
    check(job.value or 0, "job")
    extended_limits = 9
    check(
        kernel.SetInformationJobObject(
            job, extended_limits, ctypes.byref(limits), ctypes.sizeof(limits)
        ),
        "limits",
    )
    check(kernel.AssignProcessToJobObject(job, this), "assign job")

    token, sid = handle(), ctypes.c_void_p()
    adjust_default, query = 0x80, 0x8
    check(
        security.OpenProcessToken(this, adjust_default | query, ctypes.byref(token)),
        "token",
    )
    low = "S-1-16-4096"
    check(security.ConvertStringSidToSidW(low, ctypes.byref(sid)), "sid")
    integrity = 0x20
    label = Label(sid, integrity)
    integrity_level = 25
    check(
        security.SetTokenInformation(
            token, integrity_level, ctypes.byref(label), ctypes.sizeof(label)
        ),
        "integrity",
    )
    in_container, size = wintypes.DWORD(), wintypes.DWORD()
    is_container = 29
    check(
        security.GetTokenInformation(
            token,
            is_container,
            ctypes.byref(in_container),
            ctypes.sizeof(in_container),
            ctypes.byref(size),
        )
        and in_container.value,
        "not in a container",
    )
    return ["job", "low integrity", "container"]
