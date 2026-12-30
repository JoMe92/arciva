"""How much this computer can do at the same time.

One rule for the server and helpers. A Raspberry Pi stays usable, and a computer with
more cores and memory is not limited to what a Raspberry Pi can do.
"""

from __future__ import annotations

import os
import threading
from pathlib import Path
from sys import platform
from time import monotonic
from typing import NamedTuple

_CORES_FOR_ONE = 4
#: What developing one photo of 45 megapixels needs, with its previews.
_MEMORY_FOR_ONE = 3 * 1024**3
_MOST_AT_ONCE = 4

_CONTROL_GROUP = Path("/sys/fs/cgroup")
_PROC = Path("/proc")


def core_count() -> int:
    """Those this process may use. A container can have less than the computer."""
    if hasattr(os, "sched_getaffinity"):
        count = len(os.sched_getaffinity(0))
    else:
        count = os.cpu_count() or 1
    limits = _limits("cpu.max")
    # Older systems have the first version of control groups.
    limits = limits or _limits("cpu/cpu.cfs_quota_us", "cpu/cpu.cfs_period_us")
    if limits is None or len(limits) != 2:
        return count
    quota, period = limits
    return max(1, min(count, quota // period))


def _read(path: Path) -> str:
    try:
        return path.read_text(encoding="ascii")
    except (OSError, UnicodeError):
        return ""


def _groups() -> list[Path]:
    """The container root or the process's own group and its limiting parents."""
    groups = [_CONTROL_GROUP]
    for line in _read(_PROC / "self/cgroup").splitlines():
        if line.startswith("0::/"):
            relative = Path(line[4:])
            if ".." not in relative.parts and not relative.anchor:
                for part in relative.parts:
                    groups.append(groups[-1] / part)
    return groups


def _number(path: Path) -> int | None:
    try:
        value = int(_read(path))
    except ValueError:
        # "max", a missing file or an older system without the controller.
        return None
    return value if value >= 0 else None


def _memory_limit(group: Path) -> int | None:
    high = _number(group / "memory.high")
    maximum = _number(group / "memory.max")
    if high and maximum:
        return min(high, maximum)
    return high or maximum


def memory_bytes() -> int:
    """What this process may use. 0 if the system does not tell."""
    limits = [
        _physical_memory(),
        _number(_CONTROL_GROUP / "memory/memory.limit_in_bytes"),
    ]
    limits.extend(_memory_limit(group) for group in _groups())
    return min((limit for limit in limits if limit), default=0)


def render_budget(memory: int, *, separate_worker: bool) -> int:
    """Keep half for other uses, then split between the API and a Redis worker."""
    return (memory or 2 * 1024**3) // (4 if separate_worker else 2)


def _limits(*names: str) -> list[int] | None:
    """The numbers in these files of the control group. None if nothing is limited."""
    try:
        texts = [(_CONTROL_GROUP / name).read_text() for name in names]
        numbers = [int(number) for text in texts for number in text.split()]
    except (OSError, ValueError):
        # There is no such file, or it says "max".
        return None
    # The first version says -1.
    return numbers if all(number > 0 for number in numbers) else None


def _windows_memory() -> tuple[int, int | None]:
    import ctypes

    class Status(ctypes.Structure):
        _fields_ = [
            ("length", ctypes.c_ulong),
            ("load", ctypes.c_ulong),
            ("total", ctypes.c_ulonglong),
            ("available", ctypes.c_ulonglong),
            ("other", ctypes.c_ulonglong * 5),
        ]

    status = Status()
    status.length = ctypes.sizeof(Status)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(status)):
        return 0, None
    return status.total, status.available


def _physical_memory() -> int:
    if platform == "win32":
        return _windows_memory()[0]
    try:
        return os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    except (OSError, ValueError, AttributeError):
        return 0


class MemorySample(NamedTuple):
    resident_bytes: int | None = None
    available_bytes: int | None = None
    pressure: bool = False
    events: int | None = None


def _values(path: Path) -> dict[str, int]:
    values = {}
    for line in _read(path).splitlines():
        fields = line.split()
        if len(fields) >= 2 and fields[1].isdigit():
            values[fields[0].rstrip(":")] = int(fields[1])
    return values


def _stalled(path: Path) -> bool:
    # PSI reports the percentage of time spent waiting for memory over 10 s.
    for line in _read(path).splitlines():
        if line.startswith("some "):
            for field in line.split():
                if field.startswith("avg10="):
                    try:
                        return float(field[6:]) >= 1.0
                    except ValueError:
                        return False
    return False


def _low(total: int, available: int | None) -> bool:
    return available is not None and available < min(total // 10, 1024**3)


def _sample() -> MemorySample:
    if platform == "win32":
        total, available = _windows_memory()
        return MemorySample(None, available, _low(total, available))
    if platform != "linux":
        return MemorySample()

    info = _values(_PROC / "meminfo")
    available = info["MemAvailable"] * 1024 if "MemAvailable" in info else None
    pressure = _low(info.get("MemTotal", 0) * 1024, available)
    pressure |= _stalled(_PROC / "pressure/memory")
    events = None
    for group in _groups():
        pressure |= _stalled(group / "memory.pressure")
        counts = _values(group / "memory.events")
        if counts:
            events = (events or 0) + sum(
                counts.get(name, 0) for name in ("high", "max", "oom", "oom_kill")
            )
        current = _number(group / "memory.current")
        if current is not None and (limit := _memory_limit(group)):
            # Recently read originals can fill the page cache with reclaimable data.
            inactive = _values(group / "memory.stat").get("inactive_file", 0)
            remaining = max(0, limit - max(0, current - inactive))
            pressure |= _low(limit, remaining)
            available = remaining if available is None else min(available, remaining)

    rss = _values(_PROC / "self/status").get("VmRSS")
    return MemorySample(
        rss * 1024 if rss is not None else None, available, pressure, events
    )


class MemoryMonitor:
    """Sample on demand, once a second across all the process's render threads."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._sample = MemorySample()
        self._next = -float("inf")
        self._last_pressure: float | None = None

    def read(self, places: int) -> tuple[MemorySample, int]:
        with self._lock:
            now = monotonic()
            if now >= self._next:
                sample = _sample()
                previous = self._sample.events
                # Only a new event matters. The counters can predate our process.
                if sample.pressure or (
                    previous is not None
                    and sample.events is not None
                    and sample.events > previous
                ):
                    self._last_pressure = now
                self._sample = sample
                self._next = now + 1
            # Add one place per five quiet seconds. Never stop the last one.
            if self._last_pressure is None:
                return self._sample, places
            quiet = now - self._last_pressure
            allowed = min(places, 1 + int(quiet // 5))
            return self._sample._replace(pressure=quiet < 5), allowed


def photos_at_once(cores: int, memory: int) -> int:
    fits = min(cores // _CORES_FOR_ONE, memory // _MEMORY_FOR_ONE, _MOST_AT_ONCE)
    return max(1, fits)


#: RAW photos that the server develops at the same time. They use all cores and a lot of
#: memory. Reserve half for requests, models, exports and the database.
DEVELOPED_AT_ONCE = photos_at_once(core_count(), memory_bytes() // 2)

#: Photos read and rendered at the same time. Reading takes one core, and
#: everything after it all of them. On a Raspberry Pi 5, two are fastest. More only
#: need more memory, about 250 MB each.
RENDERED_AT_ONCE = 2 * DEVELOPED_AT_ONCE
