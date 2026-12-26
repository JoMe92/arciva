"""Photos of an export that helpers render, while somebody waits for it.

Each photo is a piece of work with a lease, like all others. The server renders what no
helper can do, and everything if none is there.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
import uuid
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any, NamedTuple
from uuid import UUID

from sqlalchemy import Select, delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner, schemas
from ..db import SessionLocal
from ..files import replace_patiently
from ..storage import PosixStorage
from . import helpers, home_files, leases
from .leases import Held
from .raw_development import originals_are_there
from .storage_space import RESERVED_BYTES

logger = logging.getLogger("arciva.exports")

LOOK_SECONDS = 0.5
WAITING, DONE = "waiting", "done"
RESULT = "result"
#: The lookup table of the edits, for a helper.
TABLE = "table"
_STARTS = {
    schemas.ExportOutputFormat.JPEG: (b"\xff\xd8\xff",),
    schemas.ExportOutputFormat.PNG: (b"\x89PNG",),
    schemas.ExportOutputFormat.TIFF: (b"II*\0", b"MM\0*"),
}


class ExportCancelled(Exception):
    """Raised between two photos when somebody has cancelled the export."""


class Photo(NamedTuple):
    """Everything `render_image` needs, apart from the place of the result."""

    asset_id: UUID
    source: Path
    settings: schemas.ExportJobSettings
    edits: dict[str, Any] | None
    turn: int
    images: Path
    metadata_bytes: int


def _details(photo: Photo) -> dict[str, Any]:
    quick_fix = (photo.edits or {}).get("quick_fix") or {}
    fix = schemas.QuickFixAdjustments.model_validate(quick_fix)
    # The pages are put together by the server, and can be large.
    settings = photo.settings.model_copy(update={"creation": None, "print_pages": None})
    return {
        "settings": settings.model_dump(mode="json"),
        "edits": photo.edits,
        "turn": photo.turn,
        "suffix": photo.source.suffix,
        "images": sorted(fix.image_names()),
        "table": fix.lut.externalId if fix.lut else None,
        "edited": photo.images.name,
        "metadata_bytes": photo.metadata_bytes,
    }


def waiting() -> Select[tuple[UUID]]:
    row = models.Rendering
    return (
        select(row.id).where(row.state == WAITING).order_by(row.created_at, row.number)
    )


async def is_possible() -> bool:
    """Whether helpers get any now. The server then has to do it, or say why not."""
    folder = PosixStorage.from_env().uploads
    free = await asyncio.to_thread(lambda: shutil.disk_usage(folder).free)
    return free > RESERVED_BYTES and await originals_are_there()


# --- for the requests of helpers ---


async def input_files(db: AsyncSession, held: Held) -> dict[str, Path] | None:
    """None if nobody waits for it any more."""
    row = await db.get(models.Rendering, held.subject_id)
    asset = await db.get(models.Asset, row.asset_id) if row else None
    if row is None or asset is None:
        return None
    storage = PosixStorage.from_env()
    # None would mean that nobody waits. Who hands it out looks for the file.
    original = await home_files.bring(storage, asset.storage_uri, also_empty=True)
    if original is None:
        return None
    images = storage.edit_images(UUID(row.details["edited"]))
    files = {
        "original": original,
        **{f"{name}.png": images / f"{name}.png" for name in row.details["images"]},
    }
    if table := row.details["table"]:
        files[TABLE] = storage.lookup_table(table)
    return files


async def details_of(db: AsyncSession, held: Held) -> dict[str, Any]:
    row = await db.get(models.Rendering, held.subject_id)
    return dict(row.details)


def is_picture(path: Path, output: schemas.ExportOutputFormat) -> bool:
    """Whether it is what the export promises. Somebody else has made it."""
    with path.open("rb") as file:
        start = file.read(12)
    if output == schemas.ExportOutputFormat.AVIF:
        return start[4:] == b"ftypavif"
    # Not opened as a picture: Pillow does not know TIFF files with 16 bits.
    return start.startswith(_STARTS[output])


async def store(held: Held, result: Path) -> bool:
    async with SessionLocal() as db:
        if not await leases.finish(db, held):
            await db.rollback()
            return False
        row = await db.get(models.Rendering, held.subject_id)
        if row is not None and row.state == WAITING:
            target = Path(row.target)
            if target.parent.is_dir():
                await asyncio.to_thread(replace_patiently, result, target)
                row.state = DONE
        await db.commit()
    return True


# --- for the export ---


class Renderer:
    """The photos of one export, wherever they are rendered."""

    def __init__(
        self,
        job_id: UUID,
        render_here: Callable[[Photo, Path], Awaitable[bool]],
        at_once: int,
    ) -> None:
        self._job_id = job_id
        self._render_here = render_here
        self._at_once = at_once
        self._waiting: dict[UUID, tuple[Photo, Path, asyncio.Future[bool]]] = {}
        self._tasks: list[asyncio.Task[None]] = []

    @staticmethod
    async def has_helpers(db: AsyncSession) -> bool:
        return await helpers.is_covered(db, helpers.RENDER)

    def add(
        self, db: AsyncSession, number: int, photo: Photo, target: Path
    ) -> asyncio.Future[bool]:
        """The caller commits. Whether the original was copied, like `render_image`."""
        row = models.Rendering(
            id=uuid.uuid4(),
            job_id=self._job_id,
            asset_id=photo.asset_id,
            number=number,
            details=photo_owner.noted(_details(photo)),
            target=str(target),
            state=WAITING,
        )
        db.add(row)
        future = asyncio.get_running_loop().create_future()
        # Nobody asks for the others once an export has failed.
        future.add_done_callback(lambda f: f.cancelled() or f.exception())
        self._waiting[row.id] = (photo, target, future)
        return future

    def start(self) -> None:
        if self._waiting:
            self._tasks = [asyncio.create_task(self._watch())]
            for _ in range(self._at_once):
                self._tasks.append(asyncio.create_task(self._help_along()))

    def _own(self) -> Select[tuple[UUID]]:
        return waiting().where(models.Rendering.job_id == self._job_id)

    async def _watch(self) -> None:
        """Learns what helpers have finished, and whether it is still needed."""
        job = models.ExportJob
        row = models.Rendering
        query = select(row.id).where(row.job_id == self._job_id, row.state == DONE)
        while self._waiting:
            await asyncio.sleep(LOOK_SECONDS)
            try:
                async with SessionLocal() as db:
                    done = list(await db.scalars(query))
                    status = await db.scalar(
                        select(job.status).where(job.id == self._job_id)
                    )
                for rendering_id in done:
                    if found := self._waiting.pop(rendering_id, None):
                        if not found[2].done():
                            found[2].set_result(False)
                if status == models.ExportJobStatus.CANCELLED:
                    # Otherwise the export waits until a helper has finished.
                    for *_, future in self._waiting.values():
                        if not future.done():
                            future.set_exception(ExportCancelled())
            except Exception:
                logger.exception("renderings: next attempt follows")

    async def _help_along(self) -> None:
        while self._waiting:
            try:
                worked = await self._one_here()
            except Exception:
                logger.exception("renderings: next attempt follows")
                worked = False
            if not worked:
                await asyncio.sleep(LOOK_SECONDS)

    async def _one_here(self) -> bool:
        async with SessionLocal() as db:
            left = await helpers.leaves_to_helpers(db, helpers.RENDER)
            left = left and await is_possible()
            held = await leases.take(
                db,
                helpers.RENDER,
                self._own,
                models.Rendering.id,
                only_troubled=left,
            )
        if held is None:
            return False
        photo, target, future = self._waiting[held.subject_id]
        try:
            async with leases.kept(held):
                copied = await self._render_here(photo, target)
        except Exception as exc:
            result: bool | Exception = exc
        else:
            result = copied
        async with SessionLocal() as db:
            failed = isinstance(result, Exception)
            await leases.finish(db, held, worked=not failed)
            await db.execute(
                update(models.Rendering)
                .where(models.Rendering.id == held.subject_id)
                .values(state=DONE)
            )
            await db.commit()
        self._waiting.pop(held.subject_id, None)
        if not future.done():
            if isinstance(result, Exception):
                future.set_exception(result)
            else:
                future.set_result(result)
        return True

    async def end(self) -> None:
        """Helpers that still work on something learn that it is not needed."""
        for task in self._tasks:
            task.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        for *_, future in self._waiting.values():
            future.cancel()
        if self._tasks:
            await forget(self._job_id)


async def forget(job_id: UUID) -> None:
    row, kind = models.Rendering, helpers.RENDER
    async with SessionLocal() as db:
        subjects = select(row.id).where(row.job_id == job_id)
        for table in (models.Lease, models.WorkTrouble):
            await db.execute(
                delete(table)
                .where(table.kind == kind, table.subject_id.in_(subjects))
                .execution_options(synchronize_session=False)
            )
        await db.execute(delete(row).where(row.job_id == job_id))
        await db.commit()


async def forget_all() -> None:
    """Of exports that ended together with the server."""
    async with SessionLocal() as db:
        jobs = list(await db.scalars(select(models.Rendering.job_id).distinct()))
    for job_id in jobs:
        await forget(job_id)
