"""What surrounds the pages when the gallery host is on the internet. Plain ASGI."""

from __future__ import annotations

import ipaddress
from datetime import datetime, timezone

from starlette.datastructures import Headers
from starlette.responses import PlainTextResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from .store import Store

#: Counted traffic is written down after so much, not after every photo.
_WRITE_AFTER = 1024 * 1024


class Proxy:
    """Believes the proxy of the provider who the visitor is, and that HTTPS was used.

    `X-Forwarded-For` does not count: it also has what the visitor wrote there.
    """

    def __init__(self, app: ASGIApp, header: str) -> None:
        self._app = app
        self._header = header

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            headers = Headers(scope=scope)
            values = headers.getlist(self._header)
            # Not the address of the proxy, which all visitors would share.
            client = None
            if len(values) == 1:
                try:
                    client = (str(ipaddress.ip_address(values[0].strip())), 0)
                except ValueError:
                    pass
            scope = {**scope, "client": client}
            if headers.get("X-Forwarded-Proto") == "https":
                scope["scheme"] = "https"
        await self._app(scope, receive, send)


class TrafficLimit:
    """Stops for the rest of the day (UTC), because the provider bills every GB.

    The sum is kept in the store: a machine that sleeps would forget it.
    """

    def __init__(self, app: ASGIApp, store: Store, bytes_a_day: int) -> None:
        self._app = app
        self._store = store
        self._limit = bytes_a_day
        self._day = ""
        self._sent = 0
        self._unwritten = 0

    def _start_of_day(self) -> None:
        day = datetime.now(timezone.utc).date().isoformat()
        if day != self._day:
            self._day, self._unwritten = day, 0
            self._sent = self._store.traffic(day)

    def _count(self, size: int) -> None:
        self._start_of_day()
        self._sent += size
        self._unwritten += size
        if self._unwritten >= _WRITE_AFTER:
            self._store.add_traffic(self._day, self._unwritten)
            self._unwritten = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        # The provider asks for /health all the time, and must not restart the machine.
        if scope["type"] != "http" or scope["path"] == "/health":
            return await self._app(scope, receive, send)
        self._start_of_day()
        if self._sent >= self._limit:
            refusal = PlainTextResponse(
                "Too much was loaded today. Please try again tomorrow.",
                503,
                {"Cache-Control": "no-store"},
            )
            return await refusal(scope, receive, send)

        async def counted(message: Message) -> None:
            if message["type"] == "http.response.body":
                self._count(len(message.get("body", b"")))
            await send(message)

        await self._app(scope, receive, counted)
