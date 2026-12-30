"""What Arciva at home may do with the gallery host. It always calls, never the host.

It sends a description of each gallery, then the files that are missing, then the same
description again. Visitors see the new state only when everything is there.
"""

from __future__ import annotations

import json
import secrets
import shutil
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints

from .store import Store, now

PREFIX = "/v1/host"
#: A photo in full size, and more than any description needs.
MAX_FILE_BYTES = 100 * 1000 * 1000
MAX_JSON_BYTES = 2 * 1000 * 1000
#: Kept free on the volume, for the database.
RESERVED_BYTES = 50 * 1000 * 1000
#: If nobody hears of the home any more, nothing stays on the internet for ever.
FORGOTTEN_AFTER = timedelta(days=90)

Id = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{32}$")]
Digest = Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]
Size = Literal["thumb", "preview", "full"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Page(Strict):
    title: Annotated[str, Field(max_length=120)]
    sender: Annotated[str, Field(max_length=120)] = ""
    text: Annotated[str, Field(max_length=2000)] = ""
    cover: int | None = None
    downloads: Literal["web", "full"] | None = None
    selection: bool = False
    selection_limit: int | None = None
    stars: bool = False
    comments_allowed: bool = False


class Photo(Strict):
    number: Annotated[int, Field(ge=1, le=100_000)]
    version: Annotated[int, Field(ge=1, le=100_000)]
    width: Annotated[int, Field(ge=1, le=100_000)]
    height: Annotated[int, Field(ge=1, le=100_000)]
    files: dict[Size, Digest]


class Description(Strict):
    token: Digest
    password_hash: Annotated[str, Field(max_length=300)] | None = None
    ends_at: AwareDatetime | None = None
    page: Page
    photos: Annotated[list[Photo], Field(max_length=2000)]


class Answer(Strict):
    number: int | None = None
    text: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
    ]


class Done(Strict):
    done: bool


class DayLimit(Strict):
    gb_a_day: Annotated[int, Field(ge=1, le=1000)]


def _home(
    request: Request,
    authorization: Annotated[str, Header()] = "",
    arciva_home: Annotated[str, Header()] = "",
) -> str:
    """The server that calls. Several can use one host and never see each other."""
    expected: str | None = request.app.state.home_key
    given = sha256(authorization.removeprefix("Bearer ").encode()).hexdigest()
    if not expected or not secrets.compare_digest(given, expected):
        raise HTTPException(401, "This is not the key of the gallery host.")
    if len(arciva_home) != 32 or not arciva_home.isalnum():
        raise HTTPException(400, "The server does not say who it is.")
    with _store(request).open() as db:
        db.execute(
            "INSERT INTO settings VALUES ('contact', ?)"
            " ON CONFLICT DO UPDATE SET value = excluded.value",
            (now(),),
        )
    return arciva_home


def _store(request: Request) -> Store:
    return request.app.state.store


def _own(request: Request, gallery_id: Id, home: str = Depends(_home)) -> str:
    with _store(request).open() as db:
        if not db.execute(
            "SELECT 1 FROM galleries WHERE id = ? AND home = ?", (gallery_id, home)
        ).fetchone():
            raise HTTPException(404, "This gallery is not here.")
    return gallery_id


def _own_or_new(request: Request, gallery_id: Id, home: str = Depends(_home)) -> str:
    with _store(request).open() as db:
        row = db.execute(
            "SELECT home FROM galleries WHERE id = ?", (gallery_id,)
        ).fetchone()
    if row and row["home"] != home:
        raise HTTPException(404, "This gallery is not here.")
    return gallery_id


router = APIRouter(prefix=PREFIX)


@router.get("/galleries")
def galleries(request: Request, home: str = Depends(_home)) -> list[dict[str, Any]]:
    """What is here, and whether there is something new to fetch."""
    forget_ended(_store(request))
    with _store(request).open() as db:
        rows = db.execute(
            "SELECT id, feedback, views, last_viewed_at FROM galleries WHERE home = ?",
            (home,),
        )
        return [dict(row) for row in rows]


@router.get("/space", dependencies=[Depends(_home)])
def space(request: Request) -> dict[str, int | None]:
    """How much still fits, and how much visitors have loaded today."""
    disk = shutil.disk_usage(_store(request).folder)
    traffic = getattr(request.state, "traffic", {})
    return {
        "total_bytes": disk.total,
        "free_bytes": max(disk.free - RESERVED_BYTES, 0),
        "day_bytes": traffic.get("day_bytes"),
        "sent_bytes": traffic.get("sent_bytes"),
    }


@router.put("/limit", status_code=204, dependencies=[Depends(_home)])
def limit(request: Request, body: DayLimit) -> None:
    """Kept here, so that it survives an update of the machine."""
    _store(request).set_bytes_a_day(body.gb_a_day * 1000**3)


@router.put("/galleries/{gallery_id}")
def describe(
    request: Request,
    body: Description,
    gallery_id: str = Depends(_own_or_new),
    home: str = Depends(_home),
) -> dict[str, Any]:
    """Takes the state over if all files are there, or says which ones are missing."""
    store = _store(request)
    wanted = {
        store.file(gallery_id, photo.number, photo.version, size): (photo, size)
        for photo in body.photos
        for size in photo.files
    }
    missing = [
        {"number": photo.number, "version": photo.version, "size": size}
        for path, (photo, size) in wanted.items()
        if not path.is_file()
    ]
    if missing:
        return {"missing": missing}
    with store.open() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            "INSERT INTO galleries (id, home, token, password_hash, ends_at, page)"
            " VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET"
            " token = excluded.token, password_hash = excluded.password_hash,"
            " ends_at = excluded.ends_at, page = excluded.page",
            (
                gallery_id,
                home,
                body.token,
                body.password_hash,
                (
                    body.ends_at.astimezone(timezone.utc).isoformat()
                    if body.ends_at
                    else None
                ),
                json.dumps(body.page.model_dump()),
            ),
        )
        db.execute("DELETE FROM photos WHERE gallery_id = ?", (gallery_id,))
        db.executemany(
            "INSERT INTO photos VALUES (?, ?, ?, ?, ?, ?)",
            [
                (gallery_id, photo.number, at, photo.version, photo.width, photo.height)
                for at, photo in enumerate(body.photos, start=1)
            ],
        )
    for path in store.folder_of(gallery_id).glob("*"):
        if path not in wanted:
            path.unlink(missing_ok=True)
    return {"missing": []}


@router.put("/galleries/{gallery_id}/files/{number}/{version}/{size}", status_code=204)
async def receive(
    request: Request,
    number: int,
    version: int,
    size: Size,
    content_sha256: Annotated[Digest, Header()],
    gallery_id: str = Depends(_own_or_new),
) -> None:
    store = _store(request)
    target = store.file(gallery_id, number, version, size)
    target.parent.mkdir(parents=True, exist_ok=True)
    length = int(request.headers.get("Content-Length") or 0)
    if shutil.disk_usage(target.parent).free - length < RESERVED_BYTES:
        raise HTTPException(507, "The gallery host is full.")
    part = target.with_name(f"{target.name}.{secrets.token_hex(4)}.part")
    digest = sha256()
    try:
        with part.open("wb") as file:
            async for chunk in request.stream():
                digest.update(chunk)
                file.write(chunk)
        if digest.hexdigest() != content_sha256:
            raise HTTPException(400, "The file has changed on its way.")
        part.replace(target)
    finally:
        part.unlink(missing_ok=True)


@router.delete("/galleries/{gallery_id}", status_code=204)
def remove(
    request: Request,
    gallery_id: str = Depends(_own_or_new),
) -> None:
    """Also if it is gone already, or only some of its files have arrived."""
    _store(request).delete_gallery(gallery_id)


@router.get("/galleries/{gallery_id}/feedback")
def feedback(request: Request, gallery_id: str = Depends(_own)) -> dict[str, Any]:
    with _store(request).open() as db:
        db.execute("BEGIN")
        (number,) = db.execute(
            "SELECT feedback FROM galleries WHERE id = ?", (gallery_id,)
        ).fetchone()
        visitors = db.execute(
            "SELECT id, name, sent_at, message FROM visitors WHERE gallery_id = ?"
            " ORDER BY id",
            (gallery_id,),
        ).fetchall()
        marks = db.execute(
            "SELECT visitor_id, number, chosen, stars, version FROM marks"
            " JOIN visitors ON visitors.id = visitor_id"
            " WHERE gallery_id = ? AND (chosen OR stars) ORDER BY number, visitor_id",
            (gallery_id,),
        ).fetchall()
        comments = db.execute(
            "SELECT id, number, version, visitor_id, text, shape, created_at, done"
            " FROM comments WHERE gallery_id = ? ORDER BY id",
            (gallery_id,),
        ).fetchall()
    return {
        "feedback": number,
        "visitors": [dict(row) for row in visitors],
        "marks": [{**dict(row), "chosen": bool(row["chosen"])} for row in marks],
        "comments": [
            {
                **dict(row),
                "shape": json.loads(row["shape"]) if row["shape"] else None,
                "done": bool(row["done"]),
            }
            for row in comments
        ],
    }


@router.post("/galleries/{gallery_id}/comments", status_code=204)
def answer(request: Request, body: Answer, gallery_id: str = Depends(_own)) -> None:
    with _store(request).open() as db:
        db.execute("BEGIN IMMEDIATE")
        if (
            body.number is not None
            and not db.execute(
                "SELECT 1 FROM photos WHERE gallery_id = ? AND number = ?",
                (gallery_id, body.number),
            ).fetchone()
        ):
            raise HTTPException(404, "This photo is not in the gallery.")
        db.execute(
            "INSERT INTO comments (gallery_id, number, text, created_at)"
            " VALUES (?, ?, ?, ?)",
            (gallery_id, body.number, body.text, now()),
        )
        _store(request).note_feedback(db, gallery_id)


@router.put("/galleries/{gallery_id}/comments/{comment_id}", status_code=204)
def close_comment(
    request: Request, comment_id: int, body: Done, gallery_id: str = Depends(_own)
) -> None:
    with _store(request).open() as db:
        db.execute(
            "UPDATE comments SET done = ? WHERE id = ? AND gallery_id = ?",
            (body.done, comment_id, gallery_id),
        )
        _store(request).note_feedback(db, gallery_id)


@router.delete("/galleries/{gallery_id}/comments/{comment_id}", status_code=204)
def delete_comment(
    request: Request, comment_id: int, gallery_id: str = Depends(_own)
) -> None:
    with _store(request).open() as db:
        db.execute(
            "DELETE FROM comments WHERE id = ? AND gallery_id = ?",
            (comment_id, gallery_id),
        )
        _store(request).note_feedback(db, gallery_id)


@router.post("/galleries/{gallery_id}/visitors/{visitor_id}/reopen", status_code=204)
def reopen(request: Request, visitor_id: int, gallery_id: str = Depends(_own)) -> None:
    """The visitor can change the selection again."""
    with _store(request).open() as db:
        db.execute(
            "UPDATE visitors SET sent_at = NULL WHERE id = ? AND gallery_id = ?",
            (visitor_id, gallery_id),
        )
        _store(request).note_feedback(db, gallery_id)


def forget_ended(store: Store) -> None:
    """Nobody can open them any more, so the photos do not have to stay here.

    The home gets a day to fetch the last feedback.
    """
    at = datetime.now(timezone.utc)
    with store.open() as db:
        contact = db.execute(
            "SELECT value FROM settings WHERE name = 'contact'"
        ).fetchone()
        alone = contact and datetime.fromisoformat(contact[0]) < at - FORGOTTEN_AFTER
        rows = db.execute("SELECT id, ends_at FROM galleries").fetchall()
    for row in rows:
        ends = row["ends_at"] and datetime.fromisoformat(row["ends_at"])
        if alone or (ends and ends < at - timedelta(days=1)):
            store.delete_gallery(row["id"])


def limit_of(path: str, method: str) -> int | None:
    """How large a request may be, or None if it is not for this module."""
    if not path.startswith(f"{PREFIX}/"):
        return None
    is_file = method == "PUT" and "/files/" in path
    return MAX_FILE_BYTES if is_file else MAX_JSON_BYTES
