"""The pages and answers for visitors of a gallery."""

from __future__ import annotations

import re
import secrets
from pathlib import Path
from typing import Annotated, Any
from urllib.parse import quote, urlsplit

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from . import archive, publish, rules
from .place import Place, Shared, Visitor
from .store import Store

#: Arciva at home sends them for its own galleries as well.
HEADERS = {
    "Content-Security-Policy": "; ".join(
        (
            "default-src 'none'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data:",
            "font-src 'self'",
            "connect-src 'self'",
            "base-uri 'none'",
            "form-action 'self'",
            "frame-ancestors 'none'",
        )
    ),
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cross-Origin-Opener-Policy": "same-origin",
}
_GONE = "This gallery is not available."


class Gallery:
    """A gallery the visitor may see, and who the visitor is."""

    def __init__(self, shared: Shared, visitor: Visitor | None) -> None:
        self.shared = shared
        self.id = shared.id
        self.page = shared.page
        self.visitor = visitor


def _store(request: Request) -> Place:
    return request.app.state.store


def _limits(request: Request) -> rules.Limits:
    return request.app.state.limits


def _address(request: Request) -> str:
    return rules.network_of(request.client.host if request.client else None)


def _shared(request: Request, token: str) -> Shared:
    """The same answer for a gallery that has ended and one that never was."""
    shared = _store(request).find(token)
    if shared is None:
        raise HTTPException(404, _GONE)
    return shared


def _open_gallery(request: Request, token: str) -> Gallery:
    store, shared = _store(request), _shared(request, token)
    if shared.password_hash and not rules.may_enter(
        store.signing_key,
        shared.id,
        shared.password_hash,
        request.cookies.get(f"visit_{shared.id}"),
    ):
        raise HTTPException(403, "This gallery has a password.")
    secret = request.cookies.get(f"visitor_{shared.id}")
    return Gallery(shared, store.visitor(shared, secret))


def _named(request: Request, gallery: Gallery, what: str, count: int) -> Gallery:
    if gallery.visitor is None or not gallery.visitor.name:
        raise HTTPException(401, "Please enter your name first.")
    if not _limits(request).allow(what, str(gallery.visitor.id), count, 60):
        raise HTTPException(429, "Too many changes. Please wait a moment.")
    return gallery


def _known(request: Request, gallery: Gallery = Depends(_open_gallery)) -> Gallery:
    """For everything that is written down: it needs a name."""
    return _named(request, gallery, "write", 60)


def _choosing(request: Request, gallery: Gallery = Depends(_open_gallery)) -> Gallery:
    """Whoever taps one photo after the other is fast, and it needs no space."""
    return _named(request, gallery, "mark", 300)


def _set_cookie(
    request: Request, response: Response, name: str, value: str, seconds: int
) -> None:
    response.set_cookie(
        name,
        value,
        max_age=seconds,
        httponly=True,
        secure=_store(request).is_secure(request),
        samesite="lax",
        path=f"/v1/shared/{request.path_params['token']}",
    )


def _version(
    request: Request, gallery: Gallery, number: int, expected: int | None = None
) -> int:
    version = _store(request).version(gallery.shared, number)
    if version is None:
        raise HTTPException(404, "This photo is not in the gallery.")
    if expected is not None and version != expected:
        raise HTTPException(412, "This photo has changed. Reload the gallery.")
    return version


def _file_name(gallery: Gallery, suffix: str) -> str:
    title = re.sub(r'[\x00-\x1f\x7f<>:"/\\|?*]+', " ", gallery.page["title"]).strip(
        " ."
    )
    return f"{title or 'Gallery'}{suffix}"


def _as_download(name: str) -> str:
    return f"attachment; filename*=UTF-8''{quote(name, safe='')}"


router = APIRouter(prefix="/v1/shared/{token}")


@router.post("/visit", status_code=204)
def visit(
    request: Request, response: Response, token: str, body: rules.Password
) -> None:
    shared = _shared(request, token)
    if not shared.password_hash:
        return
    limits, who = _limits(request), f"{shared.id} {_address(request)}"
    # Whoever has many addresses must not get around the limit.
    if not (
        limits.allow("password a minute", who, 10, 60)
        and limits.allow("password an hour", who, 100, 3600)
        and limits.allow("password of all", shared.id, 300, 3600)
    ):
        raise HTTPException(429, "Too many attempts. Please try again later.")
    if not rules.is_password(body.password.strip(), shared.password_hash):
        raise HTTPException(400, "This is not the password of the gallery.")
    # Many visitors can have one address, and those who know it do not guess.
    limits.forget("password a minute", who)
    limits.forget("password an hour", who)
    key = _store(request).signing_key
    value = rules.visit_value(key, shared.id, shared.password_hash)
    _set_cookie(request, response, f"visit_{shared.id}", value, rules.VISIT_SECONDS)


@router.get("")
def read(request: Request, gallery: Gallery = Depends(_open_gallery)) -> dict[str, Any]:
    store, me = _store(request), gallery.visitor
    store.count_view(gallery.shared)
    photos = store.photos(gallery.shared, me)
    if gallery.page["downloads"]:
        size = _download_size(gallery)
        for row in photos:
            path = store.file(gallery.id, row["number"], row["version"], size)
            row["bytes"] = path.stat().st_size if path.is_file() else None
    return {
        **gallery.page,
        "ends_at": gallery.shared.ends_at,
        "complete": gallery.shared.complete,
        "downloads_paused": getattr(request.state, "traffic", {}).get("paused", False),
        "photos": photos,
        "comments": [_comment(row, gallery) for row in store.comments(gallery.shared)],
        # Without a name: what was chosen when nobody had to say one.
        "me": (
            {"name": me.name, "sent": me.sent_at is not None, "sent_at": me.sent_at}
            if me
            else None
        ),
    }


def _comment(row: dict[str, Any], gallery: Gallery) -> dict[str, Any]:
    """`row` is a comment with the ID and the name of its visitor."""
    by_owner = row["visitor_id"] is None
    me = gallery.visitor
    return {
        "id": row["id"],
        "number": row["number"],
        "version": row["version"],
        "text": row["text"],
        "shape": row["shape"],
        "created_at": row["created_at"],
        "done": bool(row["done"]),
        "by_owner": by_owner,
        "name": (gallery.page.get("sender") if by_owner else row["name"]) or None,
        "mine": bool(me and me.name) and row["visitor_id"] == me.id,
    }


@router.put("/me", status_code=204)
def introduce(
    request: Request,
    response: Response,
    body: rules.Visitor,
    gallery: Gallery = Depends(_open_gallery),
) -> None:
    # Behind some proxies, all visitors have the same address.
    if not _limits(request).allow("name", _address(request), 100, 3600):
        raise HTTPException(429, "Too many changes. Please wait a moment.")
    if gallery.visitor and gallery.visitor.name:
        _store(request).rename(gallery.shared, gallery.visitor, body.name)
        return
    secret = secrets.token_urlsafe(32)
    _store(request).add_visitor(gallery.shared, body.name, secret)
    _set_cookie(
        request, response, f"visitor_{gallery.id}", secret, 180 * rules.VISIT_SECONDS
    )


@router.put("/marks/{number}", status_code=204)
def mark(
    request: Request,
    number: int,
    body: rules.Mark,
    gallery: Gallery = Depends(_choosing),
) -> None:
    if (body.chosen and not gallery.page["selection"]) or (
        body.stars and not gallery.page["stars"]
    ):
        raise HTTPException(403, "This gallery does not ask for it.")
    version = _version(request, gallery, number, body.version)
    _store(request).mark(
        gallery.shared, gallery.visitor, number, body.chosen, body.stars, version
    )


@router.put("/marks", status_code=204)
def choose(
    request: Request, body: rules.Choice, gallery: Gallery = Depends(_choosing)
) -> None:
    if not gallery.page["selection"]:
        raise HTTPException(403, "This gallery does not ask for it.")
    numbers = sorted(set(body.numbers))
    store = _store(request)
    there = {row["number"] for row in store.photos(gallery.shared, None)}
    if not there.issuperset(numbers):
        raise HTTPException(404, "This photo is not in the gallery.")
    store.choose(gallery.shared, gallery.visitor, numbers, body.chosen)


@router.post("/send", status_code=204)
def send(
    request: Request, body: rules.Message, gallery: Gallery = Depends(_known)
) -> None:
    if not gallery.page["selection"]:
        raise HTTPException(403, "This gallery does not ask for it.")
    _store(request).send(gallery.shared, gallery.visitor, body.message)


@router.post("/comments", status_code=201)
def comment(
    request: Request, body: rules.Comment, gallery: Gallery = Depends(_known)
) -> dict[str, Any]:
    if not gallery.page["comments_allowed"]:
        raise HTTPException(403, "This gallery does not ask for it.")
    version = None
    if body.number is not None:
        version = _version(request, gallery, body.number, body.version)
    row = _store(request).add_comment(gallery.shared, gallery.visitor, body, version)
    return _comment(row, gallery)


@router.delete("/comments/{comment_id}", status_code=204)
def take_back(
    request: Request, comment_id: int, gallery: Gallery = Depends(_known)
) -> None:
    if not _store(request).take_back(gallery.shared, gallery.visitor, comment_id):
        raise HTTPException(404, "This comment does not exist.")


def _download_size(gallery: Gallery) -> str:
    """`preview` is the size of the web, `full` that of the photo."""
    size = gallery.page["downloads"]
    if not size:
        raise HTTPException(403, "The owner does not offer downloads.")
    return "full" if size == "full" else "preview"


@router.get("/photos/{number}/{size}")
def photo(
    request: Request,
    number: int,
    size: str,
    gallery: Gallery = Depends(_open_gallery),
) -> Response:
    kind = {"thumb": "thumb", "preview": "preview", "download": "download"}.get(size)
    if kind is None:
        raise HTTPException(404, "This photo is not in the gallery.")
    version = _version(request, gallery, number)
    # Asked again each time, so that a gallery that was closed is gone at once.
    headers = {"Cache-Control": "private, no-cache"}
    if kind == "download":
        kind = _download_size(gallery)
        headers["Content-Disposition"] = _as_download(
            _file_name(gallery, f"-{number:03d}.jpg")
        )
    path = _store(request).file(gallery.id, number, version, kind)
    if not path.is_file():
        raise HTTPException(404, "This photo is not in the gallery.")
    etag = f'"{number}-{version}-{kind}"'
    headers["ETag"] = etag
    if request.headers.get("If-None-Match") == etag:
        return Response(status_code=304, headers=headers)
    return FileResponse(path, media_type="image/jpeg", headers=headers)


@router.get("/download")
def download(
    request: Request,
    numbers: Annotated[
        str | None, Query(max_length=12_000, pattern=r"^\d{1,6}(,\d{1,6})*$")
    ] = None,
    gallery: Gallery = Depends(_open_gallery),
) -> StreamingResponse:
    """All photos, or those with these numbers."""
    size = _download_size(gallery)
    # Each one costs traffic, which the provider may charge for.
    if not _limits(request).allow("zip", f"{gallery.id} {_address(request)}", 30, 3600):
        raise HTTPException(429, "Too many downloads. Please try again later.")
    if not gallery.shared.complete:
        raise HTTPException(409, "The photos are still prepared.")
    store = _store(request)
    wanted = {int(number) for number in numbers.split(",")} if numbers else None
    files = [
        (
            _file_name(gallery, f"-{row['number']:03d}.jpg"),
            store.file(gallery.id, row["number"], row["version"], size),
        )
        for row in store.photos(gallery.shared, None)
        if wanted is None or row["number"] in wanted
    ]
    if wanted and not files:
        raise HTTPException(404, "This photo is not in the gallery.")
    return StreamingResponse(
        archive.stream([file for file in files if file[1].is_file()]),
        media_type="application/zip",
        headers={
            "Content-Disposition": _as_download(_file_name(gallery, ".zip")),
            "Cache-Control": "private, no-store",
        },
    )


def _is_own_page(request: Request) -> bool:
    """Other websites must not write in the name of a visitor."""
    site = request.headers.get("Sec-Fetch-Site")
    if site:
        return site == "same-origin"
    origin = request.headers.get("Origin")
    return origin is None or urlsplit(origin).netloc == request.headers.get("Host")


def create_app(folder: Path, pages: Path, home_key: str | None = None) -> FastAPI:
    """`home_key` is the SHA-256 of the key with which Arciva may publish."""
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.state.store = Store(folder)
    app.state.limits = rules.Limits()
    app.state.home_key = home_key
    publish.forget_ended(app.state.store)

    @app.middleware("http")
    async def guard(request: Request, call_next):
        response: Response | None = None
        if request.method not in ("GET", "HEAD"):
            length = request.headers.get("Content-Length", "")
            most = publish.limit_of(request.url.path, request.method)
            if not _is_own_page(request):
                response = Response("Not from this page.", 403)
            elif "Transfer-Encoding" in request.headers:
                response = Response("The length is missing.", 411)
            elif length and (
                not length.isdigit() or int(length) > (most or rules.MAX_BODY_BYTES)
            ):
                response = Response("This is too much.", 413)
        if response is None:
            response = await call_next(request)
        for name, value in HEADERS.items():
            response.headers.setdefault(name, value)
        if request.url.path.startswith(("/g/", "/v1/")):
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    app.include_router(router)
    app.include_router(publish.router)

    @app.get("/health")
    def health() -> dict[str, str]:
        return {"status": "ok", "kind": "arciva-gallery-host"}

    @app.get("/robots.txt")
    def robots() -> Response:
        return Response("User-agent: *\nDisallow: /\n", media_type="text/plain")

    @app.api_route("/g/{token}", methods=["GET", "HEAD"])
    def page(token: str) -> FileResponse:
        """The same for every link. Messengers that look at it learn nothing."""
        return FileResponse(pages / "gallery.html", media_type="text/html")

    app.mount("/assets", StaticFiles(directory=pages / "assets"), name="assets")
    return app
