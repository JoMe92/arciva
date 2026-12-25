"""Searches by meaning while many previews are opened, as with several open pages.

    python -m backend.tools.benchmark_load --folder /tmp/arciva-search

Starts a server of its own with a database that `benchmark_search` fills, and an AI that
only waits. Fails if a preview gets no answer.
"""

from __future__ import annotations

import argparse
import asyncio
import io
import socket
import statistics
import subprocess
import sys
import time
import uuid
from collections import Counter
from pathlib import Path
from typing import Any

from .benchmark_library import USER, use_folder
from .benchmark_search import open_library

PICTURES = 500


def _serve(port: int, ai_seconds: float) -> None:
    import uvicorn

    from backend.app.main import app
    from backend.app.services import assistants

    async def ask(*_: Any, schema: dict[str, Any], **__: Any) -> dict[str, Any]:
        await asyncio.sleep(ai_seconds)
        if "groups" in schema["properties"]:
            return {"groups": [["woman", "women"], ["cliff", "rock", "edge"]]}
        return {"photos": [1, 2, 3]}

    assistants.ask = ask  # type: ignore[assignment]
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")


async def _prepare(folder: Path, photos: int) -> tuple[list[str], dict[str, str]]:
    """The addresses of some previews, and the cookie of a session."""
    from PIL import Image
    from sqlalchemy import select

    from backend.app import models
    from backend.app.storage import PosixStorage
    from backend.app.db import SessionLocal
    from backend.app.security import SESSION_COOKIE_NAME, create_session
    from backend.app.services import photo_analysis

    await open_library(folder, photos)
    picture = io.BytesIO()
    Image.effect_noise((256, 170), 60).convert("RGB").save(picture, "JPEG")
    storage = PosixStorage.from_env()
    user_id = uuid.UUID(USER)
    async with SessionLocal() as db:
        settings = await photo_analysis.load_settings(db, user_id)
        enabled = settings._replace(enabled=True)
        await photo_analysis.save_settings(db, user_id, enabled)
        user = await db.get(models.User, user_id)
        token, _ = await create_session(db, user)
        await db.commit()
        asset = models.Asset
        rows = await db.execute(select(asset.id, asset.sha256).limit(PICTURES))
        addresses = []
        for id_, sha256 in rows:
            path = storage.derivative_path(sha256, "thumb_256", "jpg")
            path.write_bytes(picture.getvalue())
            addresses.append(f"/v1/assets/{id_}/thumbs/256")
    return addresses, {SESSION_COOKIE_NAME: token}


class Answers:
    def __init__(self) -> None:
        self.seconds: list[float] = []
        self.states: Counter[int | str] = Counter()

    async def of(self, request: Any) -> None:
        start = time.perf_counter()
        try:
            state: int | str = (await request).status_code
        except Exception as error:
            state = type(error).__name__
        self.seconds.append(time.perf_counter() - start)
        self.states[state] += 1

    def report(self, name: str) -> None:
        if not self.seconds:
            print(f"{name:12}no answer")
            return
        print(
            f"{name:12}{len(self.seconds):>7} median "
            f"{statistics.median(self.seconds):.2f} s, slowest "
            f"{max(self.seconds):.2f} s, answers {dict(self.states)}",
            flush=True,
        )


async def _load(url: str, args: argparse.Namespace, addresses, cookies) -> bool:
    from httpx import AsyncClient, Limits

    previews, searches = Answers(), Answers()
    end = time.perf_counter() + args.seconds

    async def look(number: int) -> None:
        while time.perf_counter() < end:
            number += args.viewers
            address = addresses[number % len(addresses)]
            await previews.of(client.get(address, timeout=120))

    async def search(number: int) -> None:
        while time.perf_counter() < end:
            number += args.searches
            question = {"question": f"woman on cliff {number}"}
            await searches.of(client.post("/v1/ai/search", json=question, timeout=600))

    # The server closes a connection after five idle seconds. Sending something at that
    # moment fails. Browsers then try again, this gives it up earlier.
    limits = Limits(max_connections=None, keepalive_expiry=2)
    async with AsyncClient(base_url=url, cookies=cookies, limits=limits) as client:
        await asyncio.gather(
            *(search(number) for number in range(args.searches)),
            *(look(number) for number in range(args.viewers)),
        )
    searches.report("searches")
    previews.report("previews")
    return set(previews.states) == set(searches.states) == {200}


def _free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


async def _main(args: argparse.Namespace) -> bool:
    from httpx import AsyncClient, HTTPError

    addresses, cookies = await _prepare(args.folder, args.photos)
    port = _free_port()
    url = f"http://127.0.0.1:{port}"
    own = [sys.executable, "-m", "backend.tools.benchmark_load", "--serve", str(port)]
    options = ["--folder", str(args.folder), "--ai-seconds", str(args.ai_seconds)]
    server = subprocess.Popen([*own, *options])
    try:
        async with AsyncClient(base_url=url) as client:
            while server.poll() is None:
                try:
                    await client.get("/health", timeout=60)
                    break
                except HTTPError:
                    await asyncio.sleep(0.5)
            if args.settle:
                await client.get(addresses[0], cookies=cookies, timeout=60)
                await asyncio.sleep(args.settle)
        return await _load(url, args, addresses, cookies)
    finally:
        server.terminate()
        server.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--folder", type=Path, required=True)
    parser.add_argument("--photos", type=int, default=54_000)
    parser.add_argument("--searches", type=int, default=2, help="at the same time")
    parser.add_argument("--viewers", type=int, default=60, help="previews at once")
    parser.add_argument("--seconds", type=float, default=60)
    parser.add_argument("--ai-seconds", type=float, default=10)
    parser.add_argument(
        "--settle",
        type=float,
        default=0,
        help="seconds after the start of the server, in which it does other work",
    )
    parser.add_argument("--serve", type=int, help=argparse.SUPPRESS)
    arguments = parser.parse_args()
    use_folder(arguments.folder)
    if arguments.serve:
        _serve(arguments.serve, arguments.ai_seconds)
    elif not asyncio.run(_main(arguments)):
        raise SystemExit("Some requests got no answer.")
