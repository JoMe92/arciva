"""Galleries that are shared by link.

Visitors never reach the library: a gallery has its own copies of the photos, in the size
of a screen, with the edits and without any metadata.
"""

from __future__ import annotations

import asyncio
import logging
import shutil
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from uuid import UUID

from PIL import Image
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner, schemas
from ..db import SessionLocal
from ..resources import RENDERED_AT_ONCE
from ..storage import PosixStorage
from . import export_jobs, home_files, render_slots

logger = logging.getLogger("arciva.galleries")

PREVIEW = "preview"
THUMB = "thumb"
_THUMB_EDGE = 800
_SETTINGS = schemas.ExportJobSettings(
    size_mode=schemas.ExportSizeMode.RESIZE,
    long_edge=2048,
    jpeg_quality=88,
    sharpening=schemas.ExportSharpening.LOW,
)

#: Galleries this process makes. One that is neither here nor complete was interrupted.
_rendering: set[UUID] = set()


def announce(gallery_id: UUID) -> None:
    """Call this before `render`, which may start later."""
    _rendering.add(gallery_id)


def status(gallery: models.Gallery) -> str:
    if gallery.error_message:
        return "failed"
    if len(gallery.photos) == gallery.total:
        return "ready"
    return "rendering" if gallery.id in _rendering else "failed"


def folder(storage: PosixStorage, gallery_id: UUID) -> Path:
    return storage.root / "galleries" / str(gallery_id)


def file(storage: PosixStorage, gallery_id: UUID, number: int, size: str) -> Path:
    return folder(storage, gallery_id) / f"{number}-{size}.jpg"


def remove_files(storage: PosixStorage, gallery_id: UUID) -> None:
    shutil.rmtree(folder(storage, gallery_id), ignore_errors=True)


def _render_photo(source: Path, preview: Path, thumb: Path, *edits: Any) -> tuple:
    with render_slots.one_photo:
        export_jobs.check_room(preview.parent)
        export_jobs.render_image(source, preview, _SETTINGS, *edits)
    with Image.open(preview) as image:
        size = image.size
        profile = image.info.get("icc_profile")
        image.thumbnail((_THUMB_EDGE, _THUMB_EDGE))
        image.save(thumb, "JPEG", quality=82, icc_profile=profile)
    return size


async def render(
    gallery_id: UUID, project_id: UUID | None, photo_ids: list[UUID]
) -> None:
    async with SessionLocal() as db:
        gallery = await db.get(models.Gallery, gallery_id)
        user_id = gallery.user_id if gallery else None
    if user_id is None:
        _rendering.discard(gallery_id)
        return
    async with render_slots.slot(user_id):
        with photo_owner.photos_of(user_id):
            await _render_now(gallery_id, project_id, photo_ids)


async def _render_now(
    gallery_id: UUID, project_id: UUID | None, photo_ids: list[UUID]
) -> None:
    storage = PosixStorage.from_env()
    pool = ThreadPoolExecutor(RENDERED_AT_ONCE, thread_name_prefix="gallery")
    try:
        async with SessionLocal() as db:
            await _render(db, storage, pool, gallery_id, project_id, photo_ids)
    except Exception:
        logger.exception("could not make gallery=%s", gallery_id)
        async with SessionLocal() as db:
            gallery = await db.get(models.Gallery, gallery_id)
            if gallery:
                gallery.error_message = "Not all photos could be prepared."
                await db.commit()
            else:
                remove_files(storage, gallery_id)
    finally:
        await asyncio.to_thread(pool.shutdown, cancel_futures=True)
        _rendering.discard(gallery_id)


async def _render(
    db: AsyncSession,
    storage: PosixStorage,
    pool: ThreadPoolExecutor,
    gallery_id: UUID,
    project_id: UUID | None,
    photo_ids: list[UUID],
) -> None:
    gallery = await db.get(models.Gallery, gallery_id)
    if gallery is None:
        return
    # Never stored. It finds photos, pairs and edits in the same way as an export.
    job = models.ExportJob(
        user_id=gallery.user_id,
        project_id=project_id,
        photo_ids=[str(photo_id) for photo_id in photo_ids],
        settings=_SETTINGS.model_dump(),
    )
    assets, sources = await export_jobs.load_assets_for_job(db, job, _SETTINGS)
    edits = await export_jobs.load_edits(db, job, set(assets))
    # Originals may have to come from home, and need no connection meanwhile.
    await db.commit()
    folder(storage, gallery_id).mkdir(parents=True, exist_ok=True)

    loop = asyncio.get_running_loop()
    copies = []
    for number, (photo_id, asset_id) in enumerate(zip(photo_ids, sources), start=1):
        source = await home_files.bring(storage, assets[asset_id].storage_uri)
        if source is None or not source.is_file():
            raise RuntimeError(f"The file of {asset_id} is missing")
        edited_id, photo_edits, turn = export_jobs.edits_to_render(
            photo_id, asset_id, assets, edits
        )
        copies.append(
            loop.run_in_executor(
                pool,
                photo_owner.for_thread(_render_photo),
                source,
                file(storage, gallery_id, number, PREVIEW),
                file(storage, gallery_id, number, THUMB),
                photo_edits,
                turn,
                storage.edit_images(edited_id),
            )
        )
    try:
        for photo_id, copy in zip(photo_ids, copies):
            width, height = await copy
            gallery = await db.get(models.Gallery, gallery_id, populate_existing=True)
            if gallery is None:
                # Deleted in the meantime.
                break
            photo = {"asset_id": str(photo_id), "width": width, "height": height}
            gallery.photos = [*gallery.photos, photo]
            await db.commit()
    finally:
        for copy in copies:
            copy.cancel()
        await asyncio.gather(*copies, return_exceptions=True)
    if gallery is None:
        remove_files(storage, gallery_id)


async def visible_photos(
    db: AsyncSession, gallery: models.Gallery
) -> dict[int, dict[str, Any]]:
    """The photos by number, without those that are in the trash or deleted."""
    ids = [UUID(photo["asset_id"]) for photo in gallery.photos]
    there = set(
        await db.scalars(
            select(models.Asset.id).where(
                models.Asset.id.in_(ids), models.Asset.user_id == gallery.user_id
            )
        )
    )
    return {
        number: photo
        for number, (id_, photo) in enumerate(zip(ids, gallery.photos), start=1)
        if id_ in there
    }


async def choices(
    db: AsyncSession, gallery_id: UUID
) -> dict[int, models.GalleryChoice]:
    rows = await db.scalars(
        select(models.GalleryChoice)
        .where(models.GalleryChoice.gallery_id == gallery_id)
        .order_by(models.GalleryChoice.number)
    )
    return {choice.number: choice for choice in rows}


async def choose(
    db: AsyncSession, gallery_id: UUID, number: int, chosen: bool, note: str
) -> None:
    """Keep what a visitor says about one photo. Two may do so at the same time."""
    choice = models.GalleryChoice
    change = (
        update(choice)
        .where(choice.gallery_id == gallery_id, choice.number == number)
        .values(chosen=chosen, note=note)
        .execution_options(synchronize_session=False)
    )
    if not (await db.execute(change)).rowcount:
        try:
            async with db.begin_nested():
                db.add(
                    choice(
                        gallery_id=gallery_id, number=number, chosen=chosen, note=note
                    )
                )
        except IntegrityError:
            await db.execute(change)
    await db.commit()


async def delete_unused(db: AsyncSession, storage: PosixStorage) -> None:
    """Delete the copies of photos and galleries that do not exist any more."""
    for path in (storage.root / "galleries").glob("*"):
        try:
            gallery_id = UUID(path.name)
        except ValueError:
            continue
        gallery = await db.get(models.Gallery, gallery_id)
        if gallery is None:
            remove_files(storage, gallery_id)
            continue
        ids = [UUID(photo["asset_id"]) for photo in gallery.photos]
        kept = set(
            await db.scalars(
                select(models.Asset.id).where(models.Asset.id.in_(ids)),
                # Photos can come back from the trash.
                execution_options={"include_deleted": True},
            )
        )
        for number, id_ in enumerate(ids, start=1):
            if id_ not in kept:
                for size in (PREVIEW, THUMB):
                    file(storage, gallery_id, number, size).unlink(missing_ok=True)
