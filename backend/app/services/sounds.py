"""Music that users upload for their films."""

from __future__ import annotations

import asyncio
import hashlib
from collections.abc import AsyncIterable
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models
from ..decoding import pool
from ..files import replace_patiently
from ..storage import PosixStorage
from .storage_space import Room

MOST_BYTES = 100 * 1024 * 1024
MOST_SOUNDS = 200
MEDIA_TYPES = {
    ".mp3": "audio/mpeg",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".flac": "audio/flac",
    ".ogg": "audio/ogg",
    ".opus": "audio/ogg",
    ".wav": "audio/wav",
}


class SoundError(Exception):
    """Says what is wrong with the file."""

    def __init__(self, status: int, text: str) -> None:
        super().__init__(text)
        self.status = status


def folder_of(storage: PosixStorage, user_id: UUID) -> Path:
    return storage.root / "sounds" / str(user_id)


def path_of(storage: PosixStorage, sound: models.Sound) -> Path:
    return folder_of(storage, sound.user_id) / f"{sound.id}{sound.suffix}"


async def find(db: AsyncSession, sound_id: UUID, user_id: UUID) -> models.Sound | None:
    return await db.scalar(
        select(models.Sound).where(
            models.Sound.id == sound_id, models.Sound.user_id == user_id
        )
    )


async def all_of(db: AsyncSession, user_id: UUID) -> list[models.Sound]:
    rows = await db.scalars(
        select(models.Sound)
        .where(models.Sound.user_id == user_id)
        .order_by(models.Sound.title, models.Sound.id)
    )
    return list(rows)


async def _with_checksum(
    db: AsyncSession, user_id: UUID, sha256: str
) -> models.Sound | None:
    return await db.scalar(
        select(models.Sound).where(
            models.Sound.user_id == user_id, models.Sound.sha256 == sha256
        )
    )


async def add(
    db: AsyncSession,
    storage: PosixStorage,
    room: Room,
    user_id: UUID,
    name: str,
    chunks: AsyncIterable[bytes],
) -> models.Sound:
    """Keeps a file. The same one again gives the music that is already there."""
    file_name = PurePosixPath(name.replace("\\", "/"))
    suffix = file_name.suffix.lower()
    if suffix not in MEDIA_TYPES:
        raise SoundError(415, "Choose an MP3, M4A, AAC, FLAC, OGG, Opus or WAV file.")
    sound = models.Sound(id=uuid4(), user_id=user_id, suffix=suffix)
    path = path_of(storage, sound)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    digest = hashlib.sha256()
    size = 0
    is_kept = False
    try:
        with part.open("wb") as file:
            async for chunk in chunks:
                size += len(chunk)
                if size > MOST_BYTES:
                    raise SoundError(413, "Music can have up to 100 MB.")
                room.take(len(chunk))
                digest.update(chunk)
                await asyncio.to_thread(file.write, chunk)
        sha256 = digest.hexdigest()
        if known := await _with_checksum(db, user_id, sha256):
            # A backup on the disk of the server has only the entry, and not the file.
            if not path_of(storage, known).exists():
                replace_patiently(part, path_of(storage, known))
            return known
        try:
            about, _ = await asyncio.to_thread(
                pool.ask, "sounds", part, {"operation": "about_sound"}
            )
            seconds = float(about["seconds"])
        except (pool.DecodingError, KeyError, TypeError, ValueError) as exc:
            raise SoundError(422, "This file has no music that can be read.") from exc
        if not seconds > 0:
            raise SoundError(422, "This file has no music that can be read.")
        sound.title = _text(about.get("title")) or _text(file_name.stem) or "Music"
        sound.artist = _text(about.get("artist"))
        sound.seconds, sound.sha256, sound.size_bytes = seconds, sha256, size
        replace_patiently(part, path)
        db.add(sound)
        try:
            await db.commit()
        except IntegrityError:
            # Another device sent it at the same moment.
            await db.rollback()
            if known := await _with_checksum(db, user_id, sha256):
                return known
            raise
        is_kept = True
        return sound
    finally:
        part.unlink(missing_ok=True)
        if not is_kept:
            # Nobody would count or delete a file without an entry.
            path.unlink(missing_ok=True)


def _text(value: object) -> str | None:
    """What a file says about itself, without characters that no database takes."""
    if not isinstance(value, str):
        return None
    return "".join(c for c in value if c.isprintable()).strip()[:200] or None


async def delete(db: AsyncSession, storage: PosixStorage, sound: models.Sound) -> None:
    path = path_of(storage, sound)
    await db.delete(sound)
    await db.commit()
    path.unlink(missing_ok=True)
