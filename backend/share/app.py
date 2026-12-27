"""The pages and answers for visitors of a gallery."""

from __future__ import annotations

import json
import re
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote, urlsplit

from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from . import archive, publish, rules
from .store import Store, fingerprint, now

_HEADERS = {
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

    def __init__(self, row: sqlite3.Row, visitor: sqlite3.Row | None) -> None:
        self.id: str = row["id"]
        self.page: dict[str, Any] = json.loads(row["page"])
        self.ends_at: str | None = row["ends_at"]
        self.visitor = visitor


def _store(request: Request) -> Store:
    return request.app.state.store


def _limits(request: Request) -> rules.Limits:
    return request.app.state.limits


def _address(request: Request) -> str:
    return rules.network_of(request.client.host if request.client else None)


def _gallery_row(request: Request, token: str) -> sqlite3.Row:
    """The same answer for a gallery that has ended and one that never was."""
    with _store(request).open() as db:
        row = db.execute(
            "SELECT * FROM galleries WHERE token = ?", (fingerprint(token),)
        ).fetchone()
    if row is None or (
        row["ends_at"]
        and datetime.fromisoformat(row["ends_at"]) <= datetime.now(timezone.utc)
    ):
        raise HTTPException(404, _GONE)
    return row


def _open_gallery(request: Request, token: str) -> Gallery:
    row = _gallery_row(request, token)
    if row["password_hash"] and not rules.may_enter(
        _store(request).signing_key,
        row["id"],
        row["password_hash"],
        request.cookies.get(f"visit_{row['id']}"),
    ):
        raise HTTPException(403, "This gallery has a password.")
    secret = request.cookies.get(f"visitor_{row['id']}")
    visitor = None
    if secret:
        with _store(request).open() as db:
            visitor = db.execute(
                "SELECT * FROM visitors WHERE secret = ? AND gallery_id = ?",
                (fingerprint(secret), row["id"]),
            ).fetchone()
    return Gallery(row, visitor)


def _known(request: Request, gallery: Gallery = Depends(_open_gallery)) -> Gallery:
    """For everything that is written down: it needs a name."""
    if gallery.visitor is None:
        raise HTTPException(401, "Please enter your name first.")
    if not _limits(request).allow("write", str(gallery.visitor["id"]), 60, 60):
        raise HTTPException(429, "Too many changes. Please wait a moment.")
    return gallery


def _set_cookie(
    request: Request, response: Response, name: str, value: str, seconds: int
) -> None:
    response.set_cookie(
        name,
        value,
        max_age=seconds,
        httponly=True,
        secure=request.url.scheme == "https",
        samesite="lax",
        path=f"/v1/shared/{request.path_params['token']}",
    )


def _photo(db: sqlite3.Connection, gallery: Gallery, number: int) -> sqlite3.Row:
    row = db.execute(
        "SELECT * FROM photos WHERE gallery_id = ? AND number = ?",
        (gallery.id, number),
    ).fetchone()
    if row is None:
        raise HTTPException(404, "This photo is not in the gallery.")
    return row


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
    row = _gallery_row(request, token)
    if not row["password_hash"]:
        return
    limits, who = _limits(request), f"{row['id']} {_address(request)}"
    # Whoever has many addresses must not get around the limit.
    if not (
        limits.allow("password a minute", who, 10, 60)
        and limits.allow("password an hour", who, 100, 3600)
        and limits.allow("password of all", row["id"], 300, 3600)
    ):
        raise HTTPException(429, "Too many attempts. Please try again later.")
    if not rules.is_password(body.password, row["password_hash"]):
        raise HTTPException(400, "This is not the password of the gallery.")
    key = _store(request).signing_key
    value = rules.visit_value(key, row["id"], row["password_hash"])
    _set_cookie(request, response, f"visit_{row['id']}", value, rules.VISIT_SECONDS)


@router.get("")
def read(request: Request, gallery: Gallery = Depends(_open_gallery)) -> dict[str, Any]:
    me = gallery.visitor
    with _store(request).open() as db:
        db.execute(
            "UPDATE galleries SET views = views + 1, last_viewed_at = ? WHERE id = ?",
            (now(), gallery.id),
        )
        photos = _own_marks(db, gallery)
        comments = db.execute(
            "SELECT comments.*, visitors.name FROM comments"
            " LEFT JOIN visitors ON visitors.id = visitor_id"
            " WHERE comments.gallery_id = ? ORDER BY comments.id",
            (gallery.id,),
        ).fetchall()
    return {
        **gallery.page,
        "ends_at": gallery.ends_at,
        "downloads_paused": getattr(request.state, "traffic", {}).get("paused", False),
        "photos": photos,
        "comments": [_comment(row, gallery) for row in comments],
        "me": ({"name": me["name"], "sent": me["sent_at"] is not None} if me else None),
    }


def _own_marks(db: sqlite3.Connection, gallery: Gallery) -> list[dict[str, Any]]:
    """The photos with what this visitor said. Others' marks are not told."""
    me = gallery.visitor
    rows = db.execute(
        "SELECT photos.number, version, width, height, COALESCE(stars, 0) AS stars,"
        " COALESCE(chosen, 0) AS chosen FROM photos"
        " LEFT JOIN marks ON marks.number = photos.number AND visitor_id = ?"
        " WHERE gallery_id = ? ORDER BY position",
        (me["id"] if me else None, gallery.id),
    )
    return [{**dict(row), "chosen": bool(row["chosen"])} for row in rows]


def _comment(row: sqlite3.Row, gallery: Gallery) -> dict[str, Any]:
    by_owner = row["visitor_id"] is None
    me = gallery.visitor
    return {
        "id": row["id"],
        "number": row["number"],
        "version": row["version"],
        "text": row["text"],
        "shape": json.loads(row["shape"]) if row["shape"] else None,
        "created_at": row["created_at"],
        "done": bool(row["done"]),
        "by_owner": by_owner,
        "name": gallery.page.get("sender") if by_owner else row["name"],
        "mine": me is not None and row["visitor_id"] == me["id"],
    }


@router.put("/me", status_code=204)
def introduce(
    request: Request,
    response: Response,
    body: rules.Visitor,
    gallery: Gallery = Depends(_open_gallery),
) -> None:
    if not _limits(request).allow("name", _address(request), 20, 3600):
        raise HTTPException(429, "Too many changes. Please wait a moment.")
    with _store(request).open() as db:
        if gallery.visitor:
            db.execute(
                "UPDATE visitors SET name = ? WHERE id = ?",
                (body.name, gallery.visitor["id"]),
            )
            return
        db.execute("BEGIN IMMEDIATE")
        (count,) = db.execute(
            "SELECT COUNT(*) FROM visitors WHERE gallery_id = ?", (gallery.id,)
        ).fetchone()
        if count >= rules.MAX_VISITORS:
            raise HTTPException(409, "This gallery has too many visitors.")
        secret = secrets.token_urlsafe(32)
        db.execute(
            "INSERT INTO visitors (gallery_id, secret, name) VALUES (?, ?, ?)",
            (gallery.id, fingerprint(secret), body.name),
        )
    _set_cookie(
        request, response, f"visitor_{gallery.id}", secret, 180 * rules.VISIT_SECONDS
    )


def _not_sent(db: sqlite3.Connection, gallery: Gallery) -> None:
    (sent,) = db.execute(
        "SELECT sent_at FROM visitors WHERE id = ?", (gallery.visitor["id"],)
    ).fetchone()
    if sent:
        raise HTTPException(409, "Your selection was sent already.")


@router.put("/marks/{number}", status_code=204)
def mark(
    request: Request,
    number: int,
    body: rules.Mark,
    gallery: Gallery = Depends(_known),
) -> None:
    if (body.chosen and not gallery.page["selection"]) or (
        body.stars and not gallery.page["stars"]
    ):
        raise HTTPException(403, "This gallery does not ask for it.")
    with _store(request).open() as db:
        db.execute("BEGIN IMMEDIATE")
        _photo(db, gallery, number)
        _not_sent(db, gallery)
        db.execute(
            "INSERT INTO marks VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE"
            " SET chosen = excluded.chosen, stars = excluded.stars",
            (gallery.visitor["id"], number, body.chosen, body.stars),
        )
        _store(request).note_feedback(db, gallery.id)


@router.post("/send", status_code=204)
def send(
    request: Request, body: rules.Message, gallery: Gallery = Depends(_known)
) -> None:
    if not gallery.page["selection"]:
        raise HTTPException(403, "This gallery does not ask for it.")
    with _store(request).open() as db:
        db.execute("BEGIN IMMEDIATE")
        _not_sent(db, gallery)
        db.execute(
            "UPDATE visitors SET sent_at = ?, message = ? WHERE id = ?",
            (now(), body.message, gallery.visitor["id"]),
        )
        _store(request).note_feedback(db, gallery.id)


@router.post("/comments", status_code=201)
def comment(
    request: Request, body: rules.Comment, gallery: Gallery = Depends(_known)
) -> dict[str, Any]:
    if not gallery.page["comments_allowed"]:
        raise HTTPException(403, "This gallery does not ask for it.")
    with _store(request).open() as db:
        db.execute("BEGIN IMMEDIATE")
        version = None
        if body.number is not None:
            version = _photo(db, gallery, body.number)["version"]
        (count,) = db.execute(
            "SELECT COUNT(*) FROM comments WHERE gallery_id = ?", (gallery.id,)
        ).fetchone()
        if count >= rules.MAX_COMMENTS:
            raise HTTPException(409, "No more comments fit into this gallery.")
        added = db.execute(
            "INSERT INTO comments"
            " (gallery_id, number, version, visitor_id, text, shape, created_at)"
            " VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                gallery.id,
                body.number,
                version,
                gallery.visitor["id"],
                body.text,
                body.shape.model_dump_json() if body.shape else None,
                now(),
            ),
        ).lastrowid
        _store(request).note_feedback(db, gallery.id)
        row = db.execute(
            "SELECT comments.*, visitors.name FROM comments"
            " JOIN visitors ON visitors.id = visitor_id WHERE comments.id = ?",
            (added,),
        ).fetchone()
    return _comment(row, gallery)


@router.delete("/comments/{comment_id}", status_code=204)
def take_back(
    request: Request, comment_id: int, gallery: Gallery = Depends(_known)
) -> None:
    with _store(request).open() as db:
        found = db.execute(
            "DELETE FROM comments WHERE id = ? AND gallery_id = ? AND visitor_id = ?",
            (comment_id, gallery.id, gallery.visitor["id"]),
        )
        if not found.rowcount:
            raise HTTPException(404, "This comment does not exist.")
        _store(request).note_feedback(db, gallery.id)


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
    with _store(request).open() as db:
        row = _photo(db, gallery, number)
    # Asked again each time, so that a gallery that was closed is gone at once.
    headers = {"Cache-Control": "private, no-cache"}
    if kind == "download":
        kind = _download_size(gallery)
        headers["Content-Disposition"] = _as_download(
            _file_name(gallery, f"-{number:03d}.jpg")
        )
    path = _store(request).file(gallery.id, row["number"], row["version"], kind)
    if not path.is_file():
        raise HTTPException(404, "This photo is not in the gallery.")
    etag = f'"{number}-{row["version"]}-{kind}"'
    headers["ETag"] = etag
    if request.headers.get("If-None-Match") == etag:
        return Response(status_code=304, headers=headers)
    return FileResponse(path, media_type="image/jpeg", headers=headers)


@router.get("/download")
def download_all(
    request: Request, gallery: Gallery = Depends(_open_gallery)
) -> StreamingResponse:
    size = _download_size(gallery)
    # Each one costs traffic, which the provider may charge for.
    if not _limits(request).allow("zip", f"{gallery.id} {_address(request)}", 10, 3600):
        raise HTTPException(429, "Too many downloads. Please try again later.")
    store = _store(request)
    with store.open() as db:
        rows = db.execute(
            "SELECT number, version FROM photos WHERE gallery_id = ? ORDER BY position",
            (gallery.id,),
        ).fetchall()
    files = [
        (
            _file_name(gallery, f"-{row['number']:03d}.jpg"),
            store.file(gallery.id, row["number"], row["version"], size),
        )
        for row in rows
    ]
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
        for name, value in _HEADERS.items():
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
