"""What surrounds the pages when the gallery host is on the internet. Plain ASGI."""

from __future__ import annotations

import ipaddress
import re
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


#: Looking goes on for so much after the downloads pause. Without an end, a stranger with
#: a link could run up any bill.
LOOKING_BYTES = 10 * 1000**3
_DOWNLOAD = re.compile(r"/v1/shared/[^/]+(/photos/[^/]+)?/download")


class TrafficLimit:
    """Pauses downloads for the rest of the day (UTC): the provider bills every GB.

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
        limit = self._store.bytes_a_day or self._limit
        paused = self._sent >= limit
        path = scope["path"]
        # Arciva always gets through, or its owner could not raise the limit.
        closed = self._sent >= limit + LOOKING_BYTES and not path.startswith(
            "/v1/host/"
        )
        if closed or (paused and _DOWNLOAD.fullmatch(path)):
            refusal = PlainTextResponse(
                "Too much was loaded today. Please try again tomorrow.",
                503,
                {"Cache-Control": "no-store"},
            )
            return await refusal(scope, receive, send)

        traffic = {"day_bytes": limit, "sent_bytes": self._sent, "paused": paused}
        scope = {**scope, "state": {**scope.get("state", {}), "traffic": traffic}}

        async def counted(message: Message) -> None:
            if message["type"] == "http.response.body":
                self._count(len(message.get("body", b"")))
            await send(message)

        await self._app(scope, receive, counted)
