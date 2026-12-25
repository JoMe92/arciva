"""What an order may look like. Everything else is refused before anything happens."""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID

from backend.app.services import identity

from .server_backups import MOST_FILES
from .vault import MOST_NOTE_BYTES, Refused

STORE, READ, MOVE, NOTE = "store", "read", "move", "note"
PUT_ASIDE, CHECK, BACKUP = "put_aside", "check", "backup"
EXPORT = "export"
KINDS = (STORE, READ, MOVE, NOTE, PUT_ASIDE, CHECK, BACKUP, EXPORT)

#: However the clocks differ, nothing is valid for longer.
_LONGEST = 2 * 3600
_CLOCK = 180
_MOST_BYTES = 500 * 1000**3
_SHA256 = re.compile(r"[0-9a-f]{64}")


class WrongOrder(Refused):
    """Not from the server that somebody has confirmed, or makes no sense."""


@dataclass(frozen=True)
class File:
    path: str
    size: int
    sha256: str


@dataclass(frozen=True)
class Order:
    id: str
    kind: str
    key: str = ""
    size: int = 0
    sha256: str = ""
    target: str = ""
    name: str = ""
    files: tuple[File, ...] = field(default=())
    #: Deleted photos that still wait, as the server says.
    waiting: int = 0


def _text(given: dict[str, Any], name: str) -> str:
    value = given.get(name)
    if not isinstance(value, str) or not value:
        raise WrongOrder(f"The order has no {name}.")
    return value


def _size(given: dict[str, Any], most: int = _MOST_BYTES) -> int:
    value = given.get("size")
    if not isinstance(value, int) or isinstance(value, bool) or not 0 <= value <= most:
        raise WrongOrder("The size makes no sense.")
    return value


def _sha256(given: dict[str, Any]) -> str:
    value = given.get("sha256")
    if not isinstance(value, str) or not _SHA256.fullmatch(value):
        raise WrongOrder("The checksum makes no sense.")
    return value


def _files(given: dict[str, Any]) -> tuple[File, ...]:
    listed = given.get("files")
    if not isinstance(listed, list) or not 0 < len(listed) <= MOST_FILES:
        raise WrongOrder("The list of files makes no sense.")
    if not all(isinstance(one, dict) for one in listed):
        raise WrongOrder("The list of files makes no sense.")
    return tuple(File(_text(one, "path"), _size(one), _sha256(one)) for one in listed)


class Reader:
    """Accepts each order of the right server once."""

    def __init__(self, server: str, agent: str) -> None:
        self._server, self._agent = server, agent
        self._seen: dict[str, float] = {}

    def _signed(self, purpose: str, text: Any, signature: Any) -> dict[str, Any]:
        if not isinstance(text, str) or not isinstance(signature, str):
            raise WrongOrder("This is not an order.")
        if not identity.is_signed(self._server, purpose, text, signature):
            raise WrongOrder("The order is not from the server that was confirmed.")
        try:
            given = json.loads(text)
        except ValueError as exc:
            raise WrongOrder("This is not an order.") from exc
        if not isinstance(given, dict) or given.get("agent") != self._agent:
            raise WrongOrder("The order is for another storage.")
        now, until = time.time(), given.get("until")
        if not isinstance(until, int) or not now - _CLOCK < until < now + _LONGEST:
            raise WrongOrder("The order is too old, or the clocks differ.")
        return given

    def about_photo(self, text: Any, signature: Any, sha256: str) -> dict[str, Any]:
        """What the server says about a photo that somebody has copied here."""
        given = self._signed("incoming", text, signature)
        if given.get("photo") != sha256 or not isinstance(given.get("state"), str):
            raise WrongOrder("The answer is about another photo.")
        return given

    def read(self, text: Any, signature: Any) -> Order:
        """Raises `WrongOrder`."""
        given = self._signed("order", text, signature)
        now, until = time.time(), given["until"]
        try:
            number = str(UUID(_text(given, "id")))
        except ValueError as exc:
            raise WrongOrder("The order has no number.") from exc
        self._seen = {k: v for k, v in self._seen.items() if v > now - _CLOCK}
        if number in self._seen:
            raise WrongOrder("This order was given before.")
        self._seen[number] = until
        return self._details(number, given)

    @staticmethod
    def _details(number: str, given: dict[str, Any]) -> Order:
        kind = given.get("kind")
        if kind not in KINDS:
            raise WrongOrder("This program does not do such things.")
        if kind == BACKUP:
            name, files = _text(given, "name"), _files(given)
            return Order(number, kind, name=name, files=files)
        key = _text(given, "key")
        if kind == CHECK:
            return Order(number, kind, key)
        size = _size(given, MOST_NOTE_BYTES if kind == NOTE else _MOST_BYTES)
        target = _text(given, "target") if kind == MOVE or "target" in given else ""
        waiting = given.get("waiting")
        waiting = waiting if isinstance(waiting, int) and waiting > 0 else 1
        return Order(number, kind, key, size, _sha256(given), target, waiting=waiting)
