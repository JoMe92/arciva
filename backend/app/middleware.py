"""What every request and every answer goes through. Plain ASGI, as it costs least."""

from __future__ import annotations

import ipaddress
import re
import socket
from urllib.parse import urlsplit

from starlette.datastructures import Headers, MutableHeaders
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from backend.share.app import HEADERS as VISITOR_HEADERS

from . import security
from .deps import Settings
from .originals import LocationState
from .services import helpers
from .storage import PosixStorage

#: JSON is read into memory before the login is checked, so strangers can send it.
MAX_JSON_BYTES = 8 * 1024 * 1024
#: For routes that read their request in parts, check the login first and have their own
#: limit, which depends on the settings.
STREAMED = 2**50

#: Of the request with which another computer introduces itself.
MAX_CODE_BYTES = 4096

_READING = {"GET", "HEAD", "OPTIONS"}
#: Set by the application for the requests that it sends to itself.
OWN_REQUEST = "arciva.own_request"


def without_token(path: str) -> str:
    """The path for logs. Whoever knows the token of a gallery can open it."""
    return re.sub(r"^/(g|v1/shared)/[^/]+", r"/\1/…", path)


def _origin_of(url: str) -> str | None:
    parts = urlsplit(url.replace("{", "").replace("}", ""))
    return f"{parts.scheme}://{parts.netloc}" if parts.netloc else None


def content_security_policy(map_tiles_url: str) -> str:
    """Where a page may load code and pictures from, in case someone smuggles in HTML."""
    maps = ""
    if origin := _origin_of(map_tiles_url):
        # Some servers have several names: https://{s}.tile.example.com
        maps = " " + origin.replace("://s.", "://*.")
    return "; ".join(
        (
            "default-src 'self'",
            # The photos are developed with WebAssembly.
            "script-src 'self' 'wasm-unsafe-eval'",
            "worker-src 'self' blob:",
            "style-src 'self' 'unsafe-inline'",
            f"img-src 'self' blob: data:{maps}",
            "media-src 'self' blob:",
            "font-src 'self' data:",
            f"connect-src 'self' blob: data:{maps}",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'",
        )
    )


class ClientAddressMiddleware:
    """Takes the address of the visitor from a header that the proxy sets.

    For proxies whose `X-Forwarded-For` also has what the visitor wrote there. Anything
    but one single address is ignored, so that the address of the proxy counts.
    """

    def __init__(self, app: ASGIApp, header: str) -> None:
        self.app = app
        self._header = header.strip()

    def _address(self, scope: Scope) -> str | None:
        values = Headers(scope=scope).getlist(self._header)
        if len(values) != 1:
            return None
        try:
            address = ipaddress.ip_address(values[0].strip())
        except ValueError:
            return None
        if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
            return str(address.ipv4_mapped)
        return str(address)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in ("http", "websocket") and OWN_REQUEST not in scope:
            if address := self._address(scope):
                scope = {**scope, "client": (address, 0)}
        await self.app(scope, receive, send)


class SecurityHeadersMiddleware:
    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self._secure = settings.app_env.lower() == "prod"
        headers = {
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            # Servers of maps want to know which website asks, but not which page.
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "Permissions-Policy": "camera=(), microphone=(), payment=(), usb=()",
            "Content-Security-Policy": content_security_policy(settings.map_tiles_url),
        }
        self._headers = self._as_sent(headers)
        # Neither search engines nor other websites may learn the address, and the page
        # needs less than the application.
        self._visitor_headers = self._as_sent(
            {**headers, **VISITOR_HEADERS, "Cache-Control": "no-store"}
        )

    @staticmethod
    def _as_sent(headers: dict[str, str]) -> list[tuple[bytes, bytes]]:
        """So that nothing has to be converted for each answer."""
        return [
            (name.lower().encode("latin-1"), value.encode("latin-1"))
            for name, value in headers.items()
        ]

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Headers(scope=scope)
        forwarded = request.get("x-forwarded-proto", "").split(",")[0].strip()
        is_https = scope.get("scheme") == "https" or forwarded.lower() == "https"
        # It counts for all ports of a host. In a tailnet, everything is encrypted
        # anyway, and other programs on the same computer would become unreachable.
        host = re.sub(r":\d+$", "", request.get("host", "").lower())
        remember_https = self._secure and not host.endswith(".ts.net")
        for_visitors = scope["path"].startswith(("/g/", "/v1/shared/"))
        usual = self._visitor_headers if for_visitors else self._headers

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                own = message.get("headers", ())
                known = {name.lower() for name, _ in own}
                more = (h for h in usual if h[0] not in known)
                message["headers"] = [*own, *more]
                if is_https:
                    headers = MutableHeaders(scope=message)
                    headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
                if is_https and remember_https:
                    headers.setdefault("Strict-Transport-Security", "max-age=2592000")
            await send(message)

        await self.app(scope, receive, send_with_headers)


class SignedInMiddleware:
    """Refuses large requests of strangers before anything of them is read.

    The routes check the login only after they have read the JSON. This looks at the
    signature of the cookie, which costs nothing. The routes still check the session.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    @staticmethod
    def _is_known(scope: Scope) -> bool:
        path = scope["path"]
        if path in ("/v1/helper/connect", "/v1/storage/connect"):
            # Has only a code, and a small limit of its own.
            size = Headers(scope=scope).get("content-length", "")
            return size.isdecimal() and int(size) <= MAX_CODE_BYTES
        if path.startswith("/v1/helper/"):
            return helpers.has_signed_login(Headers(scope=scope).get("authorization"))
        if path.startswith("/v1/storage/"):
            # Its key is in the database. The routes check it before they read much.
            return "signature-input" in Headers(scope=scope)
        return security.has_signed_session(Request(scope))

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and scope["method"] not in _READING
            and scope["path"].startswith("/v1/")
            and not scope["path"].startswith("/v1/shared/")
            and not self._is_known(scope)
        ):
            response = JSONResponse({"detail": "Not authenticated"}, status_code=401)
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


class TakenOverMiddleware:
    """Refuses changes once another computer is the server.

    They would be lost, as nobody brings the two databases together again.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    @staticmethod
    def _is_change(scope: Scope) -> bool:
        return (
            scope["type"] == "http"
            and scope["method"] not in _READING
            # Not /auth/: those who only want to look still have to log in.
            and scope["path"].startswith("/v1/")
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not self._is_change(scope) or (
            PosixStorage.from_env().location.state() != LocationState.TAKEN_OVER
        ):
            await self.app(scope, receive, send)
            return
        # A helper then waits, instead of asking for an update of its program.
        is_helper = scope["path"].startswith(("/v1/helper/", "/v1/storage/"))
        response = JSONResponse(
            {
                "detail": "Another computer has taken over this library. This server "
                "accepts no more changes."
            },
            status_code=503 if is_helper else 409,
        )
        await response(scope, receive, send)


class SameOriginMiddleware:
    """Refuses changes that a page of another website asks for.

    The cookie is not sent to other websites, but browsers count other programs on the
    same host as the same site.
    """

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self._allowed = {origin.rstrip("/") for origin in settings.allowed_origins}

    def _is_allowed(self, scope: Scope) -> bool:
        if scope["method"] in _READING:
            return True
        headers = Headers(scope=scope)
        origin = headers.get("origin")
        # Browsers tell this themselves, over HTTPS and on the own computer.
        if headers.get("sec-fetch-site") in ("same-origin", "none"):
            return True
        if origin is None:
            # No browser: those always send one of both.
            return "sec-fetch-site" not in headers
        if origin.rstrip("/") in self._allowed or "*" in self._allowed:
            return True
        host = urlsplit(origin).netloc.lower()
        # Pages cannot set these names, so they are those of the server or its proxy.
        own = (headers.get("host", ""), headers.get("x-forwarded-host", ""))
        return bool(host) and host in (name.strip().lower() for name in own)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or self._is_allowed(scope):
            await self.app(scope, receive, send)
            return
        response = JSONResponse(
            {
                "detail": "This request came from another website. If this is your "
                "server, add its address to ALLOWED_ORIGINS."
            },
            status_code=403,
        )
        await response(scope, receive, send)


#: With it, the apps for phones, helpers and the storage at home say that no page asks.
CLIENT_HEADER = "sec-arciva-client"
#: Endings of names that nobody can have on the internet, or that lead only to devices of
#: their owner: the usual ones of home networks, and those of Tailscale.
_PRIVATE_NAMES = (
    ".localhost",
    ".local",
    ".localdomain",
    ".lan",
    ".home",
    ".home.arpa",
    ".internal",
    ".intranet",
    ".fritz.box",
    ".ts.net",
)
#: Enough for every server. Nobody shall fill the memory with invented ones.
_MOST_LEARNED_NAMES = 50


def _host_name(host: str) -> str:
    return re.sub(r":\d+$", "", host.strip().lower()).rstrip(".")


def _is_private(name: str) -> bool:
    """An address, or a name that no website can have."""
    try:
        ipaddress.ip_address(name.strip("[]"))
        return True
    except ValueError:
        return "." not in name or name.endswith(_PRIVATE_NAMES)


class KnownHostMiddleware:
    """Answers only to the names of the server.

    Otherwise a website could let its own name lead to this server, and ask it from the
    browser of somebody in the same network. With `ALLOWED_HOSTS`, only those names
    count. Without it, a public name counts as soon as a request shows that it really is
    the one of the server.
    """

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        names = settings.allowed_hosts.split(",")
        self._names = {_host_name(name) for name in names if name.strip()}
        self._learns = not self._names
        # For the health check of the container and the desktop application.
        self._names |= {"localhost", "127.0.0.1", "[::1]"}
        if self._learns:
            origins = (urlsplit(o).netloc for o in settings.allowed_origins)
            self._names |= {_host_name(origin) for origin in origins if origin}
            self._names.add(_host_name(socket.gethostname()))
        self._learned: set[str] = set()

    @staticmethod
    def _is_shown(scope: Scope) -> bool:
        """Pages cannot do this under a name that does not belong to the server."""
        headers = Headers(scope=scope)
        # Browsers send the first only over HTTPS, for which the server needs a certificate
        # with this name. The programs of Arciva send the second. Pages can set neither,
        # as browsers keep names with `Sec-` to themselves.
        return (
            "sec-fetch-site" in headers
            or CLIENT_HEADER in headers
            or security.has_signed_session(Request(scope))
            or helpers.has_signed_login(headers.get("authorization"))
        )

    def _is_known(self, scope: Scope) -> bool:
        name = _host_name(Headers(scope=scope).get("host", ""))
        if name in self._names or "*" in self._names or name in self._learned:
            return True
        if not self._learns:
            return False
        if _is_private(name):
            return True
        if not self._is_shown(scope):
            return False
        if len(self._learned) < _MOST_LEARNED_NAMES:
            self._learned.add(name)
        return True

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and OWN_REQUEST not in scope
            and not self._is_known(scope)
        ):
            response = JSONResponse(
                {
                    "detail": "Unknown host. If this is the name of your server, add it "
                    "to ALLOWED_HOSTS."
                },
                status_code=421,
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)
