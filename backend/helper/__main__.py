"""``arciva helper``: connects this computer once, and works until it is ended."""

from __future__ import annotations

import asyncio
import logging
import logging.handlers
import os
import signal
import sys
from dataclasses import asdict
from pathlib import Path

from backend.app.logging_utils import OneLineFormatter
from backend.app.version import VERSION
from backend.desktop import autostart, helping
from backend.app.services import model_sessions
from backend.desktop.linux import icon_path
from backend.helper import hours as helping_hours
from backend.helper import login
from backend.helper.graphics import Graphics
from backend.helper.program import HelperProgram, Removed, Status
from backend.helper.tray import Tray

_STATES = {
    "connecting": "Connecting",
    "ready": "Connected, nothing to do",
    "working": "Working",
    "paused": "Paused at the server",
    "resting": "Rests after several failures",
    "outdated": "The server has another version. Install the same one here",
    "unreachable": "The server does not answer. Trying again",
    "foreign": "Another server answers at this address. Nothing is sent to it",
    "removed": "The server has removed this computer",
    "paused_here": "Paused on this computer",
    "off_hours": "Waits for the hours at which it helps",
}
#: A helper that has just been told to end may still need a moment.
_LOCK_ATTEMPTS = 20


def _show_tray(folder: Path) -> Tray | None:
    """Only on Windows. Linux has no place for it that all desktops share."""
    if sys.platform != "win32":
        return None

    def is_paused() -> bool:
        return helping.choices_of(folder).get("paused") is True

    try:
        tray = Tray(
            icon_path(),
            is_paused=is_paused,
            pause=lambda on: helping.choices_of(folder).set("paused", on),
            open_window=lambda: helping.launch(autostart.window_command(folder.parent)),
            stop=lambda: helping.ask_to_stop(folder),
        )
        tray.show()
    except Exception as exc:
        logging.getLogger("arciva.helper").warning("no sign next to the clock: %s", exc)
        return None
    logging.getLogger("arciva.helper").info("the sign next to the clock is there")
    return tray


async def _run(folder: Path, known: login.Login, background: bool) -> int:
    shown = ""
    tray = _show_tray(folder) if background else None

    def tell(status: Status) -> None:
        nonlocal shown
        helping.write_status(folder, {**asdict(status), "version": VERSION})
        text = _STATES[status.state]
        if status.server_version and status.state == "outdated":
            text += f": {status.server_version}"
        if status.problem:
            text += f" ({status.problem})"
        if status.graphics == "used":
            text += f", with {status.graphics_note}"
        elif status.graphics == "unusable":
            text += f". {status.graphics_note}"
        if tray:
            tray.tell(text)
        if not background and text != shown:
            shown = text
            print(text, flush=True)

    graphics = None
    if helping.choices_of(folder).get("graphics") is not False:
        graphics = Graphics(
            autostart.command(folder.parent, "--try-graphics"),
            folder / "graphics-crashes",
        )
        model_sessions.card = graphics.open

    def reason_to_wait() -> str | None:
        choices = helping.choices_of(folder)
        wanted = choices.get("hours"), choices.get("paused")
        return helping_hours.reason_to_wait(*wanted)

    helper = HelperProgram(
        known,
        folder,
        on_status=tell,
        graphics=graphics,
        reason_to_wait=reason_to_wait,
        originals=_originals(folder),
    )
    tell(helper.status)
    work = asyncio.create_task(helper.run())
    stop = asyncio.create_task(helping.wait_for_stop(folder))
    loop = asyncio.get_running_loop()
    for name in ("SIGINT", "SIGTERM", "SIGBREAK"):
        if number := getattr(signal, name, None):
            signal.signal(number, lambda *_: loop.call_soon_threadsafe(stop.cancel))
    await asyncio.wait({work, stop}, return_when=asyncio.FIRST_COMPLETED)
    for task in (work, stop):
        task.cancel()
    result, _ = await asyncio.gather(work, stop, return_exceptions=True)
    if tray:
        tray.hide()
    if isinstance(result, Removed):
        login.forget(folder)
        autostart.turn_off()
        return 1
    if isinstance(result, Exception):
        logging.getLogger("arciva.helper").error("ended", exc_info=result)
        return 1
    return 0


def _originals(folder: Path) -> Path | None:
    """Chosen with `--originals`, or that of `arciva storage` on this computer."""
    if chosen := helping.choices_of(folder).get("originals"):
        return Path(chosen)
    from backend.storage_agent import login as storage_login
    from backend.storage_agent.__main__ import folder_of

    known = storage_login.load(folder_of(folder.parent))
    return Path(known.folder) if known else None


def _log_to(folder: Path, background: bool) -> None:
    handlers: list[logging.Handler] = [
        logging.handlers.RotatingFileHandler(
            folder / "helper.log", maxBytes=1_000_000, backupCount=1, encoding="utf-8"
        )
    ]
    if not background:
        handlers.append(logging.StreamHandler())
        handlers[1].setLevel(logging.ERROR)
    formatter = OneLineFormatter("%(asctime)s %(levelname)s %(name)s %(message)s")
    for handler in handlers:
        handler.setFormatter(formatter)
    logging.basicConfig(level=logging.INFO, handlers=handlers, force=True)
    # Would write each request, one every second.
    logging.getLogger("httpx").setLevel(logging.WARNING)


async def _begin(
    folder: Path, server: str | None, code: str | None, name: str | None
) -> login.Login | None:
    if server and code:
        known = await login.connect(server, code, name or login.computer_name())
        login.save(folder, known)
        print(f"Connected with {known.server} as {known.name}", flush=True)
        return known
    return login.load(folder)


def main(
    data_dir: Path,
    *,
    server: str | None = None,
    code: str | None = None,
    name: str | None = None,
    disconnect: bool = False,
    background: bool = False,
    graphics: str | None = None,
    hours: str | None = None,
    originals: str | None = None,
) -> int:
    folder = helping.folder_of(data_dir)
    if hours:
        folder.mkdir(parents=True, exist_ok=True)
        helping.choices_of(folder).set("hours", None if hours == "always" else hours)
    if originals:
        folder.mkdir(parents=True, exist_ok=True)
        chosen = None if originals == "none" else str(Path(originals).absolute())
        helping.choices_of(folder).set("originals", chosen)
    if graphics:
        folder.mkdir(parents=True, exist_ok=True)
        helping.choices_of(folder).set("graphics", graphics == "on")
        (folder / "graphics-crashes").unlink(missing_ok=True)
    if disconnect:
        known = login.load(folder)
        # A running helper notices it, and ends.
        login.forget(folder)
        autostart.turn_off()
        if known and not asyncio.run(login.disconnect(known)):
            print("The server does not answer. Remove this computer there as well.")
        return 0
    for _ in range(_LOCK_ATTEMPTS):
        with helping.only_one(folder) as is_free:
            if not is_free:
                asyncio.run(asyncio.sleep(0.25))
                continue
            _log_to(folder, background)
            try:
                known = asyncio.run(_begin(folder, server, code, name))
            except login.ConnectError as exc:
                print(exc, file=sys.stderr)
                return 1
            if known is None:
                print(
                    "Not connected yet. Use --server and --code, see docs/helpers.md.",
                    file=sys.stderr,
                )
                return 1
            result = asyncio.run(_run(folder, known, background))
            logging.shutdown()
            break
    else:
        print("The helper runs already on this computer.", file=sys.stderr)
        return 1
    sys.stdout.flush()
    # Threads may still develop a photo that nobody waits for any more.
    os._exit(result)
