"""This computer as a helper of an Arciva on another one.

The helper is a program of its own. So it goes on while the window is closed, and
developing photos for others does not slow the window down. Both talk with files in the
folder of the helper.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from backend.desktop import autostart
from backend.desktop.environment import Preferences, resources_dir

logger = logging.getLogger("arciva.desktop")

_FOLDER = "helper"
_LOCK, _STATUS, _STOP = "running.lock", "status.json", "stop"
_LOOK_SECONDS = 0.5
_WAIT_SECONDS = 15.0


def folder_of(data_dir: Path) -> Path:
    return data_dir / _FOLDER


# --- both sides ---


def choices_of(folder: Path) -> Preferences:
    """Read anew each time, as both sides may change them."""
    return Preferences(folder / "choices.json")


@contextmanager
def only_one(folder: Path) -> Iterator[bool]:
    """Whether no other helper runs. The system forgets the lock with the program."""
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / _LOCK).open("a+b") as file:
        try:
            if sys.platform == "win32":
                import msvcrt

                file.seek(0)
                msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            yield False
            return
        try:
            yield True
        finally:
            if sys.platform == "win32":
                file.seek(0)
                msvcrt.locking(file.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(file, fcntl.LOCK_UN)


def _runs(folder: Path) -> bool:
    if not (folder / _LOCK).exists():
        return False
    with only_one(folder) as is_free:
        return not is_free


def read_status(folder: Path) -> dict[str, Any]:
    try:
        status = json.loads((folder / _STATUS).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return status if isinstance(status, dict) else {}


def write_status(folder: Path, status: dict[str, Any]) -> None:
    partial = folder / f"{_STATUS}.tmp"
    try:
        partial.write_text(json.dumps(status), encoding="utf-8")
        os.replace(partial, folder / _STATUS)
    except OSError as exc:
        # Windows refuses while the other side reads it. The next one will arrive.
        logger.info("status not written: %s", exc)


def ask_to_stop(folder: Path) -> None:
    (folder / _STOP).touch()


async def wait_for_stop(folder: Path) -> None:
    """Until the window asks for the end, or the login is gone."""
    from backend.helper import login

    while not (folder / _STOP).exists() and login.load(folder):
        await asyncio.sleep(_LOOK_SECONDS)


# --- the side of the window ---


class Helping:
    """Starts and ends the helper, and knows how it is doing."""

    def __init__(self, data_dir: Path, preferences: Preferences) -> None:
        self._data_dir = data_dir
        self._folder = folder_of(data_dir)
        self._preferences = preferences
        self._changing = asyncio.Lock()

    def _state(self) -> dict[str, Any]:
        from backend.helper import login

        known = login.load(self._folder)
        status = read_status(self._folder)
        if known is None:
            was_removed = status.get("state") == "removed"
            return {"connected": False, "removed": was_removed}
        runs = _runs(self._folder)
        choices = choices_of(self._folder)
        return {
            "connected": True,
            "server": known.server,
            "name": known.name,
            "active": self.is_active,
            "with_computer": autostart.is_on(),
            "graphics": choices.get("graphics") is not False,
            "paused": choices.get("paused") is True,
            "hours": choices.get("hours"),
            "graphics_state": status.get("graphics") if runs else None,
            "graphics_note": status.get("graphics_note") if runs else None,
            "state": status.get("state", "connecting") if runs else "stopped",
            "in_work": status.get("in_work", 0) if runs else 0,
            "done": status.get("done", 0),
            "failed": status.get("failed", 0),
            "server_version": status.get("server_version"),
            "problem": status.get("problem") if runs else None,
        }

    @property
    def is_active(self) -> bool:
        return self._preferences.get("helper_active") is not False

    async def state(self) -> dict[str, Any]:
        return await asyncio.to_thread(self._state)

    async def start_if_wanted(self) -> None:
        """At the start of the window, also after an update of the program."""
        from backend.app.version import VERSION
        from backend.helper import login

        async with self._changing:
            if not self.is_active or login.load(self._folder) is None:
                return
            status = read_status(self._folder)
            if await asyncio.to_thread(_runs, self._folder):
                if status.get("version") == VERSION:
                    return
                await self._stop()
            await self._start()

    async def connect(
        self, address: str, code: str, name: str, with_computer: bool
    ) -> None:
        """Raises ``ConnectError``."""
        from backend.helper import login

        async with self._changing:
            new = await login.connect(address, code, name or login.computer_name())
            await self._stop()
            await asyncio.to_thread(login.save, self._folder, new)
            (self._folder / _STATUS).unlink(missing_ok=True)
            self._preferences.set("helper_active", True)
            # Of the connection before.
            choices_of(self._folder).set("paused", False)
            await self._start_with_computer(with_computer)
            await self._start()

    async def change(
        self,
        active: bool | None = None,
        with_computer: bool | None = None,
        graphics: bool | None = None,
        paused: bool | None = None,
        **hours: str | None,
    ) -> None:
        """Without `hours`, they stay. With None, it helps at all hours."""
        async with self._changing:
            # The helper looks at both again and again.
            if paused is not None:
                choices_of(self._folder).set("paused", paused)
            if "hours" in hours:
                choices_of(self._folder).set("hours", hours["hours"])
            if graphics is not None:
                choices_of(self._folder).set("graphics", graphics)
                # Whoever turns it on again wants it to be tried again.
                (self._folder / "graphics-crashes").unlink(missing_ok=True)
                if self.is_active and active is not False:
                    # Only read at its start. What it has in work is given to others.
                    await self._stop()
                    await self._start()
            if with_computer is not None:
                await self._start_with_computer(with_computer)
            if active is None or active == self.is_active:
                return
            self._preferences.set("helper_active", active)
            await (self._start() if active else self._stop())

    async def disconnect(self) -> bool:
        """False if the server could not be told."""
        from backend.helper import login

        async with self._changing:
            known = login.load(self._folder)
            await self._stop()
            await self._start_with_computer(False)
            told = known is None or await login.disconnect(known)
            await asyncio.to_thread(login.forget, self._folder)
            (self._folder / _STATUS).unlink(missing_ok=True)
            return told

    async def _start_with_computer(self, on: bool) -> None:
        try:
            if on:
                await asyncio.to_thread(autostart.turn_on, self._data_dir)
            else:
                await asyncio.to_thread(autostart.turn_off)
        except OSError as exc:
            logger.warning("cannot change what starts with the computer: %s", exc)

    async def _start(self) -> None:
        # What an earlier helper did not see any more, because it had crashed.
        (self._folder / _STOP).unlink(missing_ok=True)
        await asyncio.to_thread(start, self._data_dir)
        await self._wait(lambda: _runs(self._folder))

    async def _stop(self) -> None:
        if not await asyncio.to_thread(_runs, self._folder):
            return
        ask_to_stop(self._folder)
        await self._wait(lambda: not _runs(self._folder))
        (self._folder / _STOP).unlink(missing_ok=True)

    @staticmethod
    async def _wait(is_so: Any) -> None:
        end = time.monotonic() + _WAIT_SECONDS
        while time.monotonic() < end and not await asyncio.to_thread(is_so):
            await asyncio.sleep(0.1)


def start(data_dir: Path) -> None:
    """Goes on without this program."""
    launch(autostart.command(data_dir))


def launch(command: list[str]) -> None:
    options: dict[str, Any] = {}
    if sys.platform == "win32":
        options["creationflags"] = (
            subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
        )
    else:
        options["start_new_session"] = True
    # Otherwise, the built program takes itself for a part of this one.
    environment = {**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"}
    subprocess.Popen(
        command,
        cwd=resources_dir(),
        env=environment,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        close_fds=True,
        **options,
    )
