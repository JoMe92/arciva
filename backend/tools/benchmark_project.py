"""Measures how a large project opens, without any picture files.

    python -m backend.tools.benchmark_project --folder /tmp/arciva-project

The first run fills a SQLite database in that folder, which later runs use again. It
never touches another database. To compare two versions of Arciva, copy the folder and
run this file with each of them in ``PYTHONPATH``.

Pages are those of 4 KB that a new connection has to read. On a hard disk that has
nothing in memory, they decide how long it takes. Cold means that the database is not
in the memory of the computer.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import random
import sqlite3
import statistics
import time
import uuid
from collections.abc import Iterator
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

USER = uuid.UUID(int=1).hex
PROJECT = uuid.UUID(int=2)
OTHER_PROJECT = uuid.UUID(int=3)
PAGE = 4096
BATCH = 500
PROJECT_FILES = 10_900
#: Of the files in a project of this size.
PAIRS = 4_000
#: Names that two JPEG files of the project have.
TWICE = 900
#: Not in the first project, whose photos are in the middle of the library.
FIRST_OF_PROJECT = 20_000


def _time(value: datetime) -> str:
    return value.strftime("%Y-%m-%d %H:%M:%S.%f")


def _names(files: int) -> list[str]:
    """The files of the project: pairs, names that exist twice, and single files."""
    names = []
    pairs, twice = (part * files // PROJECT_FILES for part in (PAIRS, TWICE))
    for number in range(pairs):
        names += [f"IMG_{number:05d}.CR3", f"IMG_{number:05d}.JPG"]
    names += [f"DSC_{number:05d}.JPG" for number in range(twice) for _ in range(2)]
    names += [f"P{number:07d}.JPG" for number in range(files - len(names))]
    return names


def _insert(db: sqlite3.Connection, table: str, rows: list[dict[str, Any]]) -> None:
    if rows:
        names = ", ".join(rows[0])
        values = ", ".join(f":{name}" for name in rows[0])
        db.executemany(f"INSERT INTO {table} ({names}) VALUES ({values})", rows)


def _files(photos: int, files: int) -> Iterator[tuple[int, str, bool]]:
    project = _names(files)
    for number in range(photos):
        place = number - FIRST_OF_PROJECT
        if 0 <= place < len(project):
            yield number, project[place], True
        else:
            yield number, f"L{number % 10000:04d}.JPG", False


def _fill(path: Path, photos: int, files: int) -> None:
    chance = random.Random(1)
    db = sqlite3.connect(path)
    db.execute("PRAGMA synchronous = OFF")
    now = _time(datetime(2026, 1, 1))
    _insert(
        db,
        "users",
        [
            {
                "id": USER,
                "email": "bench@example.com",
                "password_hash": "-",
                "created_at": now,
            }
        ],
    )
    for project in (PROJECT, OTHER_PROJECT):
        _insert(
            db,
            "projects",
            [
                {
                    "id": project.hex,
                    "user_id": USER,
                    "title": f"Project {project.int}",
                    "stack_pairs_enabled": True,
                    "created_at": now,
                    "updated_at": now,
                }
            ],
        )
    # About 9 KB, like exiftool finds in a RAW file.
    notes = {f"MakerNotes:Tag{n:03d}": f"value {n:03d} " * 5 for n in range(120)}
    start = datetime(2012, 1, 1)
    batch: list[tuple[int, str, bool]] = []

    def write() -> None:
        assets, links, states, folders, metadata = [], [], [], [], []
        for number, name, in_project in batch:
            shot = number // 2 if in_project else number
            taken = start + timedelta(hours=shot * 2, seconds=shot % 60)
            added = _time(datetime(2025, 1, 1) + timedelta(seconds=number))
            asset, link = (uuid.UUID(int=chance.getrandbits(128)).hex for _ in "ab")
            raw = name.endswith("CR3")
            assets.append(
                {
                    "id": asset,
                    "user_id": USER,
                    "sha256": f"{chance.getrandbits(256):064x}",
                    "format": "RAW" if raw else "JPEG",
                    "original_filename": name,
                    "mime": "image/x-canon-cr3" if raw else "image/jpeg",
                    "size_bytes": 8_000_000,
                    "width": 6000,
                    "height": 4000,
                    "taken_at": _time(taken) if number % 50 else None,
                    "storage_uri": f"originals/{asset}.jpg",
                    "status": "PROCESSING",
                    "reference_count": 1,
                    "developed": True,
                    "changed_at": added,
                    "created_at": added,
                }
            )
            metadata.append(
                {"id": asset, "data": json.dumps({"EXIF:Model": "R5", **notes})}
            )
            links.append(
                {
                    "link_id": link,
                    "user_id": USER,
                    "project_id": (PROJECT if in_project else OTHER_PROJECT).hex,
                    "asset_id": asset,
                    "added_at": added,
                    "updated_at": added,
                    "is_preview": False,
                }
            )
            states.append(
                {
                    "id": uuid.UUID(int=chance.getrandbits(128)).hex,
                    "link_id": link,
                    "rating": number % 6,
                    "color_label": "NONE",
                    "picked": False,
                    "rejected": False,
                    "edits": (
                        json.dumps({"quick_fix": {"exposure": {"exposure": 0.3}}})
                        if number % 5 == 0
                        else None
                    ),
                    "created_at": added,
                    "updated_at": added,
                }
            )
            if not in_project:
                folders.append(
                    {
                        "asset_id": asset,
                        "path": f"{taken:%Y}/{taken:%m}",
                        "user_id": USER,
                        "exported": False,
                    }
                )
        _insert(db, "assets", assets)
        _insert(db, "project_assets", links)
        _insert(db, "asset_metadata_states", states)
        _insert(db, "asset_folders", folders)
        # The import reads the metadata later, eight photos at the same time.
        chance.shuffle(metadata)
        db.executemany(
            "UPDATE assets SET metadata_json = :data, status = 'READY', "
            "search_terms = lower(original_filename) WHERE id = :id",
            metadata,
        )
        db.commit()

    for file in _files(photos, files):
        batch.append(file)
        if len(batch) == BATCH:
            write()
            batch.clear()
    write()
    db.close()


def _is_empty(path: Path) -> bool:
    db = sqlite3.connect(path)
    try:
        return db.execute("SELECT count(*) FROM users").fetchone()[0] == 0
    finally:
        db.close()


def _forget(path: Path) -> None:
    """Takes the database out of the memory of the computer, without other files."""
    for file in (path, path.with_name(path.name + "-wal")):
        if file.exists():
            with file.open("rb+") as opened:
                os.fsync(opened.fileno())
                os.posix_fadvise(opened.fileno(), 0, 0, os.POSIX_FADV_DONTNEED)


def _bytes_read() -> int:
    for line in Path("/proc/self/io").read_text().splitlines():
        if line.startswith("rchar"):
            return int(line.split()[1])
    raise SystemExit("Counting pages needs Linux.")


async def _measure(
    path: Path, rounds: int, project: str, cache_mb: int | None
) -> dict[str, dict]:
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy import event

    from backend.app import db as database
    from backend.app import models
    from backend.app.db import SessionLocal, engine
    from backend.app.main import app
    from backend.app.security import get_current_user

    if cache_mb is not None:
        database._CACHE_KB = cache_mb * 1024
    counting = False

    @event.listens_for(engine.sync_engine, "connect")
    def _count(connection, _record) -> None:
        if counting:
            cursor = connection.cursor()
            # Every page is read once, and with a call that Linux counts.
            cursor.execute("PRAGMA mmap_size = 0")
            if cache_mb is None:
                cursor.execute("PRAGMA cache_size = -1000000")
            cursor.close()

    async with SessionLocal() as db:
        user = await db.get(models.User, uuid.UUID(USER))
    app.dependency_overrides[get_current_user] = lambda: user
    base = f"/v1/projects/{project}/assets"
    rated = "2099-01-01T00:00:00Z"
    requests = {
        "whole list": f"{base}?sort=newest",
        "first 200, newest": f"{base}?sort=newest&limit=200",
        "first 200, oldest": f"{base}?sort=oldest&limit=200",
        "first 200, added": f"{base}?sort=added&limit=200",
        "order, newest": f"{base}/order?sort=newest",
        "changes, one AI rating": f"{base}/changes?since={rated}",
    }
    results: dict[str, dict] = {}
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://localhost"
    ) as client:

        async def ask(url: str) -> float:
            start = time.perf_counter()
            answer = await client.get(url, timeout=600)
            if answer.status_code != 200:
                raise SystemExit(f"{url}: {answer.status_code} {answer.text}")
            return (time.perf_counter() - start) * 1000

        # Checks of the schema and new pairs belong to no request.
        for url in requests.values():
            await ask(url)
        for name, url in requests.items():
            if rated in url:
                with sqlite3.connect(path) as rating:
                    # What an analysis changes in the row of a photo.
                    rating.execute(
                        "UPDATE assets SET changed_at = '2099-01-02 00:00:00.000000' "
                        "WHERE id = (SELECT asset_id FROM project_assets "
                        "WHERE project_id = ? LIMIT 1)",
                        (uuid.UUID(project).hex,),
                    )
                rating.close()
            await engine.dispose()
            counting = True
            # Opening the connection is part of no request either.
            async with SessionLocal() as db:
                await db.get(models.User, uuid.UUID(USER))
            before = _bytes_read()
            await ask(url)
            pages = (_bytes_read() - before) // PAGE
            counting = False
            cold, warm, work = [], [], []
            for _ in range(rounds):
                await engine.dispose()
                _forget(path)
                cold.append(await ask(url))
                before_work = time.process_time()
                warm.append(await ask(url))
                work.append((time.process_time() - before_work) * 1000)
            memory = Path("/proc/self/status").read_text().split("RssAnon:")[1]
            results[name] = {
                "pages": pages,
                "cold_ms": round(statistics.median(cold)),
                "warm_ms": round(statistics.median(warm)),
                "warm_best_ms": round(min(warm)),
                # Says more than the time on a computer that is busy with other things.
                "cpu_ms": round(statistics.median(work)),
                "memory_mb": round(int(memory.split()[0]) / 1024),
            }
            print(f"{name:26}{json.dumps(results[name])}", flush=True)
    await engine.dispose()
    with sqlite3.connect(path) as db:
        db.execute(
            "UPDATE assets SET changed_at = created_at WHERE changed_at > '2099'"
        )
    db.close()
    return results


async def _main(args: argparse.Namespace) -> None:
    from backend.app.schema_utils import ensure_base_schema

    path = args.folder / "library.db"
    start = time.perf_counter()
    await ensure_base_schema()
    print(f"schema ready after {time.perf_counter() - start:.1f} s", flush=True)
    if _is_empty(path):
        _fill(path, args.photos, args.files)
        print(f"filled after {time.perf_counter() - start:.0f} s", flush=True)
        # Brings the filled tables to where a running server has them.
        from backend.app.db import engine

        await ensure_base_schema(engine)
    if args.statistics:
        from backend.app.services import statistics as planner

        await planner.refresh()
    size = path.stat().st_size / 1e6
    print(f"database: {size:.0f} MB, load: {os.getloadavg()[0]:.0f}")
    results = await _measure(path, args.rounds, str(PROJECT), args.cache_mb)
    if args.output:
        args.output.write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--photos", type=int, default=54_000)
    parser.add_argument(
        "--files", type=int, default=PROJECT_FILES, help="in the measured project"
    )
    parser.add_argument("--folder", type=Path, required=True)
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument(
        "--cache-mb",
        type=int,
        help="for each connection instead of what Arciva uses. Pages then also count "
        "again when they no longer fit",
    )
    parser.add_argument("--output", type=Path, help="writes the numbers as JSON")
    parser.add_argument(
        "--statistics", action="store_true", help="as the worker collects them"
    )
    arguments = parser.parse_args()
    arguments.folder.mkdir(parents=True, exist_ok=True)
    # Before the settings are read.
    os.environ["APP_DB_PATH"] = str(arguments.folder / "library.db")
    os.environ["DATABASE_URL"] = ""
    os.environ["REDIS_URL"] = ""
    os.environ["APP_MEDIA_ROOT"] = str(arguments.folder / "media")
    os.environ["LOGS_DIR"] = str(arguments.folder / "logs")
    os.environ["APP_ENV"] = "dev"
    asyncio.run(_main(arguments))
