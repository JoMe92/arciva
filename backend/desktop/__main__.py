"""``arciva`` opens a window, ``arciva serve`` runs without a screen."""

from __future__ import annotations

import argparse
import asyncio
import multiprocessing
import os
import signal
import sys
import threading
import webbrowser
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Any

if sys.argv[1:2] == ["--read-photos"]:
    # Before anything of the application is loaded, see `backend/app/decoding`.
    from backend.app.decoding.child import main as read_photos

    os._exit(read_photos(sys.argv[2:]))

if sys.argv[1:2] == ["--run-exiftool"]:
    from backend.app.exiftool_perl import main as run_exiftool

    os._exit(run_exiftool(sys.argv[2:]))

# Not relative: PyInstaller runs this file as a script.
from backend.desktop import database
from backend.desktop.check_dialog import check_closing, check_dialog
from backend.desktop.closing import protect_close
from backend.desktop.environment import (
    default_data_dir,
    prepare,
    prepare_helper,
)
from backend.desktop.linux import add_to_menu, icon_path, let_downloads_work
from backend.desktop.server import (
    LOCAL_PORT,
    NETWORK_PORT,
    Answer,
    DesktopServer,
    listen,
    who_answers,
)
from backend.desktop.window import before_show


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="arciva", description="Arciva photo archive")
    parser.add_argument(
        "mode",
        nargs="?",
        choices=[
            "window",
            "serve",
            "helper",
            "storage",
            "restore",
            "database",
            "password",
            "menu",
        ],
        default="window",
        help="window: work on this computer (default). serve: only for browsers. "
        "helper: work on the photos of an Arciva on another computer. "
        "storage: keep the originals of an Arciva that runs somewhere else, see "
        "`arciva storage --help`. "
        "restore: bring back the last backup, or take over from another server. "
        "database: show where the database is, or move it to a faster disk. "
        "password: set a new one for an account, if it was forgotten. "
        "menu: add Arciva to the menu of a Linux desktop.",
    )
    parser.add_argument("--data-dir", type=Path, help="folder for photos and database")
    parser.add_argument(
        "--host",
        default="127.0.0.1",
        help="address of `serve` (default: only this computer). 0.0.0.0 opens it to "
        "all networks without encryption.",
    )
    parser.add_argument(
        "--port",
        type=int,
        default=NETWORK_PORT,
        help="port for browsers, also of other devices (default: %(default)s)",
    )
    parser.add_argument(
        "--browser", action="store_true", help="use the browser instead of a window"
    )
    helper = parser.add_argument_group("helper")
    helper.add_argument("--server", help="address of the other Arciva")
    helper.add_argument("--code", help="shown there in Settings, Devices")
    helper.add_argument("--name", help="what this computer is called there")
    helper.add_argument(
        "--disconnect", action="store_true", help="end the connection for good"
    )
    helper.add_argument(
        "--graphics",
        choices=("on", "off"),
        help="whether to use the graphics card. It is remembered",
    )
    helper.add_argument(
        "--hours",
        help='when it helps, such as "22:00-07:00", or "always". It is remembered',
    )
    helper.add_argument(
        "--originals",
        help="the folder of the storage at home, if this computer can open it, or "
        '"none". It is remembered',
    )
    helper.add_argument("--try-graphics", action="store_true", help=argparse.SUPPRESS)
    helper.add_argument("--background", action="store_true", help=argparse.SUPPRESS)
    restore = parser.add_argument_group("restore")
    restore.add_argument(
        "--from", dest="source", type=Path, help="the folder with the backups"
    )
    restore.add_argument("--list", action="store_true", help="only show the backups")
    restore.add_argument(
        "--replace", action="store_true", help="replace what this Arciva has"
    )
    place = parser.add_argument_group("database")
    place.add_argument(
        "--move-to", type=Path, help="a folder on a disk of this computer"
    )
    place.add_argument(
        "--forget",
        action="store_true",
        help="use the usual folder again, without the database that is lost",
    )
    password = parser.add_argument_group("password")
    password.add_argument("--account", help="the email address of the account")
    password.add_argument(
        "--remove-second-factor",
        action="store_true",
        help="for somebody who lost the phone and the recovery codes",
    )
    parser.add_argument("--check-window", action="store_true", help=argparse.SUPPRESS)
    return parser


def _wait_for_end(server: DesktopServer) -> None:
    ended = threading.Event()
    for name in ("SIGINT", "SIGTERM", "SIGBREAK"):
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), lambda *_: ended.set())
    # Short waits, because Windows handles signals only in between.
    while not ended.wait(0.5) and server.wait(0):
        pass


def _serve(data_dir: Path, host: str, port: int) -> int:
    try:
        sock = listen(host, port)
    except OSError as exc:
        print(f"Port {port} cannot be used: {exc}", file=sys.stderr)
        return 1
    server = DesktopServer(sock, data_dir, network_port=None)
    server.start()
    try:
        print(f"Arciva runs at http://localhost:{port}", flush=True)
        if host in ("127.0.0.1", "localhost"):
            print(
                "Only this computer can open it. For other devices, run "
                f"`tailscale serve --bg {port}`, or see docs/desktop.md.",
                flush=True,
            )
        _wait_for_end(server)
    finally:
        server.stop()
    return 0


def _can_isolate_pages() -> bool:
    """Whether Linux lets Chromium create the sandbox for its pages."""
    if os.geteuid() == 0:
        return False
    # Ubuntu allows it only for programs it knows, and Chromium ends without it.
    restricted = Path("/proc/sys/kernel/apparmor_restrict_unprivileged_userns")
    try:
        return restricted.read_text().strip() != "1"
    except OSError:
        return True


def _show(
    url: str,
    data_dir: Path,
    check: bool,
    folders: Any = None,
    update: Any = None,
    opening: Future[tuple[Any, Any]] | None = None,
) -> bool:
    """Returns False if this computer cannot show a window.

    With `folders`, the page can open the dialog of the system for them.
    """
    try:
        import webview
    except ImportError:
        return False
    webview.settings["ALLOW_DOWNLOADS"] = True
    if sys.platform == "linux":
        try:
            let_downloads_work()
        except ImportError as exc:
            print(f"No window: {exc}", file=sys.stderr)
            return False
    if sys.platform == "linux" and not _can_isolate_pages():
        # The window shows nothing but the pages of this program.
        os.environ.setdefault("QTWEBENGINE_DISABLE_SANDBOX", "1")
    from backend.desktop.opening import OPENING

    if folders:
        # The fragment stays out of requests and logs. The page removes it.
        url = f"{url}/#window={folders.key}"
    window = webview.create_window(
        "Arciva",
        None if opening else url,
        html=OPENING if opening else None,
        width=1360,
        height=880,
        min_size=(380, 560),
        # Otherwise pywebview forbids it on the whole page, and nothing can be copied.
        text_select=True,
    )
    window.events.before_show += before_show
    if sys.platform in ("win32", "linux"):
        protect_close(window)

    def connect() -> None:
        def ask(start: str) -> str | None:
            chosen = window.create_file_dialog(webview.FileDialog.FOLDER, start)
            return chosen[0] if chosen else None

        if folders:
            folders.ask = ask
        if update:
            update.close = window.destroy

    connect()
    result: list[object] = []

    def look() -> None:
        window.events.loaded.wait(60)
        # The page is there when React has drawn something.
        for _ in range(60):
            # Not `evaluate_js`: it uses eval, which the page does not allow.
            text = window.run_js("document.getElementById('root')?.innerText")
            if text:
                result.append(text)
                break
            threading.Event().wait(0.5)
        if result and folders and not check_dialog(folders.ask, data_dir):
            print("The dialog for folders does not work.", file=sys.stderr, flush=True)
            # An open dialog would keep the window.
            os._exit(1)
        if result and not check_closing(window):
            print("Could not keep working after closing.", file=sys.stderr, flush=True)
            os._exit(1)
        window.destroy()

    if opening:
        # pywebview runs loaded listeners off the GUI thread. Only the local
        # opening screen waits here, never a later page or a reload.
        def enter() -> None:
            nonlocal folders, update
            window.events.loaded -= enter
            try:
                folders, update = opening.result()
                if window.events.closed.is_set():
                    return
                connect()
                window.load_url(f"{url}/#window={folders.key}")
            except Exception:
                if not window.events.closed.is_set():
                    if check:
                        window.destroy()
                    else:
                        window.run_js("failed()")
                return
            if check:
                look()

        window.events.loaded += enter

    try:
        webview.start(
            look if check and not opening else None,
            # Stays logged in.
            private_mode=False,
            storage_path=str(data_dir / "window"),
            gui="qt" if sys.platform == "linux" else None,
            icon=str(icon_path()) if sys.platform == "linux" else None,
        )
    except webview.errors.WebViewException as exc:
        print(f"No window: {exc}", file=sys.stderr)
        return False
    if check:
        print(f"Window shows: {result}", flush=True)
        if not result:
            raise SystemExit("The window stayed empty.")
    return True


def _window(data_dir: Path, port: int, browser: bool, check: bool) -> int:
    server = None
    try:
        sock = listen("127.0.0.1", LOCAL_PORT)
    except OSError:
        answer = who_answers(LOCAL_PORT, os.environ["SECRET_KEY"])
        if answer is Answer.OLD:
            # Two servers must not use the same data.
            print("An older Arciva still runs. Close it first.", file=sys.stderr)
            return 1
        # If another program has the port, any free one will do.
        sock = None if answer is Answer.OURS else listen("127.0.0.1", 0)
    local_port = sock.getsockname()[1] if sock else LOCAL_PORT
    url = f"http://127.0.0.1:{local_port}"
    folders = None
    update = None

    def start() -> tuple[Any, Any]:
        nonlocal server, update
        # Not above: it reads the settings, which prepare has to make first.
        from backend.app.services.window_folders import WindowFolders
        from backend.desktop.update import for_window

        own_folders = WindowFolders()
        update = None if browser else for_window()
        server = DesktopServer(
            sock, data_dir, network_port=port, folders=own_folders, update=update
        )
        server.start()
        return own_folders, update

    try:
        # A second window uses the existing server and never gets its folder key.
        # Wait for our own startup before cleanup, even when closed immediately.
        if sock and sys.platform == "win32" and not browser:
            with ThreadPoolExecutor(max_workers=1) as pool:
                opening = pool.submit(start)
                shown = _show(url, data_dir, check, opening=opening)
                if not shown:
                    opening.result()
            if opening.exception() is not None:
                return 1
        else:
            if sock:
                folders, update = start()
            shown = not browser and _show(url, data_dir, check, folders, update)
        if not shown:
            if check:
                return 1
            webbrowser.open(url)
            if server:
                print(f"Arciva runs at {url}. Press Ctrl+C to end it.", flush=True)
                _wait_for_end(server)
    finally:
        if server:
            server.stop()
        if update and not update.install:
            update.discard()
    if server and update and update.install:
        try:
            if server.wait(0):
                raise OSError("The server is still running.")
            update.finish(data_dir, port)
        except OSError:
            _tell(
                "Could not install the update. Start Arciva and try again.",
                in_window=True,
            )
            return 1
    return 0


def _storage(arguments: list[str]) -> int:
    """Has actions of its own, see `backend/storage_agent`."""
    early = argparse.ArgumentParser(add_help=False)
    early.add_argument("--data-dir", type=Path)
    known, _ = early.parse_known_args(arguments)
    data_dir = (known.data_dir or default_data_dir()).expanduser().absolute()
    prepare(data_dir / "storage")
    from backend.storage_agent.__main__ import main as keep_originals

    return keep_originals(arguments, data_dir)


def _tell(message: str, *, in_window: bool) -> None:
    print(message, file=sys.stderr)
    if in_window and sys.platform == "win32" and getattr(sys, "frozen", False):
        import ctypes

        # The program with a window has no console.
        ctypes.windll.user32.MessageBoxW(None, message, "Arciva", 0x10)


def main(arguments: list[str] | None = None) -> int:
    # A program without a console has no output, which logging needs.
    for name in ("stdout", "stderr"):
        if getattr(sys, name) is None:
            setattr(sys, name, open(os.devnull, "w", encoding="utf-8"))
    given = sys.argv[1:] if arguments is None else arguments
    if given[:1] == ["storage"]:
        return _storage(given[1:])
    parser = _parser()
    options = parser.parse_args(arguments)
    if options.mode == "menu":
        if sys.platform != "linux" or not getattr(sys, "frozen", False):
            parser.error("menu is only for the built program on Linux")
        print(f"Added {add_to_menu()}")
        return 0
    data_dir = (options.data_dir or default_data_dir()).expanduser().absolute()
    if options.mode == "helper":
        if bool(options.server) != bool(options.code):
            parser.error("--server and --code belong together")
        if options.hours and options.hours != "always":
            from backend.helper.hours import parse

            try:
                parse(options.hours)
            except ValueError:
                parser.error('--hours needs two times, such as "22:00-07:00"')
        prepare_helper(data_dir)
        if options.try_graphics:
            from backend.helper.graphics import print_trial

            return print_trial()
        from backend.helper.__main__ import main as help_other

        return help_other(
            data_dir,
            server=options.server,
            code=options.code,
            name=options.name,
            disconnect=options.disconnect,
            background=options.background,
            graphics=options.graphics,
            hours=options.hours,
            originals=options.originals,
        )
    if options.mode == "password" and not options.account:
        parser.error("--account needs the email address of the account")
    if options.mode == "database":
        return database.run(data_dir, options.move_to, options.forget)
    try:
        if options.mode == "window":
            database.move_if_wanted(data_dir)
        folder = database.folder_to_start(data_dir)
    except database.PlaceError as exc:
        _tell(str(exc), in_window=options.mode == "window")
        return 1
    prepare(data_dir, folder)
    if options.mode == "restore":
        from backend.tools.restore_backup import bring_back

        return asyncio.run(bring_back(options))
    if options.mode == "password":
        from backend.tools.set_password import ask

        return ask(options.account, options.remove_second_factor)
    if options.mode == "serve":
        return _serve(data_dir, options.host, options.port)
    return _window(data_dir, options.port, options.browser, options.check_window)


if __name__ == "__main__":
    multiprocessing.freeze_support()
    raise SystemExit(main())
