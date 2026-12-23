"""The JSON files that Google Photos puts next to the photos of an export."""

from __future__ import annotations

import json
from datetime import datetime, timezone

from .record import PhotoRecord, clean_text, number


def read_google(text: str) -> PhotoRecord:
    try:
        data = json.loads(text)
    except (ValueError, RecursionError) as exc:
        raise ValueError("not readable") from exc
    if not isinstance(data, dict):
        raise ValueError("no description of a photo")
    record = PhotoRecord(description=clean_text(data.get("description")))
    people = data.get("people")
    if isinstance(people, list):
        names = [person.get("name") for person in people if isinstance(person, dict)]
        record.keywords = [name for name in names if isinstance(name, str) and name]
    if data.get("favorited") is True:
        record.pick = 1
    taken = data.get("photoTakenTime")
    seconds = number(taken.get("timestamp")) if isinstance(taken, dict) else None
    if seconds and abs(seconds) < 1e11:
        record.year = datetime.fromtimestamp(seconds, timezone.utc).year
    return record
