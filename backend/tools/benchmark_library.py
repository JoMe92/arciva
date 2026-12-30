"""Measures the library with many photos, without any picture files.

    python -m backend.tools.benchmark_library --photos 300000 --folder /tmp/arciva-bench

The first run fills a SQLite database in that folder, which later runs use again. It
never touches another database.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import gzip
import json
import os
import random
import sqlite3
import statistics
import time
import uuid
from collections.abc import Awaitable, Callable, Iterator
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

CAMERAS = ["Canon EOS R5", "SONY ILCE-7M4", "NIKON Z 6", "FUJIFILM X-T5", "Pixel 8"]
LENSES = ["24-70mm F2.8", "35mm F1.4", "70-200mm F4", "50mm F1.8", "100mm Macro", None]
KINDS = ["person", "dog", "car", "bicycle", "boat", "cup"]
USER = uuid.UUID(int=1).hex
PROJECT_SIZE = 1500
BATCH = 5000


def _time(value: datetime) -> str:
    return value.strftime("%Y-%m-%d %H:%M:%S.%f")


def _insert(db: sqlite3.Connection, table: str, rows: list[dict[str, Any]]) -> None:
    if not rows:
        return
    names = ", ".join(rows[0])
    values = ", ".join(f":{name}" for name in rows[0])
    db.executemany(f"INSERT INTO {table} ({names}) VALUES ({values})", rows)


def _photos(count: int, projects: list[str]) -> Iterator[dict[str, list[dict]]]:
    chance = random.Random(1)
    start = datetime(2012, 1, 1)
    # What exiftool finds besides the tags the library shows.
    maker_notes = {f"MakerNotes:Tag{n}": f"value {n} " * 3 for n in range(60)}
    for first in range(0, count, BATCH):
        tables: dict[str, list[dict]] = {}
        for number in range(first, min(count, first + BATCH)):
            taken = start + timedelta(
                seconds=number * 14 * 365 * 86400 / count + chance.random() * 600
            )
            asset = uuid.UUID(int=chance.getrandbits(128)).hex
            camera, lens = chance.choice(CAMERAS), chance.choice(LENSES)
            name = f"IMG_{number % 10000:04d}.JPG"
            now = _time(taken + timedelta(days=2))
            tables.setdefault("assets", []).append(
                {
                    "id": asset,
                    "user_id": USER,
                    "sha256": f"{chance.getrandbits(256):064x}",
                    "format": "RAW" if number % 5 == 0 else "JPEG",
                    "original_filename": name,
                    "mime": "image/jpeg",
                    "size_bytes": 8_000_000,
                    "width": 6000,
                    "height": 4000,
                    "taken_at": _time(taken) if number % 50 else None,
                    "storage_uri": f"originals/{asset}.jpg",
                    "status": "READY",
                    "completed_at": now,
                    "metadata_json": json.dumps(
                        {"EXIF:Model": camera, "EXIF:LensModel": lens, **maker_notes}
                    ),
                    "camera": camera,
                    "lens": lens,
                    "search_terms": f"{name}\n{camera}\n{lens}".casefold(),
                    "latitude": 47 + chance.random() if number % 3 == 0 else None,
                    "longitude": 8 + chance.random() if number % 3 == 0 else None,
                    "reference_count": 1,
                    "changed_at": now,
                    "created_at": now,
                }
            )
            if number % 2:
                tables.setdefault("asset_folders", []).append(
                    {
                        "asset_id": asset,
                        "path": f"{taken:%Y}/{taken:%m}",
                        "user_id": USER,
                        "exported": number % 21 == 0,
                    }
                )
            # A fifth of the photos is in no project.
            if number % 5 != 4:
                link = uuid.UUID(int=chance.getrandbits(128)).hex
                tables.setdefault("project_assets", []).append(
                    {
                        "link_id": link,
                        "user_id": USER,
                        "project_id": projects[number // PROJECT_SIZE],
                        "asset_id": asset,
                        "added_at": now,
                        "updated_at": now,
                        "is_preview": False,
                    }
                )
                if number % 2:
                    tables.setdefault("asset_metadata_states", []).append(
                        {
                            "id": uuid.UUID(int=chance.getrandbits(128)).hex,
                            "link_id": link,
                            "rating": chance.choice([0, 0, 1, 2, 3, 4, 5]),
                            "color_label": "NONE",
                            "picked": number % 9 == 0,
                            "rejected": number % 11 == 0,
                            "edits": (
                                json.dumps({"exposure": {"exposure": 0.3}})
                                if number % 7 == 0
                                else None
                            ),
                            "created_at": now,
                            "updated_at": now,
                        }
                    )
            if number % 3 == 0:
                tables.setdefault("photo_analyses", []).append(
                    {
                        "asset_id": asset,
                        "user_id": USER,
                        "status": "done",
                        "attempts": 1,
                        "description": "A walk along the lake in the evening light.",
                        "score": chance.randint(10, 95),
                        "queued_at": now,
                    }
                )
                tables.setdefault("photo_things", []).append(
                    {
                        "id": uuid.UUID(int=chance.getrandbits(128)).hex,
                        "asset_id": asset,
                        "user_id": USER,
                        "kind": "thing",
                        "label": chance.choice(KINDS),
                        "score": 0.9,
                        "box": "[0.1, 0.1, 0.5, 0.5]",
                        "face_clear": False,
                        "marked": False,
                        "hidden": False,
                        "confirmed": False,
                    }
                )
        yield tables


def _fill(path: Path, photos: int) -> None:
    db = sqlite3.connect(path)
    db.execute("PRAGMA synchronous = OFF")
    now = _time(datetime.now())
    user = {"id": USER, "email": "bench@example.com", "password_hash": "-"}
    _insert(db, "users", [{**user, "created_at": now}])
    projects = [
        uuid.UUID(int=(2 << 64) + number).hex
        for number in range(photos // PROJECT_SIZE + 1)
    ]
    _insert(
        db,
        "projects",
        [
            {
                "id": id_,
                "user_id": USER,
                "title": f"Project {number}",
                "created_at": now,
                "updated_at": now,
            }
            for number, id_ in enumerate(projects)
        ],
    )
    for tables in _photos(photos, projects):
        for table, rows in tables.items():
            _insert(db, table, rows)
        db.commit()
    db.close()


def _is_empty(path: Path) -> bool:
    db = sqlite3.connect(path)
    try:
        return db.execute("SELECT count(*) FROM users").fetchone()[0] == 0
    finally:
        db.close()


def _requests(project: str) -> dict[str, str]:
    hub = "/v1/image-hub"

    def filters(**values: Any) -> str:
        return "filters=" + json.dumps(values)

    return {
        "library, first page": f"{hub}/assets?mode=all&limit=500",
        "library, all as compact list": f"{hub}/assets/compact?mode=all",
        "library, 5000 in the middle": f"{hub}/assets?mode=all&limit=5000"
        "&cursor=150000",
        "library, filter by stars": f"{hub}/assets?mode=all&limit=500&"
        + filters(ratings=[4]),
        "library, search for a word": f"{hub}/assets?mode=all&limit=500&"
        + filters(search="canon"),
        "library, search without result": f"{hub}/assets?mode=all&limit=500&"
        + filters(search="zebra"),
        "library, by camera": f"{hub}/assets?mode=all&limit=500&"
        + filters(cameras=["Canon EOS R5"]),
        "dates, all years": f"{hub}/assets?mode=date&limit=0",
        "dates, one month": f"{hub}/assets?mode=date&year=2018&month=5&limit=500",
        "folders": f"{hub}/folders",
        "facets": f"{hub}/facets",
        "places": f"{hub}/places",
        "changes": f"{hub}/changes?since=2099-01-01T00:00:00Z",
        "projects of the library": f"{hub}/projects",
        "projects": "/v1/projects",
        "photos of a project": f"/v1/projects/{uuid.UUID(project)}/assets",
    }


async def _jumps(client: Any, rounds: int) -> None:
    """Compare the second transfer and a direct jump, including ID verification."""
    path = "/v1/image-hub/assets"
    first = await client.get(path, params={"mode": "all", "limit": 100})
    page = first.raise_for_status().json()
    revision = page["window_revision"]
    total = page["total"]
    at = total * 9 // 10

    async def read(name: str, suffix: str, repeat: int, **params: Any) -> dict:
        times = []
        for _ in range(repeat):
            start = time.perf_counter()
            answer = await client.get(path + suffix, params={"mode": "all", **params})
            times.append((time.perf_counter() - start) * 1000)
            answer.raise_for_status()
        size = len(gzip.compress(answer.content, compresslevel=6))
        print(
            f"{name}: {statistics.median(times):.1f} ms median of {repeat},"
            f" {size:,} bytes gzip",
            flush=True,
        )
        return answer.json()

    overview = await read(
        "First window with directory build",
        "/window",
        1,
        revision=revision,
        at=100,
        overview=True,
    )
    jump = await read("Jump to 90%", "/window", rounds, revision=revision, at=at)
    rest = await read("Compact remainder", "/compact", 1, cursor=100)
    ids = base64.b64decode(rest["ids"])
    for part in (overview, jump):
        offset = (part["start"] - 100) * 16
        actual = b"".join(uuid.UUID(p["asset_id"]).bytes for p in part["assets"])
        assert len(actual) == 128 * 16 and actual == ids[offset : offset + len(actual)]
    print(f"{total:,} photos, {len(overview['dates'])} sample dates, IDs verified")


async def _measure(only: str | None, rounds: int) -> None:
    from httpx import ASGITransport, AsyncClient

    from backend.app import models
    from backend.app.db import SessionLocal
    from backend.app.main import app
    from backend.app.security import get_current_user

    async with SessionLocal() as db:
        user = await db.get(models.User, uuid.UUID(USER))
        project = (await db.get(models.Project, uuid.UUID(int=(2 << 64) + 3))).id.hex
    app.dependency_overrides[get_current_user] = lambda: user
    transport = ASGITransport(app=app)

    async with AsyncClient(transport=transport, base_url="http://localhost") as client:
        if only == "jumps":
            await _jumps(client, rounds)
            return
        print(f"{'':32}{'first':>9}{'median':>9}{'fastest':>9}{'size':>10}")
        for name, url in _requests(project).items():
            if only and only not in name:
                continue
            times = []
            for _ in range(rounds):
                start = time.perf_counter()
                answer = await client.get(url)
                times.append((time.perf_counter() - start) * 1000)
                if answer.status_code != 200:
                    raise SystemExit(f"{name}: {answer.status_code} {answer.text}")
            print(
                f"{name:32}{times[0]:>7.0f}ms{statistics.median(times):>7.0f}ms"
                f"{min(times):>7.0f}ms{len(answer.content) / 1000:>8.0f}kB",
                flush=True,
            )


async def _timed(name: str, work: Callable[[], Awaitable[Any]]) -> None:
    start = time.perf_counter()
    await work()
    print(f"{name:32}{(time.perf_counter() - start) * 1000:>7.0f}ms", flush=True)


async def _main(args: argparse.Namespace) -> None:
    from backend.app.schema_utils import ensure_base_schema
    from backend.app.services import statistics

    path = args.folder / "library.db"
    await _timed("start of the server, schema", ensure_base_schema)
    if _is_empty(path):
        start = time.perf_counter()
        _fill(path, args.photos)
        print(f"filled in {time.perf_counter() - start:.0f} s")
    await _timed("statistics", statistics.refresh)
    await _measure(args.only, args.rounds)


def use_folder(folder: Path) -> None:
    """Works with a database of its own there. Call it before the settings are read."""
    folder.mkdir(parents=True, exist_ok=True)
    os.environ["APP_DB_PATH"] = str(folder / "library.db")
    os.environ["DATABASE_URL"] = ""
    os.environ["REDIS_URL"] = ""
    os.environ["APP_MEDIA_ROOT"] = str(folder / "media")
    os.environ["LOGS_DIR"] = str(folder / "logs")
    os.environ["APP_ENV"] = "dev"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--photos", type=int, default=300_000)
    parser.add_argument("--folder", type=Path, required=True)
    parser.add_argument("--only", help="part of the name of a request")
    parser.add_argument("--rounds", type=int, default=3)
    arguments = parser.parse_args()
    use_folder(arguments.folder)
    asyncio.run(_main(arguments))
