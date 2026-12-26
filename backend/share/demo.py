"""A gallery to look at, from a folder of JPEG files.

    python -m backend.share.demo PHOTOS DATA PAGES --port 8330

It makes a gallery that is open and one with a password, prints their links and serves
them. Only for trying it out: publishing from Arciva comes later.
"""

from __future__ import annotations

import argparse
import json
import secrets
from datetime import datetime, timedelta, timezone
from pathlib import Path

import uvicorn
from PIL import Image

from .app import create_app
from .rules import passwords
from .store import Store, now

_PASSWORD = "kueste-2026"
_PAGE = {
    "title": "Zwischen Küste und Hügeln",
    "sender": "Studio Beispiel",
    "text": (
        "Hier sind die Bilder unserer Reise für die neue Broschüre. Wählt bitte "
        "10 Fotos aus. Wenn etwas retuschiert werden soll, markiert die Stelle "
        "direkt im Bild."
    ),
    "cover": 1,
    "imprint": "https://example.com/impressum",
    "privacy": "https://example.com/datenschutz",
    "downloads": "full",
    "selection": True,
    "selection_limit": 10,
    "stars": True,
    "comments_allowed": True,
}
#: Photo, whether the owner wrote it, text, shape, done.
_TALK = [
    (
        2,
        False,
        "Könnt ihr den Himmel hier etwas ruhiger machen?",
        {"kind": "area", "points": [[0.08, 0.06], [0.62, 0.3]]},
        False,
    ),
    (2, True, "Klar, das nehme ich in die nächste Runde auf.", None, False),
    (
        3,
        False,
        "Diese Stelle bitte aufhellen.",
        {"kind": "point", "points": [[0.35, 0.7]]},
        True,
    ),
    (None, False, "Die Farben gefallen uns sehr gut!", None, False),
]


def _fill(store: Store, photos: Path, protected: bool) -> str:
    token, gallery_id = secrets.token_urlsafe(32), secrets.token_hex(8)
    sizes = []
    for number, path in enumerate(sorted(photos.glob("*.jpg")), start=1):
        with Image.open(path) as opened:
            image = opened.convert("RGB")
        for name, edge, quality in (
            ("full", None, 92),
            ("preview", 2048, 88),
            ("thumb", 800, 82),
        ):
            copy = image.copy()
            if edge:
                copy.thumbnail((edge, edge))
            target = store.file(gallery_id, number, 1, name)
            target.parent.mkdir(parents=True, exist_ok=True)
            copy.save(target, "JPEG", quality=quality)
            if name == "preview":
                sizes.append(copy.size)
    store.add_gallery(
        gallery_id=gallery_id,
        token=token,
        page=_PAGE,
        photos=sizes,
        password_hash=passwords.hash(_PASSWORD) if protected else None,
        ends_at=datetime.now(timezone.utc) + timedelta(days=30),
    )
    with store.open() as db:
        visitor = db.execute(
            "INSERT INTO visitors (gallery_id, secret, name) VALUES (?, ?, 'Miriam')",
            (gallery_id, secrets.token_hex(32)),
        ).lastrowid
        for number, by_owner, text, shape, done in _TALK:
            db.execute(
                "INSERT INTO comments (gallery_id, number, version, visitor_id, text,"
                " shape, created_at, done) VALUES (?, ?, 1, ?, ?, ?, ?, ?)",
                (
                    gallery_id,
                    number,
                    None if by_owner else visitor,
                    text,
                    json.dumps(shape) if shape else None,
                    now(),
                    done,
                ),
            )
    return token


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("photos", type=Path)
    parser.add_argument("data", type=Path)
    parser.add_argument("pages", type=Path)
    parser.add_argument("--port", type=int, default=8330)
    options = parser.parse_args()
    links = options.data / "links.txt"
    if not links.exists():
        store = Store(options.data)
        links.write_text(
            f"/g/{_fill(store, options.photos, False)}\n"
            f"/g/{_fill(store, options.photos, True)}  password: {_PASSWORD}\n"
        )
    print(links.read_text(), flush=True)
    uvicorn.run(
        create_app(options.data, options.pages),
        host="127.0.0.1",
        port=options.port,
        access_log=False,
    )


if __name__ == "__main__":
    main()
