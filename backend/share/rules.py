"""What visitors may send, how often, and how the host knows them again."""

from __future__ import annotations

import hmac
import ipaddress
import time
from collections import deque
from hashlib import sha256
from threading import Lock
from typing import Annotated, Literal

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from pydantic import BaseModel, Field, StringConstraints, model_validator

#: Less memory than the server at home needs, so that it fits a small computer.
passwords = PasswordHasher(time_cost=2, memory_cost=19456, parallelism=1)
#: One at a time, so that strangers cannot fill the memory.
_hashing = Lock()

VISIT_SECONDS = 24 * 60 * 60
MAX_VISITORS = 200
MAX_COMMENTS = 5000
MAX_BODY_BYTES = 32 * 1024

Share = Annotated[float, Field(ge=0, le=1, allow_inf_nan=False)]
Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)
]


class Password(BaseModel):
    password: Annotated[str, StringConstraints(max_length=200)]


class Visitor(BaseModel):
    name: Name


class Mark(BaseModel):
    version: Annotated[int, Field(ge=1)] | None = None
    chosen: bool = False
    stars: Annotated[int, Field(ge=0, le=5)] = 0


class Choice(BaseModel):
    """Many photos at once. Their stars stay."""

    numbers: Annotated[list[int], Field(min_length=1, max_length=2000)]
    chosen: bool


class Shape(BaseModel):
    """A place on a photo. The points are parts of its width and height."""

    kind: Literal["point", "area", "arrow", "line"]
    points: Annotated[list[tuple[Share, Share]], Field(min_length=1, max_length=200)]

    @model_validator(mode="after")
    def _has_its_points(self) -> Shape:
        count = len(self.points)
        fits = {"point": count == 1, "line": count >= 2}.get(self.kind, count == 2)
        if not fits:
            raise ValueError("This shape needs another number of points.")
        return self


class Comment(BaseModel):
    version: Annotated[int, Field(ge=1)] | None = None
    number: int | None = None
    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
    ]
    shape: Shape | None = None

    @model_validator(mode="after")
    def _shape_needs_a_photo(self) -> Comment:
        if self.shape and self.number is None:
            raise ValueError("A shape belongs to a photo.")
        return self


class Message(BaseModel):
    message: Annotated[
        str, StringConstraints(strip_whitespace=True, max_length=2000)
    ] = ""


class Limits:
    """One process counts in memory. Addresses are never written to disk."""

    def __init__(self) -> None:
        self._times: dict[tuple[str, str], deque[float]] = {}
        self._lock = Lock()

    def allow(self, what: str, who: str, count: int, seconds: float) -> bool:
        at = time.monotonic()
        with self._lock:
            if len(self._times) > 20_000:
                self._forget(at)
            times = self._times.setdefault((what, who), deque())
            while times and times[0] <= at - seconds:
                times.popleft()
            if len(times) >= count:
                return False
            times.append(at)
            return True

    def forget(self, what: str, who: str) -> None:
        with self._lock:
            self._times.pop((what, who), None)

    def clear(self) -> None:
        with self._lock:
            self._times.clear()

    def _forget(self, at: float) -> None:
        """No limit counts longer than an hour."""
        self._times = {
            key: times
            for key, times in self._times.items()
            if times and times[-1] > at - 3600
        }


def network_of(address: str | None) -> str:
    """What one person has: an IPv4 address, or a whole network of IPv6."""
    try:
        ip = ipaddress.ip_address((address or "").split("%")[0])
    except ValueError:
        return "unknown"
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            return str(ip.ipv4_mapped)
        return str(ipaddress.ip_network((ip, 64), strict=False))
    return str(ip)


def is_password(password: str, password_hash: str) -> bool:
    with _hashing:
        try:
            return passwords.verify(password_hash, password)
        except (VerificationError, InvalidHashError):
            return False


def _signature(key: bytes, gallery_id: str, password_hash: str, until: int) -> str:
    # With the hash in it, a new password ends all visits.
    text = f"visit\n{gallery_id}\n{password_hash}\n{until}"
    return hmac.new(key, text.encode(), sha256).hexdigest()


def visit_value(key: bytes, gallery_id: str, password_hash: str) -> str:
    until = int(time.time()) + VISIT_SECONDS
    return f"{until}.{_signature(key, gallery_id, password_hash, until)}"


def may_enter(
    key: bytes, gallery_id: str, password_hash: str, value: str | None
) -> bool:
    until, _, signature = (value or "").partition(".")
    if not until.isascii() or not until.isdigit() or int(until) < time.time():
        return False
    expected = _signature(key, gallery_id, password_hash, int(until))
    return hmac.compare_digest(signature.encode(), expected.encode())
