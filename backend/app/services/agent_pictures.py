"""Example pictures for the assistant. They belong to the chat and not to the library.

Each is written anew, smaller and without its metadata, so nothing but the picture is
kept. "New chat" removes them.
"""

from __future__ import annotations

import shutil
from pathlib import Path
from uuid import UUID, uuid4

from ..decoding import pool
from ..storage import PosixStorage

MAX_BYTES = 40 * 1024 * 1024
#: Enough to see grain and to judge colors.
SIZE = 1600
#: For each user. A chat that has more should start anew.
MAX_PICTURES = 200


class Unusable(ValueError):
    """Says to the user why a picture cannot be used."""


def _folder(user_id: UUID) -> Path:
    return PosixStorage.from_env().root / "agent" / str(user_id)


def find(user_id: UUID, picture_id: UUID) -> Path | None:
    path = _folder(user_id) / f"{picture_id}.jpg"
    return path if path.is_file() else None


def save(user_id: UUID, data: bytes) -> UUID:
    folder = _folder(user_id)
    folder.mkdir(parents=True, exist_ok=True)
    if sum(1 for _ in folder.iterdir()) >= MAX_PICTURES:
        raise Unusable("There are too many pictures. Please start a new chat.")
    jpeg = _small_jpeg(data)
    picture_id = uuid4()
    (folder / f"{picture_id}.jpg").write_bytes(jpeg)
    return picture_id


def forget(user_id: UUID) -> None:
    shutil.rmtree(_folder(user_id), ignore_errors=True)


def _small_jpeg(data: bytes) -> bytes:
    try:
        return pool.ask("pictures", data, {"operation": "example", "size": SIZE})[1]
    except pool.DecodingError as exc:
        if exc.kind == "Unusable":
            raise Unusable(str(exc)) from exc
        raise Unusable("This file is no picture that can be read.") from exc
