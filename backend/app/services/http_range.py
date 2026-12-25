"""Requests for a part of a file."""

from __future__ import annotations


def parse_range(header: str, size: int) -> tuple[int, int] | None:
    """Start and end (exclusive) of the part.

    None if everything may be sent instead, which a server is always allowed to do. Raises
    ValueError if the file has no such part.
    """
    # Without a regular expression: it took minutes for a header full of spaces.
    unit, _, wanted = header.partition("=")
    first, dash, last = (part.strip() for part in wanted.partition("-"))
    if unit.strip() != "bytes" or not dash:
        return None
    if not (first + last).isascii() or not (first + last).isdigit():
        return None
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
