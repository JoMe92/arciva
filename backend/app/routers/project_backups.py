from __future__ import annotations

import asyncio
import logging
import re
import shutil
from datetime import datetime
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..middleware import STREAMED
from ..deps import get_settings
from ..security import get_current_user
from ..services import project_backup
from ..services.originals_archive import Archive
from ..services.pairing import stacks_pairs
from ..services.storage_space import room_for
from ..storage import PosixStorage
from ..utils.archive_response import send_archive

logger = logging.getLogger("arciva.backup")

router = APIRouter(prefix="/v1/projects", tags=["projects"])


@router.get("/{project_id}/backup.zip")
async def download_backup(
    project_id: UUID,
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
    range_header: str | None = Header(None, alias="Range"),
    if_range: str | None = Header(None),
) -> StreamingResponse:
    """The photos of a project with all ratings and edits, as one file."""
    project = await db.scalar(
        select(models.Project).where(
            models.Project.id == project_id, models.Project.user_id == current_user.id
        )
    )
    if project is None:
        raise HTTPException(404, "Project not found")
    title = project.title
    manifest, files = await project_backup.collect(db, project)
    # The download can take hours; it needs no connection to the database.
    await db.close()

    def prepare() -> tuple[Archive, str]:
        archive = Archive(
            project_backup.find_members(manifest, files, PosixStorage.from_env())
        )
        return archive, archive.etag

    try:
        archive, etag = await asyncio.to_thread(prepare)
    except project_backup.BackupError as exc:
        raise HTTPException(409, str(exc)) from exc
    name = re.sub(r"[\\/:*?\"<>|\x00-\x1f]+", "-", title).strip(" .")[:80] or "project"
    filename = f"{name}-{datetime.now():%Y-%m-%d}.arciva.zip"
    return send_archive(archive, etag, filename, range_header, if_range)


@router.post(
    "/backups",
    response_model=schemas.ProjectOut,
    status_code=201,
    max_body_size=STREAMED,
)
async def restore_backup(
    request: Request,
    content_length: int | None = Header(None),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
) -> schemas.ProjectOut:
    """Make a new project of a backup, which is the body of the request."""
    user_id = current_user.id
    room = await room_for(db, user_id)
    # Unpacking a large file takes a while, in which others need the database.
    await db.close()
    storage = PosixStorage.from_env()
    file = storage.uploads / f"{uuid4()}{project_backup.SUFFIX}"
    # The photos are in the backup and next to it until everything is unpacked.
    if content_length:
        room.check(content_length)
        if shutil.disk_usage(storage.uploads).free < content_length * 2:
            raise HTTPException(507, "There is not enough space on the server.")
    try:
        with file.open("wb") as target:
            async for chunk in request.stream():
                room.take(len(chunk))
                await asyncio.to_thread(target.write, chunk)
        # Once more as much, see above.
        room.check(0 if content_length else file.stat().st_size)
        limit = get_settings().max_upload_mb * 1024 * 1024
        manifest, arrived = await asyncio.to_thread(
            project_backup.unpack, file, storage, limit
        )
        # Not needed any more, and it is as large as all photos.
        file.unlink(missing_ok=True)
        project = await project_backup.restore(
            db, storage, manifest, arrived, user_id=user_id
        )
    except project_backup.BackupError as exc:
        raise HTTPException(422, str(exc)) from exc
    except IntegrityError as exc:
        logger.warning("restore: a photo arrived twice at the same time")
        raise HTTPException(
            409, "Some of these photos are being imported right now. Try again."
        ) from exc
    finally:
        file.unlink(missing_ok=True)
    await db.refresh(project)
    return schemas.ProjectOut(
        id=project.id,
        title=project.title,
        client=project.client,
        note=project.note,
        created_at=project.created_at,
        updated_at=project.updated_at,
        asset_count=len(arrived),
        stack_pairs_enabled=await stacks_pairs(db, user_id),
        tags=project.tags or [],
        archived=project.archived_at is not None,
    )
