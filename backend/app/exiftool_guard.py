"""Opens files for exiftool, which only gets those that it was asked about.

exiftool reads files that anybody can prepare, and has run code from them before
(CVE-2021-22204, CVE-2026-151084). Code from a photo must not reach the database or
other photos, so exiftool cannot open files itself: the kernel stops it and tells this
process what it wants, which then opens the file or refuses.

Landlock would do the same with less code, but the kernels of Fly.io and Raspberry Pi OS
do not have it.
"""

from __future__ import annotations

import contextlib
import errno
import fcntl
import logging
import os
import platform
import select
import socket
import stat
import struct
import subprocess
import sys
import threading
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from .exiftool_start import ALONE

logger = logging.getLogger("arciva.exiftool")

_START = Path(__file__).with_name("exiftool_start.py")
_START_SECONDS = 60
#: exiftool writes a changed file under this name first, and renames it at the end.
_UNFINISHED = b"_exiftool_tmp"

# --- What exiftool may ask the system for ---------------------------------------------

_Numbers = tuple[int | None, int | None]
#: The column of the numbers below, and what the kernel calls the machine.
_MACHINES = {"x86_64": (0, 0xC000003E), "aarch64": (1, 0xC00000B7)}

#: Calculating, and working with what is open already.
_HARMLESS: dict[str, _Numbers] = {
    "read": (0, 63),
    "write": (1, 64),
    "close": (3, 57),
    "fstat": (5, 80),
    "poll": (7, None),
    "lseek": (8, 62),
    "mmap": (9, 222),
    "mprotect": (10, 226),
    "munmap": (11, 215),
    "brk": (12, 214),
    "rt_sigaction": (13, 134),
    "rt_sigprocmask": (14, 135),
    "rt_sigreturn": (15, 139),
    "pread64": (17, 67),
    "pwrite64": (18, 68),
    "readv": (19, 65),
    "writev": (20, 66),
    "pipe": (22, None),
    "select": (23, None),
    "sched_yield": (24, 124),
    "mremap": (25, 216),
    "madvise": (28, 233),
    "dup": (32, 23),
    "dup2": (33, None),
    "nanosleep": (35, 101),
    "getpid": (39, 172),
    # For `exiftool_start.py`. Later there is no connection that it could use.
    "sendmsg": (46, 211),
    "exit": (60, 93),
    "wait4": (61, 260),
    "uname": (63, 160),
    "fsync": (74, 82),
    "fdatasync": (75, 83),
    "ftruncate": (77, 46),
    "getcwd": (79, 17),
    "umask": (95, 166),
    "gettimeofday": (96, 169),
    "getrlimit": (97, 163),
    "getrusage": (98, 165),
    "sysinfo": (99, 179),
    "times": (100, 153),
    "getuid": (102, 174),
    "getgid": (104, 176),
    "geteuid": (107, 175),
    "getegid": (108, 177),
    "getppid": (110, 173),
    "getgroups": (115, 158),
    "getresuid": (118, 148),
    "getresgid": (120, 150),
    "sigaltstack": (131, 132),
    "arch_prctl": (158, None),
    "gettid": (186, 178),
    "time": (201, None),
    "futex": (202, 98),
    "sched_getaffinity": (204, 123),
    "getdents64": (217, 61),
    "set_tid_address": (218, 96),
    "restart_syscall": (219, 128),
    "clock_gettime": (228, 113),
    "clock_getres": (229, 114),
    "clock_nanosleep": (230, 115),
    "exit_group": (231, 94),
    "pselect6": (270, 72),
    "ppoll": (271, 73),
    "set_robust_list": (273, 99),
    "dup3": (292, 24),
    "pipe2": (293, 59),
    "getrandom": (318, 278),
    "membarrier": (324, 283),
    "rseq": (334, 293),
}
# `Guard` answers these. The older ones name no folder in front of the path.
_OPEN: dict[str, _Numbers] = {"open": (2, None), "openat": (257, 56)}
_LOOK: dict[str, _Numbers] = {
    "stat": (4, None),
    "lstat": (6, None),
    "access": (21, None),
    "readlink": (89, None),
    "newfstatat": (262, 79),
    "readlinkat": (267, 78),
    "faccessat": (269, 48),
    "statx": (332, 291),
    "faccessat2": (439, 439),
}
_RENAME: dict[str, _Numbers] = {
    "rename": (82, None),
    "renameat": (264, 38),
    "renameat2": (316, 276),
}
_UNLINK: dict[str, _Numbers] = {"unlink": (87, None), "unlinkat": (263, 35)}
_RUN: dict[str, _Numbers] = {
    "clone": (56, 220),
    "fork": (57, None),
    "vfork": (58, None),
    "execve": (59, 221),
}
_WITHOUT_FOLDER = frozenset(
    ("open", "stat", "lstat", "access", "readlink", "rename", "unlink")
)
#: Only with some values of one argument, whose place is the second number.
_LIMITED: tuple[tuple[tuple[int, int], int, tuple[int, ...], int], ...] = (
    # ioctl: whether a file is a terminal. Perl asks that all the time.
    ((16, 29), 1, (0x5401,), errno.ENOTTY),
    # fcntl: F_DUPFD, F_GETFD, F_SETFD, F_GETFL, F_DUPFD_CLOEXEC. Others send signals.
    ((72, 25), 1, (0, 1, 2, 3, 1030), errno.EPERM),
    # prctl: PR_SET_NAME
    ((157, 167), 0, (15,), errno.EPERM),
    # prlimit64: its own limits, not those of another process.
    ((302, 261), 0, (0,), errno.EPERM),
)
#: Without a guard, everything is allowed except these: socket, socketpair, ptrace,
#: process_vm_readv, process_vm_writev, pidfd_getfd and io_uring_setup, which can open
#: connections without the first.
_FORBIDDEN = (
    (41, 198),
    (53, 199),
    (101, 117),
    (310, 270),
    (311, 271),
    (438, 438),
    (425, 425),
)

_ALLOW, _ASK, _REFUSE = 0x7FFF0000, 0x7FC00000, 0x00050000
# Instructions of the filter: load a word, jump if equal, jump if not less, return.
_LOAD, _IF_EQUAL, _IF_AT_LEAST, _RETURN = 0x20, 0x15, 0x35, 0x06
#: Where the number, the machine and the lower half of the arguments are.
_NUMBER, _MACHINE, _ARGUMENTS = 0, 4, 16
#: On x86_64, the same calls have second numbers from here on.
_SECOND_NUMBERS = 0x40000000


def rules(guarded: bool) -> bytes | None:
    """The filter for system calls, or None if there is none for this machine."""
    column, machine = _MACHINES.get(platform.machine(), (0, 0))
    if not machine or sys.maxsize < 2**32:
        return None
    lines = [
        (_LOAD, 0, 0, _MACHINE),
        # Calls of 32-bit programs have other numbers.
        (_IF_EQUAL, 1, 0, machine),
        (_RETURN, 0, 0, _REFUSE | errno.EPERM),
        (_LOAD, 0, 0, _NUMBER),
        (_IF_AT_LEAST, 0, 1, _SECOND_NUMBERS),
        (_RETURN, 0, 0, _REFUSE | errno.EPERM),
    ]

    def answer(calls: Iterable[_Numbers], result: int) -> None:
        for numbers in calls:
            if (number := numbers[column]) is not None:
                lines.extend([(_IF_EQUAL, 0, 1, number), (_RETURN, 0, 0, result)])

    if not guarded:
        answer(_FORBIDDEN, _REFUSE | errno.EPERM)
        lines.append((_RETURN, 0, 0, _ALLOW))
        return _packed(lines)
    answer(_HARMLESS.values(), _ALLOW)
    for calls in (_OPEN, _LOOK, _RENAME, _UNLINK, _RUN):
        answer(calls.values(), _ASK)
    for numbers, argument, values, error in _LIMITED:
        checks = [
            line
            for value in values
            for line in ((_IF_EQUAL, 0, 1, value), (_RETURN, 0, 0, _ALLOW))
        ]
        lines += [
            (_IF_EQUAL, 0, len(checks) + 2, numbers[column]),
            (_LOAD, 0, 0, _ARGUMENTS + 8 * argument),
            *checks,
            (_RETURN, 0, 0, _REFUSE | error),
        ]
    # Everything else does not exist. The C library then tries an older call.
    lines.append((_RETURN, 0, 0, _REFUSE | errno.ENOSYS))
    return _packed(lines)


def _packed(lines: list[tuple[int, int, int, int]]) -> bytes:
    return b"".join(struct.pack("=HBBI", *line) for line in lines)


# --- Answering ------------------------------------------------------------------------

#: Its number, the thread, flags, the system call, the machine, where the program is, and
#: six arguments.
_QUESTION = struct.Struct("=QIIiIQ6Q")
#: Number of the question, result, error, flags.
_ANSWER = struct.Struct("=QqiI")
#: Number of the question, flags, our number of the file, the one there, its flags.
_FILE = struct.Struct("=QIIII")


def _ioctl(direction: int, number: int, content: struct.Struct) -> int:
    return direction << 30 | content.size << 16 | ord("!") << 8 | number


_RECEIVE, _SEND = _ioctl(3, 0, _QUESTION), _ioctl(3, 1, _ANSWER)
_HAND_OVER = _ioctl(1, 3, _FILE)
#: The new number of the file is the answer.
_AS_ANSWER = 2
#: The kernel does what the program asked for.
_GO_ON = 1
#: Instead of an open folder: the one in which the program runs.
_CURRENT = 0xFFFFFF9C
_LONGEST_PATH = 4096


class _Question:
    """A system call of exiftool, which waits until one of the answers was given."""

    def __init__(self, listener: int) -> None:
        received = bytearray(_QUESTION.size)
        fcntl.ioctl(listener, _RECEIVE, received, True)
        self._listener = listener
        fields = _QUESTION.unpack(received)
        self._number, self._thread, self.call = fields[0], fields[1], fields[3]
        self.arguments: tuple[int, ...] = fields[6:]

    def path(self, folder: int, address: int) -> bytes:
        """A copy. What the memory of exiftool says later does not matter."""
        memory = os.open(f"/proc/{self._thread}/mem", os.O_RDONLY | os.O_CLOEXEC)
        try:
            # Less if the memory of the program ends before.
            text, end, _ = os.pread(memory, _LONGEST_PATH, address).partition(b"\0")
        finally:
            os.close(memory)
        if not end:
            raise OSError(errno.ENAMETOOLONG, "path")
        if text and not text.startswith(b"/"):
            if folder & 0xFFFFFFFF != _CURRENT:
                raise PermissionError(errno.EPERM, "path in an open folder")
            text = os.path.join(os.getcwdb(), text)
        return text

    def go_on(self) -> None:
        """The kernel does it. It reads the path again, so not for opening files."""
        self._send(_ANSWER.pack(self._number, 0, 0, _GO_ON))

    def done(self) -> None:
        self._send(_ANSWER.pack(self._number, 0, 0, 0))

    def refuse(self, error: int | None) -> None:
        self._send(_ANSWER.pack(self._number, 0, -(error or errno.EPERM), 0))

    def _send(self, answer: bytes) -> None:
        # Otherwise the program was stopped in the meantime.
        with contextlib.suppress(FileNotFoundError):
            fcntl.ioctl(self._listener, _SEND, answer)

    def hand_over(self, file: int) -> None:
        # Perl closes its files when it starts a program. This one never does.
        content = _FILE.pack(self._number, _AS_ANSWER, file, 0, os.O_CLOEXEC)
        with contextlib.suppress(FileNotFoundError):
            fcntl.ioctl(self._listener, _HAND_OVER, content)


#: Where systems keep libraries, Perl with its modules, languages and time zones.
_SYSTEM = (
    "/lib",
    "/lib64",
    "/usr/lib",
    "/usr/lib64",
    "/usr/share",
    "/usr/local/lib",
    "/usr/local/share",
    "/etc/perl",
    "/etc/ld.so.cache",
    "/etc/localtime",
)
_DEVICES = (b"/dev/null", b"/dev/urandom")
#: How Perl finds out where it is.
_ITSELF = b"/proc/self/exe"
_MOST_REPORTS = 20


def _parts_of(program: str) -> Iterable[Path]:
    """The program, and the folders from which it loads its parts."""
    path = Path(program)
    yield path
    yield path.parent / "lib"
    if path.parent.name == "bin":
        # Never the whole folder above, which can be the home of a user.
        yield from (path.parent.parent / name for name in ("lib", "lib64", "share"))


def _with_real_paths(paths: Iterable[str | Path]) -> set[bytes]:
    names = {os.fsencode(path) for path in paths}
    return names | {os.path.realpath(name) for name in names}


class Guard(threading.Thread):
    """Answers the questions of one exiftool process, until it ends."""

    def __init__(self, listener: int, process: int, command: list[str]) -> None:
        super().__init__(name="exiftool-guard", daemon=True)
        self._listener = listener
        self._process = process
        self._programs = [part for part in command if os.path.isfile(part)]
        # Until exiftool has loaded itself. By then, it has not seen any photo.
        self._starting = True
        self._own: set[bytes] = set()
        self._readable: frozenset[bytes] = frozenset()
        self._writable: frozenset[bytes] = frozenset()
        self._made: set[bytes] = set()
        self._reports = 0
        column = _MACHINES[platform.machine()][0]
        self._calls = {
            numbers[column]: (name, answer)
            for calls, answer in (
                (_OPEN, self._open),
                (_LOOK, self._look),
                (_RENAME, self._rename),
                (_UNLINK, self._unlink),
                (_RUN, self._run_program),
            )
            for name, numbers in calls.items()
        }

    def end_start(self) -> None:
        """From now on, exiftool only gets its own parts and the files of `allow`."""
        perl = os.readlink(f"/proc/{self._process}/exe")
        folders = [
            folder
            for name in ("PERL5LIB", "LD_LIBRARY_PATH")
            for folder in os.environ.get(name, "").split(os.pathsep)
            if os.path.isabs(folder)
        ]
        programs = _with_real_paths([*self._programs, perl])
        parts = [part for name in programs for part in _parts_of(os.fsdecode(name))]
        self._own = _with_real_paths([*_SYSTEM, *folders, *parts])
        self._starting = False

    def allow(self, reads: Iterable[Path] = (), writes: Iterable[Path] = ()) -> None:
        """These files with absolute paths, and only until the next call."""
        self._made.clear()
        self._writable = frozenset(os.fsencode(path) for path in writes)
        self._readable = self._writable.union(os.fsencode(path) for path in reads)

    def run(self) -> None:
        questions = select.poll()
        questions.register(self._listener, select.POLLIN)
        try:
            # Anything else means that the process has ended.
            while questions.poll()[0][1] & select.POLLIN:
                try:
                    question = _Question(self._listener)
                except OSError:
                    # It was stopped while it was asking.
                    continue
                self._answer(question)
        finally:
            # What exiftool asks for afterwards fails.
            os.close(self._listener)

    def _answer(self, question: _Question) -> None:
        if self._starting:
            question.go_on()
            return
        name, answer = self._calls[question.call]
        arguments = question.arguments
        if name in _WITHOUT_FOLDER:
            arguments = (_CURRENT, arguments[0], *arguments[1:])
            if name == "rename":
                arguments = (_CURRENT, arguments[1], _CURRENT, arguments[2])
        try:
            answer(question, *arguments[:4])
        except OSError as exc:
            question.refuse(exc.errno)
        except Exception:
            self._report("exiftool asked for something strange", exc_info=True)
            question.refuse(errno.EPERM)

    def _report(self, message: str, *values: object, exc_info: bool = False) -> None:
        # Code from a photo could fill the disk with them.
        if self._reports < _MOST_REPORTS:
            self._reports += 1
            logger.warning(message, *values, exc_info=exc_info)

    def _is_own(self, path: bytes) -> bool:
        return path in self._own or any(
            path.startswith(place + b"/") for place in self._own
        )

    def _open(
        self, question: _Question, folder: int, address: int, flags: int, _: int
    ) -> None:
        path = question.path(folder, address)
        if flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC):
            file = self._create(path)
        elif path in self._readable or path in _DEVICES:
            file = os.open(path, os.O_RDONLY | os.O_CLOEXEC)
        else:
            file = self._open_own(path)
        try:
            question.hand_over(file)
        finally:
            os.close(file)

    def _open_own(self, path: bytes) -> int:
        # Without reading it yet, because the path can lead somewhere else.
        place = os.open(path, os.O_PATH | os.O_CLOEXEC)
        try:
            opened = f"/proc/self/fd/{place}"
            is_file = stat.S_ISREG(os.fstat(place).st_mode)
            if not is_file or not self._is_own(os.fsencode(os.readlink(opened))):
                # It also wants the names of users and groups, but works without them.
                if not path.startswith(b"/etc/"):
                    self._report("exiftool wanted to open %r", os.fsdecode(path))
                raise FileNotFoundError(errno.ENOENT, "not for exiftool")
            return os.open(opened, os.O_RDONLY | os.O_CLOEXEC)
        finally:
            os.close(place)

    def _create(self, path: bytes) -> int:
        """A new file. What exists is only replaced, and only with a complete one."""
        target = path.removesuffix(_UNFINISHED)
        if target not in self._writable:
            self._report("exiftool wanted to write %r", os.fsdecode(path))
            raise PermissionError(errno.EPERM, "not for exiftool")
        # With the rights that all new files of Arciva have.
        with open(path, "x+b") as new:
            file = os.dup(new.fileno())
        self._made.add(path)
        if path != target:
            # exiftool wants to do that too, but cannot.
            with contextlib.suppress(OSError):
                before = os.stat(target)
                os.fchmod(file, stat.S_IMODE(before.st_mode))
                os.fchown(file, before.st_uid, before.st_gid)
        return file

    def _look(self, question: _Question, folder: int, address: int, *_: int) -> None:
        """Whether a file exists, how large it is, and where a link leads."""
        path = question.path(folder, address)
        known = self._readable
        if not (
            # A file that is open.
            not path
            or path in known
            or path.removesuffix(_UNFINISHED) in self._writable
            or path in _DEVICES
            or path == _ITSELF
            or self._is_own(os.path.normpath(path))
            # It asks for the folder of a file that it shall write.
            or any(file.startswith(path + b"/") for file in known)
        ):
            raise FileNotFoundError(errno.ENOENT, "not for exiftool")
        question.go_on()

    def _rename(
        self, question: _Question, folder: int, old: int, new_folder: int, new: int
    ) -> None:
        unfinished = question.path(folder, old)
        target = question.path(new_folder, new)
        if unfinished not in self._made or unfinished != target + _UNFINISHED:
            raise PermissionError(errno.EPERM, "not for exiftool")
        os.replace(unfinished, target)
        self._made.discard(unfinished)
        question.done()

    def _unlink(self, question: _Question, folder: int, address: int, *_: int) -> None:
        path = question.path(folder, address)
        # Not what was there before: exiftool deletes it if it cannot be replaced.
        if path not in self._made:
            raise PermissionError(errno.EPERM, "not for exiftool")
        os.unlink(path)
        question.done()

    def _run_program(self, question: _Question, *_: int) -> None:
        self._report("exiftool wanted to start a program")
        question.refuse(errno.EPERM)


# --- Starting -------------------------------------------------------------------------

_possible = True
#: What a kernel or container answers that does not allow it. Everything else, like too
#: little memory, passes.
_REFUSED = (errno.ENOSYS, errno.EINVAL, errno.EPERM, errno.EACCES, errno.EBUSY)


class _Impossible(Exception):
    """This system cannot limit the files, now or later."""


def start(
    command: list[str], **options: Any
) -> tuple[subprocess.Popen[bytes], Guard | None]:
    """Runs a command whose first part is an absolute path.

    Without a guard, exiftool can open every file that Arciva can open, but no
    connections. Raises OSError if the start fails for another reason.
    """
    global _possible
    if _possible:
        try:
            return _start_guarded(command, **options)
        except _Impossible as exc:
            _possible = False
            logger.warning(
                "This system cannot limit which files exiftool opens. If somebody "
                "prepares a photo that takes it over, it can read and change the files "
                "of Arciva: %s",
                exc,
            )
    if lines := rules(guarded=False):
        command = _through_start_program(ALONE, lines, command)
    return subprocess.Popen(command, **options), None


def _through_start_program(
    connection: str, lines: bytes, command: list[str]
) -> list[str]:
    return [
        *(sys.executable, "-I", "-S", str(_START)),
        *(connection, lines.hex()),
        *command,
    ]


def _start_guarded(
    command: list[str], **options: Any
) -> tuple[subprocess.Popen[bytes], Guard]:
    lines = rules(guarded=True)
    if lines is None:
        raise _Impossible(f"unknown machine {platform.machine()}")
    ours, theirs = socket.socketpair()
    with ours:
        with theirs:
            number = theirs.fileno()
            process = subprocess.Popen(
                _through_start_program(str(number), lines, command),
                pass_fds=[number],
                **options,
            )
        try:
            listener = _listener(ours, process.pid)
            try:
                guard = Guard(listener, process.pid, command)
                guard.start()
            except BaseException as exc:
                os.close(listener)
                if isinstance(exc, RuntimeError):
                    raise OSError(errno.EAGAIN, str(exc)) from exc
                raise
        except BaseException:
            with process:
                process.kill()
            raise
    return process, guard


def _listener(connection: socket.socket, process: int) -> int:
    """Where the questions arrive. Raises `_Impossible` if nobody can answer them."""
    connection.settimeout(_START_SECONDS)
    text, files, _, _ = socket.recv_fds(connection, 200, 1, socket.MSG_CMSG_CLOEXEC)
    if not files:
        number, _, reason = text.decode(errors="replace").partition(" ")
        if number.isdecimal() and int(number) in _REFUSED:
            raise _Impossible(reason)
        raise OSError(errno.EAGAIN, f"exiftool did not start: {reason or 'it ended'}")
    try:
        # Some systems do not let anybody read the memory of a program.
        os.close(os.open(f"/proc/{process}/mem", os.O_RDONLY))
        with contextlib.suppress(FileNotFoundError):
            # There is no question 0. Kernels before 5.14 do not even get that far.
            nothing = _FILE.pack(0, _AS_ANSWER, files[0], 0, 0)
            fcntl.ioctl(files[0], _HAND_OVER, nothing)
    except OSError as exc:
        os.close(files[0])
        if exc.errno in (*_REFUSED, errno.ENOTTY) or not os.path.exists("/proc/self"):
            raise _Impossible(str(exc)) from exc
        raise OSError(errno.EAGAIN, f"exiftool did not start: {exc}") from exc
    return files[0]
