from __future__ import annotations

import asyncio
import logging
import math
import re
import shutil
import zipfile
from concurrent.futures import ThreadPoolExecutor
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path, PurePosixPath
from typing import Any
from uuid import UUID

import arciva_imaging
from PIL import Image, ImageDraw, ImageFont, ImageOps
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, photo_owner, schemas
from ..db import SessionLocal
from ..decoding.raw import RawDecoder
from ..deps import get_settings
from ..originals import OriginalLost, OriginalsUnavailable
from ..decoding.pool import DecodingError
from ..resources import RENDERED_AT_ONCE
from ..sql import one_of
from ..storage import PosixStorage
from .export_metadata import (
    ExportedFile,
    ExportFailed,
    text_bytes,
    write_metadata,
)
from .photo_dates import corrected_date
from . import (
    camera_profiles,
    creation_film,
    creation_pages,
    home_files,
    lookup_tables,
    makings,
    modern_photos,
    print_pages,
    render_slots,
    renderings,
    sounds,
    videos,
    watermark,
)
from .raw_reader import RawReaderService
from .renderings import ExportCancelled, Photo, Renderer
from .storage_space import RESERVED_BYTES
from .turning import turn_edits

logger = logging.getLogger("arciva.exports")

SHARPENING = {
    schemas.ExportSharpening.NONE: 0.0,
    schemas.ExportSharpening.LOW: 0.35,
    schemas.ExportSharpening.STANDARD: 0.7,
    schemas.ExportSharpening.HIGH: 1.1,
}
#: Noted in the export itself, until it is finished.
_SECOND_TRY = "The server ended during this export. It has begun again."
# Kept free in files of a limited size, because metadata is added after the encoding.
METADATA_BYTES = 16 * 1024

# With less, a photo may have failed because the disk is full.
_SPARE_BYTES = 64 * 1024 * 1024

#: Percent of the progress of a film.
_PHOTOS_OF_A_FILM = 25


def _unreadable(exc: Exception, folder: Path) -> bool:
    """Whether only this photo is at fault, so that the others can be exported."""
    if "largest file size" in str(exc):
        return False
    if shutil.disk_usage(folder).free < _SPARE_BYTES:
        raise ExportFailed("The disk of the server is full.") from exc
    return True


def _slugify(value: str) -> str:
    normalized = re.sub(r"[^a-zA-Z0-9]+", "-", value).strip("-").lower()
    return normalized or "export"


def file_stem(name: str) -> str:
    """The name of a photo without its ending, usable on every system."""
    stem = re.sub(r'[\x00-\x1f\x7f<>:"/\\|?*]+', "-", PurePosixPath(name).stem)
    # File systems allow 255 bytes, including ending and number.
    stem = stem.encode()[:200].decode(errors="ignore")
    return stem.strip(" .") or "photo"


def _file_name(
    pattern: str | None, asset: models.Asset, number: int, project: str
) -> str:
    """The name of an exported file without its ending."""
    name = file_stem(asset.original_filename or asset.id.hex)
    if not pattern:
        return name
    parts = {
        "name": name,
        "number": f"{number:03}",
        "date": f"{asset.taken_at:%Y-%m-%d}" if asset.taken_at else "undated",
        "time": f"{asset.taken_at:%H%M%S}" if asset.taken_at else "",
        "project": project,
        "camera": asset.camera or "",
    }
    # In one step, so that braces in a title or a name are not taken for parts.
    filled = re.sub(r"\{(\w+)\}", lambda found: parts[found[1]], pattern)
    # A point in the pattern is no ending.
    return file_stem(f"{filled}.x") if filled.strip(" .") else name


def _output_extension(fmt: schemas.ExportOutputFormat) -> str:
    if fmt == schemas.ExportOutputFormat.PNG:
        return ".png"
    if fmt == schemas.ExportOutputFormat.TIFF:
        return ".tiff"
    if fmt == schemas.ExportOutputFormat.AVIF:
        return ".avif"
    return ".jpg"


def _contact_sheet_extension(fmt: schemas.ExportContactSheetFormat) -> str:
    if fmt == schemas.ExportContactSheetFormat.TIFF:
        return ".tiff"
    if fmt == schemas.ExportContactSheetFormat.PDF:
        return ".pdf"
    return ".jpg"


def _generate_file_name(base: str, ext: str, used: set[str]) -> str:
    candidate = f"{base}{ext}"
    counter = 1
    # Windows and macOS do not tell upper from lower case.
    while candidate.casefold() in used:
        candidate = f"{base}-{counter}{ext}"
        counter += 1
    used.add(candidate.casefold())
    return candidate


def _adjustments_json(
    edits: dict[str, Any] | None, tables: Path | None = None
) -> str | None:
    """Saved Quick Fix edits in the form the renderer expects."""
    quick_fix = (edits or {}).get("quick_fix")
    if not quick_fix:
        return None
    adjustments = schemas.QuickFixAdjustments.model_validate(quick_fix)
    changes = lookup_tables.for_renderer(PosixStorage.from_env(), adjustments, tables)
    return None if changes == "{}" else changes


def _names_place(metadata: dict[str, Any] | None) -> bool:
    """Whether a file may say where it was made. Without metadata, nobody knows."""
    return not metadata or any(
        word in key.lower() for key in metadata for word in ("gps", "location")
    )


def _is_lossless_format(path: Path, fmt: schemas.ExportOutputFormat) -> bool:
    """Whether the file already is a PNG or TIFF as requested."""
    signatures = {
        schemas.ExportOutputFormat.PNG: (b"\x89PNG",),
        schemas.ExportOutputFormat.TIFF: (b"II*\0", b"MM\0*"),
    }
    with path.open("rb") as file:
        return file.read(4) in signatures.get(fmt, ())


def _is_untouched(
    settings: schemas.ExportJobSettings, edits: dict[str, Any] | None
) -> bool:
    """Nothing is done to the pixels after the development."""
    return (
        _adjustments_json(edits) is None
        and settings.size_mode == schemas.ExportSizeMode.ORIGINAL
        and not SHARPENING[settings.sharpening]
        and not settings.watermark
    )


def _needs_work(photo: Photo) -> bool:
    """Whether it takes longer than sending it to another computer and back."""
    if videos.supports(photo.source):
        return False
    return (
        RawReaderService().supports(photo.source)
        or modern_photos.supports(photo.source)
        or bool(photo.turn)
        or not _is_untouched(photo.settings, photo.edits)
    )


def render_image(
    source_path: Path,
    dest_path: Path,
    settings: schemas.ExportJobSettings,
    edits: dict[str, Any] | None = None,
    turn: int = 0,
    images: Path | None = None,
    metadata_bytes: int = METADATA_BYTES,
    tables: Path | None = None,
) -> bool:
    """Returns whether the original was copied instead of rendered.

    A helper has the lookup tables of the edits in a folder of its own.
    """
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    if videos.supports(source_path):
        shutil.copyfile(source_path, dest_path)
        return True
    adjustments = _adjustments_json(edits, tables)
    sharpen = SHARPENING[settings.sharpening]
    untouched = _is_untouched(settings, edits)
    source: str | bytes = str(source_path)
    if RawReaderService().supports(source_path):
        # More than 8 bits are only of use if nothing is changed afterwards, or for
        # negatives, which only use a small part of the range.
        deep = (
            untouched
            and settings.output_format
            in {schemas.ExportOutputFormat.PNG, schemas.ExportOutputFormat.TIFF}
        ) or camera_profiles.is_film(edits)
        source = RawDecoder().develop(source_path, deep, camera_profiles.chosen(edits))
    elif modern_photos.supports(source_path):
        source = modern_photos.to_tiff(source_path)
    elif (
        untouched
        and not turn
        and _is_lossless_format(source_path, settings.output_format)
    ):
        # Nothing to change: a copy keeps the full bit depth.
        shutil.copyfile(source_path, dest_path)
        return True
    avif = settings.output_format == schemas.ExportOutputFormat.AVIF
    # The native module does not write AVIF.
    rendered = dest_path.with_name(f"{dest_path.name}.tiff") if avif else dest_path
    arciva_imaging.export_photo(
        source,
        str(rendered),
        "TIFF" if avif else settings.output_format.value,
        settings.jpeg_quality or 90,
        # An unadjusted TIFF could have 16 bits, which Pillow cannot read.
        adjustments or ("{}" if avif else None),
        (
            settings.long_edge
            if settings.size_mode == schemas.ExportSizeMode.RESIZE
            else None
        ),
        turn,
        images,
        sharpen,
        watermark.draw(settings.watermark) if settings.watermark else None,
        (
            max(settings.max_file_kb * 1024 - metadata_bytes, 1024)
            if settings.max_file_kb
            else None
        ),
    )
    if avif:
        try:
            modern_photos.write_avif(rendered, dest_path, settings.jpeg_quality or 90)
        finally:
            rendered.unlink(missing_ok=True)
    return False


def edits_to_render(
    photo_id: UUID,
    asset_id: UUID,
    asset_map: dict[UUID, models.Asset],
    edits: dict[UUID, dict[str, Any]],
) -> tuple[UUID, dict[str, Any] | None, int]:
    """The photo whose edits count, these edits, and how far the photo is turned.

    A RAW photo may be rendered from its paired JPEG, but the way the selected photo is
    turned counts.
    """
    turn = asset_map[photo_id].turn or 0
    edited_id = photo_id if edits.get(photo_id) else asset_id
    turned = turn_edits(edits.get(edited_id), turn - (asset_map[edited_id].turn or 0))
    return edited_id, turned, turn


def _for_pages(
    settings: schemas.ExportJobSettings, long_edge: int
) -> schemas.ExportJobSettings:
    """The photos are only needed for the pages, in the size they have there."""
    return settings.model_copy(
        update={
            "output_format": schemas.ExportOutputFormat.JPEG,
            "size_mode": schemas.ExportSizeMode.RESIZE,
            "long_edge": long_edge,
            "jpeg_quality": 95,
            "max_file_kb": None,
            "contact_sheet_enabled": False,
        }
    )


async def load_edits(
    db: AsyncSession, job: models.ExportJob, asset_ids: set[UUID]
) -> dict[UUID, dict[str, Any]]:
    if not job.settings.get("include_edits", True):
        return {}
    return await load_edits_of(db, job.user_id, asset_ids, job.project_id)


async def load_edits_of(
    db: AsyncSession, user_id: UUID, asset_ids: set[UUID], project_id: UUID | None
) -> dict[UUID, dict[str, Any]]:
    query = (
        select(models.ProjectAsset.asset_id, models.MetadataState.edits)
        .join(
            models.MetadataState,
            models.MetadataState.link_id == models.ProjectAsset.id,
        )
        .where(
            models.ProjectAsset.user_id == user_id,
            one_of(models.ProjectAsset.asset_id, asset_ids),
        )
        # Of several projects, the one the photo was added to last counts.
        .order_by(models.ProjectAsset.added_at)
    )
    if project_id:
        query = query.where(models.ProjectAsset.project_id == project_id)
    latest = {asset_id: edits for asset_id, edits in await db.execute(query)}
    return {asset_id: edits for asset_id, edits in latest.items() if edits}


def _build_contact_sheet(
    image_paths: list[Path],
    dest_path: Path,
    fmt: schemas.ExportContactSheetFormat,
) -> None:
    if not image_paths:
        return
    thumb_size = 320
    columns = min(5, max(1, len(image_paths)))
    rows = math.ceil(len(image_paths) / columns)
    tile_height = thumb_size + 48
    sheet_width = columns * (thumb_size + 20) + 20
    sheet_height = rows * tile_height + 40
    sheet = Image.new("RGB", (sheet_width, sheet_height), color="#F8F5F0")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()

    for index, path in enumerate(image_paths):
        col = index % columns
        row = index // columns
        x = 20 + col * (thumb_size + 20)
        y = 20 + row * tile_height
        try:
            with Image.open(path) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((thumb_size, thumb_size))
                paste_x = x + (thumb_size - im.width) // 2
                paste_y = y
                sheet.paste(im, (paste_x, paste_y))
        except Exception as exc:  # pragma: no cover - best effort
            logger.warning("contact sheet: failed to load %s (%s)", path, exc)
        filename = path.name
        draw.text((x, y + thumb_size + 8), filename[:64], fill="#1F1E1B", font=font)

    dest_path.parent.mkdir(parents=True, exist_ok=True)
    if fmt == schemas.ExportContactSheetFormat.PDF:
        sheet_rgb = sheet.convert("RGB")
        sheet_rgb.save(dest_path, format="PDF")
    else:
        sheet.save(dest_path, format=fmt.value)


async def load_assets_for_job(
    db: AsyncSession,
    job: models.ExportJob,
    settings: schemas.ExportJobSettings,
) -> tuple[dict[UUID, models.Asset], list[UUID]]:
    photo_ids = [UUID(value) for value in job.photo_ids]
    wanted_ids: set[UUID] = set(photo_ids)
    raw_to_jpeg: dict[UUID, UUID] = {}
    if settings.raw_handling == schemas.ExportRawStrategy.DEVELOPED and photo_ids:
        pairs = select(models.ProjectAssetPair).where(
            one_of(models.ProjectAssetPair.raw_asset_id, photo_ids)
        )
        if job.project_id:
            pairs = pairs.where(models.ProjectAssetPair.project_id == job.project_id)
        for pair in await db.scalars(pairs):
            raw_to_jpeg[pair.raw_asset_id] = pair.jpeg_asset_id
            wanted_ids.add(pair.jpeg_asset_id)

    query = select(models.Asset).where(
        one_of(models.Asset.id, wanted_ids), models.Asset.user_id == job.user_id
    )
    if job.project_id:
        query = query.join(
            models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id
        ).where(
            models.ProjectAsset.project_id == job.project_id,
            models.ProjectAsset.user_id == job.user_id,
        )
    asset_map = {asset.id: asset for asset in await db.scalars(query)}

    missing = [photo_id for photo_id in photo_ids if photo_id not in asset_map]
    if missing:
        raise RuntimeError(f"Missing assets for export job {job.id}: {missing}")
    # The JPEG of a pair may have been deleted.
    raw_to_jpeg = {raw: jpeg for raw, jpeg in raw_to_jpeg.items() if jpeg in asset_map}

    resolved_ids = [raw_to_jpeg.get(photo_id, photo_id) for photo_id in photo_ids]
    return asset_map, resolved_ids


async def process_export_job(job_id: UUID) -> None:
    async with SessionLocal() as db:
        job = await db.get(models.ExportJob, job_id)
        user_id = job.user_id if job else None
    if user_id is None:
        logger.warning("process_export_job: job=%s not found", job_id)
        return
    async with render_slots.slot(user_id):
        with photo_owner.photos_of(user_id):
            await _process(job_id)


async def _process(job_id: UUID) -> None:
    settings_obj = get_settings()
    storage = PosixStorage.from_env()
    async with SessionLocal() as db:
        job = await db.get(models.ExportJob, job_id)
        if not job:
            logger.warning("process_export_job: job=%s not found", job_id)
            return
        if job.status not in {
            models.ExportJobStatus.QUEUED,
            models.ExportJobStatus.RUNNING,
        }:
            logger.info(
                "process_export_job: job=%s already processed status=%s",
                job_id,
                job.status,
            )
            return

        try:
            title = "library"
            if job.project_id:
                project = await db.get(models.Project, job.project_id)
                if not project or project.user_id != job.user_id:
                    raise RuntimeError("Project not found for export job")
                title = project.title or "project"
            settings = schemas.ExportJobSettings(**job.settings)
            edges: dict[UUID, int] = {}
            photo_share = 90
            if settings.print_pages:
                settings = _for_pages(
                    settings, print_pages.long_edge(settings.print_pages)
                )
            elif settings.creation:
                document = settings.creation.document
                if settings.creation.format == "MP4":
                    edges = creation_pages.long_edges(
                        document, creation_film.scale_of(document.size)
                    )
                    photo_share = _PHOTOS_OF_A_FILM
                else:
                    edges = creation_pages.long_edges(document)
                settings = _for_pages(settings, max(edges.values()))
            asset_map, resolved_ids = await load_assets_for_job(db, job, settings)
            edits = await load_edits(db, job, set(asset_map))
            photo_ids = [UUID(value) for value in job.photo_ids]
        except Exception as exc:
            job.status = models.ExportJobStatus.FAILED
            job.error_message = str(exc)
            job.finished_at = datetime.now(timezone.utc)
            await db.commit()
            logger.exception("process_export_job: failed to initialise job=%s", job_id)
            return

        started = await db.execute(
            update(models.ExportJob)
            .where(
                models.ExportJob.id == job.id,
                models.ExportJob.status != models.ExportJobStatus.CANCELLED,
            )
            .values(status=models.ExportJobStatus.RUNNING)
        )
        if not started.rowcount:
            job.finished_at = datetime.now(timezone.utc)
            await db.commit()
            return
        job.started_at = datetime.now(timezone.utc)
        if job.error_message != _SECOND_TRY:
            job.error_message = None
        job.total_photos = len(resolved_ids)
        await db.commit()

        job_dir = Path(settings_obj.fs_exports_dir) / job.id.hex
        files_dir = job_dir / "files"
        shutil.rmtree(job_dir, ignore_errors=True)
        files_dir.mkdir(parents=True, exist_ok=True)

        # Videos in a film. They are read where they are, and not copied.
        clips: dict[UUID, Path] = {}
        exported: list[ExportedFile] = []
        exported_ids: list[UUID] = []
        skipped: list[str] = []
        used_names: set[str] = set()
        total = len(resolved_ids)
        pool = ThreadPoolExecutor(RENDERED_AT_ONCE, thread_name_prefix="export")

        def render_here(photo: Photo, target: Path) -> asyncio.Future[bool]:
            return asyncio.get_running_loop().run_in_executor(
                pool,
                photo_owner.for_thread(_render_if_room),
                render_bytes(asset_map[photo.asset_id], photo.edits),
                photo.source,
                target,
                *photo[2:],
            )

        renderer = Renderer(job.id, render_here, RENDERED_AT_ONCE)

        try:
            waiting = []
            # Chosen once for the whole export. It goes on if they disappear.
            is_shared = await Renderer.has_helpers(db)
            # Originals may have to come from home, and need no connection meanwhile.
            await db.commit()
            await asyncio.to_thread(
                home_files.ask_for,
                storage,
                [a.storage_uri for i in resolved_ids if (a := asset_map.get(i))],
            )
            for number, (photo_id, asset_id) in enumerate(
                zip(photo_ids, resolved_ids), start=settings.first_number
            ):
                asset = asset_map.get(asset_id)
                source_path = await _source_of(asset, storage) if asset else None
                if not asset or not source_path:
                    logger.warning(
                        "process_export_job: job=%s asset=%s has no file",
                        job.id,
                        asset_id,
                    )
                    skipped.append(_name_of(asset or asset_map.get(photo_id)))
                    continue

                is_video = videos.supports(source_path)
                if is_video and settings.creation:
                    clips[photo_id] = source_path
                    continue
                dest_path = files_dir / _generate_file_name(
                    _file_name(settings.name_pattern, asset, number, title),
                    (
                        source_path.suffix
                        if is_video
                        else _output_extension(settings.output_format)
                    ),
                    used_names,
                )
                edited_id, photo_edits, turn = edits_to_render(
                    photo_id, asset_id, asset_map, edits
                )
                photo = Photo(
                    asset_id,
                    source_path,
                    # Photos in small places of a page need not be large.
                    settings.model_copy(
                        update={"long_edge": edges.get(photo_id, settings.long_edge)}
                    ),
                    photo_edits,
                    turn,
                    storage.edit_images(edited_id),
                    METADATA_BYTES + text_bytes(asset.texts, asset.film),
                )
                if is_shared and _needs_work(photo):
                    rendering = renderer.add(db, number, photo, dest_path)
                else:
                    rendering = render_here(photo, dest_path)
                waiting.append((photo_id, asset, source_path, dest_path, rendering))
            if is_shared:
                await db.commit()
                renderer.start()

            for index, (
                photo_id,
                asset,
                source_path,
                dest_path,
                rendering,
            ) in enumerate(waiting, start=1 + len(skipped)):
                try:
                    copied = await rendering
                except ExportFailed:
                    raise
                except (OSError, ValueError, RuntimeError) as exc:
                    name = _name_of(asset)
                    # Without their drive, all photos are gone, and none is damaged.
                    await asyncio.to_thread(storage.location.check_now)
                    if not _unreadable(exc, files_dir):
                        raise ExportFailed(f"Could not export {name}: {exc}") from exc
                    logger.warning(
                        "process_export_job: job=%s asset=%s left out",
                        job.id,
                        asset.id,
                        exc_info=exc,
                    )
                    skipped.append(name)
                    dest_path.unlink(missing_ok=True)
                    await _count(db, job, index, total, photo_share)
                    continue
                is_video = videos.supports(source_path)
                exported.append(
                    ExportedFile(
                        source_path,
                        dest_path,
                        copied,
                        None if is_video else corrected_date(asset),
                        asset.texts,
                        asset.place,
                        not is_video or _names_place(asset.metadata_json),
                        None if is_video else asset.film,
                    )
                )
                exported_ids.append(photo_id)
                await _count(db, job, index, total, photo_share)

            job.skipped = skipped
            # Otherwise the database stays locked while the files are finished.
            await db.commit()
            if not exported and not clips:
                raise ExportFailed(_nothing_left(skipped))
            if skipped and settings.creation:
                # A page with a hole in it is of no use, unlike an archive.
                raise ExportFailed(_missing_on_a_page(skipped))

            if not settings.print_pages and not settings.creation:
                await asyncio.to_thread(
                    write_metadata, exported, settings.include_location
                )
            await _check_cancelled(db, job)

            if settings.contact_sheet_enabled:
                sheet_ext = _contact_sheet_extension(settings.contact_sheet_format)
                sheet_name = _generate_file_name("contact-sheet", sheet_ext, used_names)
                sheet_path = files_dir / sheet_name
                await asyncio.to_thread(
                    _build_contact_sheet,
                    [f.path for f in exported if not videos.supports(f.path)],
                    sheet_path,
                    settings.contact_sheet_format,
                )

            await _check_cancelled(db, job)
            if settings.print_pages:
                artifact_name = f"{_slugify(title)}-print.pdf"
                artifact_path = job_dir / artifact_name
                captions = [
                    print_pages.caption_of(asset_map[photo_id], settings.print_pages)
                    for photo_id in exported_ids
                ]
                await asyncio.to_thread(
                    print_pages.write_pdf,
                    [(file.path, text) for file, text in zip(exported, captions)],
                    artifact_path,
                    settings.print_pages,
                )
            elif settings.creation:
                rendered = {id_: file.path for id_, file in zip(exported_ids, exported)}
                artifact_path = await _write_creation(
                    db, job, settings.creation, rendered, clips, job_dir
                )
                artifact_name = artifact_path.name
            elif len(exported) == 1 and not settings.contact_sheet_enabled:
                # A phone can use the image right away, but not an archive.
                artifact_name = exported[0].path.name
                artifact_path = job_dir / artifact_name
                exported[0].path.replace(artifact_path)
            else:
                slug = _slugify(title)
                artifact_name = f"{slug}-{job.id.hex[:8]}.zip"
                artifact_path = job_dir / artifact_name
                await asyncio.to_thread(_make_zip_archive, files_dir, artifact_path)
            shutil.rmtree(files_dir, ignore_errors=True)

            # In one step, so that a cancellation is never overwritten.
            finished = await db.execute(
                update(models.ExportJob)
                .where(
                    models.ExportJob.id == job.id,
                    models.ExportJob.status == models.ExportJobStatus.RUNNING,
                )
                .values(status=models.ExportJobStatus.COMPLETED)
            )
            if not finished.rowcount:
                raise ExportCancelled
            try:
                job.artifact_path = storage.storage_key_for(artifact_path)
            except ValueError:
                job.artifact_path = str(artifact_path)
            job.artifact_filename = artifact_name
            job.home_state = "waiting" if settings.to_home else None
            job.artifact_size = (
                artifact_path.stat().st_size if artifact_path.exists() else None
            )
            job.exported_files = len(exported)
            job.error_message = None
            job.progress = 100
            job.finished_at = datetime.now(timezone.utc)
            job.expires_at = job.finished_at + timedelta(
                hours=settings_obj.export_retention_hours
            )
            await db.commit()
            logger.info("process_export_job: completed job=%s", job.id)
        except ExportCancelled:
            logger.info("process_export_job: cancelled job=%s", job.id)
            job.finished_at = datetime.now(timezone.utc)
            await db.commit()
            await _stop(pool)
            shutil.rmtree(job_dir, ignore_errors=True)
        except Exception as exc:  # pragma: no cover - best effort
            logger.exception("process_export_job: failed job=%s", job.id)
            job.status = models.ExportJobStatus.FAILED
            job.error_message = (
                str(exc)
                if isinstance(exc, (ExportFailed, OriginalsUnavailable))
                else "The server could not finish the export. Please try again."
            )
            job.finished_at = datetime.now(timezone.utc)
            job.progress = min(job.progress, 95)
            await db.commit()
            await _stop(pool)
            shutil.rmtree(job_dir, ignore_errors=True)
        finally:
            await renderer.end()
            await _stop(pool)


def render_bytes(asset: models.Asset, edits: dict[str, Any] | None) -> int:
    return render_slots.photo_bytes(
        (asset.width or 0) * (asset.height or 0),
        adjusted=bool(edits),
        raw=asset.format == "RAW",
    )


def _render_if_room(size: int, source: Path, target: Path, *args: Any) -> bool:
    with render_slots.one_photo.reserve(size):
        check_room(target.parent)
        return render_image(source, target, *args)


def check_room(folder: Path) -> None:
    """Uploads leave this space free, and exports must not use it up either."""
    if shutil.disk_usage(folder).free < RESERVED_BYTES:
        raise ExportFailed("The disk of the server is full.")


async def _source_of(asset: models.Asset, storage: PosixStorage) -> Path | None:
    """The original on the disk, if it is still there. Raises OriginalsUnavailable."""
    if not asset.storage_uri:
        return None
    try:
        path = await home_files.bring(storage, asset.storage_uri)
    except (ValueError, OriginalLost):
        return None
    return path if path and path.exists() else None


def _name_of(asset: models.Asset | None) -> str:
    return (asset and asset.original_filename) or "a photo without a name"


def _nothing_left(skipped: list[str]) -> str:
    if len(skipped) == 1:
        return f"{skipped[0]} could not be read. The file may be damaged or missing."
    return "None of the photos could be read. The files may be damaged or missing."


def _missing_on_a_page(skipped: list[str]) -> str:
    names = ", ".join(dict.fromkeys(skipped))
    return f"Could not be read: {names}. Replace or remove it, then export again."


async def _count(
    db: AsyncSession, job: models.ExportJob, finished: int, total: int, share: int
) -> None:
    job.exported_files = finished
    job.progress = min(share, int((finished / max(total, 1)) * share))
    await db.commit()
    await _check_cancelled(db, job)


async def _music_of(
    db: AsyncSession, document: schemas.CreationDocument, user_id: UUID
) -> Path | None:
    if not document.film or not document.film.music:
        return None
    sound = await sounds.find(db, document.film.music.sound_id, user_id)
    path = sound and sounds.path_of(PosixStorage.from_env(), sound)
    if not path or not path.exists():
        raise ExportFailed("The music of the film is no longer there.")
    return path


async def _write_creation(
    db: AsyncSession,
    job: models.ExportJob,
    creation: schemas.CreationExport,
    photos: dict[UUID, Path],
    clips: dict[UUID, Path],
    job_dir: Path,
) -> Path:
    """One file, or an archive with an image for each page."""
    folder = job_dir / "pages"
    folder.mkdir()
    stem = file_stem(f"{creation.title}.x")
    is_film = creation.format == "MP4"
    music = await _music_of(db, creation.document, job.user_id) if is_film else None
    # Helpers get only the photos, and would make a film without sound.
    if is_film and not clips and not music:
        artifact = job_dir / f"{stem}.mp4"
        document = {"document": creation.document.model_dump(mode="json")}
        files = {str(id_): path for id_, path in photos.items()}
        if await makings.make_there(
            makings.FILM, document, files, artifact, lambda: _check_cancelled(db, job)
        ):
            return artifact
    if is_film:
        files = creation_film.write_film(
            creation.document, photos, folder, stem, clips, music
        )
    else:
        files = creation_pages.write_files(creation, photos, folder, stem)
    written: Path | None = None
    pages = 0
    try:
        while step := await asyncio.to_thread(next, files, None):
            if is_film:
                written, pages, share = step
                # Most of the time goes into the film, and not into its photos.
                job.progress = round(
                    _PHOTOS_OF_A_FILM + (99 - _PHOTOS_OF_A_FILM) * share
                )
                await db.commit()
            else:
                written = step
            await _check_cancelled(db, job)
    except DecodingError as exc:
        raise ExportFailed(
            f"A video or the music on page {pages + 1} could not be read: {exc}"
        ) from exc
    finally:
        # It still runs if the server ends meanwhile. The export then begins again.
        with suppress(ValueError):
            # Ends the process that reads a video.
            await asyncio.to_thread(files.close)
    if written is None:
        raise RuntimeError("The draft has no pages")
    if creation.format in ("PDF", "MP4") or len(creation.document.pages) == 1:
        artifact = job_dir / written.name
        written.replace(artifact)
    else:
        artifact = job_dir / f"{stem}.zip"
        await asyncio.to_thread(_make_zip_archive, folder, artifact)
    shutil.rmtree(folder, ignore_errors=True)
    return artifact


async def _check_cancelled(db: AsyncSession, job: models.ExportJob) -> None:
    await db.refresh(job, ["status"])
    # What follows takes a while and needs no connection to the database.
    await db.commit()
    if job.status == models.ExportJobStatus.CANCELLED:
        raise ExportCancelled


async def _stop(pool: ThreadPoolExecutor) -> None:
    """Skips photos that have not been begun and waits for the others."""
    await asyncio.to_thread(pool.shutdown, cancel_futures=True)


def _make_zip_archive(source_dir: Path, archive_path: Path) -> None:
    archive_path.parent.mkdir(parents=True, exist_ok=True)
    # The files are compressed images already; deflating them again only costs time.
    with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_STORED) as zf:
        for path in source_dir.rglob("*"):
            if path.is_file():
                zf.write(path, path.relative_to(source_dir))


async def continue_unfinished() -> None:
    """Begins exports again that ended together with the server, but only once.

    An export that needs more memory than there is would otherwise end the server at
    each start.
    """
    await renderings.forget_all()
    await makings.forget_all()
    job, status = models.ExportJob, models.ExportJobStatus
    async with SessionLocal() as db:
        left = await db.scalars(
            select(job)
            .where(job.status.in_((status.QUEUED, status.RUNNING)))
            .order_by(job.created_at)
        )
        again = []
        for one in left:
            if one.error_message == _SECOND_TRY:
                one.status = status.FAILED
                one.error_message = "The server ended twice during this export."
                one.finished_at = datetime.now(timezone.utc)
            else:
                if one.status == status.RUNNING:
                    one.error_message = _SECOND_TRY
                again.append(one.id)
        await db.commit()
    if again:
        logger.info("continue_unfinished: exports=%s", len(again))
    for job_id in again:
        # One after the other, so that the server can also do something else.
        await process_export_job(job_id)


async def cleanup_export_jobs() -> None:
    settings = get_settings()
    storage = PosixStorage.from_env()
    cutoff = datetime.now(timezone.utc) - timedelta(
        hours=settings.export_retention_hours
    )
    async with SessionLocal() as db:
        rows = (
            (
                await db.execute(
                    select(models.ExportJob).where(
                        models.ExportJob.finished_at.is_not(None),
                        models.ExportJob.finished_at < cutoff,
                        models.ExportJob.artifact_path.is_not(None),
                    )
                )
            )
            .scalars()
            .all()
        )

        removed: list[UUID] = []
        for job in rows:
            path: Path | None = None
            if job.artifact_path:
                try:
                    path = storage.path_from_key(job.artifact_path)
                except ValueError:
                    path = None
                    logger.warning(
                        "cleanup_export_jobs: invalid artifact path job=%s",
                        job.id,
                    )
            if path and path.exists():
                try:
                    if path.is_file():
                        path.unlink(missing_ok=True)
                    else:
                        shutil.rmtree(path, ignore_errors=True)
                    parent = path.parent
                    if parent.name == job.id.hex:
                        shutil.rmtree(parent, ignore_errors=True)
                except Exception as exc:  # pragma: no cover - best effort
                    logger.warning(
                        "cleanup_export_jobs: failed to remove %s (%s)",
                        path,
                        exc,
                    )
            job.artifact_path = None
            job.artifact_filename = None
            job.artifact_size = None
            job.expires_at = datetime.now(timezone.utc)
            removed.append(job.id)
        if removed:
            await db.commit()
            logger.info("cleanup_export_jobs: removed %d expired jobs", len(removed))
