"""Requests for a part of a file."""

from __future__ import annotations

import re


def parse_range(header: str, size: int) -> tuple[int, int] | None:
    """Start and end (exclusive) of the part.

    None if everything may be sent instead, which a server is always allowed to do. Raises
    ValueError if the file has no such part.
    """
    match = re.fullmatch(r"\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*", header, re.ASCII)
    if not match or not any(match.groups()):
        return None
    first, last = match.groups()
    if not first:
        length = min(int(last), size)
        if not length:
            raise ValueError(header)
        return size - length, size
    start = int(first)
    if last and int(last) < start:
        return None
    if start >= size:
        raise ValueError(header)
    return start, min(int(last) + 1, size) if last else size
