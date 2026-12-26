"""Folders that somebody chose in the dialog of the desktop application.

The page could read them itself, but WebView2 then asks whether "this website" may see
the files, with an address that nobody knows. So the window asks for the folder, and the
server, which runs on the same computer, reads it. The page never names a path of the
computer: it only gets the folder that was chosen, under a number that nobody can guess.
"""

from __future__ import annotations

import asyncio
import logging
import os
import re
import secrets
import sys
import threading
from collections.abc import AsyncIterator, Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from uuid import UUID

from fastapi import HTTPException, Request

from ..imaging import sha256_file
from .setup_code import is_own_window

logger = logging.getLogger("arciva.window")

#: Takes the folder to begin with, and returns the chosen one, or None.
AskForFolder = Callable[[str], str | None]

#: On Windows, `C:` is another drive, and `1.jpg:notes` a hidden part of a file.
_IN_NO_NAME = "\0\\:" if sys.platform == "win32" else "\0"

_CHUNK_BYTES = 1024 * 1024


class FolderError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class ChosenFolder:
    id: str
    name: str
    root: Path
    user_id: UUID


@dataclass(frozen=True)
class FoundFile:
    name: str
    #: None if it cannot be read.
    size: int | None
    #: Milliseconds, as in JavaScript.
    modified: int


def _name_of(root: Path) -> str:
    """A whole drive or share has no name of its own."""
    parts = [part for part in re.split(r"[\\/:]+", str(root)) if part]
    return root.name or (parts[-1] if parts else "Computer")


def _is_elsewhere(entry: os.DirEntry[str]) -> bool:
    """Links and junctions lead out of the folder, or around in circles."""
    return entry.is_symlink() or entry.is_junction()


class WindowFolders:
    def __init__(self) -> None:
        #: Only the page in the window learns it, see `backend/desktop/__main__.py`. A
        #: browser on this computer has the same address, but no dialog.
        self.key = secrets.token_urlsafe(32)
        #: Set as soon as there is a window.
        self.ask: AskForFolder | None = None
        self._asking = threading.Lock()
        self._last = ""
        self._folders: dict[str, ChosenFolder] = {}

    def is_key(self, key: str) -> bool:
        return secrets.compare_digest(key.encode(), self.key.encode())

    async def choose(self, user_id: UUID) -> ChosenFolder | None:
        """Shows the dialog and waits, which can take minutes."""
        if self.ask is None:
            raise FolderError(409, "Only the desktop application can do that.")
        if not self._asking.acquire(blocking=False):
            raise FolderError(409, "The dialog for the folder is already open.")
        try:
            path = await _in_own_thread(self.ask, self._last)
        finally:
            self._asking.release()
        if not path:
            return None
        root = await asyncio.to_thread(Path(path).resolve)
        if not await asyncio.to_thread(root.is_dir):
            raise FolderError(422, "This folder cannot be opened.")
        self._last = str(root.parent)
        chosen = ChosenFolder(secrets.token_urlsafe(24), _name_of(root), root, user_id)
        self._folders[chosen.id] = chosen
        return chosen

    def _find(self, user_id: UUID, folder_id: str, path: str) -> Path:
        chosen = self._folders.get(folder_id)
        if chosen is None or chosen.user_id != user_id:
            raise FolderError(404, "Choose the folder again.")
        parts = path.split("/") if path else []
        if any(part in ("", ".", "..") for part in parts) or any(
            sign in path for sign in _IN_NO_NAME
        ):
            raise FolderError(404, "This file is not in the folder.")
        # A link would lead out of it.
        found = chosen.root.joinpath(*parts).resolve()
        if not found.is_relative_to(chosen.root):
            raise FolderError(404, "This file is not in the folder.")
        return found

    def content(
        self, user_id: UUID, folder_id: str, path: str
    ) -> tuple[list[FoundFile], list[str]]:
        """The files and the folders directly in it."""
        files: list[FoundFile] = []
        folders: list[str] = []
        try:
            with os.scandir(self._find(user_id, folder_id, path)) as entries:
                for entry in entries:
                    if _is_elsewhere(entry):
                        continue
                    if entry.is_dir(follow_symlinks=False):
                        folders.append(entry.name)
                    elif entry.is_file(follow_symlinks=False):
                        files.append(_look_at(entry))
        except OSError as exc:
            raise FolderError(422, "This folder cannot be opened.") from exc
        # Linux allows names that are no text. Nobody could ask for them again.
        return files, [name for name in folders if _as_text(name) == name]

    def file(self, user_id: UUID, folder_id: str, path: str) -> Path:
        found = self._find(user_id, folder_id, path)
        if not found.is_file():
            raise FolderError(404, "This file is gone. Choose the folder again.")
        return found


def _as_text(name: str) -> str:
    return name.encode("utf-8", "replace").decode("utf-8")


def _look_at(entry: os.DirEntry[str]) -> FoundFile:
    name = _as_text(entry.name)
    try:
        state = entry.stat(follow_symlinks=False)
    except OSError:
        return FoundFile(name, None, 0)
    size = state.st_size if name == entry.name else None
    return FoundFile(name, size, state.st_mtime_ns // 1_000_000)


async def _in_own_thread(ask: AskForFolder, start: str) -> str | None:
    """Not in the shared ones: the end of the program would wait for the dialog."""
    loop = asyncio.get_running_loop()
    answer: asyncio.Future[str | None] = loop.create_future()

    def tell(result: str | None, error: Exception | None) -> None:
        if answer.done():
            return
        if error:
            answer.set_exception(error)
        else:
            answer.set_result(result)

    def run() -> None:
        result, error = None, None
        try:
            result = ask(start)
        except Exception as exc:
            error = exc
        try:
            loop.call_soon_threadsafe(tell, result, error)
        except RuntimeError:
            logger.info("The dialog closed after the server had ended")

    threading.Thread(target=run, name="folder-dialog", daemon=True).start()
    return await answer


def folders_of_window(request: Request) -> WindowFolders:
    """Only for the window of this computer, never for other devices or websites."""
    folders: Any = getattr(request.app.state, "window_folders", None)
    if folders is None:
        raise HTTPException(409, "Only the desktop application can do that.")
    if not is_own_window(request):
        raise HTTPException(403, "Only the window on this computer can do that.")
    return folders


async def checksum(path: Path) -> str:
    try:
        return await asyncio.to_thread(sha256_file, path)
    except OSError as exc:
        raise FolderError(422, "This file cannot be read.") from exc


async def read(path: Path, offset: int, length: int | None) -> AsyncIterator[bytes]:
    """The file from there on, without stopping the others meanwhile."""
    left = length if length is not None else sys.maxsize
    try:
        file = await asyncio.to_thread(path.open, "rb")
        try:
            await asyncio.to_thread(file.seek, offset)
            while chunk := await asyncio.to_thread(file.read, min(left, _CHUNK_BYTES)):
                left -= len(chunk)
                yield chunk
        finally:
            file.close()
    except OSError as exc:
        raise FolderError(422, "This file cannot be read.") from exc
