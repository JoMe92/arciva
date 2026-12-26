"""Folders of this computer, for the window of the desktop application."""

from __future__ import annotations

import asyncio
from pathlib import PurePosixPath

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from .. import models, schemas
from ..db import get_db
from ..security import get_current_user
from ..services.window_folders import (
    FolderError,
    WindowFolders,
    checksum,
    folders_of_window,
)

router = APIRouter(prefix="/v1/window-folders", tags=["window"])

#: What a page may show. Anything else is only a download, as a file from a folder must
#: not run in the page.
_PICTURES = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".bmp": "image/bmp",
}


def _refused(exc: FolderError) -> HTTPException:
    return HTTPException(exc.status, str(exc))


@router.post("", response_model=schemas.WindowFolderOut)
async def choose_folder(
    x_arciva_window: str = Header(default=""),
    folders: WindowFolders = Depends(folders_of_window),
    db: AsyncSession = Depends(get_db, scope="function"),
    current_user: models.User = Depends(get_current_user),
):
    """Opens the dialog of the system, and answers when it is closed."""
    if not folders.is_key(x_arciva_window):
        raise HTTPException(403, "Only the window on this computer can do that.")
    user_id = current_user.id
    # Somebody may look for the folder for minutes, in which others need the database.
    await db.close()
    try:
        chosen = await folders.choose(user_id)
    except FolderError as exc:
        raise _refused(exc) from exc
    if chosen is None:
        return schemas.WindowFolderOut()
    return schemas.WindowFolderOut(id=chosen.id, name=chosen.name)


@router.post("/content", response_model=schemas.WindowFolderContent)
async def folder_content(
    body: schemas.WindowFile,
    folders: WindowFolders = Depends(folders_of_window),
    current_user: models.User = Depends(get_current_user),
):
    """What is directly in a folder."""
    try:
        files, inside = await asyncio.to_thread(
            folders.content, current_user.id, body.folder, body.path
        )
    except FolderError as exc:
        raise _refused(exc) from exc
    return schemas.WindowFolderContent(
        files=[
            schemas.WindowFolderFile(name=f.name, size=f.size, modified=f.modified)
            for f in files
        ],
        folders=inside,
    )


@router.post("/checksum", response_model=schemas.WindowFileChecksum)
async def file_checksum(
    body: schemas.WindowFile,
    folders: WindowFolders = Depends(folders_of_window),
    current_user: models.User = Depends(get_current_user),
):
    try:
        path = await asyncio.to_thread(
            folders.file, current_user.id, body.folder, body.path
        )
        return schemas.WindowFileChecksum(sha256=await checksum(path))
    except FolderError as exc:
        raise _refused(exc) from exc


@router.get("/download")
async def download_file(
    folder: str = Query(max_length=100),
    path: str = Query(max_length=4000),
    folders: WindowFolders = Depends(folders_of_window),
    current_user: models.User = Depends(get_current_user),
):
    """A file, for the tiles of the import and for catalogs of other apps."""
    try:
        found = await asyncio.to_thread(folders.file, current_user.id, folder, path)
    except FolderError as exc:
        raise _refused(exc) from exc
    picture = _PICTURES.get(PurePosixPath(path).suffix.lower())
    return FileResponse(
        found,
        media_type=picture or "application/octet-stream",
        filename=None if picture else found.name,
        headers={"Cache-Control": "no-store"},
    )
