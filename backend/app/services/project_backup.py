"""A project as one ZIP file: its photos, ratings and edits, to keep it or to move it to
another Arciva.

`project.json` describes everything. Nothing is compressed, because photos hardly get
smaller. That is also why reading a backup cannot fill the disk with more than was sent.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re
import shutil
import zipfile
from collections import defaultdict
from collections.abc import Iterable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from io import BytesIO, FileIO
from itertools import batched
from pathlib import Path
from typing import Any, BinaryIO
from uuid import UUID, uuid4

import arciva_imaging
from PIL import Image
from pydantic import (
    BaseModel,
    Field,
    ValidationError,
    ValidationInfo,
    ValidatorFunctionWrapHandler,
    field_validator,
)
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import belongs_to
from ..originals import OriginalsUnavailable
from ..storage import PosixStorage
from ..utils.assets import detect_asset_format
from . import ai_consent, edit_images, home_files, jobs, lookup_tables, quick_fixes
from .dedup import find_content_key
from .folders import remember_folder
from .metadata_states import has_rating
from .pairing import sync_project_pairs
from .originals_archive import Member
from .photo_source import PHONE, UNKNOWN
from .trash import INCLUDE_DELETED, UPLOAD_TIME
from .turning import turn_edits

logger = logging.getLogger("arciva.backup")

FORMAT = "arciva-project"
VERSION = 1
MANIFEST = "project.json"
SUFFIX = ".backup"
#: Python needs about twenty times as much memory to read it.
MAX_MANIFEST_BYTES = 64 * 1024 * 1024
#: Larger ones are written without the spaces that make them easy to read.
_READABLE_BYTES = 4 * 1024 * 1024
MAX_PHOTOS = 100_000
#: The list of all files at the end of the archive. Ours needs about 200 bytes for each
#: photo, so this is enough for all of them with several masks. Python reads it at once,
#: with ten times as much memory.
MAX_DIRECTORY_BYTES = 48 * 1024 * 1024
_COPY_BYTES = 1024 * 1024
#: Leave room for other parameters even with the older SQLite limit of 999.
_REFERENCE_BATCH = 500
#: Files of a backup without a time of their own. It has to stay the same, or an
#: interrupted download could not continue.
_NO_TIME = datetime(2000, 1, 1)


class BackupError(Exception):
    """The file cannot be restored. The message is for the user."""


class SavedVersion(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    adjustments: schemas.QuickFixAdjustments


class SavedPhoto(BaseModel):
    #: Only to name the photo inside of the backup.
    id: UUID
    file: str
    name: str = Field(min_length=1, max_length=1000)
    mime: str = Field(max_length=255)
    added_at: datetime
    #: Only if the user changed the date that is in the file.
    taken_at: datetime | None = None
    turn: int | None = Field(default=None, ge=0, le=3)
    texts: schemas.PhotoTexts | None = None
    film: schemas.FilmData | None = None
    place: schemas.ChosenPlace | None = None
    keywords: list[str] | None = None
    #: Where it was when it was imported.
    folders: list[str] = Field(default_factory=list, max_length=1000)
    #: Missing in backups of earlier versions.
    source: schemas.PhotoSource | None = None
    kind: schemas.PhotoKind | None = None
    kind_by: schemas.KindBy | None = None
    keep: bool | None = None
    #: What the AI needs to see it, because of files that may stay behind.
    needs_consent: schemas.Needs | None = None
    is_preview: bool = False
    preview_order: int | None = None
    #: The photo on top of the stack.
    stack: UUID | None = None
    rating: int = Field(default=0, ge=0, le=5)
    rating_basis: schemas.RatingBasis | None = None
    color_label: models.ColorLabel = models.ColorLabel.NONE
    picked: bool = False
    rejected: bool = False
    adjustments: schemas.QuickFixAdjustments | None = None
    versions: list[SavedVersion] = Field(default_factory=list, max_length=500)

    def image_names(self) -> set[str]:
        edits = [self.adjustments, *(version.adjustments for version in self.versions)]
        return {name for entry in edits if entry for name in entry.image_names()}

    def lookup_tables(self) -> dict[str, str]:
        """The names of the tables in the edits, by their content."""
        edits = [self.adjustments, *(version.adjustments for version in self.versions)]
        tables = [table for entry in edits if entry for table in entry.lookup_tables()]
        return {table.externalId: table.name or "Lookup table" for table in tables}


#: Earlier versions allowed texts of every length, and names of nothing but spaces.
_LONGEST_TEXTS = {"title": 200, "client": 200, "note": 10_000}


class SavedProject(schemas.ProjectCreate):
    archived: bool = False

    @field_validator(*_LONGEST_TEXTS, mode="wrap")
    @classmethod
    def _shortened(
        cls, value: Any, check: ValidatorFunctionWrapHandler, info: ValidationInfo
    ) -> Any:
        if isinstance(value, str):
            value = value.strip()[: _LONGEST_TEXTS[str(info.field_name)]]
            if info.field_name == "title":
                value = schemas.one_line(value) or "Project"
        return check(value)


class Manifest(BaseModel):
    format: str
    version: int
    project: SavedProject
    photos: list[SavedPhoto] = Field(max_length=MAX_PHOTOS)


# Making a backup


def _image_file(photo_id: UUID, name: str) -> str:
    return f"edits/{photo_id}/{name}.png"


def _table_file(content: str) -> str:
    return f"lookup-tables/{content}.lut"


def _quick_fix(edits: dict[str, Any] | None) -> dict[str, Any] | None:
    return (edits or {}).get("quick_fix") or None


async def collect(
    db: AsyncSession, project: models.Project
) -> tuple[dict[str, Any], list[tuple[str, str, datetime]]]:
    """The manifest, and name, storage key and time of the photos in the same order."""
    link, asset, state = models.ProjectAsset, models.Asset, models.MetadataState
    rows = (
        await db.execute(
            select(link, asset, state)
            .join(asset, asset.id == link.asset_id)
            .outerjoin(state, state.link_id == link.id)
            .where(
                link.project_id == project.id,
                link.user_id == project.user_id,
                asset.user_id == project.user_id,
                asset.status == models.AssetStatus.READY,
                asset.storage_uri.is_not(None),
            )
            .order_by(link.added_at, asset.id)
        )
    ).all()
    versions: dict[UUID, list[dict[str, Any]]] = defaultdict(list)
    for version in await db.scalars(
        select(models.EditVersion)
        .join(link, link.id == models.EditVersion.link_id)
        .where(link.project_id == project.id, link.user_id == project.user_id)
        .order_by(models.EditVersion.created_at, models.EditVersion.name)
    ):
        versions[version.link_id].append(
            {"name": version.name, "adjustments": _quick_fix(version.edits) or {}}
        )

    folders: dict[UUID, list[str]] = defaultdict(list)
    folder = models.AssetFolder
    for asset_id, path in await db.execute(
        select(folder.asset_id, folder.path)
        .join(link, link.asset_id == folder.asset_id)
        .where(link.project_id == project.id, folder.user_id == project.user_id)
        .order_by(folder.path)
    ):
        folders[asset_id].append(path)

    demanded = await ai_consent.demanded_by_others(db, [photo for _, photo, _ in rows])
    photos, files = [], []
    for number, (row, photo, rated) in enumerate(rows, start=1):
        name = photo.original_filename or f"photo-{number}"
        safe = re.sub(r"[\\/:*?\"<>|\x00-\x1f]+", "-", name).strip(" .") or "photo"
        file = f"photos/{number:05d}-{safe[-120:]}"
        files.append((file, photo.storage_uri, photo.taken_at or photo.created_at))
        photos.append(
            {
                "id": str(photo.id),
                "file": file,
                "name": name,
                "mime": photo.mime,
                "added_at": _utc(row.added_at),
                "taken_at": _utc(photo.taken_at) if photo.date_chosen else None,
                "turn": photo.turn,
                "texts": photo.texts,
                "film": photo.film,
                "place": photo.place,
                "keywords": photo.keywords,
                "folders": folders[photo.id],
                "source": photo.source,
                "kind": photo.kind,
                "kind_by": photo.kind_by,
                "keep": photo.keep,
                "needs_consent": demanded.get(photo.id),
                "is_preview": row.is_preview,
                "preview_order": row.preview_order,
                "stack": str(row.stack_id) if row.stack_id else None,
                "rating": rated.rating if rated else 0,
                "rating_basis": rated.rating_basis if rated else None,
                "color_label": (
                    rated.color_label if rated else models.ColorLabel.NONE
                ).value,
                "picked": bool(rated and rated.picked),
                "rejected": bool(rated and rated.rejected),
                "adjustments": _quick_fix(rated.edits) if rated else None,
                "versions": versions[row.id],
            }
        )
    manifest = {
        "format": FORMAT,
        "version": VERSION,
        "project": {
            "title": project.title,
            "client": project.client,
            "note": project.note,
            "tags": project.tags or [],
            "archived": project.archived_at is not None,
        },
        "photos": photos,
    }
    return manifest, files


def _utc(value: datetime | None) -> str | None:
    if value is None:
        return None
    # SQLite does not keep the time zone.
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


def find_members(
    manifest: dict[str, Any],
    files: list[tuple[str, str, datetime]],
    storage: PosixStorage,
) -> list[Member]:
    """The files of the backup. Raises BackupError if one is missing."""
    members: list[Member] = []
    gone: list[str] = []
    tables: set[str] = set()
    for photo, (file, key, time) in zip(manifest["photos"], files):
        try:
            found = home_files.measure(storage, key)
        except OriginalsUnavailable:
            raise
        except OSError:
            logger.warning("backup: original is missing: %s", key)
            gone.append(photo["name"])
            continue
        members.append(Member(file, time, found.size, found.path, found.changed, key))
        saved = SavedPhoto.model_validate(photo)
        tables |= saved.lookup_tables().keys()
        folder = storage.edit_images(saved.id)
        for name in sorted(saved.image_names()):
            image = folder / f"{name}.png"
            try:
                stat = image.stat()
            except OSError:
                # The edits are shown without it as well.
                logger.warning("backup: image of the edits is missing: %s", image)
                continue
            members.append(
                Member(
                    _image_file(saved.id, name),
                    _NO_TIME,
                    stat.st_size,
                    image,
                    # Set again whenever it is used, and the content never changes.
                    0,
                )
            )
    if gone:
        # A backup that silently lacks photos is worse than none.
        names = ", ".join(gone[:5]) + (" and others" if gone[5:] else "")
        raise BackupError(f"The files of these photos are missing: {names}.")
    for content in sorted(tables):
        table = storage.lookup_table(content)
        if table.is_file():
            size = table.stat().st_size
            members.append(Member(_table_file(content), _NO_TIME, size, table, 0))
    text = json.dumps(manifest, ensure_ascii=False, indent=1).encode()
    if len(text) > _READABLE_BYTES:
        text = json.dumps(manifest, ensure_ascii=False, separators=(",", ":")).encode()
    if len(text) > MAX_MANIFEST_BYTES:
        # Now, and not when the backup is needed.
        raise BackupError("The project has too many edits for one backup.")
    # First, so that a reader finds it without the rest.
    return [Member(MANIFEST, _NO_TIME, len(text), text), *members]


# Restoring a backup


@dataclass(slots=True)
class _Arrived:
    """A photo that was unpacked, but is not in the database yet."""

    photo: SavedPhoto
    #: That of the new photo, if the account does not have it already.
    id: UUID
    sha256: str
    size: int
    images: dict[str, bytes]


class _Archive(FileIO):
    """Refuses a list of files that would fill the memory, before it is read."""

    is_open = False

    def read(self, size: int | None = -1, /) -> bytes:
        if not self.is_open and (size or 0) > MAX_DIRECTORY_BYTES:
            raise BackupError("The backup has too many files.")
        return super().read(size)


@contextmanager
def _opened(file: Path) -> Iterator[zipfile.ZipFile]:
    with _Archive(file) as source, zipfile.ZipFile(source) as archive:
        source.is_open = True
        yield archive


def _read_manifest(archive: zipfile.ZipFile) -> Manifest:
    try:
        info = archive.getinfo(MANIFEST)
    except KeyError:
        raise BackupError("This is not a backup of an Arciva project.") from None
    if any(i.compress_type != zipfile.ZIP_STORED for i in archive.infolist()):
        raise BackupError(
            "This backup was packed again. Choose the file as Arciva made it."
        )
    if info.file_size > MAX_MANIFEST_BYTES:
        raise BackupError("The backup is damaged.")
    try:
        data = json.loads(archive.read(info))
    except (ValueError, RecursionError) as exc:
        raise BackupError("The backup is damaged.") from exc
    if not isinstance(data, dict) or data.get("format") != FORMAT:
        raise BackupError("This is not a backup of an Arciva project.")
    if not isinstance(data.get("version"), int) or data["version"] > VERSION:
        raise BackupError(
            "This backup comes from a newer Arciva. Update this one first."
        )
    try:
        return Manifest.model_validate(data)
    except ValidationError as exc:
        logger.warning("restore: %s errors in the manifest", exc.error_count())
        raise BackupError("The backup is damaged.") from exc


#: All masks and repaired parts of one project together.
MAX_IMAGE_BYTES = 512 * 1024 * 1024


def _copy(source: BinaryIO, target: Path) -> tuple[str, int]:
    digest, size = hashlib.sha256(), 0
    with target.open("wb") as file:
        while chunk := source.read(_COPY_BYTES):
            digest.update(chunk)
            size += len(chunk)
            file.write(chunk)
    return digest.hexdigest(), size


def _edit_image(archive: zipfile.ZipFile, photo_id: UUID, name: str) -> bytes | None:
    try:
        info = archive.getinfo(_image_file(photo_id, name))
    except KeyError:
        return None
    if info.file_size > edit_images.MAX_BYTES:
        raise BackupError("The backup is damaged.")
    data = archive.read(info)
    # Files are named after their content.
    if hashlib.sha256(data).hexdigest() != name:
        raise BackupError("The backup is damaged.")
    try:
        with Image.open(BytesIO(data), formats=["PNG"]) as image:
            width, height = image.size
            pixels = width * height
            if (
                max(width, height) > edit_images.MAX_SIDE
                or not 0 < pixels <= edit_images.MAX_PIXELS
            ):
                raise BackupError("The backup is damaged.")
    except (OSError, SyntaxError, Image.DecompressionBombError) as exc:
        raise BackupError("The backup is damaged.") from exc
    return data


#: 65 colors per side, with three numbers of 4 bytes.
MAX_TABLE_BYTES = 65**3 * 12


def _unpack_tables(
    archive: zipfile.ZipFile, storage: PosixStorage, photos: list[SavedPhoto]
) -> None:
    """Nothing has to be undone: the worker deletes tables that no edits need."""
    contents = {name for photo in photos for name in photo.lookup_tables()}
    for content in contents:
        try:
            info = archive.getinfo(_table_file(content))
        except KeyError:
            continue
        if info.file_size > MAX_TABLE_BYTES:
            raise BackupError("The backup is damaged.")
        table = archive.read(info)
        # Files are named after their content.
        if hashlib.sha256(table).hexdigest() != content:
            raise BackupError("The backup is damaged.")
        try:
            arciva_imaging.cube_file(table, "")
        except ValueError as exc:
            raise BackupError("The backup is damaged.") from exc
        lookup_tables.store(storage, table)


def unpack(
    file: Path, storage: PosixStorage, max_photo_bytes: int
) -> tuple[Manifest, list[_Arrived]]:
    """Puts the photos where the worker looks for uploads.

    Raises BackupError and leaves nothing behind if anything is wrong with the file.
    """
    arrived: list[_Arrived] = []
    started: list[UUID] = []
    image_bytes = 0
    try:
        with _opened(file) as archive:
            manifest = _read_manifest(archive)
            sizes = [archive.getinfo(photo.file).file_size for photo in manifest.photos]
            if sum(sizes) > file.stat().st_size:
                # The same file many times would fill the disk.
                raise BackupError("The backup is damaged.")
            for photo in manifest.photos:
                info = archive.getinfo(photo.file)
                if info.file_size > max_photo_bytes:
                    limit = max_photo_bytes // (1024 * 1024)
                    raise BackupError(
                        f"{photo.name} is larger than the {limit} MB that this server "
                        "allows (MAX_UPLOAD_MB)."
                    )
                new_id = uuid4()
                started.append(new_id)
                # Reading to the end also compares the checksum.
                with archive.open(info) as source:
                    sha, size = _copy(source, storage.temp_path_for(str(new_id)))
                images = {
                    name: data
                    for name in photo.image_names()
                    if (data := _edit_image(archive, photo.id, name)) is not None
                }
                image_bytes += sum(len(data) for data in images.values())
                if image_bytes > MAX_IMAGE_BYTES:
                    # They stay in memory until the photos are known.
                    raise BackupError("The masks of this backup are too large.")
                arrived.append(_Arrived(photo, new_id, sha, size, images))
            _unpack_tables(archive, storage, manifest.photos)
        return manifest, arrived
    except BaseException as exc:
        for new_id in started:
            storage.remove_temp(new_id)
        if isinstance(exc, (zipfile.BadZipFile, KeyError, EOFError, RuntimeError)):
            raise BackupError("The backup is damaged or not complete.") from exc
        raise


def _turned(
    adjustments: schemas.QuickFixAdjustments | None, quarters: int
) -> dict[str, Any] | None:
    quick_fix = (
        adjustments.model_dump(mode="json", exclude_none=True) if adjustments else None
    )
    return turn_edits({"quick_fix": quick_fix}, quarters) if quick_fix else None


def _keep_images(storage: PosixStorage, asset_id: UUID, images: dict[str, bytes]):
    folder = storage.edit_images(asset_id)
    for name, data in images.items():
        path = folder / f"{name}.png"
        if path.exists():
            continue
        folder.mkdir(parents=True, exist_ok=True)
        part = folder / f"{name}.{uuid4().hex}.part"
        part.write_bytes(data)
        part.replace(path)


#: A file of its shot could have stayed behind, which shows a document. If the user
#: has said that it is not from a phone, that counts.
_NEEDS_OF_OLD: dict[str, schemas.Needs] = {PHONE: "yes", UNKNOWN: ai_consent.DOUBT}


async def _asset_for(
    db: AsyncSession, storage: PosixStorage, user_id: UUID, item: _Arrived
) -> tuple[models.Asset, bool]:
    """The photo, and whether the worker has to process it.

    A photo that the account already has keeps its date, texts, orientation,
    source and kind.
    """
    photo = item.photo
    # Archives of earlier versions do not say whether a photo is from a phone, or not
    # whether it needs more because of a file that stayed behind.
    is_told = "needs_consent" in photo.model_fields_set
    source = photo.source if is_told else photo.source or UNKNOWN
    asset = models.Asset(
        id=item.id,
        user_id=user_id,
        original_filename=photo.name,
        mime=photo.mime,
        size_bytes=item.size,
        status=models.AssetStatus.QUEUED,
        queued_at=datetime.now(timezone.utc),
        format=detect_asset_format(photo.name, photo.mime) or "UNKNOWN",
        taken_at=photo.taken_at,
        date_chosen=True if photo.taken_at else None,
        turn=photo.turn,
        texts=(
            photo.texts.model_dump(mode="json", exclude_unset=True)
            if photo.texts
            else None
        ),
        film=photo.film.known() or None if photo.film else None,
        place=photo.place.model_dump() if photo.place else None,
        keywords=photo.keywords,
        source=source,
        kind=photo.kind,
        kind_by=photo.kind_by if photo.kind else None,
        keep=photo.keep or None,
        needs_consent=None if is_told else _NEEDS_OF_OLD.get(source),
    )
    key, existing = await find_content_key(db, asset, item.sha256)
    if existing is None:
        asset.sha256 = key
        db.add(asset)
        await db.flush()
        return asset, True
    existing.trashed_at = None
    if storage.has_original(existing.storage_uri):
        storage.remove_temp(item.id)
        return existing, False
    # Its first upload never arrived in full.
    storage.temp_path_for(str(item.id)).replace(storage.temp_path_for(str(existing.id)))
    existing.status = models.AssetStatus.QUEUED
    existing.queued_at = datetime.now(timezone.utc)
    return existing, True


async def _remember_folders(
    db: AsyncSession, asset: models.Asset, paths: list[str]
) -> None:
    folder = models.AssetFolder
    known = set(
        await db.scalars(select(folder.path).where(folder.asset_id == asset.id))
    )
    for path in paths:
        entry = remember_folder(asset, path)
        if entry and entry.path not in known:
            known.add(entry.path)
            db.add(entry)


async def _count_references(
    db: AsyncSession, user_id: UUID, assets: Iterable[models.Asset]
) -> None:
    """An existing photo may already belong to several projects."""
    link = models.ProjectAsset
    for group in batched(assets, _REFERENCE_BATCH):
        rows = await db.execute(
            select(link.asset_id, func.count())
            .where(
                belongs_to(link.user_id, user_id),
                link.asset_id.in_([asset.id for asset in group]),
            )
            .group_by(link.asset_id)
        )
        counts = dict(rows.all())
        for asset in group:
            # At least the link in the new project has just been flushed.
            asset.reference_count = counts[asset.id]


async def restore(
    db: AsyncSession,
    storage: PosixStorage,
    manifest: Manifest,
    arrived: list[_Arrived],
    *,
    user_id: UUID,
) -> models.Project:
    """Makes a new project of the backup. Other projects stay as they are."""
    saved = manifest.project
    waiting: list[str] = []
    try:
        project = models.Project(
            user_id=user_id,
            title=saved.title,
            client=saved.client,
            note=saved.note,
            tags=saved.tags,
            archived_at=datetime.now(timezone.utc) if saved.archived else None,
        )
        db.add(project)
        await db.flush()

        assets: dict[UUID, models.Asset] = {}
        links: dict[UUID, models.ProjectAsset] = {}
        for item in arrived:
            photo = item.photo
            asset, is_new = await _asset_for(db, storage, user_id, item)
            if asset.id in links:
                raise BackupError("The backup is damaged.")
            if is_new:
                waiting.append(str(asset.id))
            assets[photo.id] = asset
            await ai_consent.demand(db, asset, photo.needs_consent)
            await _remember_folders(db, asset, photo.folders)
            link = links[asset.id] = models.ProjectAsset(
                project_id=project.id,
                asset_id=asset.id,
                user_id=user_id,
                added_at=photo.added_at,
                is_preview=photo.is_preview,
                preview_order=photo.preview_order,
            )
            db.add(link)
            await db.flush()
            quarters = (asset.turn or 0) - (photo.turn or 0)
            _keep_images(storage, asset.id, item.images)
            state = models.MetadataState(
                link_id=link.id,
                rating=photo.rating,
                rating_basis=(
                    photo.rating_basis
                    and {
                        **photo.rating_basis.model_dump(mode="json"),
                        "rating": photo.rating,
                    }
                ),
                color_label=photo.color_label,
                picked=photo.picked,
                rejected=photo.rejected,
                edits=_turned(photo.adjustments, quarters),
            )
            if not has_rating(state):
                # Set by the values above. Nobody has taken marks away here.
                state.marked_at = None
            db.add(state)
            db.add_all(
                models.EditVersion(
                    link_id=link.id,
                    name=version.name,
                    edits=_turned(version.adjustments, quarters) or {"quick_fix": {}},
                )
                for version in photo.versions
            )
        await quick_fixes.edits_arrived(
            db,
            [
                assets[photo.id].id
                for photo in manifest.photos
                if photo.id in assets and (photo.adjustments or photo.versions)
            ],
        )
        await _list_tables(db, storage, user_id, manifest.photos)
        _restack(arrived, assets, links)
        await db.flush()
        await _count_references(db, user_id, assets.values())
        await db.commit()
    except BaseException:
        await db.rollback()
        discard(storage, arrived)
        raise

    for asset_id in waiting:
        try:
            await jobs.enqueue("ingest_asset", asset_id)
        except Exception:
            # The worker looks for waiting photos by itself.
            logger.exception("restore: enqueue failed asset=%s", asset_id)
            break
    await sync_project_pairs(db, project.id)
    logger.info(
        "restore: project=%s photos=%s new=%s", project.id, len(arrived), len(waiting)
    )
    return project


async def _list_tables(
    db: AsyncSession, storage: PosixStorage, user_id: UUID, photos: list[SavedPhoto]
) -> None:
    """Offers the lookup tables of the photos, unless the account has them already."""
    wanted = {c: name for photo in photos for c, name in photo.lookup_tables().items()}
    known = set(
        await db.scalars(
            select(models.LookupTable.content).where(
                models.LookupTable.user_id == user_id
            )
        )
    )
    db.add_all(
        models.LookupTable(user_id=user_id, name=name, content=content, source="file")
        for content, name in wanted.items()
        if content not in known and storage.lookup_table(content).is_file()
    )


def _restack(
    arrived: Iterable[_Arrived],
    assets: dict[UUID, models.Asset],
    links: dict[UUID, models.ProjectAsset],
) -> None:
    stacks: dict[UUID, list[UUID]] = defaultdict(list)
    for item in arrived:
        if item.photo.stack:
            stacks[item.photo.stack].append(item.photo.id)
    for cover, members in stacks.items():
        if len(members) < 2:
            continue
        # The photo on top may have been removed from the project.
        top = assets[cover if cover in members else members[0]].id
        for member in members:
            links[assets[member].id].stack_id = top


def discard(storage: PosixStorage, arrived: Iterable[_Arrived]) -> None:
    for item in arrived:
        storage.remove_temp(item.id)
        shutil.rmtree(storage.edit_images(item.id), ignore_errors=True)


async def delete_lost_files(db: AsyncSession, storage: PosixStorage) -> None:
    """Files of backups that were being restored when the server was stopped."""
    before = (datetime.now(timezone.utc) - UPLOAD_TIME).timestamp()
    for path in list(storage.uploads.iterdir()):
        try:
            file_id = UUID(path.stem)
            old = path.stat().st_mtime < before
        except (ValueError, FileNotFoundError):
            continue
        if not old or path.suffix not in (SUFFIX, ".upload"):
            continue
        if path.suffix == ".upload" and await db.scalar(
            select(models.Asset.id).where(models.Asset.id == file_id),
            execution_options=INCLUDE_DELETED,
        ):
            continue
        logger.info("restore: deleting a lost file: %s", path.name)
        path.unlink(missing_ok=True)
