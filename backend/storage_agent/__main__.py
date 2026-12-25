"""``arciva storage``: the computer or NAS at home that keeps the originals."""

from __future__ import annotations

import argparse
import asyncio
import logging
import logging.handlers
import signal
import sys
from dataclasses import asdict, fields, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.app.version import VERSION
from backend.desktop.helping import only_one, read_status, write_status
from backend.helper.login import ConnectError, computer_name

from . import limits, login
from .program import Status, StorageProgram, agree_to_less, journal
from .vault import Vault

_FOLDER = "storage"
_LOOK_SECONDS = 5.0

_STATES = {
    "connecting": "Connecting",
    "connected": "Connected",
    "unconfirmed": "Waits until the owner confirms the words in the settings",
    "outdated": "The server and this program do not fit. Update the older one",
    "unreachable": "The server does not answer. Trying again",
    "refused": "The server refuses this storage",
    "clock": "The clock of this computer or of the server is wrong",
    "drive_gone": "The folder with the originals is not there",
    "taken_over": "Another server uses this folder now. Nothing is changed any more",
    "full": "There is too little free space. New photos stay on the server",
}


def folder_of(data_dir: Path) -> Path:
    return data_dir / _FOLDER


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="arciva storage",
        description="Keeps the originals of an Arciva that runs somewhere else.",
    )
    parser.add_argument("--data-dir", type=Path, help="folder for the login and logs")
    actions = parser.add_subparsers(dest="action")
    actions.add_parser("run", help="work until it is ended (default)")
    connect = actions.add_parser("connect", help="connect this storage once")
    connect.add_argument("--server", required=True, help="https://photos.example.org")
    connect.add_argument("--code", required=True, help="from Settings, Devices")
    connect.add_argument(
        "--folder", required=True, type=Path, help="where the originals go"
    )
    connect.add_argument("--name", help="what this storage is called there")
    connect.add_argument(
        "--take-over",
        action="store_true",
        help="another Arciva has used the folder until now, and stops doing so",
    )
    actions.add_parser("words-match", help="the six words are the same on both sides")
    actions.add_parser("status", help="how it is doing")
    agree = actions.add_parser("agree", help="let the server put aside many photos")
    agree.add_argument("--number", type=int, help="how many (default: all that wait)")
    agree.add_argument(
        "--backups",
        action="store_true",
        help="fewer photos in the backups are right, so old ones may be deleted",
    )
    limit = actions.add_parser("limits", help="show or change what the server may do")
    limit.add_argument("--read-gb-a-day", type=float, help="originals it may read")
    limit.add_argument("--aside-a-day", type=int, help="photos it may put aside")
    limit.add_argument(
        "--aside-percent", type=float, help="the same as a part of the library"
    )
    limit.add_argument("--reserve-gb", type=float, help="space that stays free")
    actions.add_parser("check", help="read the folder and all backups again")
    actions.add_parser("disconnect", help="end the connection. All files stay")
    return parser


def _clean(text: Any) -> str:
    """What a server says must not control the terminal."""
    return "".join(c if c.isprintable() else "?" for c in str(text))[:300]


def _say_words(known: login.Login) -> None:
    print(
        f"\n    {known.words}\n\n"
        "The server shows six words as well, in Settings, Devices. Compare them.\n"
        "Other words mean that somebody is between you and your server.\n"
    )


async def _connect(options: argparse.Namespace, folder: Path) -> int:
    place = options.folder.expanduser().absolute()
    if login.load(folder):
        print("This storage is connected already. Use `disconnect` first.")
        return 1
    if not place.is_dir():
        print(f"There is no folder {place}. Create it, or connect its drive.")
        return 1
    # The address is wrong more often than the folder, which should not change then.
    login.safe_address(options.server)
    had_mark = bool(Vault.marks_of(place))
    mark = Vault.prepare(place, take_over=options.take_over)
    known = await login.connect(
        options.server,
        options.code,
        options.name or computer_name(),
        place,
        mark,
        datetime.now(timezone.utc).isoformat(),
    )
    login.save(folder, known)
    print(f"Connected with {known.server} as {_clean(known.name)}.")
    if had_mark and not options.take_over:
        print(
            "An Arciva has used this folder before. If it still runs as a server, end "
            "it, or connect again with --take-over."
        )
    _say_words(known)
    if not sys.stdin.isatty():
        print("If they are the same, run `arciva storage words-match`.")
        return 0
    if input("Are they the same? (yes/no) ").strip().lower() not in ("y", "yes"):
        await _disconnect(folder)
        print("The connection was ended. Nothing was sent.")
        return 1
    login.save(folder, replace(known, confirmed=True))
    print("Good. Say so in the settings of the server too, then run `arciva storage`.")
    return 0


async def _disconnect(folder: Path) -> bool:
    known = login.load(folder)
    if known is None:
        return True
    told = await _tell_goodbye(known, folder)
    login.forget(folder)
    return told


async def _tell_goodbye(known: login.Login, folder: Path) -> bool:
    program = StorageProgram(known, folder)
    try:
        async with program._client() as client:
            await program._request(client, "DELETE", "/me")
    except Exception as exc:
        logging.getLogger("arciva.storage").info("not told: %s", type(exc).__name__)
        return False
    return True


def _show_status(folder: Path) -> int:
    known = login.load(folder)
    if known is None:
        print("Not connected. Use `arciva storage connect`, see docs/home-storage.md.")
        return 1
    with only_one(folder) as is_free:
        runs = not is_free
    names = {field.name for field in fields(Status)}
    found = {k: v for k, v in read_status(folder).items() if k in names}
    status = Status(**found)
    print(f"Server:   {known.server}")
    print(f"Folder:   {known.folder}")
    if not known.confirmed:
        print("State:    Nobody has compared the words here")
        _say_words(known)
        return 1
    state = _STATES.get(status.state, status.state) if runs else "Does not run"
    print(f"State:    {state}")
    if status.problem:
        print(f"Problem:  {_clean(status.problem)}")
    print(f"Contact:  {_local(status.last_contact)}")
    print(f"Photos:   {status.photos}, stored since the start: {status.stored}")
    backups = StorageProgram(known, folder).backups
    there = backups.all()
    print(f"Backups:  {len(there)}, the last one from {_when(there)}")
    for warning in backups.warnings(datetime.fromisoformat(known.since)):
        print(f"Warning:  {warning}")
    if status.incoming:
        print(f"Incoming: {status.incoming} photos")
    if status.incoming_problem:
        print(f"Warning:  {_clean(status.incoming_problem)}")
    if status.must_agree:
        print(
            f"Warning:  The server wants to put aside {status.must_agree} photos, more "
            "than usual.\n          Run `arciva storage agree` if you have deleted them."
        )
    return 0


def _local(moment: str | None) -> str:
    if moment is None:
        return "none yet"
    return datetime.fromisoformat(moment).astimezone().strftime("%Y-%m-%d %H:%M")


def _when(there: list[Any]) -> str:
    return there[0][0].astimezone().strftime("%Y-%m-%d %H:%M") if there else "never"


def _agree(options: argparse.Namespace, folder: Path) -> int:
    if options.backups:
        agree_to_less(folder)
        print("Older backups may be deleted again.")
        return 0
    waiting = read_status(folder).get("must_agree") or 0
    number = options.number if options.number is not None else waiting
    if number <= 0:
        print("Nothing waits.")
        return 0
    limits.agree(folder, number)
    print(
        f"{number} more photos may be put aside until tomorrow. They stay in the folder "
        "arciva-removed for 30 days."
    )
    return 0


def _limits(options: argparse.Namespace, folder: Path) -> int:
    names = ("read_gb_a_day", "aside_a_day", "aside_percent", "reserve_gb")
    given = {n: v for n in names if (v := getattr(options, n)) is not None}
    if any(value < 0 for value in given.values()):
        print("A limit cannot be less than 0.")
        return 1
    known = limits.change_limits(folder, **given) if given else None
    known = known or limits.read_limits(folder)
    print(f"The server may read {known.read_gb_a_day:g} GB a day.")
    print(
        f"It may put aside {known.aside_a_day} photos a day, or "
        f"{known.aside_percent:g} % of all, whichever is more."
    )
    print(f"{known.reserve_gb:g} GB stay free.")
    return 0


def _check(folder: Path) -> int:
    known = login.load(folder)
    if known is None:
        print("Not connected.")
        return 1
    program = StorageProgram(known, folder)
    program.vault.check()
    print(f"The folder is the right one, with {sum(1 for _ in program.vault.photos())}")
    print("photos. The server compares each of them once in three months.")
    damaged = 0
    for arrived, backup in program.backups.all():
        try:
            program.backups._check(backup.folder)
        except Exception:
            damaged += 1
            print(f"Damaged: the backup {backup.folder.name}")
        else:
            print(f"Good:    the backup of {arrived.astimezone():%Y-%m-%d %H:%M}")
    return 1 if damaged else 0


def _log_to(folder: Path) -> None:
    folder.mkdir(parents=True, exist_ok=True)

    def file(name: str, size: int, count: int) -> logging.Handler:
        return logging.handlers.RotatingFileHandler(
            folder / name, maxBytes=size, backupCount=count, encoding="utf-8"
        )

    screen = logging.StreamHandler()
    screen.setLevel(logging.WARNING)
    logging.basicConfig(
        level=logging.INFO,
        handlers=[file("storage.log", 1_000_000, 3), screen],
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
        force=True,
    )
    logging.getLogger("httpx").setLevel(logging.WARNING)
    # Kept for longer, as it tells where each photo went.
    own = file("journal.log", 20_000_000, 10)
    own.setFormatter(logging.Formatter("%(asctime)s %(message)s"))
    journal.handlers = [own]
    journal.propagate = False


async def _run(folder: Path) -> int:
    ended = asyncio.Event()
    loop = asyncio.get_running_loop()
    for name in ("SIGINT", "SIGTERM", "SIGBREAK"):
        if number := getattr(signal, name, None):
            signal.signal(number, lambda *_: loop.call_soon_threadsafe(ended.set))
    stop = asyncio.create_task(ended.wait())
    shown = ""

    def tell(status: Status) -> None:
        nonlocal shown
        write_status(folder, {**asdict(status), "version": VERSION})
        text = _STATES[status.state]
        if status.problem:
            text += f" ({_clean(status.problem)})"
        if text != shown:
            shown = text
            print(text, flush=True)

    waits_for = None
    while not ended.is_set():
        known = login.load(folder)
        if known is None or not known.confirmed:
            # A container starts before somebody connects it.
            reason = "not connected" if known is None else "words not compared"
            if reason != waits_for:
                waits_for = reason
                hint = "connect" if known is None else "words-match"
                print(f"Waits for `arciva storage {hint}`", flush=True)
            await asyncio.wait({stop}, timeout=_LOOK_SECONDS)
            continue
        waits_for = None
        program = StorageProgram(known, folder, on_status=tell)
        tell(program.status)
        work = asyncio.create_task(program.run())
        while not work.done() and not stop.done():
            await asyncio.wait({work, stop}, timeout=_LOOK_SECONDS)
            if login.load(folder) != known:
                break
        work.cancel()
        result = (await asyncio.gather(work, return_exceptions=True))[0]
        if isinstance(result, Exception):
            logging.getLogger("arciva.storage").error("ended", exc_info=result)
            return 1
    return 0


def main(arguments: list[str], data_dir: Path) -> int:
    options = _parser().parse_args(arguments)
    folder = folder_of(options.data_dir or data_dir).expanduser().absolute()
    action = options.action or "run"
    if action == "status":
        return _show_status(folder)
    if action == "agree":
        return _agree(options, folder)
    if action == "limits":
        return _limits(options, folder)
    if action == "check":
        return _check(folder)
    if action == "connect":
        folder.mkdir(parents=True, exist_ok=True)
        try:
            return asyncio.run(_connect(options, folder))
        except (ConnectError, OSError) as exc:
            print(_clean(exc), file=sys.stderr)
            return 1
    if action == "words-match":
        known = login.load(folder)
        if known is None:
            print("Not connected.")
            return 1
        login.save(folder, replace(known, confirmed=True))
        print("Good. Say so in the settings of the server too.")
        return 0
    if action == "disconnect":
        if not asyncio.run(_disconnect(folder)):
            print("The server does not answer. Remove this storage there as well.")
        print("Disconnected. All files stay where they are.")
        return 0
    with only_one(folder) as is_free:
        if not is_free:
            print("The storage runs already on this computer.", file=sys.stderr)
            return 1
        _log_to(folder)
        return asyncio.run(_run(folder))
