"""The web server of the desktop application, in a thread next to the window."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import secrets
import socket
import sys
import threading
import urllib.request
from enum import Enum
from http.client import HTTPException
from pathlib import Path
from typing import Any, Iterator

import uvicorn

from . import networks
from .database import DatabasePlace
from .environment import Preferences
from .helping import Helping

logger = logging.getLogger("arciva.desktop")

# Only for the window on this computer.
LOCAL_PORT = 47800
# For phones and other computers, and easy to type.
NETWORK_PORT = 8000
SCOPES = ("tailscale", "home")
#: How long an entrance may stay open after the computer moved to another network.
LOOK_SECONDS = 10


def listen(host: str, port: int) -> socket.socket:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        if sys.platform == "win32":
            # Otherwise Windows lets two programs listen on one port.
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        else:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((host, port))
    except OSError:
        sock.close()
        raise
    return sock


class Answer(Enum):
    """Who has a port of this computer."""

    #: Arciva with the data of this user.
    OURS = "ours"
    #: Arciva before it could say whose it is.
    OLD = "old"
    #: Any other program, or the Arciva of another user.
    OTHER = "other"


def who_answers(port: int, secret_key: str) -> Answer:
    """Any program could take the port first and show a login that looks like ours."""
    from backend.app.services import identity

    nonce = secrets.token_urlsafe(32)
    try:
        with urllib.request.urlopen(
            f"http://127.0.0.1:{port}/health?nonce={nonce}", timeout=2
        ) as response:
            answer = json.loads(response.read(10_000))
    except (OSError, ValueError, HTTPException):
        return Answer.OTHER
    if not isinstance(answer, dict) or answer.get("app") != "arciva-desktop":
        return Answer.OTHER
    if "proof" not in answer:
        return Answer.OLD
    key = identity.public_key(secret_key)
    is_ours = identity.is_proof(key, nonce, str(answer["proof"]))
    return Answer.OURS if is_ours else Answer.OTHER


class _Server(uvicorn.Server):
    startup_done: asyncio.Event | None = None

    async def startup(self, sockets: list[socket.socket] | None = None) -> None:
        await super().startup(sockets=sockets)
        if self.startup_done:
            self.startup_done.set()

    @contextlib.contextmanager
    def capture_signals(self) -> Iterator[None]:
        """Signals are for the program, which stops all of its servers."""
        yield


def _server(app: Any, **options: Any) -> _Server:
    return _Server(
        uvicorn.Config(app, log_config=None, timeout_graceful_shutdown=3, **options)
    )


class NetworkAccess:
    """A second entrance to the same server, for the other devices of the user.

    It has one of two scopes: "tailscale" is for the devices of the tailnet, whose
    connection is encrypted. "home" is for the network in which it was turned on, too.
    In other networks, such as in a hotel, it stays closed.
    """

    def __init__(self, app: Any, preferences: Preferences, port: int) -> None:
        self.port = port
        self._app = app
        self._preferences = preferences
        self._server: _Server | None = None
        self._task: asyncio.Task[None] | None = None
        self._watcher: asyncio.Task[None] | None = None
        self._opened = asyncio.Event()
        self._addresses: tuple[str, ...] = ()
        #: Our address at home, for the moments in which the network is not known.
        self._at_home: str | None = None
        self._changing = asyncio.Lock()

    @property
    def scope(self) -> str | None:
        """What the user chose, also while it is closed because of the network."""
        scope = self._preferences.get("network_scope")
        return scope if scope in SCOPES else None

    @property
    def enabled(self) -> bool:
        return self.scope is not None

    def urls(self) -> list[str]:
        return [f"http://{address}:{self.port}" for address in self._addresses]

    async def set_scope(self, scope: str | None) -> None:
        """Raises OSError if it cannot be opened."""
        if scope is None:
            self._preferences.set("network_scope", None)
            self.close()
            return
        if scope == "home":
            network = await asyncio.to_thread(networks.home_network)
            if network:
                known = self._preferences.get("home_networks") or []
                if network not in known:
                    self._preferences.set("home_networks", [*known, network][-20:])
            else:
                # Cannot be told apart from others, so only until the next start.
                self._at_home = await asyncio.to_thread(networks.home_address)
        before = self.scope
        self._preferences.set("network_scope", scope)
        try:
            await self.adapt()
        except OSError:
            self._preferences.set("network_scope", before)
            raise
        self._opened.set()

    def _wanted(self) -> tuple[str, ...]:
        """The addresses to open now. Asks the system, which can take a while."""
        if self.scope is None:
            return ()
        wanted = [networks.tailscale_address()]
        if self.scope == "home":
            home = networks.home_address()
            network = networks.home_network()
            if network is not None:
                known = network in (self._preferences.get("home_networks") or [])
                self._at_home = home if known else None
            if home and home == self._at_home:
                wanted.append(home)
        return tuple(address for address in wanted if address)

    async def adapt(self) -> None:
        """Open or close, whichever the network of this moment asks for."""
        async with self._changing:
            wanted = await asyncio.to_thread(self._wanted)
            if wanted == self._addresses:
                return
            self.close()
            if not wanted:
                logger.info("Not reachable in this network")
                return
            if self._task:
                await self._task
            sockets: list[socket.socket] = []
            try:
                for address in wanted:
                    sockets.append(listen(address, self.port))
            except OSError:
                for sock in sockets:
                    sock.close()
                raise
            # The first server starts and ends the application.
            self._server = _server(self._app, lifespan="off")
            self._task = asyncio.create_task(self._server.serve(sockets=sockets))
            self._addresses = wanted
            logger.info("Reachable in the network at port %s", self.port)

    async def start(self) -> None:
        if self._preferences.get("network_access") and not self.scope:
            # Earlier versions opened everywhere. This one takes the network of the
            # first start for the one at home.
            self._preferences.set("network_access", None)
            with contextlib.suppress(OSError):
                await self.set_scope("home")
        self._watcher = asyncio.create_task(self._watch())

    async def _watch(self) -> None:
        """A laptop moves to other networks while the program runs."""
        while True:
            if not self.enabled and not self._addresses:
                # Only a change in Settings can open it. set_scope checks the
                # addresses itself, so the first periodic check can wait.
                self._opened.clear()
                await self._opened.wait()
            else:
                try:
                    await self.adapt()
                except OSError as exc:
                    logger.warning("Not reachable in the network: %s", exc)
            await asyncio.sleep(LOOK_SECONDS)

    def close(self) -> None:
        """Does not wait, as the request for it may have come this way."""
        self._addresses = ()
        if self._server:
            self._server.should_exit = True
            self._server = None

    async def finish(self) -> None:
        if self._watcher:
            self._watcher.cancel()
            await asyncio.gather(self._watcher, return_exceptions=True)
        self.close()
        if self._task:
            await self._task


class DesktopServer:
    def __init__(
        self,
        sock: socket.socket,
        data_dir: Path,
        *,
        network_port: int | None,
        folders: Any = None,
        update: Any = None,
    ) -> None:
        self._sock = sock
        #: `WindowFolders`, if this program shows a window.
        self._folders = folders
        self._update = update
        self._data_dir = data_dir
        self._preferences = Preferences(data_dir / "preferences.json")
        self._network_port = network_port
        self._ready = threading.Event()
        self._error: BaseException | None = None
        self._server: _Server | None = None
        self._thread = threading.Thread(target=self._run, name="server", daemon=True)

    def start(self, timeout: float = 120) -> None:
        self._thread.start()
        if not self._ready.wait(timeout):
            raise RuntimeError("The server did not start in time.")
        if self._error:
            raise RuntimeError(f"The server could not start: {self._error}")

    def stop(self) -> None:
        if self._server:
            self._server.should_exit = True
        self._thread.join(timeout=20)

    def wait(self, seconds: float) -> bool:
        """Whether the server still runs after this time."""
        self._thread.join(seconds)
        return self._thread.is_alive()

    def _run(self) -> None:
        try:
            asyncio.run(self._serve())
        except BaseException as exc:
            logger.exception("The server stopped")
            self._error = exc
        finally:
            self._ready.set()

    async def _serve(self) -> None:
        from backend.app.main import app

        access = None
        if self._network_port is not None:
            access = NetworkAccess(app, self._preferences, self._network_port)
        app.state.network_access = access
        # A server without a screen is told in the terminal what to do.
        helping = Helping(self._data_dir, self._preferences) if access else None
        app.state.helping = helping
        app.state.database_place = (
            DatabasePlace(self._data_dir, self._preferences) if access else None
        )
        # The first account needs no code there. See services/setup_code.py.
        app.state.is_window = access is not None
        app.state.window_folders = self._folders
        app.state.desktop_update = self._update

        self._server = _server(app)
        startup_done = self._server.startup_done = asyncio.Event()
        task = asyncio.create_task(self._server.serve(sockets=[self._sock]))
        # A failure before startup must wake the launcher too. Keep serving
        # while the network and any helper of this computer start.
        task.add_done_callback(lambda _: startup_done.set())
        await startup_done.wait()
        if not self._server.started:
            await task
            raise RuntimeError("see the log")
        try:
            if access:
                await access.start()
            self._ready.set()
            if helping:
                try:
                    await helping.start_if_wanted()
                except OSError:
                    logger.exception("The helper could not start")

            await task
        finally:
            if access:
                await access.finish()
