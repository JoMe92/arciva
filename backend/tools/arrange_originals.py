"""Sort the originals of earlier versions into folders by year and month.

Usage: python -m backend.tools.arrange_originals

New photos are stored that way already. Stop Arciva first. Files are only renamed, and
the command can be repeated after an interruption.
"""

from __future__ import annotations

import asyncio
import sys

from backend.app.deps import get_settings
from backend.app.schema_utils import ensure_base_schema
from backend.app.services import jobs
from backend.app.services.original_places import arrange
from backend.app.storage import PosixStorage


def _tell(number: int, total: int) -> None:
    if number % 100 == 0 or number == total:
        print(f"{number} of {total} photos")


async def _run() -> int:
    if get_settings().redis_url and await jobs.worker_is_running():
        print(
            "Arciva is running. Stop it, wait 20 seconds and run this again.",
            file=sys.stderr,
        )
        return 1
    await ensure_base_schema()
    try:
        moved = await arrange(PosixStorage.from_env(), earlier_too=True, tell=_tell)
    except OSError as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"{moved} photos were sorted by year and month. You can start Arciva.")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(_run()))
