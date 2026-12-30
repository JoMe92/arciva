"""Galleries that are shared by link.

Visitors never reach the library: a gallery has its own copies of the photos, at screen
size, with the edits and without any metadata.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import shutil
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from uuid import UUID

from PIL import Image
from sqlalchemy import Select, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner, schemas
from ..db import SessionLocal
from ..resources import RENDERED_AT_ONCE
from ..storage import PosixStorage
from . import export_jobs, home_files, render_slots

logger = logging.getLogger("arciva.galleries")

PREVIEW = "preview"
THUMB = "thumb"
FULL = "full"
_THUMB_EDGE = 800
_SETTINGS = schemas.ExportJobSettings(
    size_mode=schemas.ExportSizeMode.RESIZE,
    long_edge=2048,
    jpeg_quality=88,
    sharpening=schemas.ExportSharpening.LOW,
)

_FULL_SETTINGS = schemas.ExportJobSettings(
    size_mode=schemas.ExportSizeMode.ORIGINAL,
    jpeg_quality=92,
    sharpening=schemas.ExportSharpening.LOW,
)

#: What a pixel of a copy needs in bytes. Photos with much detail, so the estimate is
#: rather too high: with 24 megapixels, about 60 photos in full size are 1 GB.
_BYTES = {THUMB: 0.4, PREVIEW: 0.4, FULL: 0.6}
_USUAL_SIZE = (6000, 4000)

#: Galleries this process makes. One that is neither here nor complete was interrupted.
_rendering: set[UUID] = set()


def announce(gallery_id: UUID) -> None:
    """Call this before `render`, which may start later."""
    _rendering.add(gallery_id)


def rendering_ids() -> frozenset[UUID]:
    """Take this snapshot before reading the gallery rows."""
    return frozenset(_rendering)


def status(
    gallery: models.Gallery, rendering_at_read: frozenset[UUID] = frozenset()
) -> str:
    if gallery.error_message:
        return "failed"
    if gallery.id in _rendering:
        return "rendering"
    if len(gallery.photos) == gallery.total:
        return "ready"
    # The last copy can finish while the owner request fetches feedback.
    # An incomplete snapshot of that job needs another poll, not a repair.
    return "rendering" if gallery.id in rendering_at_read else "failed"


def estimate(
    sizes: Iterable[tuple[int | None, int | None]], full_size: bool
) -> tuple[int, int]:
    """How many bytes copies of these photos need, and those of them to download."""
    stored = downloads = 0.0
    for width, height in sizes:
        if not width or not height:
            width, height = _USUAL_SIZE
        copies = {
            size: width * height * min(1, edge / max(width, height)) ** 2 * _BYTES[size]
            for size, edge in ((THUMB, _THUMB_EDGE), (PREVIEW, _SETTINGS.long_edge))
        }
        if full_size:
            copies[FULL] = width * height * _BYTES[FULL]
        stored += sum(copies.values())
        downloads += copies[FULL if full_size else PREVIEW]
    return round(stored), round(downloads)


def folder(storage: PosixStorage, gallery_id: UUID) -> Path:
    return storage.root / "galleries" / str(gallery_id)


def file(storage: PosixStorage, gallery_id: UUID, number: int, size: str) -> Path:
    return folder(storage, gallery_id) / f"{number}-{size}.jpg"


def remove_files(storage: PosixStorage, gallery_id: UUID) -> None:
    shutil.rmtree(folder(storage, gallery_id), ignore_errors=True)


def _render_photo(
    working_bytes: int, source: Path, target: Path, full_size: bool, *edits: Any
) -> dict:
    """Makes the copies `target`-preview.jpg and so on, and describes them."""

    def path(size: str, new: bool = True) -> Path:
        return target.with_name(f"{target.name}-{size}{'.new' if new else ''}.jpg")

    with render_slots.one_photo.reserve(working_bytes):
        export_jobs.check_room(target.parent)
        export_jobs.render_image(source, path(PREVIEW), _SETTINGS, *edits)
        if full_size:
            export_jobs.render_image(source, path(FULL), _FULL_SETTINGS, *edits)
    with Image.open(path(PREVIEW)) as image:
        width, height = image.size
        profile = image.info.get("icc_profile")
        image.thumbnail((_THUMB_EDGE, _THUMB_EDGE))
        image.save(path(THUMB), "JPEG", quality=82, icc_profile=profile)
    files = {}
    for size in (THUMB, PREVIEW, *([FULL] if full_size else [])):
        with path(size).open("rb") as file:
            files[size] = hashlib.file_digest(file, "sha256").hexdigest()
        # Visitors never load half a photo.
        path(size).replace(path(size, new=False))
    return {"width": width, "height": height, "files": files}


async def render(
    gallery_id: UUID,
    project_id: UUID | None,
    photo_ids: list[UUID],
    numbers: list[int] | None = None,
) -> None:
    """Add photos to the gallery, or make those with these numbers again."""
    async with SessionLocal() as db:
        gallery = await db.get(models.Gallery, gallery_id)
        user_id = gallery.user_id if gallery else None
    if user_id is None:
        _rendering.discard(gallery_id)
        return
    async with render_slots.slot(user_id):
        with photo_owner.photos_of(user_id):
            await _render_now(gallery_id, project_id, photo_ids, numbers)


async def _render_now(
    gallery_id: UUID,
    project_id: UUID | None,
    photo_ids: list[UUID],
    numbers: list[int] | None,
) -> None:
    from . import gallery_host  # which needs this module

    storage = PosixStorage.from_env()
    pool = ThreadPoolExecutor(RENDERED_AT_ONCE, thread_name_prefix="gallery")
    try:
        async with SessionLocal() as db:
            await _render(db, storage, pool, gallery_id, project_id, photo_ids, numbers)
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
        gallery_host.wake()


async def _render(
    db: AsyncSession,
    storage: PosixStorage,
    pool: ThreadPoolExecutor,
    gallery_id: UUID,
    project_id: UUID | None,
    photo_ids: list[UUID],
    numbers: list[int] | None,
) -> None:
    gallery = await db.get(models.Gallery, gallery_id)
    if gallery is None:
        return
    full_size = bool(gallery.full_size)
    if numbers is None:
        first = len(gallery.photos) + 1
        numbers = list(range(first, first + len(photo_ids)))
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
    frames = []
    for number, photo_id, asset_id in zip(numbers, photo_ids, sources):
        source = await home_files.bring(storage, assets[asset_id].storage_uri)
        if source is None or not source.is_file():
            raise RuntimeError(f"The file of {asset_id} is missing")
        edited_id, photo_edits, turn = export_jobs.edits_to_render(
            photo_id, asset_id, assets, edits
        )
        # A comment can arrive from the host after this copy has been replaced.
        # Keep only what maps a place back to the original, never the entire edits.
        quick = (photo_edits or {}).get("quick_fix") or {}
        frames.append(
            {
                "turn": turn,
                **{
                    k: quick[k]
                    for k in ("crop", "geometry", "distortion")
                    if quick.get(k)
                },
            }
        )
        copies.append(
            loop.run_in_executor(
                pool,
                photo_owner.for_thread(_render_photo),
                export_jobs.render_bytes(assets[asset_id], photo_edits),
                source,
                folder(storage, gallery_id) / str(number),
                full_size,
                photo_edits,
                turn,
                storage.edit_images(edited_id),
            )
        )
    try:
        for number, photo_id, copy, frame in zip(numbers, photo_ids, copies, frames):
            made = await copy
            gallery = await db.get(models.Gallery, gallery_id, populate_existing=True)
            if gallery is None:
                # Deleted in the meantime.
                break
            photos = list(gallery.photos)
            before = photos[number - 1] if number <= len(photos) else {}
            # A new version, so that the gallery host and browsers load it again.
            version = before.get("version", 1) + 1 if before else 1
            photos[number - 1 : number] = [
                {
                    **before,
                    "asset_id": str(photo_id),
                    "version": version,
                    "frames": {**before.get("frames", {}), str(version): frame},
                    **made,
                }
            ]
            gallery.photos = photos
            await db.commit()
    finally:
        for copy in copies:
            copy.cancel()
        await asyncio.gather(*copies, return_exceptions=True)
    if gallery is None:
        remove_files(storage, gallery_id)


def present_photos(gallery: models.Gallery) -> Select[tuple[UUID]]:
    """Asks for those that are neither in the trash nor deleted."""
    return select(models.Asset.id).where(
        models.Asset.id.in_([UUID(photo["asset_id"]) for photo in gallery.photos]),
        models.Asset.user_id == gallery.user_id,
    )


def shown_photos(
    gallery: models.Gallery, present: set[UUID]
) -> dict[int, dict[str, Any]]:
    return {
        number: photo
        for number, photo in enumerate(gallery.photos, start=1)
        if UUID(photo["asset_id"]) in present and not photo.get("removed")
    }


async def visible_photos(
    db: AsyncSession, gallery: models.Gallery
) -> dict[int, dict[str, Any]]:
    """The photos by number, without removed ones and those in the trash or deleted."""
    return shown_photos(gallery, set(await db.scalars(present_photos(gallery))))


def page_of(
    gallery: models.Gallery, photos: dict[int, dict[str, Any]]
) -> dict[str, Any]:
    """What visitors may know beside the photos, see `backend.share.publish.Page`."""
    return {
        "title": gallery.title,
        "sender": gallery.sender or "",
        "text": gallery.text or "",
        "cover": gallery.cover if gallery.cover in photos else next(iter(photos), None),
        "downloads": (
            None if not gallery.downloads else "full" if gallery.full_size else "web"
        ),
        "selection": bool(gallery.selection),
        "selection_limit": gallery.selection_limit,
        "stars": bool(gallery.stars),
        "comments_allowed": bool(gallery.comments_allowed),
    }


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
                for size in (PREVIEW, THUMB, FULL):
                    file(storage, gallery_id, number, size).unlink(missing_ok=True)
