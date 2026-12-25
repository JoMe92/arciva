"""When this computer helps: at certain hours only, or not while it is paused."""

from __future__ import annotations

from datetime import datetime, time
from typing import Any


def parse(text: str) -> tuple[time, time]:
    """ "22:00-07:00". Raises ValueError."""
    begin, _, end = text.partition("-")
    hours = time.fromisoformat(begin.strip()), time.fromisoformat(end.strip())
    if hours[0] == hours[1]:
        raise ValueError("Both times are the same.")
    return hours


def is_time(hours: Any, now: time) -> bool:
    """Whether it is one of the hours. Always, without them or if they are damaged."""
    try:
        begin, end = parse(hours)
    except (AttributeError, TypeError, ValueError):
        return True
    if begin < end:
        return begin <= now < end
    # Over midnight.
    return now >= begin or now < end


def reason_to_wait(hours: Any, paused: Any) -> str | None:
    if paused is True:
        return "paused_here"
    # Of the clock on the wall, also in summer.
    return None if is_time(hours, datetime.now().time()) else "off_hours"
