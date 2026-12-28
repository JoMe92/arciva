"""Example pictures for the assistant. They belong to a chat and not to the library.

Each is written anew, smaller and without its metadata, so nothing but the picture is
kept. They are deleted with their chat.
"""

from __future__ import annotations

import shutil
import time
from collections.abc import Iterable
from pathlib import Path
from uuid import UUID, uuid4

from ..decoding import pool
from ..storage import PosixStorage

MAX_BYTES = 40 * 1024 * 1024
#: Enough to see grain and to judge colors.
SIZE = 1600
#: For each chat. One that has more should start anew.
MAX_PICTURES = 200
#: So long may a picture wait for the first request of its chat.
UNSENT_SECONDS = 24 * 60 * 60


class Unusable(ValueError):
    """Says to the user why a picture cannot be used."""


def _folder(user_id: UUID) -> Path:
    return PosixStorage.from_env().root / "agent" / str(user_id)


def find(user_id: UUID, picture_id: UUID) -> Path | None:
    folder, name = _folder(user_id), f"{picture_id}.jpg"
    # Those of earlier versions are beside the folders of the chats.
    for path in (folder / name, *folder.glob(f"*/{name}")):
        if path.is_file():
            return path
    return None


def save(user_id: UUID, data: bytes, chat_id: UUID | None = None) -> UUID:
    folder = _folder(user_id)
    if chat_id:
        folder /= str(chat_id)
    folder.mkdir(parents=True, exist_ok=True)
    if sum(1 for path in folder.iterdir() if path.is_file()) >= MAX_PICTURES:
        raise Unusable("There are too many pictures. Please start a new chat.")
    jpeg = _small_jpeg(data)
    picture_id = uuid4()
    (folder / f"{picture_id}.jpg").write_bytes(jpeg)
    return picture_id


def forget(user_id: UUID) -> None:
    """All of an account."""
    shutil.rmtree(_folder(user_id), ignore_errors=True)


def forget_chat(user_id: UUID, chat_id: UUID, pictures: Iterable[UUID] = ()) -> None:
    """Those of a chat. `pictures` are what its requests had attached, for chats of
    earlier versions, whose pictures have no folder."""
    folder = _folder(user_id)
    shutil.rmtree(folder / str(chat_id), ignore_errors=True)
    for picture in pictures:
        (folder / f"{picture}.jpg").unlink(missing_ok=True)


def forget_unsent(user_id: UUID, chats: Iterable[UUID]) -> None:
    """Pictures that were attached in a new chat which then never began."""
    known = {str(chat) for chat in chats}
    folder = _folder(user_id)
    if not folder.is_dir():
        return
    for path in folder.iterdir():
        if not path.is_dir() or path.name in known:
            continue
        if time.time() - path.stat().st_mtime > UNSENT_SECONDS:
            shutil.rmtree(path, ignore_errors=True)


def _small_jpeg(data: bytes) -> bytes:
    try:
        return pool.ask("pictures", data, {"operation": "example", "size": SIZE})[1]
    except pool.DecodingError as exc:
        if exc.kind == "Unusable":
            raise Unusable(str(exc)) from exc
        raise Unusable("This file is no picture that can be read.") from exc
