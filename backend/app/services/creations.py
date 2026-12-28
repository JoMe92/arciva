"""Drafts: collages, posts and other pages that a user makes of photos."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import UUID

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..constants import VIDEO_FORMATS
from ..storage import PosixStorage
from . import creation_film, creation_pages, sounds
from .derivatives import derivative_urls
from .export_jobs import load_edits_of
from .watermark import missing_letters


class CreationError(Exception):
    """Says what the user has to change."""


def photo_ids(pages: Iterable[schemas.CreationPage]) -> list[UUID]:
    """The photos on these pages, each once."""
    return list(
        dict.fromkeys(
            item.asset_id
            for page in pages
            for item in page.items
            if isinstance(item, schemas.CreationPhoto)
        )
    )


async def _own_photos(
    db: AsyncSession, user_id: UUID, ids: list[UUID]
) -> dict[UUID, models.Asset]:
    rows = await db.scalars(
        select(models.Asset).where(
            models.Asset.user_id == user_id, models.Asset.id.in_(ids)
        )
    )
    return {asset.id: asset for asset in rows}


async def find(
    db: AsyncSession, creation_id: UUID, user_id: UUID, *, trashed: bool = False
) -> models.Creation | None:
    creation = models.Creation
    return await db.scalar(
        select(creation).where(
            creation.id == creation_id,
            creation.user_id == user_id,
            (
                creation.trashed_at.is_not(None)
                if trashed
                else creation.trashed_at.is_(None)
            ),
        )
    )


async def _project_titles(
    db: AsyncSession, user_id: UUID, creations: Iterable[models.Creation]
) -> dict[UUID, str]:
    ids = {creation.project_id for creation in creations if creation.project_id}
    if not ids:
        return {}
    project = models.Project
    rows = await db.execute(
        select(project.id, project.title).where(
            project.user_id == user_id, project.id.in_(ids)
        )
    )
    return {id_: title for id_, title in rows}


def _describe(creation: models.Creation, titles: dict[UUID, str]) -> dict[str, Any]:
    return {
        "id": creation.id,
        "kind": creation.kind,
        "title": creation.title,
        "project_id": creation.project_id,
        "project_title": (
            titles.get(creation.project_id) if creation.project_id else None
        ),
        "revision": creation.revision,
        "created_at": creation.created_at,
        "updated_at": creation.updated_at,
    }


async def overview(
    db: AsyncSession,
    storage: PosixStorage,
    user_id: UUID,
    project_id: UUID | None = None,
) -> list[schemas.CreationSummary]:
    """The drafts with their first page, the last changed one first. All of them, or
    those that were started in a project."""
    creation = models.Creation
    query = (
        select(creation)
        .where(creation.user_id == user_id, creation.trashed_at.is_(None))
        .order_by(creation.updated_at.desc(), creation.id)
    )
    if project_id:
        query = query.where(creation.project_id == project_id)
    rows = list(await db.scalars(query))
    titles = await _project_titles(db, user_id, rows)
    documents = [schemas.CreationDocument.model_validate(row.document) for row in rows]
    shown = await _own_photos(
        db, user_id, photo_ids(document.pages[0] for document in documents)
    )
    thumbs = {id_: derivative_urls(asset, storage) for id_, asset in shown.items()}
    return [
        schemas.CreationSummary(
            **_describe(row, titles),
            size=document.size,
            page_count=len(document.pages),
            photo_count=len(photo_ids(document.pages)),
            first_page=document.pages[0],
            thumbs={
                id_: thumbs[id_].medium_url or thumbs[id_].thumb_url
                for id_ in photo_ids(document.pages[:1])
                if id_ in thumbs
            },
        )
        for row, document in zip(rows, documents)
    ]


async def details(
    db: AsyncSession, storage: PosixStorage, creation: models.Creation
) -> schemas.CreationOut:
    document = schemas.CreationDocument.model_validate(creation.document)
    ids = photo_ids(document.pages)
    photos = await _own_photos(db, creation.user_id, ids)
    edits = await load_edits_of(
        db, creation.user_id, set(photos), await _project_for(db, creation, photos)
    )
    titles = await _project_titles(db, creation.user_id, [creation])
    return schemas.CreationOut(
        **_describe(creation, titles),
        document=document,
        # In the trash or deleted: the editor leaves their places empty.
        missing=[id_ for id_ in ids if id_ not in photos],
        photos=[
            schemas.CreationAsset(
                id=id_,
                name=photos[id_].original_filename,
                raw=photos[id_].format == "RAW",
                video=photos[id_].format in VIDEO_FORMATS,
                width=photos[id_].width,
                height=photos[id_].height,
                edits=edits.get(id_),
                **derivative_urls(photos[id_], storage)._asdict(),
            )
            for id_ in ids
            if id_ in photos
        ],
    )


async def _project_for(
    db: AsyncSession, creation: models.Creation, photos: Iterable[UUID]
) -> UUID | None:
    """The project whose edits count, if it has all photos of the draft."""
    if not creation.project_id:
        return None
    wanted = set(photos)
    link = models.ProjectAsset
    there = await db.scalars(
        select(link.asset_id).where(
            link.project_id == creation.project_id,
            link.user_id == creation.user_id,
            link.asset_id.in_(wanted),
        )
    )
    return creation.project_id if set(there) == wanted else None


async def save(
    db: AsyncSession, creation: models.Creation, body: schemas.CreationChange
) -> bool:
    """Returns False if another device changed the draft meanwhile."""
    table = models.Creation
    result = await db.execute(
        update(table)
        .where(table.id == creation.id, table.revision == body.revision)
        .values(
            title=body.title,
            document=body.document.model_dump(mode="json"),
            revision=body.revision + 1,
            updated_at=datetime.now(timezone.utc),
        )
        .execution_options(synchronize_session=False)
    )
    await db.commit()
    await db.refresh(creation)
    return bool(result.rowcount)


def _shows(item: schemas.CreationPhoto | schemas.CreationText, ids: set[UUID]) -> bool:
    return isinstance(item, schemas.CreationPhoto) and item.asset_id in ids


async def new_export(
    db: AsyncSession,
    creation: models.Creation,
    output_format: schemas.CreationFormat,
    page: int | None = None,
    bleed: float = 0,
) -> models.ExportJob:
    """The job that makes the finished files. Raises CreationError."""
    document = schemas.CreationDocument.model_validate(creation.document)
    title = creation.title
    if bleed:
        if document.size.unit != "mm" or output_format == "MP4":
            raise CreationError("Only printed pages can have more paper around them.")
        if max(document.size.width, document.size.height) + 2 * bleed > 1200:
            raise CreationError("The page is too large for more paper around it.")
        document = creation_pages.with_bleed(document, bleed)
    if page is not None:
        if page > len(document.pages):
            raise CreationError("The draft does not have this page.")
        title = f"{title}-{page:0{len(str(len(document.pages)))}}"
        document.pages = [document.pages[page - 1]]
    ids = photo_ids(document.pages)
    if not ids:
        raise CreationError("Add a photo first.")
    photos = await _own_photos(db, creation.user_id, ids)
    if lost := len(ids) - len(photos):
        # Whole sentences, as the interface translates them.
        raise CreationError(
            f"{lost} photo is no longer in the library. "
            "Replace or remove the empty places first."
            if lost == 1
            else f"{lost} photos are no longer in the library. "
            "Replace or remove the empty places first."
        )
    clips = {id_ for id_, photo in photos.items() if photo.format in VIDEO_FORMATS}
    if clips and output_format != "MP4":
        raise CreationError(
            "Videos can only be in films. Take them out, or export a film."
        )
    if output_format == "MP4":
        for number, shown in enumerate(document.pages, start=1):
            if sum(_shows(item, clips) for item in shown.items) > 1:
                raise CreationError(
                    f"Page {number} has more than one video. Put each on its own page."
                )
        music = document.film.music if document.film else None
        if music and not await sounds.find(db, music.sound_id, creation.user_id):
            raise CreationError(
                "The music was deleted. Choose another, or make the film without."
            )
        minutes = creation_film.seconds_of(document) / 60
        if minutes > creation_film.MAX_MINUTES:
            raise CreationError(
                f"The film would take {minutes:.0f} minutes. Up to "
                f"{creation_film.MAX_MINUTES} are possible."
            )
    texts = "".join(
        item.text
        for page in document.pages
        for item in page.items
        if isinstance(item, schemas.CreationText)
    )
    if unknown := missing_letters(texts.replace("\n", "")):
        raise CreationError(f"The text cannot show these characters: {unknown}")
    settings = schemas.ExportJobSettings(
        creation=schemas.CreationExport(
            title=title, format=output_format, document=document
        )
    )
    return models.ExportJob(
        user_id=creation.user_id,
        project_id=await _project_for(db, creation, ids),
        photo_ids=[str(id_) for id_ in ids],
        settings=settings.model_dump(mode="json"),
        status=models.ExportJobStatus.QUEUED,
        progress=0,
        total_photos=len(ids),
    )


async def delete_expired(db: AsyncSession, days: int) -> None:
    before = datetime.now(timezone.utc) - timedelta(days=days)
    await db.execute(delete(models.Creation).where(models.Creation.trashed_at < before))
    await db.commit()
