"""Limits for guessing: passwords, codes, and the answers they cost the server.

Kept in memory. A restart forgets the attempts, which nobody outside can cause.
"""

from __future__ import annotations

import ipaddress
import time
from collections import deque
from dataclasses import dataclass, field

from fastapi import HTTPException


@dataclass
class Limit:
    """At most ``count`` attempts for each key in ``seconds``."""

    count: int
    seconds: float
    _times: dict[str, deque[float]] = field(default_factory=dict)

    def _recent(self, key: str, now: float) -> deque[float]:
        times = self._times.get(key)
        if times is None:
            return deque()
        while times and now - times[0] >= self.seconds:
            times.popleft()
        if not times:
            del self._times[key]
        return times

    def is_reached(self, key: str) -> bool:
        return len(self._recent(key, time.monotonic())) >= self.count

    def note(self, key: str) -> None:
        now = time.monotonic()
        if len(self._times) > 10_000:
            for other in list(self._times):
                self._recent(other, now)
        times = self._recent(key, now)
        times.append(now)
        self._times[key] = times

    def forget(self, key: str) -> None:
        self._times.pop(key, None)

    def clear(self) -> None:
        self._times.clear()


@dataclass
class Guard:
    """Several limits for the same attempts."""

    limits: tuple[Limit, ...]
    message: str = "Too many attempts. Please wait a minute."

    def count(self, key: str) -> None:
        """Notes an attempt before its result is known.

        Otherwise, many requests at once would get around the limit.
        """
        self.check(key)
        for limit in self.limits:
            limit.note(key)

    def check(self, key: str) -> None:
        if any(limit.is_reached(key) for limit in self.limits):
            raise HTTPException(429, self.message, headers={"Retry-After": "60"})

    def forget(self, key: str) -> None:
        for limit in self.limits:
            limit.forget(key)

    def clear(self) -> None:
        for limit in self.limits:
            limit.clear()


_LATER = "Too many attempts. Please try again later."

#: Wrong passwords for an account.
passwords = Guard((Limit(10, 60), Limit(60, 3600)), _LATER)
#: Wrong passwords from an address, whichever accounts they are for.
addresses = Guard((Limit(30, 60), Limit(200, 3600)), _LATER)
#: Wrong codes of an authenticator app, whose password was right.
codes = Guard((Limit(5, 60), Limit(20, 3600)), _LATER)
#: Wrong setup codes and passwords of galleries.
setup_codes = Guard((Limit(10, 60), Limit(100, 3600)), _LATER)
galleries = Guard((Limit(10, 60), Limit(100, 3600)), _LATER)
#: Codes that connect another computer, from one address and from all of them.
helper_codes = Guard((Limit(10, 60), Limit(60, 3600)), _LATER)
all_helper_codes = Guard((Limit(100, 3600),), _LATER)
#: Passwords for one gallery, from all addresses together.
whole_galleries = Guard((Limit(300, 3600),), _LATER)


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


def forget_all() -> None:
    for guard in (
        passwords,
        addresses,
        codes,
        setup_codes,
        galleries,
        whole_galleries,
        helper_codes,
        all_helper_codes,
    ):
        guard.clear()
