"""How much this computer can do at the same time.

One rule for the server and its helpers. A Raspberry Pi stays usable, and a computer with
more cores and memory is not limited to what a Raspberry Pi can do.
"""

from __future__ import annotations

import os
from pathlib import Path

_CORES_FOR_ONE = 4
#: What developing one photo of 45 megapixels needs, with its previews.
_MEMORY_FOR_ONE = 3 * 1024**3
_MOST_AT_ONCE = 4

_CONTROL_GROUP = Path("/sys/fs/cgroup")


def core_count() -> int:
    """Those this process may use. A container can have less than the computer."""
    if hasattr(os, "sched_getaffinity"):
        count = len(os.sched_getaffinity(0))
    else:
        count = os.cpu_count() or 1
    try:
        quota, period = (_CONTROL_GROUP / "cpu.max").read_text().split()
        return max(1, min(count, int(quota) // int(period)))
    except (OSError, ValueError):
        # There is no such file, or it says "max".
        return count


def memory_bytes() -> int:
    """What this process may use. 0 if the system does not tell."""
    memory = _physical_memory()
    try:
        return min(memory, int((_CONTROL_GROUP / "memory.max").read_text()))
    except (OSError, ValueError):
        return memory


def _physical_memory() -> int:
    if os.name == "nt":
        import ctypes

        class Status(ctypes.Structure):
            _fields_ = [
                ("length", ctypes.c_ulong),
                ("load", ctypes.c_ulong),
                *((name, ctypes.c_ulonglong) for name in "abcdefg"),
            ]

        status = Status()
        status.length = ctypes.sizeof(Status)
        ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status))
        return int(status.a)
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (OSError, ValueError, AttributeError):
        return 0


def photos_at_once(cores: int, memory: int) -> int:
    fits = min(cores // _CORES_FOR_ONE, memory // _MEMORY_FOR_ONE, _MOST_AT_ONCE)
    return max(1, fits)


#: RAW photos that the server develops at the same time. They use all cores and a lot of
#: memory. Half of it is for everything else: requests, models, exports and the database.
DEVELOPED_AT_ONCE = photos_at_once(core_count(), memory_bytes() // 2)

#: Photos that are read and rendered at the same time. Reading takes one core, and
#: everything after it all of them. On a Raspberry Pi 5, two are fastest, and more only
#: need more memory, about 250 MB each.
RENDERED_AT_ONCE = 2 * DEVELOPED_AT_ONCE
