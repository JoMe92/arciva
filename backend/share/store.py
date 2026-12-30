"""Published galleries and visitor feedback on the gallery host."""

from __future__ import annotations

import json
import os
import secrets
import shutil
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from typing import Any

from fastapi import HTTPException, Request

from . import rules
from .place import ALREADY_SENT, Shared, TOO_MANY_COMMENTS, TOO_MANY_VISITORS, Visitor

_SCHEMA = """
CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS galleries (
    id TEXT PRIMARY KEY,
    -- The fingerprint of the secret part of the link. The secret itself is not kept.
    token TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    ends_at TEXT,
    -- Title, texts and options, as the server at home described them.
    page TEXT NOT NULL,
    -- The server that published it.
    home TEXT NOT NULL DEFAULT '',
    -- Rises with everything visitors do, so that the home knows when to fetch.
    feedback INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    last_viewed_at TEXT
);
CREATE TABLE IF NOT EXISTS photos (
    gallery_id TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
    -- Never changes and is never given to another photo.
    number INTEGER NOT NULL,
    position INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    PRIMARY KEY (gallery_id, number)
);
CREATE TABLE IF NOT EXISTS visitors (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gallery_id TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
    secret TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    sent_at TEXT,
    message TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS visitors_of_gallery ON visitors (gallery_id);
CREATE TABLE IF NOT EXISTS marks (
    visitor_id INTEGER NOT NULL REFERENCES visitors(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    chosen INTEGER NOT NULL DEFAULT 0,
    stars INTEGER NOT NULL DEFAULT 0,
    version INTEGER,
    PRIMARY KEY (visitor_id, number)
);
CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    gallery_id TEXT NOT NULL REFERENCES galleries(id) ON DELETE CASCADE,
    -- Empty: about the whole gallery.
    number INTEGER,
    version INTEGER,
    -- Empty: written by the owner of the gallery.
    visitor_id INTEGER REFERENCES visitors(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    shape TEXT,
    created_at TEXT NOT NULL,
    done INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS comments_of_gallery ON comments (gallery_id, id);
CREATE TABLE IF NOT EXISTS traffic (day TEXT PRIMARY KEY, bytes INTEGER NOT NULL);
"""


def fingerprint(secret: str) -> str:
    return sha256(secret.encode()).hexdigest()


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class Store:
    def __init__(self, folder: Path) -> None:
        self.folder = folder
        folder.mkdir(parents=True, exist_ok=True)
        self._path = folder / "galleries.sqlite3"
        with self.open() as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.executescript(_SCHEMA)
            db.execute("BEGIN IMMEDIATE")
            if not any(
                row["name"] == "version"
                for row in db.execute("PRAGMA table_info(marks)")
            ):
                db.execute("ALTER TABLE marks ADD COLUMN version INTEGER")
            db.execute(
                "INSERT OR IGNORE INTO settings VALUES ('signing_key', ?)",
                (secrets.token_hex(32),),
            )
            row = db.execute("SELECT value FROM settings WHERE name = 'signing_key'")
            self.signing_key = bytes.fromhex(row.fetchone()[0])
            row = db.execute("SELECT value FROM settings WHERE name = 'bytes_a_day'")
            saved = row.fetchone()
        #: What Arciva has set. Without it, the one of the environment counts.
        self.bytes_a_day: int | None = int(saved[0]) if saved else None

    @contextmanager
    def open(self) -> Iterator[sqlite3.Connection]:
        """One connection and one transaction."""
        db = sqlite3.connect(self._path, timeout=10)
        try:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            with db:
                yield db
        finally:
            db.close()

    def folder_of(self, gallery_id: str) -> Path:
        return self._inside(gallery_id)

    def file(self, gallery_id: str, number: int, version: int, size: str) -> Path:
        return self._inside(gallery_id, f"{number}-{version}-{size}.jpg")

    def _inside(self, *names: str) -> Path:
        """The names were checked before. Here a mistake there does no harm."""
        root = os.path.abspath(self.folder / "files")
        path = os.path.normpath(os.path.join(root, *names))
        if not path.startswith(root + os.sep):
            raise ValueError("This is not the name of a gallery or photo.")
        return Path(path)

    def note_feedback(self, db: sqlite3.Connection, gallery_id: str) -> None:
        db.execute(
            "UPDATE galleries SET feedback = feedback + 1 WHERE id = ?", (gallery_id,)
        )

    def delete_gallery(self, gallery_id: str) -> None:
        with self.open() as db:
            db.execute("DELETE FROM galleries WHERE id = ?", (gallery_id,))
        shutil.rmtree(self.folder_of(gallery_id), ignore_errors=True)

    def set_bytes_a_day(self, size: int) -> None:
        with self.open() as db:
            db.execute(
                "INSERT INTO settings VALUES ('bytes_a_day', ?)"
                " ON CONFLICT DO UPDATE SET value = excluded.value",
                (str(size),),
            )
        self.bytes_a_day = size

    def traffic(self, day: str) -> int:
        with self.open() as db:
            row = db.execute("SELECT bytes FROM traffic WHERE day = ?", (day,))
            return (row.fetchone() or (0,))[0]

    def add_traffic(self, day: str, size: int) -> None:
        with self.open() as db:
            db.execute("DELETE FROM traffic WHERE day < date(?, '-60 days')", (day,))
            db.execute(
                "INSERT INTO traffic VALUES (?, ?)"
                " ON CONFLICT (day) DO UPDATE SET bytes = bytes + excluded.bytes",
                (day, size),
            )

    # What follows is for visitors, see `Place`.

    def is_secure(self, request: Request) -> bool:
        return request.url.scheme == "https"

    def find(self, token: str) -> Shared | None:
        with self.open() as db:
            row = db.execute(
                "SELECT * FROM galleries WHERE token = ?", (fingerprint(token),)
            ).fetchone()
        ends_at = row and row["ends_at"]
        if row is None or (
            ends_at and datetime.fromisoformat(ends_at) <= datetime.now(timezone.utc)
        ):
            return None
        return Shared(row["id"], json.loads(row["page"]), row["password_hash"], ends_at)

    def visitor(self, gallery: Shared, secret: str | None) -> Visitor | None:
        if not secret:
            return None
        with self.open() as db:
            row = db.execute(
                "SELECT id, name, sent_at FROM visitors"
                " WHERE secret = ? AND gallery_id = ?",
                (fingerprint(secret), gallery.id),
            ).fetchone()
        return Visitor(**dict(row)) if row else None

    def count_view(self, gallery: Shared) -> None:
        with self.open() as db:
            db.execute(
                "UPDATE galleries SET views = views + 1, last_viewed_at = ?"
                " WHERE id = ?",
                (now(), gallery.id),
            )

    def version(self, gallery: Shared, number: int) -> int | None:
        with self.open() as db:
            row = db.execute(
                "SELECT version FROM photos WHERE gallery_id = ? AND number = ?",
                (gallery.id, number),
            ).fetchone()
        return row["version"] if row else None

    def photos(self, gallery: Shared, me: Visitor | None) -> list[dict[str, Any]]:
        with self.open() as db:
            rows = db.execute(
                "SELECT photos.number, photos.version, width, height,"
                " COALESCE(stars, 0) AS stars, COALESCE(chosen, 0) AS chosen"
                " FROM photos LEFT JOIN marks"
                " ON marks.number = photos.number AND visitor_id = ?"
                " WHERE gallery_id = ? ORDER BY position",
                (me.id if me else None, gallery.id),
            )
            return [{**dict(row), "chosen": bool(row["chosen"])} for row in rows]

    def comments(self, gallery: Shared) -> list[dict[str, Any]]:
        with self.open() as db:
            return self._comments(db, "comments.gallery_id = ?", gallery.id)

    @staticmethod
    def _comments(
        db: sqlite3.Connection, which: str, value: str | int | None
    ) -> list[dict[str, Any]]:
        rows = db.execute(
            "SELECT comments.*, visitors.name FROM comments"
            " LEFT JOIN visitors ON visitors.id = visitor_id"
            f" WHERE {which} ORDER BY comments.id",
            (value,),
        )
        return [
            {**dict(row), "shape": json.loads(row["shape"]) if row["shape"] else None}
            for row in rows
        ]

    def rename(self, gallery: Shared, me: Visitor, name: str) -> None:
        with self.open() as db:
            db.execute("UPDATE visitors SET name = ? WHERE id = ?", (name, me.id))
            self.note_feedback(db, gallery.id)

    def add_visitor(self, gallery: Shared, name: str, secret: str) -> None:
        with self.open() as db:
            db.execute("BEGIN IMMEDIATE")
            (count,) = db.execute(
                "SELECT COUNT(*) FROM visitors WHERE gallery_id = ?", (gallery.id,)
            ).fetchone()
            if count >= rules.MAX_VISITORS:
                raise HTTPException(409, TOO_MANY_VISITORS)
            db.execute(
                "INSERT INTO visitors (gallery_id, secret, name) VALUES (?, ?, ?)",
                (gallery.id, fingerprint(secret), name),
            )
            self.note_feedback(db, gallery.id)

    @staticmethod
    def _not_sent(db: sqlite3.Connection, me: Visitor) -> None:
        (sent,) = db.execute(
            "SELECT sent_at FROM visitors WHERE id = ?", (me.id,)
        ).fetchone()
        if sent:
            raise HTTPException(409, ALREADY_SENT)

    def mark(
        self,
        gallery: Shared,
        me: Visitor,
        number: int,
        chosen: bool,
        stars: int,
        version: int,
    ) -> None:
        with self.open() as db:
            db.execute("BEGIN IMMEDIATE")
            self._not_sent(db, me)
            saved = db.execute(
                "INSERT INTO marks (visitor_id, number, chosen, stars, version)"
                " VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE"
                " SET chosen = excluded.chosen, stars = excluded.stars,"
                " version = CASE WHEN marks.stars = excluded.stars"
                " THEN marks.version ELSE excluded.version END"
                " WHERE marks.chosen != excluded.chosen"
                " OR marks.stars != excluded.stars",
                (me.id, number, chosen, stars, version if stars else None),
            )
            if saved.rowcount:
                self.note_feedback(db, gallery.id)

    def choose(
        self, gallery: Shared, me: Visitor, numbers: list[int], chosen: bool
    ) -> None:
        with self.open() as db:
            db.execute("BEGIN IMMEDIATE")
            self._not_sent(db, me)
            db.executemany(
                "INSERT INTO marks (visitor_id, number, chosen, stars)"
                " VALUES (?, ?, ?, 0) ON CONFLICT DO UPDATE"
                " SET chosen = excluded.chosen",
                [(me.id, number, chosen) for number in numbers],
            )
            self.note_feedback(db, gallery.id)

    def send(self, gallery: Shared, me: Visitor, message: str) -> None:
        with self.open() as db:
            db.execute("BEGIN IMMEDIATE")
            self._not_sent(db, me)
            db.execute(
                "UPDATE visitors SET sent_at = ?, message = ? WHERE id = ?",
                (now(), message, me.id),
            )
            self.note_feedback(db, gallery.id)

    def add_comment(
        self, gallery: Shared, me: Visitor, said: rules.Comment, version: int | None
    ) -> dict[str, Any]:
        with self.open() as db:
            db.execute("BEGIN IMMEDIATE")
            (count,) = db.execute(
                "SELECT COUNT(*) FROM comments WHERE gallery_id = ?", (gallery.id,)
            ).fetchone()
            if count >= rules.MAX_COMMENTS:
                raise HTTPException(409, TOO_MANY_COMMENTS)
            added = db.execute(
                "INSERT INTO comments"
                " (gallery_id, number, version, visitor_id, text, shape, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    gallery.id,
                    said.number,
                    version,
                    me.id,
                    said.text,
                    said.shape.model_dump_json() if said.shape else None,
                    now(),
                ),
            ).lastrowid
            self.note_feedback(db, gallery.id)
            return self._comments(db, "comments.id = ?", added)[0]

    def take_back(self, gallery: Shared, me: Visitor, comment_id: int) -> bool:
        with self.open() as db:
            found = db.execute(
                "DELETE FROM comments"
                " WHERE id = ? AND gallery_id = ? AND visitor_id = ?",
                (comment_id, gallery.id, me.id),
            )
            if found.rowcount:
                self.note_feedback(db, gallery.id)
            return bool(found.rowcount)

    def add_gallery(
        self,
        *,
        gallery_id: str,
        token: str,
        page: dict[str, Any],
        photos: list[tuple[int, int]],
        password_hash: str | None = None,
        ends_at: datetime | None = None,
    ) -> None:
        with self.open() as db:
            db.execute(
                "INSERT INTO galleries (id, token, password_hash, ends_at, page)"
                " VALUES (?, ?, ?, ?, ?)",
                (
                    gallery_id,
                    fingerprint(token),
                    password_hash,
                    ends_at.astimezone(timezone.utc).isoformat() if ends_at else None,
                    json.dumps(page),
                ),
            )
            db.executemany(
                "INSERT INTO photos (gallery_id, number, position, width, height)"
                " VALUES (?, ?, ?, ?, ?)",
                [
                    (gallery_id, number, number, width, height)
                    for number, (width, height) in enumerate(photos, start=1)
                ],
            )
