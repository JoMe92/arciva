"""Reads catalogs in the background, and finds photos in them again."""

from __future__ import annotations

import asyncio
import logging
from collections import Counter
from datetime import datetime, timedelta, timezone
from itertools import islice
from pathlib import Path
from typing import Iterator, Sequence
from uuid import UUID, uuid4

from sqlalchemy import delete, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ... import db as database
from ... import models, schemas
from ...storage import PosixStorage
from . import capture_one, lightroom
from .catalog import CatalogError, CatalogFile, CatalogPhoto
from .record import file_name, normal_path

logger = logging.getLogger("arciva.moving")

SUFFIX = ".catalog"
_SQLITE = b"SQLite format 3\0"
_BATCH = 500
_SHOWN_FOLDERS = 20
#: Whoever has not finished by then can choose the catalog again.
_KEPT = timedelta(days=90)

# One at a time, because a catalog can have a hundred thousand photos.
_lock = asyncio.Lock()
_reading: dict[UUID, asyncio.Task[None]] = {}


def catalog_path(storage: PosixStorage, move_id: UUID) -> Path:
    return storage.uploads / f"{move_id}{SUFFIX}"


def start_reading(move_id: UUID, path: Path) -> None:
    _reading[move_id] = task = asyncio.create_task(_read(move_id, path))
    task.add_done_callback(lambda _: _reading.pop(move_id, None))


def is_reading(move_id: UUID) -> bool:
    return move_id in _reading


async def wait_until_read(move_id: UUID) -> None:
    if task := _reading.get(move_id):
        await task


def delete_lost_files(storage: PosixStorage) -> None:
    """Catalogs of a server that was stopped while it read them."""
    for path in storage.uploads.glob(f"*{SUFFIX}"):
        try:
            lost = UUID(path.stem) not in _reading
        except ValueError:
            continue
        if lost:
            path.unlink(missing_ok=True)


def _open(path: Path) -> lightroom.LightroomCatalog | capture_one.CaptureOneCatalog:
    with path.open("rb") as file:
        start = file.read(len(_SQLITE))
    if start.startswith(b"PK"):
        raise CatalogError(
            "This is a ZIP file. Unpack it and choose the catalog in it."
        )
    if start != _SQLITE:
        raise CatalogError(
            "The file is no catalog of Lightroom Classic or Capture One."
        )
    file = CatalogFile(path)
    try:
        if lightroom.is_catalog(file):
            return lightroom.LightroomCatalog(file)
        if capture_one.is_catalog(file):
            return capture_one.CaptureOneCatalog(file)
        raise CatalogError(
            "The file is no catalog of Lightroom Classic or Capture One."
        )
    except BaseException:
        file.close()
        raise


async def _read(move_id: UUID, path: Path) -> None:
    async with _lock:
        problem = "The catalog could not be read."
        try:
            await _store(move_id, path)
            return
        except CatalogError as exc:
            problem = str(exc)
            logger.info("read_catalog: move=%s %s", move_id, exc)
        except Exception:
            logger.exception("read_catalog: move=%s failed", move_id)
        finally:
            path.unlink(missing_ok=True)
        async with database.SessionLocal() as db:
            await db.execute(
                delete(models.MovePhoto).where(models.MovePhoto.move_id == move_id)
            )
            await db.execute(
                update(models.Move)
                .where(models.Move.id == move_id)
                .values(state=models.MoveState.FAILED.value, problem=problem)
            )
            await db.commit()


async def _store(move_id: UUID, path: Path) -> None:
    catalog = await asyncio.to_thread(_open, path)
    try:
        photos = catalog.photos()
        counts: Counter[str] = Counter()
        albums: set[str] = set()
        while batch := await asyncio.to_thread(_next_rows, photos, counts, albums):
            async with database.SessionLocal() as db:
                await db.execute(
                    insert(models.MovePhoto),
                    [{"id": uuid4(), "move_id": move_id, **row} for row in batch],
                )
                await db.commit()
    finally:
        catalog.close()
    if not counts["photos"]:
        raise CatalogError("The catalog has no photos.")
    summary = schemas.MoveSummary(
        **counts,
        albums=len(albums),
        folders=[
            schemas.MoveFolder(path=folder, photos=count)
            for folder, count in catalog.notes.folders.most_common(_SHOWN_FOLDERS)
            if folder
        ],
        left=dict(catalog.notes.left),
    )
    async with database.SessionLocal() as db:
        await db.execute(
            update(models.Move)
            .where(models.Move.id == move_id)
            .values(
                state=models.MoveState.READY.value,
                app=catalog.app,
                summary=summary.model_dump(),
            )
        )
        await db.commit()
    logger.info("read_catalog: move=%s photos=%s", move_id, summary.photos)


def _next_rows(
    photos: Iterator[CatalogPhoto], counts: Counter[str], albums: set[str]
) -> list[dict[str, object]]:
    rows: list[dict[str, object]] = []
    for photo in islice(photos, _BATCH):
        record = photo.record
        albums.update(record.albums)
        counts.update(
            photos=1,
            rated=bool(record.rating),
            labelled=bool(record.label),
            flagged=bool(record.pick),
            with_keywords=bool(record.keywords),
            edited=bool(record.edits),
            copies=len(record.copies),
        )
        rows.append(
            {
                "name": file_name(photo.path),
                "path": normal_path(photo.path),
                "record": record.to_json(),
            }
        )
    return rows


def _same_folders(one: Sequence[str], other: Sequence[str]) -> int:
    """How many parts of two paths are the same, from the end."""
    count = 0
    for a, b in zip(reversed(one), reversed(other)):
        if a != b:
            break
        count += 1
    return count


async def find_photos(
    db: AsyncSession, move_id: UUID, paths: Sequence[str]
) -> list[schemas.MoveMatch]:
    """The photos of a catalog with these paths, which start anywhere on the disk.

    A catalog knows where its photos were, but not where they are now.
    """
    wanted = [normal_path(path).split("/") for path in paths]
    names = list({parts[-1] for parts in wanted})
    known: dict[str, list[tuple[UUID, list[str], bool]]] = {}
    for start in range(0, len(names), _BATCH):
        rows = await db.execute(
            select(
                models.MovePhoto.id,
                models.MovePhoto.name,
                models.MovePhoto.path,
                models.MovePhoto.asset_id,
            ).where(
                models.MovePhoto.move_id == move_id,
                models.MovePhoto.name.in_(names[start : start + _BATCH]),
            )
        )
        for id_, name, path, asset_id in rows:
            known.setdefault(name, []).append(
                (id_, path.split("/"), asset_id is not None)
            )
    matches = []
    for parts in wanted:
        found = [
            (_same_folders(parts, path), id_, arrived)
            for id_, path, arrived in known.get(parts[-1], [])
        ]
        best = max((same for same, _, _ in found), default=0)
        closest = [entry for entry in found if entry[0] == best]
        if len(closest) == 1:
            _, id_, arrived = closest[0]
            matches.append(schemas.MoveMatch(photo_id=id_, arrived=arrived))
        else:
            matches.append(schemas.MoveMatch(unclear=bool(closest)))
    return matches


async def delete_old_moves(db: AsyncSession) -> None:
    before = datetime.now(timezone.utc) - _KEPT
    await db.execute(delete(models.Move).where(models.Move.created_at < before))
    await db.commit()
