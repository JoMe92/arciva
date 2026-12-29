from __future__ import annotations

from contextlib import contextmanager
from functools import partial, wraps
import asyncio
import logging
import os
import time
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable, Iterator, List, Optional, Sequence, Tuple
from uuid import UUID

import arciva_imaging
from arq import cron
from arq.connections import RedisSettings
from sqlalchemy import Row, bindparam, func, or_, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import load_only

from backend.app import models, photo_owner
from backend.app.deps import get_settings
from backend.app.db import SessionLocal
from backend.app.decoding import pool as decoding_pool
from backend.app.imaging import (
    CAPTURE_DATE_TAGS,
    capture_date,
    read_exif,
    sha256_file,
)
from backend.app.logging_utils import setup_logging
from backend.app.originals import (
    LocationState,
    OriginalAtHome,
    OriginalLost,
    OriginalsUnavailable,
)
from backend.app.storage import PosixStorage
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import (
    accounts,
    annotations,
    backups,
    broken_photos,
    creations,
    edit_images,
    edit_models,
    fresh_originals,
    galleries,
    helpers,
    home_files,
    jobs,
    leases,
    lookup_tables,
    lost_previews,
    model_sessions,
    modern_photos,
    original_places,
    photo_kinds,
    photo_merges,
    placeholders,
    shared_work,
    similar,
    project_backup,
    render_slots,
    security_events,
    statistics,
    videos,
    upright,
    waking,
    word_preparation,
)
from backend.app.resources import RENDERED_AT_ONCE
from backend.app.services.app_settings import get_app_setting, set_app_setting
from backend.app.services.given_up import may_be_tried, note_given_up
from backend.app.services.moving.arrival import bring_over
from backend.app.services.moving.catalogs import delete_old_moves
from backend.app.services.photo_analysis import analyze_forever, queue_imported
from backend.app.services import photo_scan, photo_source
from backend.app.services.photo_vectors import store_forever
from backend.app.services.photo_index import (
    build_index,
    index_photo,
    keep_description,
    search_form,
)
from backend.app.services.photo_readings import merge_metadata as _merge_metadata
from backend.app.services.raw_development import DEVELOPED_QUALITY, develop_forever
from backend.app.services.raw_reader import RawReadResult, RawReaderService
from backend.app.services.dedup import adopt_duplicate_asset, find_content_key
from backend.app.services.derivatives import (
    DERIVATIVE_SIZES,
    BACKFILLED_VARIANTS,
    RAW_PREVIEW_VARIANT,
    THUMB_VARIANT,
    create_missing_derivatives,
    find_file,
    remove_camera_images,
    store_derivative,
)
from backend.app.services.metadata_states import changed_states
from backend.app.services.pairing import match_all_projects, match_pixels, pair_photos
from backend.app.services.known_files import remember_files
from backend.app.services.trash import delete_expired, tidy_unfinished_uploads
from backend.app.utils.assets import detect_asset_format


def _instrument(ctx: dict[str, Any]) -> None:
    if not os.environ.get("OTEL_EXPORTER_OTLP_ENDPOINT"):
        return
    try:
        from opentelemetry import trace
        from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import (
            OTLPSpanExporter,
        )
        from opentelemetry.instrumentation.logging import LoggingInstrumentor
        from opentelemetry.instrumentation.sqlalchemy import SQLAlchemyInstrumentor
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor
    except ModuleNotFoundError:
        logger.warning("OpenTelemetry is unavailable, tracing is disabled")
        return

    # A local worker shares the API process and its provider.
    if not isinstance(trace.get_tracer_provider(), TracerProvider):
        resource = Resource.create(attributes={"service.name": "arciva-worker"})
        provider = TracerProvider(resource=resource)
        provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
        trace.set_tracer_provider(provider)
        LoggingInstrumentor().instrument(set_logging_format=True)
        SQLAlchemyInstrumentor().instrument()
    ctx["tracer"] = trace.get_tracer(__name__)


def trace_job(func):
    @wraps(func)
    async def wrapper(ctx, *args, **kwargs):
        tracer = ctx.get("tracer")
        if tracer is None:
            return await func(ctx, *args, **kwargs)
        asset_id = kwargs.get("asset_id")
        if asset_id is None and args:
            asset_id = args[0]

        with tracer.start_as_current_span(
            func.__name__, attributes={"asset.id": str(asset_id)}
        ):
            return await func(ctx, *args, **kwargs)

    return wrapper


SETTINGS = get_settings()
setup_logging(SETTINGS.logs_dir)

logger = logging.getLogger("arciva.worker.ingest")
logger.info("worker process started")

PREVIEW_BACKFILL_BATCH = 25
#: How long older photos wait during an import.
IMPORT_PAUSE_SECONDS = 60
INDEX_BATCH = 500
DATES_BATCH = 200
#: Dates per write and the pause for other jobs between writes. SQLite checks
#: every 0.1 s whether it is its turn.
DATES_STEP = 50
TURN_OF_OTHERS_SECONDS = 0.15
WATCH_SECONDS = 15
#: After the time limit of a job, until its photo counts as lost.
LOST_MARGIN = timedelta(minutes=5)
LOST_SECONDS = 20 * 60
STATISTICS_SECONDS = 60 * 60
GROUPING_SECONDS = 10 * 60
#: Photos of an import after which the database looks again at how large it is.
STATISTICS_EVERY = 1000

RAW_READER = RawReaderService()


async def _sha256_async(path: Path) -> str:
    return await asyncio.to_thread(sha256_file, path)


async def _read_exif_async(
    path: Path,
) -> tuple[
    Optional[datetime],
    Tuple[Optional[int], Optional[int]],
    Optional[dict[str, Any]],
    list[str],
]:
    return await asyncio.to_thread(read_exif, path)


async def _process_photo_async(
    source: Path | bytes, turn: int = 0, whole: int | None = None
):
    """Return (width, height, fingerprint, derivatives) from a single decode."""
    process = partial(
        arciva_imaging.process_photo,
        source if isinstance(source, bytes) else str(source),
        list(DERIVATIVE_SIZES.values()),
        turn,
        whole,
    )
    # WORKER_CONCURRENCY limits jobs. Decodes still share capacity with the viewer.
    return await render_slots.one_photo.run(process)


def _reason(exc: Exception) -> str:
    """What the user reads about a failed import."""
    name = type(exc).__name__
    if isinstance(exc, SQLAlchemyError):
        # The text has the statement with its values.
        return name
    # The text of a system error has a folder of the server.
    return f"{name}: {exc.strerror if isinstance(exc, OSError) else exc}"


def _is_wide(size: Sequence[Any]) -> bool:
    return size[0] > size[1]


def _same_shape(a: tuple[int, int], b: tuple[int, int]) -> bool:
    return abs(a[0] * b[1] / (a[1] * b[0]) - 1) < 0.02


def _warnings_to_text(warnings: Iterable[str]) -> str | None:
    filtered = [w for w in warnings if w]
    return "\n".join(filtered) if filtered else None


#: Photos that wait until the drive with the originals is back.
_waiting_for_originals: set[str] = set()


async def _wait_for_originals(db: AsyncSession, asset: models.Asset) -> dict[str, str]:
    """Leave a photo as it is. What was uploaded stays on this computer meanwhile."""
    logger.info("ingest_asset: asset=%s waits for the originals", asset.id)
    asset.status = models.AssetStatus.QUEUED
    asset.processing_started_at = None
    await db.commit()
    _waiting_for_originals.add(str(asset.id))
    return {"waiting": "originals"}


async def _originals_answer(storage: PosixStorage) -> bool:
    try:
        await asyncio.to_thread(storage.location.check_now)
    except OriginalsUnavailable:
        return False
    return True


async def continue_waiting(queue: jobs.JobQueue) -> int:
    """Queue the photos again whose drive is back."""
    if not _waiting_for_originals:
        return 0
    if PosixStorage.from_env().location.state() != LocationState.CONNECTED:
        return 0
    photos = list(_waiting_for_originals)
    _waiting_for_originals.clear()
    for asset_id in photos:
        await queue.enqueue_job("ingest_asset", asset_id)
    logger.info("continue_waiting: photos=%s", len(photos))
    return len(photos)


async def _repeat(
    seconds: float, work: Callable[..., Awaitable[None]], *args: Any
) -> None:
    """For what cannot be a job: those wait behind all photos of a long import."""
    while True:
        await asyncio.sleep(seconds)
        try:
            await work(*args)
        except Exception:
            logger.exception("%s: next attempt follows", work.__name__)


async def watch_originals(queue: jobs.JobQueue) -> None:
    while True:
        await asyncio.sleep(WATCH_SECONDS)
        try:
            await continue_waiting(queue)
        except Exception:
            logger.exception("watch_originals: next attempt follows")


class _Imports:
    """Whether photos are being imported right now."""

    #: The next photo of the queue has started by then.
    QUIET_SECONDS = 2.0

    def __init__(self) -> None:
        self.finished = 0
        self._running = 0
        self._last = float("-inf")

    @contextmanager
    def one(self) -> Iterator[None]:
        self._running += 1
        try:
            yield
        finally:
            self.finished += 1
            self._running -= 1
            self._last = time.monotonic()

    def pause(self) -> bool:
        quiet = time.monotonic() - self._last
        return not self._running and quiet >= self.QUIET_SECONDS


IMPORTS = _Imports()


@trace_job
async def ingest_asset(ctx, asset_id: str):
    # The desktop application continues with the photos of others in the same task.
    with IMPORTS.one(), photo_owner.photos_of(None):
        if ctx.get("local"):
            result = await _ingest_asset(asset_id, queued_only=True)
        else:
            result = await _ingest_asset(asset_id)
    if IMPORTS.finished % STATISTICS_EVERY == 0:
        # A large import can be over before the hour is.
        await jobs.enqueue("refresh_statistics", first=True)
    return result


_OPEN = (models.AssetStatus.QUEUED, models.AssetStatus.PROCESSING)


async def _ingest_asset(asset_id: str, *, queued_only: bool = False):
    storage = PosixStorage.from_env()
    now = datetime.now(timezone.utc)
    asset_uuid = UUID(asset_id)

    async with SessionLocal() as db:  # type: AsyncSession
        asset = (
            await db.execute(
                select(models.Asset).where(models.Asset.id == asset_uuid),
                # Processing goes on in the trash, so that a restored photo is ready.
                execution_options={"include_deleted": True},
            )
        ).scalar_one_or_none()
        if not asset:
            logger.warning("ingest_asset: asset=%s not found", asset_id)
            return {"error": "asset not found"}
        # A local recovery page can have seen a job just before it finished.
        if queued_only and asset.status not in _OPEN:
            return {"skipped": "already processed"}
        photo_owner.begin(asset.user_id)

        logger.info(
            "ingest_asset: start asset=%s status=%s size=%s",
            asset_id,
            asset.status,
            asset.size_bytes,
        )

        if storage.location.state() != LocationState.CONNECTED:
            return await _wait_for_originals(db, asset)

        temp_path = storage.temp_path_for(asset_id)
        temp_exists = temp_path.exists()
        original_path: Path | None = None
        if asset.storage_uri:
            try:
                original_path = await home_files.bring(
                    storage, asset.storage_uri, also_empty=True
                )
            except OriginalAtHome:
                return await _wait_for_originals(db, asset)
            except OriginalLost:
                original_path = None
            except ValueError:
                logger.warning(
                    "ingest_asset: invalid storage key asset=%s key=%s",
                    asset.id,
                    asset.storage_uri,
                )
                original_path = None
        if original_path and not original_path.exists():
            original_path = None

        if not temp_exists and not original_path:
            try:
                temp_exists = await photo_merges.make_file(db, asset, temp_path)
            except photo_merges.MergeError as exc:
                logger.warning("ingest_asset: asset=%s not merged: %s", asset_id, exc)
                asset.status = models.AssetStatus.ERROR
                asset.last_error = str(exc)
                asset.completed_at = datetime.now(timezone.utc)
                await db.commit()
                return {"error": str(exc)}

        if temp_exists:
            source_path = temp_path
        elif original_path and original_path.exists():
            source_path = original_path
        else:
            logger.error(
                "ingest_asset: missing source asset=%s temp=%s original=%s",
                asset_id,
                temp_path,
                original_path,
            )
            asset.status = models.AssetStatus.MISSING_SOURCE
            asset.completed_at = now
            asset.last_error = "missing_source"
            asset.metadata_warnings = _warnings_to_text(["MISSING_ORIGINAL"])
            await db.commit()
            return {"error": "missing source"}

        if asset.status != models.AssetStatus.PROCESSING:
            asset.status = models.AssetStatus.PROCESSING
        asset.processing_started_at = now
        asset.last_error = None
        await db.commit()

        try:
            sha = await _sha256_async(source_path)
            logger.info(
                "ingest_asset: asset=%s sha256=%s source=%s",
                asset_id,
                sha,
                source_path,
            )

            sha, duplicate = await find_content_key(db, asset, sha)
            if temp_exists:
                if duplicate:
                    logger.info(
                        "ingest_asset: asset=%s duplicate_of=%s",
                        asset_id,
                        duplicate.id,
                    )
                    await adopt_duplicate_asset(
                        db,
                        duplicate_asset=asset,
                        existing_asset=duplicate,
                        storage=storage,
                        temp_path=temp_path,
                        timestamp=now,
                    )
                    return {"duplicate_of": str(duplicate.id)}

            asset_format = detect_asset_format(asset.original_filename, asset.mime)
            asset.format = asset_format

            taken_at = asset.taken_at
            width = asset.width
            height = asset.height
            metadata_payload = getattr(asset, "metadata_json", None)
            warnings: List[str] = []
            raw_result: RawReadResult | None = None
            raw_metadata: dict[str, Any] | None = None
            raw_preview_bytes: bytes | None = None

            is_raw_candidate = RAW_READER.supports(
                Path(asset.original_filename)
            ) or RAW_READER.supports(source_path)
            if is_raw_candidate:
                try:
                    raw_result = await asyncio.to_thread(RAW_READER.read, source_path)
                except Exception:  # pragma: no cover - best effort protection
                    logger.exception(
                        "ingest_asset: raw reader failed asset=%s", asset_id
                    )
                    warnings.append("RAW_PREVIEW_ERROR")
                else:
                    if raw_result.warnings:
                        warnings.extend(raw_result.warnings)
                    raw_metadata = raw_result.metadata or None
                    raw_preview_bytes = raw_result.preview_bytes
                    if width is None and raw_result.preview_width is not None:
                        width = raw_result.preview_width
                    if height is None and raw_result.preview_height is not None:
                        height = raw_result.preview_height
                    if raw_preview_bytes:
                        logger.info(
                            "ingest_asset: raw preview extracted asset=%s "
                            "thumb_size=%sx%s",
                            asset_id,
                            raw_result.preview_width,
                            raw_result.preview_height,
                        )

            is_modern = modern_photos.supports(asset.original_filename)
            is_video = videos.supports(asset.original_filename)
            if is_video:
                # Players turn videos on their own.
                asset.turn = 0
            # Developing takes seconds. A new photo shows the camera preview first
            # and is developed once all others are there, see `raw_development`.
            develop_later = bool(
                temp_exists
                and not asset.turn
                and raw_result
                and raw_result.can_be_shown
            )

            why_unreadable: str | None = None
            is_developed = False

            async def _pixels():
                nonlocal raw_preview_bytes, develop_later, why_unreadable
                nonlocal is_developed
                try:
                    if develop_later:
                        photo = await _process_photo_async(raw_preview_bytes)
                        size = raw_result.photo_size
                        if not size or _is_wide(size) == _is_wide(photo):
                            return photo
                        # It lies on its side.
                        develop_later = False
                    if is_raw_candidate:
                        # Exports are developed the same way, so they look like this.
                        developed = await asyncio.to_thread(
                            RAW_READER.develop, source_path
                        )
                        if developed:
                            *photo, (whole, *smaller) = await _process_photo_async(
                                developed, asset.turn or 0, DEVELOPED_QUALITY
                            )
                            raw_preview_bytes = whole[0]
                            is_developed = True
                            return *photo, smaller
                    if is_modern:
                        raw_preview_bytes = await asyncio.to_thread(
                            modern_photos.to_jpeg, source_path
                        )
                    if is_video:
                        raw_preview_bytes = await asyncio.to_thread(
                            videos.picture, source_path
                        )
                    return await _process_photo_async(
                        raw_preview_bytes or source_path, asset.turn or 0
                    )
                except ValueError as exc:
                    logger.warning(
                        "ingest_asset: cannot decode asset=%s error=%s", asset_id, exc
                    )
                    why_unreadable = await asyncio.to_thread(
                        broken_photos.why_unreadable, source_path, exc
                    )
                    return None

            # exiftool and the pixel work do not depend on each other.
            processed, exif_result = await asyncio.gather(
                _pixels(), _read_exif_async(source_path), return_exceptions=True
            )
            if isinstance(processed, BaseException):
                raise processed
            if isinstance(exif_result, BaseException):
                logger.error(
                    "ingest_asset: read_exif failed asset=%s",
                    asset_id,
                    exc_info=exif_result,
                )
                warnings.append("EXIF_ERROR")
            else:
                exif_taken_at, dims, exif_metadata, exif_warnings = exif_result
                taken_at = exif_taken_at or taken_at
                width = dims[0] if dims[0] is not None else width
                height = dims[1] if dims[1] is not None else height
                if exif_metadata:
                    metadata_payload = exif_metadata
                warnings.extend(exif_warnings)

            if taken_at is None:
                warnings.append("EXIF_UNAVAILABLE")

            if raw_metadata:
                base_metadata = (
                    metadata_payload if isinstance(metadata_payload, dict) else None
                )
                metadata_payload = _merge_metadata(base_metadata, raw_metadata)

            pixel_hash: str | None = None
            pixel_format = asset_format or "UNKNOWN"
            derivatives: list[tuple[bytes, int, int]] = []
            asset.developed = False if processed and develop_later else None
            if processed:
                pixel_width, pixel_height, pixel_hash, derivatives = processed
                # Other programs often report the thumbnail size for RAW files.
                if width is None or height is None or is_raw_candidate:
                    width, height = pixel_width, pixel_height
                    size = raw_result.photo_size if develop_later else None
                    # Unless the camera cropped its picture, that of the whole photo.
                    if size and _same_shape(size, (width, height)):
                        width, height = size
                elif (width > height) != (pixel_width > pixel_height):
                    # A photo that is processed again stays the way it was turned.
                    width, height = height, width
                if is_raw_candidate and not is_developed:
                    # Another photo can have the same embedded preview, and
                    # a merge deletes an original.
                    pixel_hash = None
            else:
                warnings.append(broken_photos.NO_PICTURE)
                if why_unreadable:
                    warnings.append(why_unreadable)
            if processed and await asyncio.to_thread(
                broken_photos.ends_too_early, source_path
            ):
                warnings.append(broken_photos.INCOMPLETE)
            if is_video:
                # Different videos can begin with the same picture.
                pixel_hash = None

            if pixel_hash:
                collision = (
                    (
                        await db.execute(
                            select(models.Asset)
                            .where(
                                models.Asset.user_id == asset.user_id,
                                models.Asset.pixel_format == pixel_format,
                                models.Asset.pixel_hash == pixel_hash,
                                models.Asset.id != asset.id,
                            )
                            .limit(1),
                            execution_options={"include_deleted": True},
                        )
                    )
                    .scalars()
                    .first()
                )
                # Reprocessing an imported photo never merges it into another one.
                if collision and temp_exists:
                    logger.info(
                        "ingest_asset: pixel duplicate asset=%s existing=%s",
                        asset_id,
                        collision.id,
                    )
                    await adopt_duplicate_asset(
                        db,
                        duplicate_asset=asset,
                        existing_asset=collision,
                        storage=storage,
                        temp_path=temp_path,
                        timestamp=now,
                    )
                    return {"duplicate_of": str(collision.id), "pixel": True}

            # Only new photos: what the user turned later must stay that way.
            if processed and asset.turn is None and upright.is_available():
                if upright.may_lie_on_its_side(processed[:2], metadata_payload):
                    # Finding out takes as long as everything else here, so it waits
                    # until the import is over.
                    asset.turn_due = True
                else:
                    asset.turn = 0

            for variant, (data, dw, dh) in zip(DERIVATIVE_SIZES, derivatives):
                await store_derivative(
                    db,
                    asset,
                    storage,
                    sha256=sha,
                    variant=variant,
                    data=data,
                    size=(dw, dh),
                )
            if raw_preview_bytes and processed:
                # Kept in full size as the source for later previews.
                await store_derivative(
                    db,
                    asset,
                    storage,
                    sha256=sha,
                    variant=RAW_PREVIEW_VARIANT,
                    data=raw_preview_bytes,
                    size=(processed[0], processed[1]),
                )

            if asset.sha256 and asset.sha256 != sha:
                # The original was changed. Devices still have the file as they sent it.
                await remember_files(db, asset.user_id, [asset.sha256], asset.id)
            asset.sha256 = sha
            if temp_exists:
                await db.refresh(asset, ["date_chosen", "taken_at"])
                await original_places.store_new(
                    db,
                    storage,
                    asset,
                    temp_path,
                    asset.taken_at if asset.date_chosen else taken_at,
                )

            asset.width = width
            asset.height = height
            # The user may have chosen a date, even while the photo was processed.
            await db.refresh(asset, ["date_chosen", "taken_at"])
            if not asset.date_chosen:
                asset.taken_at = taken_at
            asset.status = models.AssetStatus.READY
            asset.completed_at = datetime.now(timezone.utc)
            asset.metadata_warnings = _warnings_to_text(warnings)
            if hasattr(asset, "metadata_json"):
                asset.metadata_json = keep_description(
                    metadata_payload, asset.metadata_json
                )
                index_photo(asset)
            # Names the album and the camera, so after these are known.
            await photo_kinds.sort_new(db, asset)
            asset.pixel_format = pixel_format
            asset.pixel_hash = pixel_hash
            asset.reference_count = max(asset.reference_count or 1, 1)
            asset.given_up_at = None
            await db.commit()
            if asset.developed is not False:
                # Of an earlier attempt.
                await asyncio.to_thread(remove_camera_images, sha, storage)
            logger.info(
                "ingest_asset: complete asset=%s sha=%s width=%s height=%s "
                "warnings=%s",
                asset_id,
                sha,
                width,
                height,
                warnings,
            )
            rated = await changed_states(db, [asset.id]) if temp_exists else []
            # Keep the user's edits when processing a photo again.
            await bring_over(db, asset, storage, is_new=temp_exists)
            # Also in the projects that another app had the photo in.
            await pair_photos(db, [asset.id])
            # Rated before there was a file to write to.
            annotations.write_later((asset, state) for state in rated[:1])
            try:
                await queue_imported(db, asset)
                await photo_scan.queue_imported(db, asset)
            except Exception:
                # The photo itself is imported.
                logger.exception("ingest_asset: asset=%s not queued", asset_id)
                await db.rollback()
            return {"ok": True, "sha256": sha}

        except Exception as exc:
            logger.exception("ingest_asset: asset=%s failed", asset_id)
            # After an error of the database, nothing can be written before this.
            await db.rollback()
            asset = await db.scalar(
                select(models.Asset)
                .where(models.Asset.id == asset_uuid)
                .execution_options(include_deleted=True, populate_existing=True)
            )
            if asset is None or asset.status == models.AssetStatus.READY:
                # It was merged into another photo, or only what follows went wrong.
                return {"error": str(exc)}
            if isinstance(exc, OSError) and not await _originals_answer(storage):
                return await _wait_for_originals(db, asset)
            asset.status = models.AssetStatus.ERROR
            asset.last_error = _reason(exc)
            asset.completed_at = datetime.now(timezone.utc)
            await db.commit()
            return {"error": str(exc)}


async def give_up_lost(ctx) -> None:
    """Photos whose job ended without a word, because it reached its time limit.

    They would look busy until the next start. A job interrupted by a worker
    shutdown is still in the queue.
    """
    limit = timedelta(seconds=WorkerSettings.job_timeout) + LOST_MARGIN
    asset = models.Asset
    async with SessionLocal() as db:
        old = await db.scalars(
            select(asset.id).where(
                asset.status == models.AssetStatus.PROCESSING,
                asset.processing_started_at < datetime.now(timezone.utc) - limit,
            ),
            execution_options={"include_deleted": True},
        )
        lost = await jobs.without_job(ctx["redis"], list(old))
        for asset_id in lost:
            await db.execute(
                update(asset)
                .where(
                    asset.id == asset_id, asset.status == models.AssetStatus.PROCESSING
                )
                .values(
                    status=models.AssetStatus.ERROR,
                    last_error="Processing took too long.",
                    completed_at=datetime.now(timezone.utc),
                )
            )
        await db.commit()
    if lost:
        logger.warning("give_up_lost: photos=%s", len(lost))


async def create_missing_previews(ctx, after: str | None = None):
    """Create newer sizes for older photos, one small batch per job."""
    storage = PosixStorage.from_env()
    if await asyncio.to_thread(storage.location.state) != LocationState.CONNECTED:
        # All photos would look as if their files were lost.
        return
    async with SessionLocal() as db:
        existing = (
            select(func.count())
            .where(
                models.Derivative.asset_id == models.Asset.id,
                models.Derivative.variant.in_(BACKFILLED_VARIANTS),
            )
            .scalar_subquery()
        )
        query = (
            select(models.Asset.id)
            .where(
                models.Asset.status == models.AssetStatus.READY,
                existing < len(BACKFILLED_VARIANTS),
                may_be_tried(datetime.now(timezone.utc)),
            )
            .order_by(models.Asset.id)
            .limit(PREVIEW_BACKFILL_BATCH)
        )
        if after:
            query = query.where(models.Asset.id > UUID(after))
        asset_ids = (await db.execute(query)).scalars().all()
        created = 0
        # A rollback expires loaded objects, so each photo is loaded on its own.
        for asset_id in asset_ids:
            if not IMPORTS.pause():
                # New photos go first.
                await ctx["redis"].enqueue_job(
                    "create_missing_previews", after, _defer_by=IMPORT_PAUSE_SECONDS
                )
                return
            after = str(asset_id)
            asset = await db.get(models.Asset, asset_id)
            if asset is None:
                continue
            try:
                with photo_owner.photos_of(asset.user_id):
                    done = await create_missing_derivatives(db, asset, storage)
                await db.commit()
            except OriginalsUnavailable:
                # The file exists, and may be here the next time.
                await db.rollback()
                continue
            except (OSError, ValueError) as exc:
                done = False
                await db.rollback()
                logger.warning(
                    "create_missing_previews: asset=%s failed: %s", asset_id, exc
                )
            created += done
            if not done:
                await note_given_up(db, [asset_id])
    if asset_ids:
        logger.info("create_missing_previews: created=%s", created)
    if len(asset_ids) == PREVIEW_BACKFILL_BATCH:
        await ctx["redis"].enqueue_job("create_missing_previews", after)


#: Photos between checks for a new import. Each takes a few milliseconds.
PLACEHOLDER_BATCH = 100
#: After so many photos, whatever else waits has its turn. It takes some seconds.
PLACEHOLDERS_AT_ONCE = 2_000


async def create_missing_placeholders(ctx, after: str | None = None):
    """Make the tiny pictures of the lists for photos from before there were any."""
    storage = PosixStorage.from_env()
    asset = models.Asset
    last = UUID(after) if after else None
    made = seen = 0

    def make(photos: Sequence[models.Asset]) -> dict[UUID, str]:
        files = {photo.id: find_file(photo, THUMB_VARIANT, storage) for photo in photos}
        found = {
            id_: placeholders.of_file(file[1]) for id_, file in files.items() if file
        }
        return {id_: text for id_, text in found.items() if text}

    async with SessionLocal() as db:
        while True:
            if not IMPORTS.pause():
                # New photos go first.
                await ctx["redis"].enqueue_job(
                    "create_missing_placeholders",
                    str(last) if last else None,
                    _defer_by=IMPORT_PAUSE_SECONDS,
                )
                break
            query = (
                select(asset)
                .options(load_only(asset.sha256, asset.turn, asset.developed))
                .where(
                    asset.placeholder.is_(None),
                    asset.status == models.AssetStatus.READY,
                    asset.sha256.is_not(None),
                )
                .order_by(asset.id)
                .limit(PLACEHOLDER_BATCH)
            )
            if last:
                query = query.where(asset.id > last)
            # Photos in the trash too, so that a restored one has it.
            photos = (
                await db.scalars(query, execution_options={"include_deleted": True})
            ).all()
            if not photos:
                break
            for id_, text in (await asyncio.to_thread(make, photos)).items():
                await db.execute(
                    update(asset)
                    # Not if the photo was turned meanwhile.
                    .where(asset.id == id_, asset.placeholder.is_(None))
                    # Otherwise, each device would read the whole library again.
                    .values(
                        placeholder=text, changed_at=asset.changed_at
                    ).execution_options(synchronize_session=False)
                )
                made += 1
            last = photos[-1].id
            seen += len(photos)
            await db.commit()
            db.expunge_all()
            if seen >= PLACEHOLDERS_AT_ONCE:
                await ctx["redis"].enqueue_job("create_missing_placeholders", str(last))
                break
    if made:
        logger.info("create_missing_placeholders: created=%s", made)


#: Setting that says that there is nothing left to correct.
DATES_CORRECTED = "capture_dates_corrected"


async def correct_capture_dates(ctx):
    """Photos imported before 0.15 may have the date of their last change."""
    asset = models.Asset
    tags = [
        asset.metadata_json[tag].as_string().label(tag) for tag in CAPTURE_DATE_TAGS
    ]
    corrected = 0
    last: UUID | None = None
    async with SessionLocal() as db:
        while True:
            query = (
                select(asset.id, asset.taken_at, *tags)
                .where(asset.date_chosen.is_not(True))
                .order_by(asset.id)
                .limit(DATES_BATCH)
            )
            if last:
                query = query.where(asset.id > last)
            rows = await db.execute(query, execution_options={"include_deleted": True})
            batch = rows.all()
            # Everybody else can only write between two steps, and SQLite gives up
            # after some seconds.
            await db.commit()
            wrong = [date for row in batch if (date := _corrected_date(row))]
            for start in range(0, len(wrong), DATES_STEP):
                await _store_dates(db, wrong[start : start + DATES_STEP])
                await db.commit()
                await asyncio.sleep(TURN_OF_OTHERS_SECONDS)
            corrected += len(wrong)
            if len(batch) < DATES_BATCH:
                break
            last = batch[-1].id
        # Photos imported since then have the right date. Without this note, every start
        # of the worker would read the metadata of all photos.
        await set_app_setting(db, DATES_CORRECTED, True)
        await db.commit()
    if corrected:
        logger.info("correct_capture_dates: corrected=%s", corrected)


def _corrected_date(row: Row) -> dict[str, Any] | None:
    noted = capture_date(row._mapping)
    stored = row.taken_at and row.taken_at.replace(tzinfo=timezone.utc)
    return None if noted in (None, stored) else {"photo": row.id, "noted": noted}


async def _store_dates(db: AsyncSession, dates: list[dict[str, Any]]) -> None:
    table = models.Asset.__table__
    # Batch writes save round trips on a busy server. The user may
    # have chosen a date in the meantime.
    await (await db.connection()).execute(
        update(table)
        .where(table.c.id == bindparam("photo"), table.c.date_chosen.is_not(True))
        .values(taken_at=bindparam("noted")),
        dates,
    )


async def match_all_pairs(ctx):
    """Find the pairs that earlier versions looked for when a project was opened."""
    async with SessionLocal() as db:
        await match_all_projects(db)
        await match_pixels(db)


async def refresh_statistics(ctx):
    """Keep the database fast while the library grows."""
    await statistics.refresh()


async def index_photos(ctx):
    """Make photos of earlier versions known to search and filters."""
    indexed = 0
    async with SessionLocal() as db:
        while True:
            query = (
                select(
                    models.Asset.id,
                    models.Asset.original_filename,
                    models.Asset.metadata_json,
                    models.Asset.keywords,
                    models.Asset.texts,
                    models.Asset.place,
                    models.Asset.film,
                )
                .where(
                    models.Asset.search_terms.is_(None),
                    models.Asset.status == models.AssetStatus.READY,
                )
                .limit(INDEX_BATCH)
            )
            rows = await db.execute(query, execution_options={"include_deleted": True})
            updates = [
                {"id": id_, **build_index(*known)._asdict()} for id_, *known in rows
            ]
            if not updates:
                break
            await db.execute(update(models.Asset), updates)
            await db.commit()
            indexed += len(updates)
    if indexed:
        logger.info("index_photos: indexed=%s", indexed)


#: Setting that says that the words of all photos have the present form.
WORDS_COMPARABLE = "search_terms_without_accents"


async def sort_phone_photos(ctx, user_id: str):
    """Asked for by a user, for photos from before there were kinds."""
    async with SessionLocal() as db:
        await photo_kinds.sort_unsorted(db, UUID(user_id))


async def fold_search_terms(ctx):
    """Let the search find words with accents in photos that are known already."""
    asset = models.Asset
    changed = 0
    last: UUID | None = None
    async with SessionLocal() as db:
        if await get_app_setting(db, WORDS_COMPARABLE):
            return
        while True:
            query = (
                select(asset.id, asset.search_terms)
                .where(asset.search_terms.is_not(None))
                .order_by(asset.id)
                .limit(INDEX_BATCH)
            )
            if last:
                query = query.where(asset.id > last)
            rows = await db.execute(query, execution_options={"include_deleted": True})
            batch = rows.all()
            for id_, terms in batch:
                if terms.isascii() or (folded := search_form(terms)) == terms:
                    continue
                # Not if the photo was indexed again meanwhile.
                await db.execute(
                    update(asset)
                    .where(asset.id == id_, asset.search_terms == terms)
                    # Nothing that open pages show has changed.
                    .values(search_terms=folded, changed_at=asset.changed_at)
                    .execution_options(synchronize_session=False)
                )
                changed += 1
            # Others can write between two steps.
            await db.commit()
            if len(batch) < INDEX_BATCH:
                break
            last = batch[-1].id
        await set_app_setting(db, WORDS_COMPARABLE, True)
        await db.commit()
    if changed:
        logger.info("fold_search_terms: changed=%s", changed)


async def delete_expired_photos(ctx):
    """Delete photos that were in the trash for too long or never arrived."""
    storage = PosixStorage.from_env()
    async with SessionLocal() as db:
        try:
            await delete_expired(db, storage, get_settings().trash_retention_days)
        except OriginalsUnavailable:
            logger.warning("delete_expired_photos: the originals are not connected")
        arrived = await tidy_unfinished_uploads(db, storage)
        await project_backup.delete_lost_files(db, storage)
        await edit_images.delete_unused(db, storage)
        await lookup_tables.delete_unused(db, storage)
        await galleries.delete_unused(db, storage)
        await delete_old_moves(db)
        await creations.delete_expired(db, get_settings().trash_retention_days)
        await security_events.delete_old(db)
    await delete_accounts(ctx)
    for asset_id in arrived:
        await ctx["redis"].enqueue_job("ingest_asset", asset_id)


async def delete_accounts(ctx):
    """Delete the photos of accounts that the owner of the server has removed."""
    async with SessionLocal() as db:
        try:
            await accounts.delete_marked(db, PosixStorage.from_env())
        except OriginalsUnavailable:
            # The daily job tries it again.
            logger.warning("delete_accounts: the originals are not connected")


def _use_graphics_card() -> Callable[[], str | None]:
    """Lets the models use the graphics card. The answer tells its name, once in use."""
    if not SETTINGS.use_graphics_card:
        return lambda: None
    from backend.helper.graphics import Graphics, own_command

    folder = edit_models.folder()
    folder.mkdir(parents=True, exist_ok=True)
    graphics = Graphics(own_command(), folder / "graphics-crashes")
    model_sessions.card = graphics.open
    return lambda: graphics.state.note if graphics.state.word == "used" else None


async def startup(ctx):
    _instrument(ctx)
    arciva_imaging.limit_pixels(SETTINGS.max_megapixels * 1_000_000)
    # The worker may start before the API after an update.
    await ensure_base_schema()
    await ctx["redis"].enqueue_job("create_missing_previews")
    await ctx["redis"].enqueue_job("create_missing_placeholders")
    async with SessionLocal() as db:
        dates_corrected = await get_app_setting(db, DATES_CORRECTED)
    if not dates_corrected:
        await ctx["redis"].enqueue_job("correct_capture_dates")
    await ctx["redis"].enqueue_job("match_all_pairs")
    await ctx["redis"].enqueue_job("refresh_statistics")
    await ctx["redis"].enqueue_job("index_photos")
    await ctx["redis"].enqueue_job("fold_search_terms")
    # The computer may be off at the time of the daily job.
    await ctx["redis"].enqueue_job("delete_expired_photos")
    # Whatever this server had in work when it ended.
    async with SessionLocal() as db:
        await leases.end_all_of(db, None)
        await leases.try_again(db, helpers.DEVELOP)
        known = list(await db.scalars(select(models.Lease.id)))
    await asyncio.to_thread(shared_work.delete_other_files, known)
    await photo_source.doubt_at_start()
    ctx["analysis"] = asyncio.create_task(analyze_forever())
    ctx["words"] = asyncio.create_task(word_preparation.prepare_forever(IMPORTS.pause))
    ctx["vectors"] = asyncio.create_task(store_forever())
    ctx["originals"] = asyncio.create_task(watch_originals(ctx["redis"]))
    ctx["places"] = asyncio.create_task(original_places.arrange_forever(IMPORTS.pause))
    ctx["fresh"] = asyncio.create_task(fresh_originals.tidy_forever())
    ctx["upright"] = asyncio.create_task(upright.check_forever(IMPORTS.pause))
    ctx["similar"] = asyncio.create_task(
        similar.compare_forever(IMPORTS.pause, lambda: IMPORTS.finished)
    )
    ctx["development"] = asyncio.create_task(develop_forever(IMPORTS.pause))
    ctx["scan"] = asyncio.create_task(
        photo_scan.scan_forever(IMPORTS.pause, _use_graphics_card())
    )
    ctx["backups"] = asyncio.create_task(backups.back_up_forever(IMPORTS.pause))
    ctx["waking"] = asyncio.create_task(waking.wake_forever(IMPORTS.pause))
    ctx["previews"] = asyncio.create_task(lost_previews.make_all_again(IMPORTS.pause))
    ctx["faces"] = asyncio.create_task(
        _repeat(GROUPING_SECONDS, photo_scan.group_faces_again)
    )
    # A large import can multiply the library within hours.
    ctx["statistics"] = asyncio.create_task(
        _repeat(STATISTICS_SECONDS, refresh_statistics, ctx)
    )


WaitingPhoto = tuple[datetime | None, UUID]


async def waiting_batch(after: WaitingPhoto | None, limit: int) -> list[WaitingPhoto]:
    """Resume by the last key. Completed photos disappear between two reads."""
    asset = models.Asset
    query = (
        select(asset.queued_at, asset.id)
        .where(asset.status.in_(_OPEN))
        .order_by(asset.queued_at.asc().nulls_first(), asset.id)
        .limit(limit)
    )
    if after is not None:
        when, photo = after
        if when is None:
            later = asset.queued_at.is_not(None)
        else:
            later = asset.queued_at > when
        query = query.where(or_(later, (asset.queued_at == when) & (asset.id > photo)))
    async with SessionLocal() as db:
        rows = await db.execute(query, execution_options={"include_deleted": True})
        return [(when, photo) for when, photo in rows]


async def waiting_photos() -> list[UUID]:
    """Redis compares all waiting photos with the contents of its queue once."""
    asset = models.Asset
    query = (
        select(asset.id)
        .where(asset.status.in_(_OPEN))
        .order_by(asset.queued_at.asc().nulls_first(), asset.id)
    )
    async with SessionLocal() as db:
        rows = await db.scalars(query, execution_options={"include_deleted": True})
        return list(rows)


async def startup_with_redis(ctx):
    await startup(ctx)
    await jobs.enqueue_lost(ctx["redis"], await waiting_photos())
    ctx["lost"] = asyncio.create_task(_repeat(LOST_SECONDS, give_up_lost, ctx))


_LOOPS = (
    "analysis",
    "words",
    "vectors",
    "originals",
    "places",
    "upright",
    "similar",
    "development",
    "scan",
    "backups",
    "previews",
    "waking",
    "fresh",
    "faces",
    "statistics",
    "lost",
)


async def shutdown(ctx):
    tasks = [ctx[name] for name in _LOOPS if name in ctx]
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    await annotations.finish_writing()
    await asyncio.to_thread(decoding_pool.end_all)


class WorkerSettings:
    # Without Redis, backend/worker/local.py runs the jobs.
    redis_settings = (
        RedisSettings.from_dsn(SETTINGS.redis_url) if SETTINGS.redis_url else None
    )
    functions = [
        ingest_asset,
        create_missing_previews,
        create_missing_placeholders,
        correct_capture_dates,
        index_photos,
        fold_search_terms,
        sort_phone_photos,
        match_all_pairs,
        refresh_statistics,
        delete_expired_photos,
        delete_accounts,
    ]
    job_serializer = jobs.pack
    job_deserializer = jobs.unpack
    max_jobs = SETTINGS.worker_concurrency or RENDERED_AT_ONCE
    # A panorama of many large photos takes minutes on a small computer.
    job_timeout = 1800
    # Photos arrive one by one. With the usual 0.5 s, most wait longer than their
    # processing takes.
    poll_delay = 0.1
    cron_jobs = [
        cron(delete_expired_photos, hour=4, minute=0),
    ]
    # Tells the API that a worker is there.
    health_check_interval = jobs.WORKER_SIGN_SECONDS
    on_startup = startup_with_redis
    on_shutdown = shutdown
