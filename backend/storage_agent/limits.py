"""How much a server may ask for. Only changed at home, in a file or with
`arciva storage limits`. The server is told the numbers, but cannot change them.
"""

from __future__ import annotations

import json
import os
import secrets
import threading
import time
from dataclasses import asdict, dataclass, fields, replace
from datetime import date
from pathlib import Path
from typing import Any

from backend.app.files import replace_patiently

_LIMITS, _USED, _AGREED = "limits.json", "used.json", "agreed.json"
GB = 1000**3
AGREED_SECONDS = 24 * 3600


def write_json(path: Path, content: Any) -> None:
    """For this user only, and never half."""
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(f"{path.name}.{secrets.token_hex(4)}.tmp")
    descriptor = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as file:
        json.dump(content, file, indent=2)
    replace_patiently(partial, path)


def read_json(path: Path) -> dict[str, Any]:
    try:
        found = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return found if isinstance(found, dict) else {}


@dataclass(frozen=True)
class Limits:
    #: Whoever takes over the server could otherwise copy all originals at once.
    read_gb_a_day: float = 20.0
    #: The larger one of both counts.
    aside_a_day: int = 200
    aside_percent: float = 2.0
    #: Stays free on the drive.
    reserve_gb: float = 5.0


@dataclass(frozen=True)
class _Used:
    day: str = ""
    read_bytes: int = 0
    aside: int = 0


def read_limits(folder: Path) -> Limits:
    """A value that makes no sense counts as the usual one, and not as none."""
    known, usual = read_json(folder / _LIMITS), Limits()
    given = {}
    for field in fields(Limits):
        value = known.get(field.name)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            if value >= 0:
                given[field.name] = type(getattr(usual, field.name))(value)
    return replace(usual, **given)


def change_limits(folder: Path, **values: float) -> Limits:
    limits = replace(read_limits(folder), **values)
    write_json(folder / _LIMITS, asdict(limits))
    return limits


def agree(folder: Path, number: int) -> None:
    """So many more may be put aside, within a day."""
    until = time.time() + AGREED_SECONDS
    write_json(folder / _AGREED, {"number": number, "until": until})


class Counter:
    """What was used of the limits today. Outlasts a restart."""

    def __init__(self, folder: Path) -> None:
        self._folder = folder
        self._lock = threading.Lock()
        self.photos = 0
        #: As the server says. Shown at home before somebody agrees.
        self.waiting = 0

    def _used(self) -> _Used:
        today = date.today().isoformat()
        try:
            used = _Used(**read_json(self._folder / _USED))
        except TypeError:
            used = _Used()
        return used if used.day == today else _Used(day=today)

    def _note(self, used: _Used) -> None:
        write_json(self._folder / _USED, asdict(used))

    @property
    def limits(self) -> Limits:
        return read_limits(self._folder)

    @property
    def most_aside(self) -> int:
        limits = self.limits
        return max(limits.aside_a_day, int(self.photos * limits.aside_percent / 100))

    def _agreed(self) -> int:
        agreed = read_json(self._folder / _AGREED)
        try:
            is_valid = time.time() < float(agreed["until"])
            return max(0, int(agreed["number"])) if is_valid else 0
        except (KeyError, TypeError, ValueError):
            return 0

    def may_put_aside(self) -> bool:
        with self._lock:
            return self._used().aside < self.most_aside or self._agreed() > 0

    def note_aside(self) -> None:
        with self._lock:
            used = self._used()
            if used.aside < self.most_aside:
                self._note(replace(used, aside=used.aside + 1))
                return
            agreed = read_json(self._folder / _AGREED)
            agreed["number"] = max(0, self._agreed() - 1)
            write_json(self._folder / _AGREED, agreed)

    def may_read(self, size: int = 0) -> bool:
        """At least one photo a day, however large it is."""
        # Windows neither replaces a file that is read, nor reads one that is replaced.
        with self._lock:
            used, most = self._used().read_bytes, self.limits.read_gb_a_day * GB
        return used + size <= most or (used == 0 and most > 0)

    def note_read(self, size: int) -> None:
        with self._lock:
            used = self._used()
            self._note(replace(used, read_bytes=used.read_bytes + size))

    def is_space(self, free: int, size: int = 0) -> bool:
        return free - size >= self.limits.reserve_gb * GB

    def for_server(self) -> dict[str, int]:
        limits = self.limits
        return {
            "read_bytes_a_day": int(limits.read_gb_a_day * GB),
            "aside_a_day": self.most_aside,
            "reserve_bytes": int(limits.reserve_gb * GB),
        }
