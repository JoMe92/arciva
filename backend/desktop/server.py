"""The web server of the desktop application, in a thread next to the window."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import socket
import sys
import threading
import urllib.request
from typing import Any, Iterator

import uvicorn

from .environment import Preferences

logger = logging.getLogger("arciva.desktop")

# Only for the window on this computer.
LOCAL_PORT = 47800
# For phones and other computers, and easy to type.
NETWORK_PORT = 8000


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


def is_arciva(port: int) -> bool:
    """Whether Arciva answers at this port of this computer."""
    try:
        with urllib.request.urlopen(
            f"http://127.0.0.1:{port}/health", timeout=2
        ) as response:
            return json.load(response).get("app") == "arciva-desktop"
    except (OSError, ValueError, AttributeError):
        return False


class _Server(uvicorn.Server):
    @contextlib.contextmanager
    def capture_signals(self) -> Iterator[None]:
        """Signals are for the program, which stops all of its servers."""
        yield


def _server(app: Any, **options: Any) -> _Server:
    return _Server(
        uvicorn.Config(app, log_config=None, timeout_graceful_shutdown=3, **options)
    )


class NetworkAccess:
    """A second entrance to the same server, for the other devices of the network."""

    def __init__(self, app: Any, preferences: Preferences, port: int) -> None:
        self.port = port
        self._app = app
        self._preferences = preferences
        self._server: _Server | None = None
        self._task: asyncio.Task[None] | None = None

    @property
    def enabled(self) -> bool:
        return self._server is not None

    def urls(self) -> list[str]:
        if not self.enabled:
            return []
        from backend.app.deps import _detect_local_ipv4_addresses

        return [f"http://{ip}:{self.port}" for ip in _detect_local_ipv4_addresses()]

    async def set_enabled(self, enabled: bool) -> None:
        if enabled:
            await self.open()
        else:
            self.close()
        self._preferences.set("network_access", enabled)

    async def open(self) -> None:
        if self.enabled:
            return
        if self._task:
            await self._task
        sock = listen("0.0.0.0", self.port)
        # The first server starts and ends the application.
        self._server = _server(self._app, lifespan="off")
        self._task = asyncio.create_task(self._server.serve(sockets=[sock]))
        logger.info("Reachable in the network at port %s", self.port)

    def close(self) -> None:
        """Does not wait, as the request for it may have come this way."""
        if self._server:
            self._server.should_exit = True
            self._server = None

    async def finish(self) -> None:
        self.close()
        if self._task:
            await self._task


class DesktopServer:
    def __init__(
        self,
        sock: socket.socket,
        preferences: Preferences,
        *,
        network_port: int | None,
    ) -> None:
        self._sock = sock
        self._preferences = preferences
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
        self._server = _server(app)
        task = asyncio.create_task(self._server.serve(sockets=[self._sock]))
        while not self._server.started and not task.done():
            await asyncio.sleep(0.05)
        if not self._server.started:
            await task
            raise RuntimeError("see the log")
        if access and self._preferences.get("network_access"):
            try:
                await access.open()
            except OSError as exc:
                logger.warning("Not reachable in the network: %s", exc)
        self._ready.set()
        await task
        if access:
            await access.finish()
