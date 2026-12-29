"""Install only a release for this build, after the window and server have closed."""

from __future__ import annotations

import asyncio
import ctypes
import hashlib
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
from collections.abc import Awaitable, Callable
from pathlib import Path

import httpx

from backend.app.services import updates


def for_window() -> DesktopUpdate | None:
    if not getattr(sys, "frozen", False):
        return None
    if sys.platform == "win32":
        return DesktopUpdate("arciva-windows-x64-setup.exe")
    if sys.platform == "linux":
        arch = {"aarch64": "arm64", "x86_64": "x64"}.get(platform.machine())
        if arch:
            return DesktopUpdate(f"arciva-linux-{arch}.tar.gz")
    return None


def _unpack(archive: Path) -> None:
    # PyInstaller includes links between libraries. They must stay inside the program.
    with tarfile.open(archive, mode="r:gz") as package:
        package.extractall(archive.parent, filter="data")
    program = archive.parent / "arciva"
    binary = program / "arciva"
    if (
        program.is_symlink()
        or binary.is_symlink()
        or not binary.is_file()
        or not os.access(binary, os.X_OK)
        or not (program / "_internal").is_dir()
    ):
        raise ValueError("incomplete program")
    archive.unlink()


def _exchange(current: Path, replacement: Path) -> None:
    """A single Linux rename. Even during a power failure the program has a name."""
    libc = ctypes.CDLL(None, use_errno=True)
    # AT_FDCWD, RENAME_EXCHANGE. Both directories are on the same file system.
    if libc.renameat2(-100, os.fsencode(current), -100, os.fsencode(replacement), 2):
        raise OSError(ctypes.get_errno(), "Cannot exchange the program folders")


def _program_folder() -> Path:
    current = Path(sys.executable).parent
    if {entry.name for entry in current.iterdir()} != {"arciva", "_internal"}:
        raise OSError("There are other files in the program folder.")
    return current


def _restart(replacement: Path, data_dir: Path, port: int) -> None:
    current = _program_folder()
    _exchange(current, replacement)
    try:
        # A relative --data-dir may now point into the previous program folder.
        subprocess.Popen(
            [sys.executable, "--data-dir", str(data_dir), "--port", str(port)],
            env={**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"},
            cwd=current,
        )
    except OSError:
        _exchange(current, replacement)
        raise


def _setup(path: Path) -> None:
    # Keep the Windows check for a download from the internet. Run the normal wizard.
    Path(f"{path}:Zone.Identifier").write_bytes(b"[ZoneTransfer]\r\nZoneId=3\r\n")
    ctypes.windll.kernel32.SetDllDirectoryW(None)
    os.startfile(path, cwd=path.parent)


class DesktopUpdate:
    def __init__(self, name: str) -> None:
        self.name = name
        self.windows = name.endswith(".exe")
        self.close: Callable[[], None] | None = None
        self.received = 0
        self.busy = False
        self.install = False
        self._folder: Path | None = None
        self._ready: str | None = None

    def discard(self) -> None:
        self._ready = None
        if self._folder:
            shutil.rmtree(self._folder, ignore_errors=True)
            self._folder = None

    async def download(
        self, version: str, cancelled: Callable[[], Awaitable[bool]]
    ) -> None:
        if self.busy or self.install:
            raise updates.DownloadError("already updating")
        if self._ready == version:
            return
        self.busy = True
        self.received = 0
        try:
            await asyncio.to_thread(self.discard)
            parent = None if self.windows else _program_folder().parent
            self._folder = Path(tempfile.mkdtemp(prefix=".arciva-update-", dir=parent))
            path = self._folder / self.name
            async with httpx.AsyncClient(timeout=30) as client:
                size, expected = await updates.package(client, version, self.name)
                url = f"{updates.RELEASES}/download/v{version}/{self.name}"
                digest = hashlib.sha256()
                async with client.stream("GET", url, follow_redirects=True) as response:
                    response.raise_for_status()
                    if response.url.scheme != "https":
                        raise ValueError("insecure download")
                    with path.open("xb") as file:
                        async for block in response.aiter_bytes(1024 * 1024):
                            if await cancelled() or self.received + len(block) > size:
                                raise ValueError("download stopped")
                            digest.update(block)
                            await asyncio.to_thread(file.write, block)
                            self.received += len(block)
                if self.received != size or digest.hexdigest() != expected:
                    raise ValueError("wrong checksum")
            if not self.windows:
                await asyncio.to_thread(_unpack, path)
            self._ready = version
        except (
            OSError,
            EOFError,
            ValueError,
            KeyError,
            TypeError,
            tarfile.TarError,
            httpx.HTTPError,
        ) as exc:
            raise updates.DownloadError from exc
        finally:
            if self._ready is None:
                await asyncio.to_thread(self.discard)
            self.busy = False

    def confirm(self, version: str) -> Callable[[], None]:
        if self._ready != version or self.install or self.close is None:
            raise ValueError("no update ready")
        self.install = True
        return self.close

    def finish(self, data_dir: Path, port: int) -> None:
        if not self.install or not self._folder:
            return
        if self.windows:
            _setup(self._folder / self.name)
        else:
            _restart(self._folder / "arciva", data_dir, port)
