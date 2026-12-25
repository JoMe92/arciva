"""Measures the preselection of the search by meaning, without an AI and any pictures.

    python -m backend.tools.benchmark_search --photos 54000 --folder /tmp/arciva-search

The first run fills a SQLite database in that folder, which later runs use again. It
never touches another database.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import random
import sqlite3
import statistics
import time
import uuid
from itertools import accumulate
from pathlib import Path
from typing import Any

from .benchmark_library import USER, _fill, _insert, _is_empty, _timed, use_folder

FREQUENT = (
    "a the and of in on with is to by at from an are its his her two behind near small "
    "large light dark soft bright background foreground left right"
).split()
SUBJECTS = (
    "woman women man men child children dog cat horse bird car bicycle boat train cliff "
    "beach sea wave sand forest tree leaf mountain snow lake river bridge street house "
    "window door market flower grass field sunset sunrise cloud fog rain night lamp star "
    "umbrella hat coat dress smile walking running sitting standing jumping red blue "
    "green yellow orange white black graffiti wall castle church tower harbour camera"
).split()
#: Like the answers of the AI to a question: ideas with synonyms.
QUESTIONS = {
    "woman on a cliff": [
        "woman women female lady girl person model".split(),
        "cliff cliffs rock rocks edge precipice coast bluff ledge mountain".split(),
        ["Women on a cliff"],
    ],
    "graffiti": [
        "graffiti wall mural spray paint tag street art".split(),
        ["Schmiererei an der Wand"],
    ],
    "red bicycle in the rain": [
        "bicycle bike cycle cyclist wheel".split(),
        "rain rainy wet umbrella puddle storm drops".split(),
        "red crimson scarlet".split(),
        ["red bicycle in the rain"],
    ],
    "a word that is nowhere": [["zeppelin"], ["Zeppelin"]],
}


def _describe(path: Path) -> None:
    """All photos get a description, with words as uneven as those of a language."""
    chance = random.Random(2)
    syllables = [a + b for a in "bdfgklmnprstvz" for b in ("a", "e", "i", "o", "u")]
    rare = ["".join(chance.choices(syllables, k=3)) for _ in range(20_000)]
    words = [*FREQUENT, *SUBJECTS, *rare]
    weights = list(accumulate(1 / (place + 3) for place in range(len(words))))
    db = sqlite3.connect(path)
    db.execute("DELETE FROM photo_analyses")
    photos = db.execute("SELECT id, created_at FROM assets").fetchall()
    rows: list[dict[str, Any]] = [
        {
            "asset_id": asset,
            "user_id": USER,
            "status": "done",
            "attempts": 1,
            "description": " ".join(
                chance.choices(words, cum_weights=weights, k=chance.randint(60, 220))
            ),
            "search_words": json.dumps(chance.sample(SUBJECTS, 8)),
            "score": chance.randint(10, 95),
            "queued_at": now,
        }
        for asset, now in photos
    ]
    _insert(db, "photo_analyses", rows)
    db.commit()
    db.close()


async def _prepare() -> None:
    from backend.app.services.word_preparation import prepare_some

    longest, photos, start = 0.0, 0, time.perf_counter()
    while True:
        before = time.perf_counter()
        if not (made := await prepare_some()):
            break
        photos += made
        longest = max(longest, time.perf_counter() - before)
    if photos:
        print(
            f"prepared the words of {photos} photos in "
            f"{time.perf_counter() - start:.0f} s, the longest step took "
            f"{longest * 1000:.0f} ms"
        )


async def _measure(rounds: int) -> None:
    from backend.app.db import SessionLocal
    from backend.app.services import photo_search
    from backend.app.services.photo_words import rank

    async def preselect(groups: list[list[str]]) -> int:
        async with SessionLocal() as db:
            photos = await photo_search.load_prepared(db, user_id)
            found = await asyncio.to_thread(rank, photos, groups)
            best = photo_search.join_rankings(found)[: photo_search.CANDIDATES]
            ids = [uuid.UUID(key) for key in best]
            await photo_search.load_documents(db, user_id, asset_ids=ids)
        return len(found)

    user_id = uuid.UUID(USER)
    print(f"{'preselection':32}{'first':>9}{'median':>9}{'slowest':>9}{'found':>8}")
    everything = []
    for name, groups in QUESTIONS.items():
        times = []
        for _ in range(rounds):
            start = time.perf_counter()
            found = await preselect(groups)
            times.append((time.perf_counter() - start) * 1000)
        everything += times
        print(
            f"{name:32}{times[0]:>7.0f}ms{statistics.median(times):>7.0f}ms"
            f"{max(times):>7.0f}ms{found:>8}",
            flush=True,
        )
    print(f"{'all questions':41}{statistics.median(everything):>7.0f}ms")


async def open_library(folder: Path, photos: int) -> None:
    """Fills the database in this folder if it is empty."""
    from backend.app.schema_utils import ensure_base_schema
    from backend.app.services import statistics as tables

    path = folder / "library.db"
    await _timed("start of the server, schema", ensure_base_schema)
    if _is_empty(path):
        _fill(path, photos)
        _describe(path)
        await _timed("statistics", tables.refresh)


async def _main(args: argparse.Namespace) -> None:
    path = args.folder / "library.db"
    await open_library(args.folder, args.photos)
    if args.unprepared:
        with sqlite3.connect(path) as db:
            db.execute("DELETE FROM photo_words")
    else:
        await _prepare()
    await _measure(args.rounds)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--photos", type=int, default=54_000)
    parser.add_argument("--folder", type=Path, required=True)
    parser.add_argument("--rounds", type=int, default=9)
    parser.add_argument(
        "--unprepared", action="store_true", help="as before the worker did anything"
    )
    arguments = parser.parse_args()
    use_folder(arguments.folder)
    asyncio.run(_main(arguments))
