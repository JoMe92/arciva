"""Makes one photo out of several: exposures of one scene, or parts of a panorama."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Sequence
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Any
from uuid import UUID

import arciva_imaging
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..constants import VIDEO_FORMATS
from ..decoding.raw import RawDecoder
from ..exiftool import ExifToolError
from ..imaging import run_exiftool
from ..files import replace_patiently
from ..storage import PosixStorage
from . import ai_consent, home_files, makings, modern_photos, photo_stacks
from .derivatives import LARGE_PREVIEW_VARIANT, find_file
from .metadata_states import ensure_state_for_link
from .raw_reader import RawReaderService

logger = logging.getLogger("arciva.merges")

MOST_PHOTOS = {schemas.MergeKind.HDR: 9, schemas.MergeKind.PANORAMA: 20}
_NAMES = {schemas.MergeKind.HDR: "HDR", schemas.MergeKind.PANORAMA: "Panorama"}
#: Nearly without loss, as the result is edited afterwards.
_QUALITY = 97
_PREVIEW_QUALITY = 85
_PREVIEW_PIXELS = 2_000_000
_FOCAL_TAGS = ("EXIF:FocalLengthIn35mmFormat", "Composite:FocalLength35efl")
#: What is true for the result as well. The exposure is not.
_KEPT_TAGS = (
    "-EXIF:Make",
    "-EXIF:Model",
    "-EXIF:LensModel",
    "-EXIF:FocalLength",
    "-EXIF:DateTimeOriginal",
    "-EXIF:OffsetTimeOriginal",
    "-EXIF:Artist",
    "-EXIF:Copyright",
    "-GPS:All",
)

# Each merge needs all processor cores and up to 1.5 GB.
_merging = asyncio.Semaphore(1)


class MergeError(ValueError):
    """The photos cannot be merged. The message is for the user."""


def _focal(metadata: dict[str, Any] | None) -> float | None:
    values = ((metadata or {}).get(tag) for tag in _FOCAL_TAGS)
    numbers = (float(v) for v in values if isinstance(v, (int, float)) and v > 0)
    return next(numbers, None)


async def find_sources(
    db: AsyncSession, project_id: UUID, body: schemas.PhotoMergeIn, *, user_id: UUID
) -> list[models.Asset]:
    """The photos in the order they were taken. Raises LookupError or MergeError."""
    asset_ids = set(body.asset_ids)
    rows = (
        await db.execute(
            select(models.Asset, models.ProjectAsset.pair_id)
            .join(models.ProjectAsset, models.ProjectAsset.asset_id == models.Asset.id)
            .where(
                models.ProjectAsset.project_id == project_id,
                models.ProjectAsset.user_id == user_id,
                models.ProjectAsset.removed_at.is_(None),
                models.Asset.id.in_(asset_ids),
            )
            .order_by(models.Asset.taken_at, models.Asset.original_filename)
        )
    ).all()
    if len(rows) != len(asset_ids):
        raise LookupError("Some photos are not in this project.")
    # Both files of a shot show the same. The RAW file knows more.
    raw_pairs = {pair for asset, pair in rows if pair and asset.format == "RAW"}
    sources = [
        asset
        for asset, pair in rows
        if asset.format == "RAW" or not pair or pair not in raw_pairs
    ]
    if any(asset.status != models.AssetStatus.READY for asset in sources):
        raise MergeError("Some photos are not ready yet.")
    if any(asset.format in VIDEO_FORMATS for asset in sources):
        raise MergeError("Videos cannot be merged.")
    if len(sources) < 2:
        raise MergeError("Two different photos are needed.")
    most = MOST_PHOTOS[body.kind]
    if len(sources) > most:
        raise MergeError(f"At most {most} photos can be merged at once.")
    return sources


def _merge(
    names: Sequence[str],
    photos: Sequence[tuple[Path, int, float | None]],
    target: Path,
    kind: str,
    shape: str | None,
    **options: Any,
) -> None:
    try:
        arciva_imaging.merge_photos(
            [(str(path), turn, focal) for path, turn, focal in photos],
            str(target),
            kind,
            shape,
            **options,
        )
    except ValueError as exc:
        if len(exc.args) == 2:
            raise MergeError(
                f"“{names[exc.args[1]]}” has too little in common with the other photos."
            ) from exc
        logger.warning("merge: kind=%s failed: %s", kind, exc)
        raise MergeError(
            str(exc)
            if "color profiles" in str(exc)
            else "The photos could not be merged."
        ) from exc


async def preview(sources: Sequence[models.Asset], body: schemas.PhotoMergeIn) -> bytes:
    """A small JPEG of the result. Raises MergeError."""
    storage = PosixStorage.from_env()
    photos = []
    for asset in sources:
        file = asset.sha256 and find_file(asset, LARGE_PREVIEW_VARIANT, storage)
        if not file:
            raise MergeError(f"“{asset.original_filename}” has no preview yet.")
        # Previews are turned already.
        photos.append((file[1], 0, _focal(asset.metadata_json)))
    names = [asset.original_filename for asset in sources]
    async with _merging:
        # Not in /tmp, which other users of the computer see and which may be in memory.
        with TemporaryDirectory(prefix=".merge-", dir=storage.uploads) as folder:
            target = Path(folder) / "preview.jpg"
            await asyncio.to_thread(
                _merge,
                names,
                photos,
                target,
                body.kind.value,
                body.shape.value if body.shape else None,
                quality=_PREVIEW_QUALITY,
                most_pixels=_PREVIEW_PIXELS,
            )
            return target.read_bytes()


async def create(
    db: AsyncSession,
    project_id: UUID,
    sources: Sequence[models.Asset],
    body: schemas.PhotoMergeCreate,
    *,
    user_id: UUID,
) -> models.Asset:
    """Adds the photo to the project. The worker makes its file."""
    first = sources[0]
    stem = Path(first.original_filename).stem
    asset = models.Asset(
        user_id=user_id,
        original_filename=f"{stem}-{_NAMES[body.kind]}.jpg",
        mime="image/jpeg",
        size_bytes=0,
        format="JPEG",
        status=models.AssetStatus.QUEUED,
        queued_at=datetime.now(timezone.utc),
        # Next to the photos it is made from, also if their date was corrected.
        taken_at=first.taken_at,
        date_chosen=first.date_chosen,
        texts=first.texts,
        film=first.film,
        place=first.place,
        # The photos are upright, so the result is, too.
        turn=0,
        # Whoever may not see one of them may not see the result.
        **ai_consent.most_careful(sources),
    )
    db.add(asset)
    await db.flush()
    link = models.ProjectAsset(
        project_id=project_id, asset_id=asset.id, user_id=user_id
    )
    db.add_all(
        [
            link,
            models.PhotoMerge(
                asset_id=asset.id,
                user_id=user_id,
                kind=body.kind.value,
                shape=body.shape.value if body.shape else None,
                source_ids=[str(source.id) for source in sources],
            ),
        ]
    )
    await db.flush()
    await ensure_state_for_link(db, link)
    asset_id = asset.id
    await db.commit()
    if body.stack:
        members = [asset_id, *body.asset_ids]
        await photo_stacks.make_stack(
            db, project_id, members, asset_id, user_id=user_id
        )
    await db.refresh(asset)
    return asset


def _full_size(number: int, source: Path, folder: Path) -> Path:
    """The file, or a copy that the native module can read."""
    if RawReaderService().supports(source):
        pixels = RawDecoder().develop(source)
    elif modern_photos.supports(source):
        pixels = modern_photos.to_tiff(source)
    else:
        return source
    path = folder / f"full-{number}"
    path.write_bytes(pixels)
    return path


def merge_files(
    sources: Sequence[tuple[str, Path, int, float | None]],
    kind: str,
    shape: str | None,
    folder: Path,
    target: Path,
) -> None:
    """Only calculates, so it does not matter on which computer. Raises MergeError.

    The sources are names, files, turns and focal lengths.
    """
    photos = [
        (_full_size(number, path, folder), turn, focal)
        for number, (_, path, turn, focal) in enumerate(sources)
    ]
    names = [name for name, *_ in sources]
    _merge(names, photos, target, kind, shape, quality=_QUALITY)


def _copy_metadata(source: Path, target: Path) -> None:
    source, target = source.absolute(), target.absolute()
    copy = ["-overwrite_original", "-tagsFromFile", str(source), *_KEPT_TAGS]
    try:
        run_exiftool([*copy, str(target)], reads=[source], writes=[target])
    except (OSError, ExifToolError) as exc:
        # The photo itself is complete.
        logger.warning("merge: no metadata: %s", exc)


async def _merge_there(
    photos: Sequence[tuple[str, Path, int, float | None]],
    kind: str,
    shape: str | None,
    target: Path,
) -> bool:
    """Whether a helper has done it. If the photos do not fit, this server says so."""
    details = {
        "kind": kind,
        "shape": shape,
        "photos": [
            {"name": name, "suffix": path.suffix.lower(), "turn": turn, "focal": focal}
            for name, path, turn, focal in photos
        ],
    }
    files = {f"photo-{number}": one[1] for number, one in enumerate(photos)}
    return await makings.make_there(makings.MERGE, details, files, target)


async def make_file(db: AsyncSession, asset: models.Asset, target: Path) -> bool:
    """Writes the file of a photo that is made from others. False if this one is not.

    Raises MergeError if the photos do not fit or are gone.
    """
    merge = await db.get(models.PhotoMerge, asset.id)
    if merge is None:
        return False
    storage = PosixStorage.from_env()
    ids = [UUID(source_id) for source_id in merge.source_ids]
    kind, shape = merge.kind, merge.shape
    rows = await db.scalars(
        select(models.Asset).where(
            models.Asset.id.in_(ids), models.Asset.user_id == asset.user_id
        ),
        execution_options={"include_deleted": True},
    )
    by_id = {source.id: source for source in rows}
    sources = [by_id[id_] for id_ in ids if id_ in by_id]
    if len(sources) != len(ids) or not all(
        storage.has_original(source.storage_uri) for source in sources
    ):
        raise MergeError("Some of the photos are gone.")
    originals = [
        await home_files.bring(storage, source.storage_uri) for source in sources
    ]
    if None in originals:
        raise MergeError("Some of the photos are gone.")
    photos = [
        (s.original_filename, path, s.turn or 0, _focal(s.metadata_json))
        for s, path in zip(sources, originals)
    ]
    with TemporaryDirectory(prefix=".merge-", dir=target.parent) as name:
        folder = Path(name)
        result = folder / "result.jpg"
        if not await _merge_there(photos, kind, shape, result):
            async with _merging:
                await asyncio.to_thread(
                    merge_files, photos, kind, shape, folder, result
                )
        await asyncio.to_thread(_copy_metadata, originals[0], result)
        asset.size_bytes = result.stat().st_size
        # Whole or not at all, if the computer is switched off meanwhile.
        replace_patiently(result, target)
    logger.info("merge: asset=%s kind=%s photos=%s", asset.id, kind, len(ids))
    return True
